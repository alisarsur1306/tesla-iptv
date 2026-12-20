// YouTube Data API v3 lookups for the Services screen: search and "popular" lists only.
//
// - The API key stays server-side (YOUTUBE_API_KEY); the browser never sees it.
// - Only metadata (id, title, channel, thumbnail URL) is returned. Videos are played by
//   YouTube's own embedded player in the browser; nothing is downloaded or re-streamed here.
// - Free default quota: 10,000 units/day; videos.list costs 1 unit; search.list costs 1 unit but has
//   its own bucket of 100 calls/day. Results are cached in memory so repeat searches cost nothing,
//   and daily caps (95 searches, 9,000 units) keep us inside the free quota.
// - Without a key the endpoints answer 503 {error:'not_configured'} and the UI falls back to
//   pasting a link and the keyless Dailymotion search.

import { isKeyValid } from './hlsProxy.mjs';

const API = 'https://www.googleapis.com/youtube/v3';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 300;
// Stay well under the 10,000-unit free default: at most this many units per UTC day.
const DAILY_UNIT_BUDGET = Number(process.env.YOUTUBE_DAILY_UNITS) > 0 ? Number(process.env.YOUTUBE_DAILY_UNITS) : 9000;
// search.list has its own default bucket of 100 calls/day (1 unit each from the main pool).
const DAILY_SEARCH_CALLS = 95;

const cache = new Map();
let budgetDay = '';
let unitsUsed = 0;
let searchCalls = 0;

function send(res, status, body, maxAge = 0) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': maxAge ? `private, max-age=${maxAge}` : 'no-store',
  });
  res.end(JSON.stringify(body));
}

function spend(kind, units) {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== budgetDay) {
    budgetDay = today;
    unitsUsed = 0;
    searchCalls = 0;
  }
  if (unitsUsed + units > DAILY_UNIT_BUDGET) return false;
  if (kind === 'search' && searchCalls >= DAILY_SEARCH_CALLS) return false;
  unitsUsed += units;
  if (kind === 'search') searchCalls += 1;
  return true;
}

function remember(key, value) {
  cache.set(key, { at: Date.now(), value });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

function cached(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function pickThumb(thumbnails) {
  const t = thumbnails || {};
  return (t.medium || t.high || t.default || {}).url || '';
}

function toItems(items) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const id = typeof item.id === 'string' ? item.id : item.id?.videoId;
    const s = item.snippet || {};
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    return {
      service: 'youtube',
      kind: 'video',
      id,
      title: String(s.title || '').slice(0, 300),
      channel: String(s.channelTitle || '').slice(0, 120),
      thumbnail: pickThumb(s.thumbnails),
      live: s.liveBroadcastContent === 'live',
    };
  }).filter(Boolean);
}

/** Exported for tests: the request we would send for a given lookup. */
export function buildYouTubeRequest(kind, { q = '', region = 'US', lang = '' } = {}, apiKey = '') {
  const params = new URLSearchParams({ part: 'snippet', maxResults: '24', key: apiKey });
  if (/^[A-Z]{2}$/.test(region)) params.set('regionCode', region);
  if (kind === 'search') {
    params.set('type', 'video');
    params.set('q', q);
    // Only videos the owner allows to be embedded; the in-app player can't play the rest.
    params.set('videoEmbeddable', 'true');
    params.set('safeSearch', 'moderate');
    if (/^[a-z]{2}$/.test(lang)) params.set('relevanceLanguage', lang);
    return { url: `${API}/search?${params}`, units: 1 };
  }
  params.set('chart', 'mostPopular');
  return { url: `${API}/videos?${params}`, units: 1 };
}

/** /api/yt/search?q=…&region=XX&lang=xx  and  /api/yt/popular?region=XX */
export async function handleYouTube(req, res, { fetchImpl = globalThis.fetch } = {}) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (!isKeyValid(url.searchParams.get('key') || '')) {
    send(res, 403, { error: 'Invalid or missing access key', status: 403 });
    return;
  }
  const apiKey = process.env.YOUTUBE_API_KEY || '';
  if (!apiKey) {
    send(res, 503, { error: 'not_configured' });
    return;
  }
  const kind = url.pathname.endsWith('/search') ? 'search' : url.pathname.endsWith('/popular') ? 'popular' : '';
  if (!kind) {
    send(res, 404, { error: 'not_found' });
    return;
  }
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  if (kind === 'search' && !q) {
    send(res, 400, { error: 'missing_query' });
    return;
  }
  const region = (url.searchParams.get('region') || 'US').toUpperCase();
  const lang = (url.searchParams.get('lang') || '').toLowerCase();
  const cacheKey = `${kind}|${region}|${lang}|${q.toLowerCase()}`;
  const hit = cached(cacheKey);
  if (hit) {
    send(res, 200, { items: hit }, 600);
    return;
  }
  const { url: target, units } = buildYouTubeRequest(kind, { q, region, lang }, apiKey);
  if (!spend(kind, units)) {
    send(res, 429, { error: 'daily_limit' });
    return;
  }
  try {
    const upstream = await fetchImpl(target, { signal: AbortSignal.timeout(10_000) });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const reason = data?.error?.errors?.[0]?.reason || '';
      // Never echo the upstream body: it can quote the request URL, which holds the key.
      console.warn(`youtube ${kind} failed status=${upstream.status} reason=${reason}`);
      send(res, reason === 'quotaExceeded' ? 429 : 502, { error: reason === 'quotaExceeded' ? 'daily_limit' : 'upstream' });
      return;
    }
    const items = toItems(data.items);
    remember(cacheKey, items);
    send(res, 200, { items }, 600);
  } catch (error) {
    console.warn(`youtube ${kind} error: ${error?.name || 'Error'}`);
    send(res, 502, { error: 'upstream' });
  }
}

/** Tests only. */
export function _resetYouTubeState() {
  cache.clear();
  budgetDay = '';
  unitsUsed = 0;
  searchCalls = 0;
}

/** /api/services: what this deployment can play inside the app. No secrets, only flags/ids. */
export function handleServicesConfig(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (!isKeyValid(url.searchParams.get('key') || '')) {
    send(res, 403, { error: 'Invalid or missing access key', status: 403 });
    return;
  }
  const player = process.env.DAILYMOTION_PLAYER_ID || '';
  send(res, 200, {
    youtubeSearch: Boolean(process.env.YOUTUBE_API_KEY),
    dailymotionPlayer: /^x[0-9a-z]{3,12}$/i.test(player) ? player : null,
  }, 300);
}
