// What YouTube's official embedded player is doing, worked out from the messages it posts to the
// page (the IFrame Player API's own wire format). Pure logic: ServicePlayer renders the result.
// https://developers.google.com/youtube/iframe_api_reference

/** YouTube's two official player addresses. The first is its privacy-enhanced mode. */
export const YOUTUBE_HOSTS = ['https://www.youtube-nocookie.com', 'https://www.youtube.com'] as const;
export type YouTubeHost = typeof YOUTUBE_HOSTS[number];

const HOST_KEY = 'tesla-iptv:yt-host';

/** The address that last played in this browser, else the first. */
export function preferredHost(): YouTubeHost {
  let saved: string | null = null;
  try { saved = localStorage.getItem(HOST_KEY); } catch { /* use the first */ }
  return YOUTUBE_HOSTS.find(h => h === saved) ?? YOUTUBE_HOSTS[0];
}

/** A retry uses the other address: a block or sign-in demand on one may not apply to the other. */
export function otherHost(host: YouTubeHost): YouTubeHost {
  return host === YOUTUBE_HOSTS[0] ? YOUTUBE_HOSTS[1] : YOUTUBE_HOSTS[0];
}

export function rememberWorkingHost(host: YouTubeHost): void {
  try { localStorage.setItem(HOST_KEY, host); } catch { /* best effort */ }
}

export interface PlayerMessage { event: string; info?: unknown }

export function parsePlayerMessage(data: unknown): PlayerMessage | null {
  let value = data;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return value && typeof value === 'object' && typeof (value as PlayerMessage).event === 'string' ? value as PlayerMessage : null;
}

// The player only reports these after the page subscribes to them.
export const SUBSCRIPTIONS = ['onReady', 'onStateChange', 'onError', 'onAutoplayBlocked'];
const CHANNEL = { id: 'tesla-iptv', channel: 'widget' };
export const LISTENING_MESSAGE = JSON.stringify({ event: 'listening', ...CHANNEL });
export function commandMessage(func: string, args: unknown[] = []): string {
  return JSON.stringify({ event: 'command', func, args, ...CHANNEL });
}

export interface Player {
  openedAt: number;
  answered: boolean;
  /** YouTube's player state: -1 not started, 0 ended, 1 playing, 2 paused, 3 loading, 5 cued. */
  state: number | null;
  stateAt: number;
  /** Playback position, and when it last changed. */
  time: number;
  movedAt: number;
  muted: boolean;
  /** The browser refused to start with sound at least once. */
  blocked: boolean;
  blockedAt: number;
  tappedAt: number | null;
  mutedStartAt: number | null;
  errorCode: number | null;
  /** YouTube's own short reason (undocumented, for the check panel only). */
  reason: string | null;
  log: { at: number; text: string }[];
}

export function newPlayer(now: number): Player {
  return {
    openedAt: now, answered: false, state: null, stateAt: now, time: 0, movedAt: now, muted: false,
    blocked: false, blockedAt: 0, tappedAt: null, mutedStartAt: null, errorCode: null, reason: null, log: [],
  };
}

const LOG_MAX = 8;
function log(p: Player, at: number, text: string): Player {
  return { ...p, log: [...p.log, { at: at - p.openedAt, text }].slice(-LOG_MAX) };
}

function withState(p: Player, state: number, now: number): Player {
  return state === p.state ? p : log({ ...p, state, stateAt: now, movedAt: now }, now, stateName(state));
}

export function onPlayerMessage(before: Player, message: PlayerMessage, now: number): Player {
  let p = before.answered ? before : log({ ...before, answered: true }, now, 'player answered');
  const { event, info } = message;
  if (event === 'onError' && typeof info === 'number') return log({ ...p, errorCode: info }, now, `error ${info}`);
  if (event === 'onAutoplayBlocked') {
    return log({ ...withState(p, -1, now), blocked: true, blockedAt: now }, now, 'browser refused to start by itself');
  }
  if (event === 'onStateChange' && typeof info === 'number') return withState(p, info, now);
  if ((event === 'infoDelivery' || event === 'initialDelivery') && info && typeof info === 'object') {
    const { playerState, currentTime, muted, videoData } = info as Record<string, unknown>;
    if (typeof playerState === 'number') p = withState(p, playerState, now);
    if (typeof currentTime === 'number' && currentTime !== p.time) p = { ...p, time: currentTime, movedAt: now };
    if (typeof muted === 'boolean') p = { ...p, muted };
    const reason = (videoData as { errorCode?: unknown } | null | undefined)?.errorCode;
    if (typeof reason === 'string') p = { ...p, reason: reason.slice(0, 60) };
  }
  return p;
}

export function onPlayTapped(p: Player, now: number): Player {
  return log({ ...p, tappedAt: now }, now, 'tap to play');
}

export function onMutedStart(p: Player, now: number): Player {
  return log({ ...p, mutedStartAt: now }, now, 'start without sound');
}

export type ErrorKind = 'badLink' | 'html5' | 'removed' | 'notAllowed' | 'identity' | 'unknown';

export function errorKind(code: number): ErrorKind {
  switch (code) {
    case 2: return 'badLink';
    case 5: return 'html5';
    case 100: return 'removed';
    case 101: case 150: return 'notAllowed';
    case 153: return 'identity';
    default: return 'unknown';
  }
}

export type Screen =
  | { kind: 'none' | 'tapToPlay' | 'startMuted' | 'soundOff' | 'stuck' | 'noAnswer' | 'ended' }
  | { kind: 'error'; error: ErrorKind };

const NO_ANSWER_MS = 15_000;
const NOT_STARTED_MS = 8_000;
const TAP_MS = 3_000;
const MUTED_START_MS = 4_000;
const STUCK_MS = 20_000;

/** What our page should show beside the player right now. */
export function screenFor(p: Player, now: number): Screen {
  if (p.errorCode !== null) return { kind: 'error', error: errorKind(p.errorCode) };
  if (!p.answered) return { kind: now - p.openedAt >= NO_ANSWER_MS ? 'noAnswer' : 'none' };
  if (p.state === 0) return { kind: 'ended' };
  if (p.state === 2) return { kind: 'none' };
  if (p.state === 1 || p.state === 3) {
    if (now - p.movedAt >= STUCK_MS) return { kind: 'stuck' };
    return { kind: p.state === 1 && p.mutedStartAt !== null && p.muted ? 'soundOff' : 'none' };
  }
  // Not started (or cued).
  if (p.mutedStartAt !== null) return { kind: now - p.mutedStartAt >= MUTED_START_MS ? 'stuck' : 'none' };
  if (p.tappedAt !== null) return { kind: p.blockedAt > p.tappedAt || now - p.tappedAt >= TAP_MS ? 'startMuted' : 'none' };
  return { kind: p.blocked || now - p.stateAt >= NOT_STARTED_MS ? 'tapToPlay' : 'none' };
}

// English on purpose: these appear in the check panel, which is read from a photo.
export function stateName(state: number | null): string {
  switch (state) {
    case null: return 'no answer yet';
    case -1: return 'not started';
    case 0: return 'ended';
    case 1: return 'playing';
    case 2: return 'paused';
    case 3: return 'loading';
    case 5: return 'ready, waiting';
    default: return `state ${state}`;
  }
}

/** Chrome and car software versions from the user agent, for the check panel. */
export function browserVersions(userAgent: string): { chrome: string | null; tesla: string | null } {
  return {
    chrome: /\bChrom(?:e|ium)\/([\d.]+)/.exec(userAgent)?.[1] ?? null,
    tesla: /\bTesla\/(?:[a-z]+-)?([\d.]+)/i.exec(userAgent)?.[1] ?? null,
  };
}
