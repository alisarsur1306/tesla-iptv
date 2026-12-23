import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Loader2, Play, Search, Stethoscope, UserRound, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useLocale } from '@/lib/locale';
import { youtubePlayerStrings } from '@/lib/youtubePlayerStrings';
import { youtubeStrings } from '@/lib/youtubeStrings';
import { browserRegion, parseVideoLink, watchedFraction, type VideoItem } from '@/lib/streaming';
import {
  VideoSearchError, youtubeChannel, youtubeHome, youtubeSearch,
  type ListedVideo, type SearchFailure, type YouTubeChannel, type YouTubeSection,
} from '@/lib/videoSearch';
import { decodeEntities } from '@/lib/text';

// Our own YouTube home, built on the YouTube Data API: rows, Shorts, search and channel pages.
// Every video plays in YouTube's official embedded player (ServicePlayer). Big cards and
// horizontal rails sized for a car touchscreen; RTL follows the app language.

const REGION_KEY = 'tesla-iptv:yt-region';
const REGIONS = ['IL', 'US', 'GB', 'SA', 'AE', 'EG', 'JO', 'DE', 'FR', 'CA', 'AU', 'IN'];

function initialRegion(locale: string): string {
  try {
    const saved = localStorage.getItem(REGION_KEY);
    if (saved && REGIONS.includes(saved)) return saved;
  } catch { /* default below */ }
  const region = browserRegion();
  if (region === 'US' && locale === 'he') return 'IL';
  return REGIONS.includes(region) ? region : 'US';
}

type View = { kind: 'home' } | { kind: 'search'; q: string } | { kind: 'channel'; id: string };

type Loaded =
  | { kind: 'home'; sections: YouTubeSection[]; partial: boolean }
  | { kind: 'search'; items: ListedVideo[]; channels: YouTubeChannel[] }
  | { kind: 'channel'; channel: YouTubeChannel; items: ListedVideo[] };

type Result = { key: string; data?: Loaded; error?: SearchFailure };

function viewKey(view: View, region: string, locale: string) {
  return view.kind === 'home' ? `home|${region}|${locale}` : view.kind === 'search' ? `search|${region}|${locale}|${view.q}` : `channel|${view.id}`;
}

export default function YouTubeHome({ onPlay, recent, onNeedKey, onCheck }: {
  onPlay: (video: VideoItem) => void;
  recent: VideoItem[];
  onNeedKey?: () => void;
  onCheck: () => void;
}) {
  const { locale } = useLocale();
  const t = youtubeStrings[locale];
  const [region, setRegion] = useState(() => initialRegion(locale));
  const [query, setQuery] = useState('');
  const [view, setView] = useState<View>({ kind: 'home' });
  const [history, setHistory] = useState<View[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [badLink, setBadLink] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = viewKey(view, region, locale);

  useEffect(() => {
    const controller = new AbortController();
    const k = viewKey(view, region, locale);
    const load: Promise<Loaded> = view.kind === 'home'
      ? youtubeHome(region, locale, controller.signal).then(d => ({ kind: 'home', ...d }))
      : view.kind === 'search'
        ? youtubeSearch(view.q, region, locale, controller.signal).then(d => ({ kind: 'search', ...d }))
        : youtubeChannel(view.id, controller.signal).then(d => ({ kind: 'channel', ...d }));
    load
      .then(data => { if (!controller.signal.aborted) setResult({ key: k, data }); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const reason = error instanceof VideoSearchError ? error.reason : 'failed';
        if (reason === 'needKey') onNeedKey?.();
        setResult({ key: k, error: reason });
      });
    return () => controller.abort();
  }, [view, region, locale, attempt, onNeedKey]);

  const current = result?.key === key ? result : null;

  function go(next: View) {
    setHistory(h => [...h, view]);
    setView(next);
  }

  function back() {
    setView(history[history.length - 1] ?? { kind: 'home' });
    setHistory(history.slice(0, -1));
  }

  function submit() {
    setBadLink(false);
    const text = query.trim();
    if (!text) return;
    const link = parseVideoLink(text);
    if (link?.service === 'youtube') {
      onPlay({ ...link, title: 'YouTube', thumbnail: `https://i.ytimg.com/vi/${link.id}/mqdefault.jpg` });
      return;
    }
    if (link || /^https?:\/\//i.test(text)) {
      setBadLink(true);
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    go({ kind: 'search', q: text.slice(0, 100) });
  }

  function chooseRegion(next: string) {
    setRegion(next);
    try { localStorage.setItem(REGION_KEY, next); } catch { /* in-memory choice still works */ }
  }

  const openChannel = (id: string) => go({ kind: 'channel', id });
  const continueItems = recent.filter(v => v.service === 'youtube');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        {view.kind !== 'home' && (
          <button onClick={back} className="flex h-16 shrink-0 items-center gap-2 rounded-xl bg-zinc-800 px-4 text-xl hover:bg-zinc-700 active:bg-zinc-700">
            <ArrowLeft aria-hidden="true" className="size-7 rtl:rotate-180" /> {t.home}
          </button>
        )}
        <form className="relative min-w-0 flex-1 basis-96" onSubmit={e => { e.preventDefault(); submit(); }}>
          <Search aria-hidden="true" className="absolute start-4 top-1/2 size-6 -translate-y-1/2 text-zinc-500" />
          <Input aria-label={t.search} placeholder={t.search} value={query} maxLength={2048} enterKeyHint="search"
            onChange={e => { setQuery(e.target.value); setBadLink(false); }}
            className="h-16 w-full border-zinc-700 bg-zinc-900 ps-14 pe-32 text-xl md:text-xl" />
          {query && (
            <button type="button" aria-label={t.clear} onClick={() => setQuery('')}
              className="absolute end-[4.5rem] top-1 flex size-14 items-center justify-center rounded-xl text-zinc-300 hover:bg-zinc-800">
              <X className="size-7" />
            </button>
          )}
          <button type="submit" aria-label={t.searchButton}
            className="absolute end-1 top-1 flex size-14 items-center justify-center rounded-xl bg-red-600 hover:bg-red-500 active:bg-red-500">
            <Search className="size-7" />
          </button>
        </form>
        <label className="flex items-center gap-2 text-lg text-zinc-400">
          {t.region}
          <select value={region} onChange={e => chooseRegion(e.target.value)} dir="ltr"
            className="h-16 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xl text-zinc-100">
            {REGIONS.map(r => <option key={r} value={r}>{regionName(r, locale)}</option>)}
          </select>
        </label>
        {/* Subscriptions need Google's OAuth verification for youtube.readonly; designed, kept off. */}
        <button disabled title={t.connectSoon}
          className="flex h-16 items-center gap-2 rounded-xl border border-zinc-800 px-4 text-lg text-zinc-500">
          <UserRound aria-hidden="true" className="size-6" />
          <span className="flex flex-col text-start leading-tight">
            <span>{t.connectGoogle}</span>
            <span className="text-sm">{t.connectSoon}</span>
          </span>
        </button>
      </div>
      <button onClick={onCheck} className="flex h-14 items-center gap-2 self-start rounded-xl border border-zinc-700 px-4 text-lg text-zinc-300 hover:bg-zinc-800 active:bg-zinc-800">
        <Stethoscope aria-hidden="true" className="size-5" /> {youtubePlayerStrings[locale].runCheck}
      </button>
      {badLink && <p role="alert" className="text-xl text-amber-400">{t.badLink}</p>}

      {view.kind === 'home' && continueItems.length > 0 && (
        <Rail title={t.continueWatching}>
          {continueItems.map(v => <VideoCard key={v.id} video={v} onPlay={onPlay} onChannel={openChannel} liveLabel={t.live} />)}
        </Rail>
      )}

      {!current ? (
        <p role="status" className="flex items-center gap-3 py-6 text-xl text-zinc-400">
          <Loader2 className="size-7 animate-spin text-red-500" /> {t.loading}
        </p>
      ) : current.error ? (
        <div className="flex flex-col items-start gap-4 py-4">
          <p role="alert" className="max-w-3xl text-pretty text-xl text-amber-400">
            {current.error === 'notConfigured' ? t.notConfigured : current.error === 'dailyLimit' ? t.dailyLimit : t.failed}
          </p>
          {current.error === 'failed' && (
            <button onClick={() => setAttempt(n => n + 1)} className="h-14 rounded-xl bg-zinc-800 px-6 text-xl hover:bg-zinc-700">{t.retry}</button>
          )}
        </div>
      ) : current.data?.kind === 'home' ? (
        <>
          {current.data.partial && <p className="text-base text-zinc-500">{t.partial}</p>}
          {current.data.sections.map(section => (
            <Rail key={section.id} title={t.rows[section.id] ?? section.id}>
              {section.items.map(v => section.id === 'shorts'
                ? <ShortCard key={v.id} video={v} onPlay={onPlay} />
                : <VideoCard key={v.id} video={v} onPlay={onPlay} onChannel={openChannel} liveLabel={t.live} />)}
            </Rail>
          ))}
        </>
      ) : current.data?.kind === 'search' ? (
        <>
          {current.data.channels.length > 0 && (
            <Rail title={t.channels}>
              {current.data.channels.map(c => <ChannelCard key={c.id} channel={c} onOpen={openChannel} />)}
            </Rail>
          )}
          <section>
            <h3 className="mb-3 text-2xl font-semibold">{t.videos}</h3>
            {current.data.items.length === 0
              ? <p className="text-xl text-zinc-500">{t.noResults}</p>
              : <Grid>{current.data.items.map(v => <VideoCard key={v.id} video={v} onPlay={onPlay} onChannel={openChannel} liveLabel={t.live} wide />)}</Grid>}
          </section>
        </>
      ) : current.data?.kind === 'channel' ? (
        <>
          <div className="flex items-center gap-4">
            {current.data.channel.thumbnail && (
              <img src={current.data.channel.thumbnail} alt="" referrerPolicy="no-referrer" className="size-20 rounded-full bg-zinc-800 object-cover" />
            )}
            <h3 dir="auto" className="text-3xl font-bold">{decodeEntities(current.data.channel.title)}</h3>
          </div>
          <section>
            <h3 className="mb-3 text-2xl font-semibold">{t.channelVideos}</h3>
            {current.data.items.length === 0
              ? <p className="text-xl text-zinc-500">{t.noResults}</p>
              : <Grid>{current.data.items.map(v => <VideoCard key={v.id} video={v} onPlay={onPlay} liveLabel={t.live} wide />)}</Grid>}
          </section>
        </>
      ) : null}
    </div>
  );
}

function regionName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

function Rail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-2xl font-semibold">{title}</h3>
      <div className="-mx-1 flex snap-x gap-4 overflow-x-auto overscroll-x-contain px-1 pb-3">{children}</div>
    </section>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{children}</div>;
}

function VideoCard({ video, onPlay, onChannel, liveLabel, wide = false }: {
  video: ListedVideo;
  onPlay: (v: VideoItem) => void;
  onChannel?: (id: string) => void;
  liveLabel: string;
  wide?: boolean;
}) {
  const title = decodeEntities(video.title);
  const watched = watchedFraction(video.id);
  return (
    <div className={`flex shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 ${wide ? 'w-full' : 'w-80'}`}>
      <button onClick={() => onPlay(video)} title={title} className="flex flex-col text-start hover:bg-zinc-800 active:bg-zinc-800">
        <span className="relative block aspect-video w-full bg-zinc-800">
          {video.thumbnail
            ? <img src={video.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
            : <Play aria-hidden="true" className="absolute inset-0 m-auto size-12 text-zinc-600" />}
          {video.live && <span className="absolute start-2 top-2 rounded bg-red-600 px-2 py-0.5 text-sm font-bold">{liveLabel}</span>}
          {watched > 0 && (
            <span className="absolute inset-x-0 bottom-0 h-1.5 bg-zinc-700/80">
              <span className="block h-full bg-red-600" style={{ width: `${Math.round(watched * 100)}%` }} />
            </span>
          )}
        </span>
        <span dir="auto" className="line-clamp-2 px-3 pt-3 text-lg font-medium leading-tight">{title}</span>
      </button>
      {video.channel && (video.channelId && onChannel ? (
        <button onClick={() => onChannel(video.channelId!)} dir="auto"
          className="min-h-12 truncate px-3 pb-2 pt-1 text-start text-base text-zinc-400 hover:text-white active:text-white">
          {decodeEntities(video.channel)}
        </button>
      ) : (
        <span dir="auto" className="truncate px-3 pb-3 pt-1 text-base text-zinc-400">{decodeEntities(video.channel)}</span>
      ))}
    </div>
  );
}

function ShortCard({ video, onPlay }: { video: ListedVideo; onPlay: (v: VideoItem) => void }) {
  const title = decodeEntities(video.title);
  return (
    <button onClick={() => onPlay(video)} title={title}
      className="relative flex aspect-[9/16] w-48 shrink-0 snap-start flex-col justify-end overflow-hidden rounded-xl bg-zinc-800 text-start">
      {video.thumbnail && (
        // Search thumbnails are 16:9; cropping the middle gives the vertical Shorts look.
        <img src={video.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
      )}
      <span dir="auto" className="relative line-clamp-3 bg-gradient-to-t from-black/90 to-transparent p-3 pt-10 text-base font-medium leading-tight">{title}</span>
    </button>
  );
}

function ChannelCard({ channel, onOpen }: { channel: YouTubeChannel; onOpen: (id: string) => void }) {
  return (
    <button onClick={() => onOpen(channel.id)}
      className="flex w-56 shrink-0 snap-start flex-col items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4 hover:bg-zinc-800 active:bg-zinc-800">
      {channel.thumbnail
        ? <img src={channel.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-24 rounded-full bg-zinc-800 object-cover" />
        : <UserRound aria-hidden="true" className="size-24 text-zinc-600" />}
      <span dir="auto" className="line-clamp-2 text-center text-lg font-medium">{decodeEntities(channel.title)}</span>
    </button>
  );
}
