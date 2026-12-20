import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { EMBED_SERVICES, embedUrl, resumeAt, saveProgress, watchPageUrl, type VideoItem } from '@/lib/streaming';
import { servicesStrings } from '@/lib/servicesStrings';
import { useLocale } from '@/lib/locale';
import { decodeEntities } from '@/lib/text';

// The service's own embedded player, full screen. Nothing is drawn over the player itself
// (YouTube's policies forbid overlays on, or changes to, its player); our controls sit in a bar
// above it. Ads, captions, quality and fullscreen are the service's own.
export default function ServicePlayer({ video, dailymotionPlayer = null, onClose }: { video: VideoItem; dailymotionPlayer?: string | null; onClose: () => void }) {
  const { locale } = useLocale();
  const t = servicesStrings[locale];
  const closeRef = useRef<HTMLButtonElement>(null);
  const service = EMBED_SERVICES.find(s => s.id === video.service);
  const isYouTube = video.service === 'youtube';
  // Fixed when the player opens, so saving progress doesn't reload the iframe.
  const [start] = useState(() => (isYouTube ? resumeAt(video.id) : 0));
  const src = embedUrl(video, { hostname: window.location.hostname, origin: window.location.origin, dailymotionPlayer, start }) ?? 'about:blank';
  const frameRef = useRef<HTMLIFrameElement>(null);

  // YouTube IFrame API messages: ask the player to report its state, remember the position.
  useEffect(() => {
    if (!isYouTube) return;
    let last = 0;
    let latest: { t: number; d: number } | null = null;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube-nocookie.com' || event.source !== frameRef.current?.contentWindow) return;
      let data: { event?: string; info?: { currentTime?: number; duration?: number } };
      try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
      const info = data?.event === 'infoDelivery' ? data.info : undefined;
      if (!info || typeof info.currentTime !== 'number') return;
      latest = { t: info.currentTime, d: typeof info.duration === 'number' ? info.duration : latest?.d ?? 0 };
      if (Date.now() - last > 5000) {
        last = Date.now();
        saveProgress(video.id, latest.t, latest.d);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (latest) saveProgress(video.id, latest.t, latest.d);
    };
  }, [isYouTube, video.id]);

  function listen() {
    if (!isYouTube) return;
    frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'tesla-iptv', channel: 'widget' }), 'https://www.youtube-nocookie.com');
  }

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={decodeEntities(video.title)} dir={locale === 'en' ? 'ltr' : 'rtl'}
      className="fixed inset-0 z-50 flex flex-col bg-black text-zinc-100">
      <div className="flex shrink-0 items-center gap-3 border-b border-zinc-800 bg-zinc-950 px-3 py-2">
        <button ref={closeRef} onClick={onClose} aria-label={t.close}
          className="flex size-16 shrink-0 items-center justify-center rounded-xl hover:bg-zinc-800 active:bg-zinc-800">
          <ArrowLeft className="size-8 rtl:rotate-180" />
        </button>
        <p dir="auto" className="min-w-0 flex-1 truncate text-xl font-medium">{decodeEntities(video.title)}</p>
        <a href={watchPageUrl(video)} target="_blank" rel="noopener noreferrer"
          className="flex h-14 shrink-0 items-center gap-2 rounded-xl bg-zinc-800 px-4 text-lg hover:bg-zinc-700">
          <ExternalLink aria-hidden="true" className="size-5" />
          <span>{t.openOn}{service?.name}</span>
          <span className="sr-only">({t.opensNewTab})</span>
        </a>
      </div>
      <iframe
        ref={frameRef}
        onLoad={listen}
        key={src}
        src={src}
        title={`${service?.name}: ${decodeEntities(video.title)}`}
        className="min-h-0 w-full flex-1 border-0 bg-black"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        // YouTube embeds need the referrer to identify the embedding site.
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}
