import { useState } from 'react';
import { browserVersions, stateName, type Player, type YouTubeHost } from '@/lib/youtubePlayer';
import { youtubePlayerStrings } from '@/lib/youtubePlayerStrings';
import { useLocale } from '@/lib/locale';

// One photo of this panel should say why YouTube does not play in the car. It shows only facts
// about the browser and the player: never the page address (it can hold the access key), an
// account, or what was watched. Labels stay in English so any photo can be read by support.

const FORMATS: [string, string][] = [
  ['H.264', 'video/mp4; codecs="avc1.640028"'], ['VP9', 'video/webm; codecs="vp9"'], ['AV1', 'video/mp4; codecs="av01.0.08M.08"'],
  ['AAC', 'audio/mp4; codecs="mp4a.40.2"'], ['Opus', 'audio/webm; codecs="opus"'],
];

function browserFacts() {
  const versions = browserVersions(navigator.userAgent);
  const connection = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
  let storage = 'blocked';
  try { localStorage.getItem('tesla-iptv:yt-host'); storage = 'ok'; } catch { /* blocked */ }
  const media = typeof MediaSource === 'undefined' ? null : MediaSource;
  return {
    chrome: versions.chrome ?? 'unknown', tesla: versions.tesla ?? 'not a Tesla browser',
    formats: media ? FORMATS.map(([name, type]) => `${name} ${media.isTypeSupported(type) ? 'yes' : 'NO'}`).join(' · ') : 'NO video streaming support (MSE)',
    storage: `${storage} · cookies ${navigator.cookieEnabled ? 'ok' : 'blocked'}`,
    network: `${navigator.onLine ? 'online' : 'OFFLINE'}${connection?.effectiveType ? ` · ${connection.effectiveType}` : ''}`,
    userAgent: navigator.userAgent,
  };
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export default function YouTubeCheck({ player, host, earlier }: { player: Player; host: YouTubeHost; earlier: string[] }) {
  const { locale } = useLocale();
  const t = youtubePlayerStrings[locale];
  const [facts] = useState(browserFacts);
  const rows: [string, string][] = [
    ['Player', `${stateName(player.state)} · at ${Math.floor(player.time)}s${player.muted ? ' · muted' : ''}`],
    ['Last error', player.errorCode === null ? 'none' : `${player.errorCode}${player.reason ? ` (${player.reason})` : ''}`],
    ['Own start', player.blocked ? 'REFUSED by browser' : 'not refused'],
    ['Address', host.replace('https://', '')],
    ['Browser', `Chrome ${facts.chrome}`],
    ['Car', facts.tesla],
    ['Screen', `${window.innerWidth}×${window.innerHeight} · ×${window.devicePixelRatio} · touch ${navigator.maxTouchPoints}`],
    ['Formats', facts.formats],
    ['Storage', facts.storage],
    ['Network', facts.network],
    ['App', `build ${import.meta.env.VITE_BUILD}`],
  ];
  return (
    <aside aria-label={t.checkTitle} className="w-[26rem] shrink-0 overflow-y-auto border-s border-zinc-800 bg-zinc-950 px-4 py-2">
      <h2 className="text-xl font-bold">{t.checkTitle}</h2>
      <p className="mb-1 text-base leading-snug text-zinc-400">{t.checkPhoto}</p>
      <div dir="ltr" className="text-start text-[15px] leading-snug">
        <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-0.5">
          {rows.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-zinc-400">{name}</dt>
              <dd className="min-w-0 break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-1.5 text-zinc-400">What happened</h3>
        <ol>
          {earlier.map((line, i) => <li key={`e${i}`} className="text-zinc-400">{line}</li>)}
          {player.log.map((entry, i) => <li key={i}><span className="tabular-nums text-zinc-400">{seconds(entry.at)}</span> {entry.text}</li>)}
        </ol>
        <p className="mt-1.5 break-words text-xs text-zinc-400">{facts.userAgent}</p>
      </div>
    </aside>
  );
}
