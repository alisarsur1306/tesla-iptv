import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, Info, Loader2, Play, Search, X } from 'lucide-react';
import LanguageSelect from '@/components/LanguageSelect';
import ServicePlayer from '@/components/ServicePlayer';
import YouTubeHome from '@/components/YouTubeHome';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/lib/locale';
import { servicesStrings } from '@/lib/servicesStrings';
import {
  EMBED_SERVICES, SHORTCUTS, embedUrl, parseVideoLink, readRecentVideos, rememberVideo, watchPageUrl,
  type EmbedService, type VideoItem,
} from '@/lib/streaming';
import { dailymotionList, VideoSearchError, type ListedVideo, type SearchFailure } from '@/lib/videoSearch';
import { decodeEntities } from '@/lib/text';
import { requestJson } from '@/lib/request';
import { withKey } from '@/lib/xtream';

const SERVICE_KEY = 'tesla-iptv:service';

function initialService(): EmbedService {
  try {
    const saved = localStorage.getItem(SERVICE_KEY);
    if (EMBED_SERVICES.some(s => s.id === saved)) return saved as EmbedService;
  } catch { /* default below */ }
  return 'youtube';
}

type Status = { state: 'idle' } | { state: 'loading' } | { state: 'ready'; items: ListedVideo[]; heading: 'trending' | 'results' }
  | { state: 'error'; reason: SearchFailure | 'badLink' };

export default function ServicesScreen({ onBack, onNeedKey }: { onBack: () => void; onNeedKey?: () => void }) {
  const { locale } = useLocale();
  const t = servicesStrings[locale];
  const direction = locale === 'en' ? 'ltr' : 'rtl';
  const [service, setService] = useState<EmbedService>(initialService);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  // Results are tagged with the request they answer, so the screen derives "loading" for a newer
  // request instead of setting it from an effect.
  const [result, setResult] = useState<{ key: string; status: Status } | null>(null);
  const [linkError, setLinkError] = useState(false);
  const [playing, setPlaying] = useState<VideoItem | null>(null);
  const [recent, setRecent] = useState<VideoItem[]>(readRecentVideos);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dailymotionPlayer, setDailymotionPlayer] = useState<string | null>(null);

  // Which in-app players this deployment has set up (e.g. a Dailymotion Player ID). Failure
  // just means Dailymotion videos open on their own site.
  useEffect(() => {
    const controller = new AbortController();
    requestJson<{ dailymotionPlayer?: string | null }>(withKey('./api/services'), { timeoutMs: 15_000, signal: controller.signal })
      .then(cfg => { if (!controller.signal.aborted) setDailymotionPlayer(cfg?.dailymotionPlayer || null); })
      .catch(() => { /* keep null */ });
    return () => controller.abort();
  }, []);

  // Search (or trending) for Dailymotion, whose public API needs no key. YouTube, Twitch and Vimeo
  // take a pasted link (Twitch also a channel name); YouTube's home page is a shortcut below.
  useEffect(() => {
    if (service !== 'dailymotion') return;
    const key = `${service}|${submitted}|${locale}`;
    const controller = new AbortController();
    dailymotionList(submitted, { signal: controller.signal })
      .then(items => {
        if (controller.signal.aborted) return;
        setResult({ key, status: { state: 'ready', items, heading: submitted ? 'results' : 'trending' } });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ key, status: { state: 'error', reason: error instanceof VideoSearchError ? error.reason : 'failed' } });
      });
    return () => controller.abort();
  }, [service, submitted, locale]);

  const status: Status = linkError ? { state: 'error', reason: 'badLink' }
    : service !== 'dailymotion' ? { state: 'idle' }
      : result?.key === `${service}|${submitted}|${locale}` ? result.status : { state: 'loading' };

  function chooseService(next: EmbedService) {
    setLinkError(false);
    setService(next);
    setQuery('');
    setSubmitted('');
    try { localStorage.setItem(SERVICE_KEY, next); } catch { /* in-memory choice still works */ }
  }

  function play(video: VideoItem) {
    setRecent(prev => rememberVideo(prev, { service: video.service, kind: video.kind, id: video.id, hash: video.hash,
      title: video.title, channel: video.channel, channelId: video.channelId, thumbnail: video.thumbnail }));
    if (!embedUrl(video, { hostname: window.location.hostname, origin: window.location.origin, dailymotionPlayer })) {
      // No in-app player for it on this deployment: open it on the service's own site.
      window.open(watchPageUrl(video), '_blank', 'noopener');
      return;
    }
    setPlaying(video);
  }

  function submit() {
    inputRef.current?.blur();
    setLinkError(false);
    const text = query.trim();
    if (!text) {
      setSubmitted('');
      return;
    }
    const link = parseVideoLink(text);
    if (link) {
      // A pasted link has no title until the player loads; name the service instead of echoing the URL.
      play({ ...link, title: EMBED_SERVICES.find(x => x.id === link.service)?.name ?? text,
        // YouTube's own public thumbnail URL for the id, so the recent list isn't blank.
        thumbnail: link.service === 'youtube' ? `https://i.ytimg.com/vi/${link.id}/mqdefault.jpg` : undefined });
      return;
    }
    if (service === 'twitch' && /^[A-Za-z0-9_]{3,25}$/.test(text)) {
      play({ service: 'twitch', kind: 'channel', id: text.toLowerCase(), title: text });
      return;
    }
    if (service !== 'dailymotion' || /^https?:\/\//i.test(text)) {
      setLinkError(true);
      return;
    }
    setSubmitted(text);
  }

  const placeholder = { youtube: t.searchYoutube, dailymotion: t.searchDailymotion, twitch: t.searchTwitch, vimeo: t.searchVimeo }[service];
  // Only Dailymotion searches here (YouTube has its own screen), and it only fails one way.
  const errorText = status.state === 'error' ? (status.reason === 'badLink' ? t.badLink : t.failed) : '';

  return (
    <div dir={direction} className="fixed inset-0 z-40 flex flex-col bg-zinc-950 text-zinc-100">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-zinc-800 px-4 py-4 sm:px-6">
        <button onClick={onBack} className="flex h-16 shrink-0 items-center gap-2 rounded-xl bg-zinc-800 px-4 text-xl hover:bg-zinc-700">
          <ArrowLeft aria-hidden="true" className="size-7 rtl:rotate-180" /> {t.back}
        </button>
        <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
        <LanguageSelect />
        <p className="flex items-center gap-2 text-base text-zinc-400 sm:ms-auto">
          <Info aria-hidden="true" className="size-5 shrink-0" /> {t.parkNote}
        </p>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
        <h2 className="mb-2 text-lg font-semibold uppercase tracking-wide text-zinc-400">{t.openThere}</h2>
        <p className="mb-4 max-w-3xl text-pretty text-base text-zinc-400">{t.openThereNote}</p>
        <div className="grid grid-cols-2 mb-10 gap-3 sm:grid-cols-4 xl:grid-cols-6">
          {SHORTCUTS.map(s => s.featured ? (
            // YouTube's home page (your account, feed, subscriptions). youtube.com can't be framed,
            // so it opens on its own site; single videos still play here via a pasted link.
            <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer"
              className="col-span-2 flex min-h-24 items-center justify-between gap-3 rounded-xl px-5 py-4 text-white hover:brightness-110"
              style={{ backgroundColor: s.color }}>
              <span className="flex flex-col">
                <span className="text-2xl font-bold">{s.name}</span>
                <span className="text-base text-white/85">{t.youtubeHome}</span>
              </span>
              <ExternalLink aria-hidden="true" className="size-7 shrink-0" />
              <span className="sr-only">({t.opensNewTab})</span>
            </a>
          ) : (
            <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer"
              className="flex min-h-24 items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-lg font-semibold hover:bg-zinc-800"
              style={{ borderInlineStartColor: s.color, borderInlineStartWidth: 6 }}>
              <span>{s.name}</span>
              <ExternalLink aria-hidden="true" className="size-5 shrink-0 text-zinc-400" />
              <span className="sr-only">({t.opensNewTab})</span>
            </a>
          ))}
        </div>
        <h2 className="mb-3 text-lg font-semibold uppercase tracking-wide text-zinc-400">{t.watchHere}</h2>
        <nav aria-label={t.watchHere} className="mb-4 flex flex-wrap gap-3">
          {EMBED_SERVICES.map(s => (
            <button key={s.id} onClick={() => chooseService(s.id)} aria-pressed={service === s.id}
              className={`flex h-16 items-center gap-3 rounded-full px-6 text-xl font-medium transition-colors ${
                service === s.id ? 'text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white'}`}
              style={service === s.id ? { backgroundColor: s.color } : undefined}>
              <span aria-hidden="true" className="size-3 rounded-full" style={{ backgroundColor: service === s.id ? '#fff' : s.color }} />
              {s.name}
            </button>
          ))}
        </nav>

        {service === 'youtube' ? <YouTubeHome onPlay={play} recent={recent} onNeedKey={onNeedKey} /> : <>
        <form className="relative mb-2 max-w-3xl" onSubmit={event => { event.preventDefault(); submit(); }}>
          <Search aria-hidden="true" className="absolute start-4 top-1/2 size-6 -translate-y-1/2 text-zinc-500" />
          <Input ref={inputRef} aria-label={placeholder} placeholder={placeholder} value={query} maxLength={2048}
            enterKeyHint="search" onChange={e => { setQuery(e.target.value); setLinkError(false); }}
            className="h-16 w-full border-zinc-700 bg-zinc-900 ps-14 pe-32 text-xl md:text-xl" />
          {query && (
            <button type="button" aria-label={t.clear} onClick={() => { setQuery(''); setSubmitted(''); }}
              className="absolute end-[4.5rem] top-1 flex size-14 items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800">
              <X className="size-7" />
            </button>
          )}
          <button type="submit" aria-label={t.search}
            className="absolute end-1 top-1 flex size-14 items-center justify-center rounded-xl bg-red-600 hover:bg-red-500">
            <Search className="size-7" />
          </button>
        </form>
        {service === 'twitch' && <p className="mb-4 text-base text-zinc-400">{t.twitchHint}</p>}
        {service === 'vimeo' && <p className="mb-4 text-base text-zinc-400">{t.vimeoHint}</p>}

        {status.state === 'loading' && (
          <p role="status" className="my-8 flex items-center gap-3 text-xl text-zinc-400"><Loader2 className="size-7 animate-spin text-red-500" /> {t.loading}</p>
        )}
        {status.state === 'error' && <p role="alert" className="my-6 max-w-3xl text-pretty text-xl text-amber-400">{errorText}</p>}
        {status.state === 'ready' && (
          <section className="mt-4">
            <h3 className="mb-3 text-xl font-semibold">{t[status.heading]}</h3>
            {status.items.length === 0
              ? <p className="text-xl text-zinc-500">{t.noResults}</p>
              : <VideoGrid items={status.items} onPlay={play} liveLabel={t.live} />}
          </section>
        )}

        {recent.length > 0 && (
          <section className="mt-8">
            <h3 className="mb-3 text-xl font-semibold">{t.recent}</h3>
            <VideoGrid items={recent} onPlay={play} liveLabel={t.live} />
          </section>
        )}
        </>}

      </main>

      {playing && <ServicePlayer video={playing} dailymotionPlayer={dailymotionPlayer} onClose={() => setPlaying(null)} />}
    </div>
  );
}

function VideoGrid({ items, onPlay, liveLabel }: { items: ListedVideo[]; onPlay: (v: VideoItem) => void; liveLabel: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {items.map(v => {
        const title = decodeEntities(v.title);
        return (
          <button key={`${v.service}:${v.kind}:${v.id}`} onClick={() => onPlay(v)} title={title}
            className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 text-start hover:border-red-600/60 hover:bg-zinc-800">
            <span className="relative block aspect-video w-full bg-zinc-800">
              {v.thumbnail
                ? <img src={v.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
                : <Play aria-hidden="true" className="absolute inset-0 m-auto size-12 text-zinc-600" />}
              {v.live && <span className="absolute start-2 top-2 rounded bg-red-600 px-2 py-0.5 text-sm font-bold">{liveLabel}</span>}
            </span>
            <span className="flex min-w-0 flex-col gap-1 p-3">
              <span dir="auto" className="line-clamp-2 text-lg font-medium leading-tight">{title}</span>
              {v.channel && <span dir="auto" className="truncate text-sm text-zinc-400">{decodeEntities(v.channel)}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
