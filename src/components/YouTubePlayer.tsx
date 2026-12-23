import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ExternalLink, Play, RotateCcw, Stethoscope, Volume2, VolumeX } from 'lucide-react';
import YouTubeCheck from '@/components/YouTubeCheck';
import { useLocale } from '@/lib/locale';
import { embedUrl, resumeAt, saveProgress, watchPageUrl, type VideoItem } from '@/lib/streaming';
import { decodeEntities } from '@/lib/text';
import {
  LISTENING_MESSAGE, SUBSCRIPTIONS, commandMessage, newPlayer, onMutedStart, onPlayTapped, onPlayerMessage, otherHost,
  parsePlayerMessage, preferredHost, rememberWorkingHost, screenFor, stateName, type Player, type YouTubeHost,
} from '@/lib/youtubePlayer';
import { youtubePlayerStrings } from '@/lib/youtubePlayerStrings';

// YouTube's own embedded player, unmodified, inside our page. Our buttons and messages sit in
// rows around it, never on top of it, and its own links are left working (YouTube's policies).

interface Try { number: number; host: YouTubeHost; earlier: string[] }

export default function YouTubePlayer({ video, check = false, onClose }: { video: VideoItem; check?: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState<Try>(() => ({ number: 1, host: preferredHost(), earlier: [] }));
  const [checkOpen, setCheckOpen] = useState(check);

  function again(host: YouTubeHost, player: Player) {
    const result = player.errorCode === null ? stateName(player.state) : `error ${player.errorCode}`;
    setCurrent(c => ({ number: c.number + 1, host, earlier: [...c.earlier, `try ${c.number}, ${c.host.replace('https://www.', '')}: ${result}`].slice(-3) }));
  }

  return (
    <PlayerTry key={current.number} video={video} host={current.host} earlier={current.earlier} remember={!check}
      checkOpen={checkOpen} onToggleCheck={() => setCheckOpen(open => !open)} onClose={onClose}
      onRetry={player => again(otherHost(current.host), player)} onReplay={player => again(current.host, player)} />
  );
}

function PlayerTry({ video, host, earlier, remember, checkOpen, onToggleCheck, onClose, onRetry, onReplay }: {
  video: VideoItem;
  host: YouTubeHost;
  earlier: string[];
  /** Keep the position for "Continue watching". */
  remember: boolean;
  checkOpen: boolean;
  onToggleCheck: () => void;
  onClose: () => void;
  onRetry: (player: Player) => void;
  onReplay: (player: Player) => void;
}) {
  const { locale } = useLocale();
  const t = youtubePlayerStrings[locale];
  const title = decodeEntities(video.title);
  const closeRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [player, setPlayer] = useState(() => newPlayer(Date.now()));
  const [now, setNow] = useState(() => Date.now());
  // Fixed for this try, so saving progress doesn't reload the iframe.
  const [src] = useState(() => embedUrl(video, {
    hostname: window.location.hostname, origin: window.location.origin, start: remember ? resumeAt(video.id) : 0, youtubeHost: host,
  }) ?? 'about:blank');

  function send(message: string) {
    frameRef.current?.contentWindow?.postMessage(message, host);
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let answered = false;
    let saved = 0;
    let latest: { t: number; d: number } | null = null;
    const post = (message: string) => frameRef.current?.contentWindow?.postMessage(message, host);
    const save = () => { if (remember && latest) saveProgress(video.id, latest.t, latest.d); };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== host || event.source !== frameRef.current?.contentWindow) return;
      const message = parsePlayerMessage(event.data);
      if (!message) return;
      const at = Date.now();
      if (!answered) {
        answered = true;
        for (const name of SUBSCRIPTIONS) post(commandMessage('addEventListener', [name]));
      }
      setPlayer(p => onPlayerMessage(p, message, at));
      const info = message.event === 'infoDelivery' ? message.info as { currentTime?: number; duration?: number } | null : null;
      if (typeof info?.currentTime !== 'number') return;
      latest = { t: info.currentTime, d: typeof info.duration === 'number' ? info.duration : latest?.d ?? 0 };
      if (at - saved > 5000) {
        saved = at;
        save();
      }
    };
    window.addEventListener('message', onMessage);
    // Keep saying hello until the player answers (YouTube's own API script does the same): a slow
    // car browser can fire the iframe's load event before the player is listening.
    const hello = setInterval(() => {
      if (answered) clearInterval(hello);
      else post(LISTENING_MESSAGE);
    }, 500);
    return () => {
      window.removeEventListener('message', onMessage);
      clearInterval(hello);
      save();
    };
  }, [host, remember, video.id]);

  useEffect(() => {
    if (player.state === 1) rememberWorkingHost(host);
  }, [player.state, host]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function tapToPlay() {
    send(commandMessage('playVideo'));
    setPlayer(p => onPlayTapped(p, Date.now()));
    setNow(Date.now());
  }

  function startMuted() {
    send(commandMessage('mute'));
    send(commandMessage('playVideo'));
    setPlayer(p => onMutedStart(p, Date.now()));
    setNow(Date.now());
  }

  const screen = screenFor(player, now);
  const retry = <BigButton icon={<RotateCcw aria-hidden="true" className="size-8" />} onClick={() => onRetry(player)}>{t.retry}</BigButton>;
  // Last resort only, after YouTube's player failed: small, and it says that it leaves the app.
  const openOnYouTube = (
    <p className="flex flex-wrap items-center gap-x-3 text-base text-zinc-400">
      <a href={watchPageUrl(video)} target="_blank" rel="noopener noreferrer"
        className="flex h-12 items-center gap-2 rounded-lg border border-zinc-700 px-3 text-zinc-200 hover:bg-zinc-800 active:bg-zinc-800">
        <ExternalLink aria-hidden="true" className="size-4" /> {t.openOnYouTube} <span className="sr-only">({t.opensNewTab})</span>
      </a>
      {t.leaves}
    </p>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={title} dir={locale === 'en' ? 'ltr' : 'rtl'}
      className="fixed inset-0 z-50 flex flex-col bg-black text-zinc-100">
      <div className="flex shrink-0 items-center gap-3 border-b border-zinc-800 bg-zinc-950 px-3 py-2">
        <button ref={closeRef} onClick={onClose} aria-label={t.close}
          className="flex size-16 shrink-0 items-center justify-center rounded-xl hover:bg-zinc-800 active:bg-zinc-800">
          <ArrowLeft className="size-8 rtl:rotate-180" />
        </button>
        <p dir="auto" className="min-w-0 flex-1 truncate text-xl font-medium">{title}</p>
        <button onClick={onToggleCheck} aria-pressed={checkOpen}
          className={`flex h-14 shrink-0 items-center gap-2 rounded-xl px-4 text-lg ${checkOpen ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-800 hover:bg-zinc-700'}`}>
          <Stethoscope aria-hidden="true" className="size-5" /> {t.check}
        </button>
      </div>

      {screen.kind === 'tapToPlay' && (
        <Notice text={t.tapHint}>
          <BigButton icon={<Play aria-hidden="true" className="size-10 fill-current" />} onClick={tapToPlay}>{t.tapToPlay}</BigButton>
        </Notice>
      )}
      {screen.kind === 'startMuted' && (
        <Notice text={t.startMutedHint}>
          <BigButton icon={<VolumeX aria-hidden="true" className="size-9" />} onClick={startMuted}>{t.startMuted}</BigButton>
        </Notice>
      )}
      {screen.kind === 'soundOff' && (
        <Notice text={t.soundOffHint}>
          <BigButton icon={<Volume2 aria-hidden="true" className="size-9" />} onClick={() => send(commandMessage('unMute'))}>{t.soundOn}</BigButton>
        </Notice>
      )}
      {screen.kind === 'stuck' && <Notice alert text={t.stuck}>{retry}</Notice>}
      {screen.kind === 'noAnswer' && <Notice alert text={t.noAnswer} footer={openOnYouTube}>{retry}</Notice>}
      {screen.kind === 'error' && (
        <Notice alert text={`${t.errors[screen.error]} (${t.error} ${player.errorCode})`} footer={openOnYouTube}>{retry}</Notice>
      )}

      <div className="flex min-h-0 flex-1">
        {screen.kind === 'ended' ? (
          // The player closes when the video is over, so a stray tap doesn't land on a suggestion that leaves the page.
          <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-6 p-6">
            <p role="status" className="text-2xl">{t.ended}</p>
            <div className="flex flex-wrap justify-center gap-4">
              <BigButton icon={<ArrowLeft aria-hidden="true" className="size-8 rtl:rotate-180" />} onClick={onClose}>{t.close}</BigButton>
              <BigButton quiet icon={<RotateCcw aria-hidden="true" className="size-8" />} onClick={() => onReplay(player)}>{t.playAgain}</BigButton>
            </div>
          </div>
        ) : (
          <iframe ref={frameRef} src={src} title={`YouTube: ${title}`} onLoad={() => send(LISTENING_MESSAGE)}
            className="min-h-0 min-w-0 flex-1 border-0 bg-black"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
            // YouTube needs the referrer to identify the embedding site (error 153 without it).
            referrerPolicy="strict-origin-when-cross-origin" />
        )}
        {checkOpen && <YouTubeCheck player={player} host={host} earlier={earlier} />}
      </div>
    </div>
  );
}

function Notice({ text, alert = false, footer, children }: { text: string; alert?: boolean; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 border-b border-zinc-800 bg-zinc-900 px-4 py-3">
      {children}
      <div className="flex min-w-0 flex-1 basis-80 flex-col gap-2">
        <p role={alert ? 'alert' : 'status'} className="text-pretty text-xl">{text}</p>
        {footer}
      </div>
    </div>
  );
}

function BigButton({ icon, quiet = false, onClick, children }: { icon: ReactNode; quiet?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick}
      className={`flex h-24 min-w-64 items-center justify-center gap-4 rounded-2xl px-8 text-3xl font-bold text-white ${quiet ? 'bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-700' : 'bg-red-600 hover:bg-red-500 active:bg-red-500'}`}>
      {icon} {children}
    </button>
  );
}
