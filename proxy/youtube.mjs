// YouTube Data API v3 for the in-app YouTube home: rows (trending, categories, kids, shorts),
// search and channel pages. Metadata only: videos are played by YouTube's own IFrame player in
// the browser, never downloaded or re-streamed here (YouTube Developer Policies E.1).
//
// - The API key stays server-side (YOUTUBE_API_KEY); the browser never sees it.
// - Free default quota: 10,000 units/day. Lists (videos/channels/playlistItems) cost 1 unit.
//   search.list is documented as 1 unit with its own 100-calls/day bucket; older docs say 100
//   units. We count it as 100 units AND cap it at 95 calls/day, which is safe under either rule.
// - Everything is cached in memory (rows 1–12 h, searches 24 h) so a car full of people
//   refreshing the home costs a handful of units a day. When the budget is used up the API
//   answers 429 {error:'daily_limit'} and the UI shows a friendly message.
// - Without a key, every endpoint answers 503 {error:'not_configured'}.

import { isKeyValid } from './hlsProxy.mjs';

const API = 'https://www.googleapis.com/youtube/v3';
const HOUR = 60 * 60 * 1000;
const CACHE_MAX = 500;
const DAILY_UNIT_BUDGET = Number(process.env.YOUTUBE_DAILY_UNITS) > 0 ? Number(process.env.YOUTUBE_DAILY_UNITS) : 9000;
const DAILY_SEARCH_CALLS = 95;
const SEARCH_UNITS = 100;

// Rows on the home screen. `category` = YouTube videoCategoryId for chart=mostPopular.
export const HOME_ROWS = [
  { id: 'trending', ttl: 1 * HOUR },
  { id: 'music', category: '10', ttl: 3 * HOUR },
  { id: 'gaming', category: '20', ttl: 3 * HOUR },
  { id: 'sports', category: '17', ttl: 3 * HOUR },
  { id: 'news', category: '25', ttl: 1 * HOUR },
  { id: 'kids', search: true, ttl: 12 * HOUR },
  { id: 'shorts', search: true, ttl: 6 * HOUR },
];

// Kids row: a strict-SafeSearch search in the viewer's language (no "kids chart" exists).
const KIDS_QUERY = { en: 'kids songs cartoons', he: 'שירי ילדים', ar: 'أغاني أطفال' };

const cache = new Map();
let budgetDay = '';
let unitsUsed = 0;
let searchCalls = 0;

class QuotaError extends Error {}

function send(res, status, body, maxAge = 0) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': maxAge ? `private, max-age=${maxAge}` : 'no-store',
  });
  res.end(JSON.stringify(body));
}

function rollDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== budgetDay) {
    budgetDay = today;
    unitsUsed = 0;
    searchCalls = 0;
  }
}

function spend(isSearch) {
  rollDay();
  const units = isSearch ? SEARCH_UNITS : 1;
  if (unitsUsed + units > DAILY_UNIT_BUDGET) return false;
  if (isSearch && searchCalls >= DAILY_SEARCH_CALLS) return false;
  unitsUsed += units;
  if (isSearch) searchCalls += 1;
  return true;
}

function cached(key) {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expires) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

function remember(key, value, ttl) {
  cache.set(key, { expires: Date.now() + ttl, value });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;

function thumb(thumbnails, prefer = ['medium', 'high', 'default']) {
  const t = thumbnails || {};
  for (const size of prefer) if (t[size]?.url) return String(t[size].url);
  return '';
}

function videoItem(id, s = {}, extra = {}) {
  if (typeof id !== 'string' || !VIDEO_ID.test(id)) return null;
  return {
    service: 'youtube',
    kind: 'video',
    id,
    title: String(s.title || '').slice(0, 300),
    channel: String(s.channelTitle || '').slice(0, 120),
    channelId: CHANNEL_ID.test(s.channelId || '') ? s.channelId : undefined,
    thumbnail: thumb(s.thumbnails),
    live: s.liveBroadcastContent === 'live',
    ...extra,
  };
}

function channelItem(id, s = {}) {
  if (typeof id !== 'string' || !CHANNEL_ID.test(id)) return null;
  return {
    id,
    title: String(s.title || s.channelTitle || '').slice(0, 120),
    thumbnail: thumb(s.thumbnails, ['medium', 'high', 'default']),
    description: String(s.description || '').slice(0, 300),
  };
}

/** One Data API call. Throws QuotaError when our budget or Google's quota is used up. */
async function call(fetchImpl, apiKey, path, params, isSearch) {
  if (!spend(isSearch)) throw new QuotaError('budget');
  const query = new URLSearchParams({ ...params, key: apiKey });
  const upstream = await fetchImpl(`${API}/${path}?${query}`, { signal: AbortSignal.timeout(10_000) });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const reason = data?.error?.errors?.[0]?.reason || '';
    // Never echo the upstream body: it can quote the request URL, which holds the key.
    console.warn(`youtube ${path} failed status=${upstream.status} reason=${reason}`);
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') throw new QuotaError(reason);
    const error = new Error('upstream');
    error.status = upstream.status;
    throw error;
  }
  return data;
}

function common(region, lang) {
  const p = { maxResults: '24' };
  if (/^[A-Z]{2}$/.test(region)) p.regionCode = region;
  if (/^[a-z]{2}$/.test(lang)) p.relevanceLanguage = lang;
  return p;
}

/** The request for one home row (exported for tests). */
export function homeRowRequest(row, region, lang) {
  const base = common(region, lang);
  if (row.id === 'kids') {
    return { path: 'search', isSearch: true, params: { ...base, part: 'snippet', type: 'video', videoEmbeddable: 'true',
      safeSearch: 'strict', q: KIDS_QUERY[lang] || KIDS_QUERY.en } };
  }
  if (row.id === 'shorts') {
    return { path: 'search', isSearch: true, params: { ...base, part: 'snippet', type: 'video', videoEmbeddable: 'true',
      safeSearch: 'moderate', videoDuration: 'short', order: 'viewCount', q: '#shorts',
      publishedAfter: new Date(Date.now() - 7 * 24 * HOUR).toISOString().slice(0, 10) + 'T00:00:00Z' } };
  }
  const { relevanceLanguage: _ignored, ...chart } = base;
  return { path: 'videos', isSearch: false, params: { ...chart, part: 'snippet', chart: 'mostPopular',
    ...(row.category ? { videoCategoryId: row.category } : {}) } };
}

async function loadRow(row, region, lang, ctx) {
  const key = `row|${row.id}|${region}|${row.search ? lang : ''}`;
  const hit = cached(key);
  if (hit) return hit;
  const { path, params, isSearch } = homeRowRequest(row, region, lang);
  try {
    const data = await call(ctx.fetchImpl, ctx.apiKey, path, params, isSearch);
    const items = (Array.isArray(data.items) ? data.items : [])
      .map(it => videoItem(typeof it.id === 'string' ? it.id : it.id?.videoId, it.snippet, row.id === 'shorts' ? { short: true } : {}))
      .filter(Boolean);
    remember(key, items, row.ttl);
    return items;
  } catch (error) {
    if (error instanceof QuotaError) throw error;
    // A category chart that doesn't exist in this region (YouTube answers 4xx): remember the
    // empty row for a while so we don't pay for the same failure on every visit.
    if (error.status >= 400 && error.status < 500) remember(key, [], 6 * HOUR);
    return [];
  }
}

async function home(url, ctx) {
  const region = (url.searchParams.get('region') || 'US').toUpperCase();
  const lang = (url.searchParams.get('lang') || 'en').toLowerCase();
  let quota = false;
  const rows = await Promise.all(HOME_ROWS.map(row => loadRow(row, region, lang, ctx).catch(error => {
    if (error instanceof QuotaError) quota = true;
    return [];
  })));
  const sections = HOME_ROWS.map((row, i) => ({ id: row.id, items: rows[i] })).filter(s => s.items.length);
  if (!sections.length && quota) return { status: 429, body: { error: 'daily_limit' } };
  return { status: 200, body: { sections, partial: quota }, maxAge: 300 };
}

async function search(url, ctx) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  if (!q) return { status: 400, body: { error: 'missing_query' } };
  const region = (url.searchParams.get('region') || 'US').toUpperCase();
  const lang = (url.searchParams.get('lang') || '').toLowerCase();
  const key = `search|${region}|${lang}|${q.toLowerCase()}`;
  let value = cached(key);
  if (!value) {
    const data = await call(ctx.fetchImpl, ctx.apiKey, 'search', {
      ...common(region, lang), part: 'snippet', type: 'video,channel', safeSearch: 'moderate', q,
    }, true);
    const items = [];
    const channels = [];
    for (const it of Array.isArray(data.items) ? data.items : []) {
      if (it.id?.kind === 'youtube#channel') {
        const c = channelItem(it.id.channelId, it.snippet);
        if (c) channels.push(c);
      } else {
        const v = videoItem(it.id?.videoId, it.snippet);
        if (v) items.push(v);
      }
    }
    value = { items, channels };
    remember(key, value, 24 * HOUR);
  }
  return { status: 200, body: value, maxAge: 600 };
}

async function channel(url, ctx) {
  const id = url.searchParams.get('id') || '';
  if (!CHANNEL_ID.test(id)) return { status: 400, body: { error: 'bad_channel' } };
  const key = `channel|${id}`;
  let value = cached(key);
  if (!value) {
    const data = await call(ctx.fetchImpl, ctx.apiKey, 'channels', { part: 'snippet,contentDetails', id }, false);
    const raw = Array.isArray(data.items) ? data.items[0] : null;
    const info = raw && channelItem(raw.id, raw.snippet);
    if (!info) return { status: 404, body: { error: 'not_found' } };
    const uploads = raw.contentDetails?.relatedPlaylists?.uploads;
    let items = [];
    if (typeof uploads === 'string' && /^[A-Za-z0-9_-]{10,64}$/.test(uploads)) {
      const list = await call(ctx.fetchImpl, ctx.apiKey, 'playlistItems', { part: 'snippet', playlistId: uploads, maxResults: '24' }, false);
      items = (Array.isArray(list.items) ? list.items : [])
        .map(it => videoItem(it.snippet?.resourceId?.videoId, { ...it.snippet, channelTitle: info.title, channelId: id }))
        .filter(Boolean)
        // Private/deleted uploads come back with placeholder titles and no thumbnail.
        .filter(v => v.thumbnail);
    }
    value = { channel: info, items };
    remember(key, value, 6 * HOUR);
  }
  return { status: 200, body: value, maxAge: 600 };
}

const ROUTES = { '/api/yt/home': home, '/api/yt/search': search, '/api/yt/channel': channel };

/** /api/yt/home, /api/yt/search, /api/yt/channel */
export async function handleYouTube(req, res, { fetchImpl = globalThis.fetch } = {}) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (!isKeyValid(url.searchParams.get('key') || '')) {
    send(res, 403, { error: 'Invalid or missing access key', status: 403 });
    return;
  }
  const route = ROUTES[url.pathname];
  if (!route) {
    send(res, 404, { error: 'not_found' });
    return;
  }
  const apiKey = process.env.YOUTUBE_API_KEY || '';
  if (!apiKey) {
    send(res, 503, { error: 'not_configured' });
    return;
  }
  try {
    const { status, body, maxAge = 0 } = await route(url, { fetchImpl, apiKey });
    send(res, status, body, status === 200 ? maxAge : 0);
  } catch (error) {
    if (error instanceof QuotaError) {
      send(res, 429, { error: 'daily_limit' });
      return;
    }
    console.warn(`youtube ${url.pathname} error: ${error?.name || 'Error'}`);
    send(res, 502, { error: 'upstream' });
  }
}

/** /api/services: which in-app features this deployment has. Flags and public ids only. */
export function handleServicesConfig(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (!isKeyValid(url.searchParams.get('key') || '')) {
    send(res, 403, { error: 'Invalid or missing access key', status: 403 });
    return;
  }
  const player = process.env.DAILYMOTION_PLAYER_ID || '';
  send(res, 200, {
    youtubeApi: Boolean(process.env.YOUTUBE_API_KEY),
    dailymotionPlayer: /^x[0-9a-z]{3,12}$/i.test(player) ? player : null,
  }, 300);
}

/** Tests only. */
export function _resetYouTubeState() {
  cache.clear();
  budgetDay = '';
  unitsUsed = 0;
  searchCalls = 0;
}
