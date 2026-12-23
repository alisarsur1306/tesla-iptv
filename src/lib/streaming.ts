// Streaming services shown beside the IPTV channels.
//
// Two kinds, decided by what each service officially allows:
// - "embed": the service publishes an embeddable player (YouTube IFrame Player, Twitch embed,
//   Vimeo and Dailymotion players). We load THEIR player in an iframe, unmodified: their ads,
//   controls and branding stay; nothing is downloaded, proxied or re-streamed.
// - "shortcut": DRM / subscription services with no public embed (Netflix, Disney+, …). We only
//   open their own website, where the user signs in with their own account.
// See docs/PLAN-streaming.md for the terms behind each choice.

import { YOUTUBE_HOSTS } from './youtubePlayer.ts';

export type EmbedService = 'youtube' | 'twitch' | 'vimeo' | 'dailymotion';

export interface VideoTarget {
  service: EmbedService;
  /** Video id, or the channel login for a Twitch live channel. */
  id: string;
  /** Twitch: 'channel' (live) or 'video' (VOD). Others: always 'video'. */
  kind: 'video' | 'channel';
  /** Vimeo unlisted videos carry a privacy hash that the player needs. */
  hash?: string;
  /** YouTube: the channel, so a card can open its channel page. */
  channelId?: string;
}

export interface Shortcut {
  id: string;
  name: string;
  url: string;
  /** Tile accent; plain colour, no brand artwork is shipped. */
  color: string;
}

export const EMBED_SERVICES: { id: EmbedService; name: string; color: string; site: string }[] = [
  { id: 'youtube', name: 'YouTube', color: '#dc2626', site: 'https://www.youtube.com' },
  { id: 'twitch', name: 'Twitch', color: '#7c3aed', site: 'https://www.twitch.tv' },
  { id: 'dailymotion', name: 'Dailymotion', color: '#2563eb', site: 'https://www.dailymotion.com' },
  { id: 'vimeo', name: 'Vimeo', color: '#0891b2', site: 'https://vimeo.com' },
];

// Opened in a new tab on the service's own site. Nothing of theirs is framed or fetched.
export const SHORTCUTS: Shortcut[] = [
  { id: 'netflix', name: 'Netflix', url: 'https://www.netflix.com/', color: '#b91c1c' },
  { id: 'disney', name: 'Disney+', url: 'https://www.disneyplus.com/', color: '#1e3a8a' },
  { id: 'prime', name: 'Prime Video', url: 'https://www.primevideo.com/', color: '#0369a1' },
  { id: 'appletv', name: 'Apple TV+', url: 'https://tv.apple.com/', color: '#3f3f46' },
  { id: 'max', name: 'HBO Max', url: 'https://www.hbomax.com/', color: '#4c1d95' },
  { id: 'shahid', name: 'Shahid', url: 'https://shahid.mbc.net/', color: '#15803d' },
  { id: 'paramount', name: 'Paramount+', url: 'https://www.paramountplus.com/', color: '#1d4ed8' },
  { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/', color: '#16a34a' },
  // YouTube plays inside the app, so its own site (which can't be framed) is the last tile, not
  // the first: Ali wants to stay in the page (2026-12-23).
  { id: 'youtube', name: 'youtube.com', url: 'https://www.youtube.com/', color: '#dc2626' },
];

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const TWITCH_LOGIN = /^[A-Za-z0-9_]{3,25}$/;
const DM_ID = /^x[0-9a-z]{4,10}$/i;
const NUMERIC = /^\d{1,12}$/;

/** Turn a pasted link (or a bare YouTube id) into something we can embed, or null. */
export function parseVideoLink(raw: string): VideoTarget | null {
  const input = raw.trim();
  if (!input || input.length > 2048) return null;
  if (YT_ID.test(input)) return { service: 'youtube', id: input, kind: 'video' };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  const parts = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') return yt(parts[0]);
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parts[0] === 'watch') return yt(url.searchParams.get('v'));
    if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) return yt(parts[1]);
    return null;
  }
  if (host === 'twitch.tv' || host === 'player.twitch.tv') {
    if (host === 'player.twitch.tv') {
      const ch = url.searchParams.get('channel');
      if (ch && TWITCH_LOGIN.test(ch)) return { service: 'twitch', id: ch.toLowerCase(), kind: 'channel' };
      const vid = (url.searchParams.get('video') || '').replace(/^v/, '');
      return NUMERIC.test(vid) ? { service: 'twitch', id: vid, kind: 'video' } : null;
    }
    if (parts[0] === 'videos' && NUMERIC.test(parts[1] || '')) return { service: 'twitch', id: parts[1], kind: 'video' };
    if (parts.length >= 1 && TWITCH_LOGIN.test(parts[0]) && !RESERVED_TWITCH.has(parts[0].toLowerCase())) {
      return { service: 'twitch', id: parts[0].toLowerCase(), kind: 'channel' };
    }
    return null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const nums = parts.filter(p => NUMERIC.test(p));
    if (!nums.length) return null;
    const after = parts[parts.indexOf(nums[0]) + 1];
    const hash = url.searchParams.get('h') || (after && /^[0-9a-f]{6,20}$/i.test(after) ? after : undefined);
    return { service: 'vimeo', id: nums[0], kind: 'video', ...(hash && /^[0-9a-f]{6,20}$/i.test(hash) ? { hash } : {}) };
  }
  if (host === 'dai.ly') return dm(parts[0]);
  if (host === 'dailymotion.com' || host === 'geo.dailymotion.com') {
    if (host === 'geo.dailymotion.com') return dm(url.searchParams.get('video'));
    const i = parts.indexOf('video');
    return i >= 0 ? dm(parts[i + 1]?.split('_')[0]) : null;
  }
  return null;
}

const RESERVED_TWITCH = new Set(['directory', 'search', 'settings', 'subscriptions', 'inventory', 'wallet', 'p', 'downloads', 'jobs', 'turbo']);

function yt(id: string | null | undefined): VideoTarget | null {
  return id && YT_ID.test(id) ? { service: 'youtube', id, kind: 'video' } : null;
}
function dm(id: string | null | undefined): VideoTarget | null {
  return id && DM_ID.test(id) ? { service: 'dailymotion', id, kind: 'video' } : null;
}

/**
 * The service's own embed URL. `hostname` is the page's host (Twitch requires it as `parent`),
 * `origin` the page origin (YouTube uses it to scope the player API).
 */
export function embedUrl(target: VideoTarget, page: { hostname: string; origin: string; dailymotionPlayer?: string | null; start?: number; youtubeHost?: string }): string | null {
  const id = encodeURIComponent(target.id);
  switch (target.service) {
    case 'youtube': {
      const host = YOUTUBE_HOSTS.find(h => h === page.youtubeHost) ?? YOUTUBE_HOSTS[0];
      // enablejsapi lets the page follow the player (state, errors, position) and press play in it.
      return `${host}/embed/${id}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(page.origin)}`
        + (page.start && page.start >= 5 ? `&start=${Math.floor(page.start)}` : '');
    }
    case 'twitch': {
      const what = target.kind === 'channel' ? `channel=${id}` : `video=v${id}`;
      return `https://player.twitch.tv/?${what}&parent=${encodeURIComponent(page.hostname)}&autoplay=true`;
    }
    case 'vimeo':
      return `https://player.vimeo.com/video/${id}?autoplay=1${target.hash ? `&h=${encodeURIComponent(target.hash)}` : ''}`;
    case 'dailymotion':
      // Dailymotion's embeds need a Player ID (created free in Dailymotion Studio); the old
      // /embed/video/ID URL now ends in a 403. Without one we can't play it here.
      return page.dailymotionPlayer && DM_PLAYER.test(page.dailymotionPlayer)
        ? `https://geo.dailymotion.com/player/${page.dailymotionPlayer}.html?video=${id}`
        : null;
  }
}

const DM_PLAYER = /^x[0-9a-z]{3,12}$/i;

/** Link to the same video on the service's own site (for "Open on YouTube" etc.). */
export function watchPageUrl(target: VideoTarget): string {
  const id = encodeURIComponent(target.id);
  switch (target.service) {
    case 'youtube': return `https://www.youtube.com/watch?v=${id}`;
    case 'twitch': return target.kind === 'channel' ? `https://www.twitch.tv/${id}` : `https://www.twitch.tv/videos/${id}`;
    case 'vimeo': return `https://vimeo.com/${id}${target.hash ? `/${encodeURIComponent(target.hash)}` : ''}`;
    case 'dailymotion': return `https://www.dailymotion.com/video/${id}`;
  }
}

export interface VideoItem extends VideoTarget {
  title: string;
  channel?: string;
  thumbnail?: string;
}

/** A video that is known to play in YouTube's player on other sites, for the YouTube check. */
export const YOUTUBE_TEST_VIDEO: VideoItem = { service: 'youtube', kind: 'video', id: 'aqz-KE-bpKQ', title: 'Big Buck Bunny (test video)' };

const RECENT_KEY = 'tesla-iptv:recent-videos';

function validItem(value: unknown): value is VideoItem {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.title === 'string' && typeof v.id === 'string' && typeof v.service === 'string'
    && EMBED_SERVICES.some(s => s.id === v.service) && (v.kind === 'video' || v.kind === 'channel');
}

export function readRecentVideos(): VideoItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter(validItem).slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function rememberVideo(previous: VideoItem[], item: VideoItem): VideoItem[] {
  const key = (v: VideoItem) => `${v.service}:${v.kind}:${v.id}`;
  const next = [item, ...previous.filter(v => key(v) !== key(item))].slice(0, 12);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* In-memory list still works. */ }
  return next;
}

/** Two-letter region for YouTube charts, from the browser language (en-IL → IL), else US. */
export function browserRegion(language = typeof navigator === 'undefined' ? '' : navigator.language): string {
  const region = language.split(/[-_]/)[1]?.toUpperCase();
  return region && /^[A-Z]{2}$/.test(region) ? region : 'US';
}

// Where the viewer stopped in each YouTube video, so "Continue watching" resumes there.
const PROGRESS_KEY = 'tesla-iptv:yt-progress';
const PROGRESS_MAX = 50;

type ProgressMap = Record<string, { t: number; d: number; at: number }>;

function readProgressMap(): ProgressMap {
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as ProgressMap : {};
  } catch {
    return {};
  }
}

/** Seconds to resume from, or 0 (unknown, too early, or nearly finished). */
export function resumeAt(id: string): number {
  const p = readProgressMap()[id];
  if (!p || !Number.isFinite(p.t) || p.t < 5) return 0;
  if (Number.isFinite(p.d) && p.d > 0 && p.t > p.d - 15) return 0;
  return Math.floor(p.t);
}

/** Fraction watched (0–1) for the progress bar on a card. */
export function watchedFraction(id: string): number {
  const p = readProgressMap()[id];
  return p && p.d > 0 ? Math.min(1, Math.max(0, p.t / p.d)) : 0;
}

export function saveProgress(id: string, seconds: number, duration: number): void {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id) || !Number.isFinite(seconds) || seconds < 0) return;
  const map = readProgressMap();
  map[id] = { t: Math.floor(seconds), d: Number.isFinite(duration) ? Math.floor(duration) : 0, at: Date.now() };
  const keep = Object.entries(map).sort((a, b) => b[1].at - a[1].at).slice(0, PROGRESS_MAX);
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(Object.fromEntries(keep))); } catch { /* best effort */ }
}
