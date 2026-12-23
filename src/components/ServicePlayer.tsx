import { useEffect, useRef } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import YouTubePlayer from '@/components/YouTubePlayer';
import { EMBED_SERVICES, embedUrl, watchPageUrl, type VideoItem } from '@/lib/streaming';
import { servicesStrings } from '@/lib/servicesStrings';
import { useLocale } from '@/lib/locale';
import { decodeEntities } from '@/lib/text';

interface Props { video: VideoItem; dailymotionPlayer?: string | null; check?: boolean; onClose: () => void }

export default function ServicePlayer({ check, ...props }: Props) {
  return props.video.service === 'youtube'
    ? <YouTubePlayer video={props.video} check={check} onClose={props.onClose} />
    : <EmbedPlayer {...props} />;
}

// The service's own embedded player, full screen. Nothing is drawn over the player itself; our
// controls sit in a bar above it. Ads, captions, quality and fullscreen are the service's own.
function EmbedPlayer({ video, dailymotionPlayer = null, onClose }: Omit<Props, 'check'>) {
  const { locale } = useLocale();
  const t = servicesStrings[locale];
  const closeRef = useRef<HTMLButtonElement>(null);
  const service = EMBED_SERVICES.find(s => s.id === video.service);
  const src = embedUrl(video, { hostname: window.location.hostname, origin: window.location.origin, dailymotionPlayer }) ?? 'about:blank';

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
        key={src}
        src={src}
        title={`${service?.name}: ${decodeEntities(video.title)}`}
        className="min-h-0 w-full flex-1 border-0 bg-black"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}
