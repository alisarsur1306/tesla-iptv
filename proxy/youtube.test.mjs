import test from 'node:test';
import assert from 'node:assert/strict';
import { useIsolatedCacheDir } from './testCacheDir.mjs';

useIsolatedCacheDir();
const { handleYouTube, handleServicesConfig, homeRowRequest, HOME_ROWS, _resetYouTubeState } = await import('./youtube.mjs');
const API_KEY = 'private-youtube-key-123';
const VID = (n) => `vid${String(n).padStart(8, '0')}`;
const CH = 'UC' + 'a'.repeat(22);

function invoke(url, fetchImpl, handler = handleYouTube) {
  return new Promise((resolve, reject) => {
    const res = { writeHead(code) { this.code = code; }, end(body) { const text = String(body || ''); resolve({ status: this.code, body: text, json: JSON.parse(text || '{}') }); } };
    Promise.resolve(handler({ url, headers: {} }, res, { fetchImpl })).catch(reject);
  });
}

function withEnv(env, fn) {
  return async () => {
    const before = { ...process.env };
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    _resetYouTubeState();
    try { await fn(); } finally {
      for (const key of Object.keys(env)) if (!(key in before)) delete process.env[key]; else process.env[key] = before[key];
    }
  };
}

const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const snippet = (title) => ({ title, channelTitle: 'Chan', channelId: CH, liveBroadcastContent: 'none', thumbnails: { medium: { url: 'https://i.ytimg.com/x.jpg' } } });

// A fake Data API: answers by path and records every call.
function fakeApi() {
  const calls = [];
  const fetchImpl = async (raw) => {
    const url = new URL(raw);
    calls.push(url);
    const path = url.pathname.split('/').pop();
    if (path === 'videos') {
      if (url.searchParams.get('videoCategoryId') === '25') return { ok: false, status: 404, json: async () => ({ error: { errors: [{ reason: 'chartNotFound' }] } }) };
      return ok({ items: [{ id: VID(1), snippet: snippet('Trend &amp; co') }, { id: 'bad', snippet: snippet('x') }] });
    }
    if (path === 'search') {
      return ok({ items: [
        { id: { kind: 'youtube#video', videoId: VID(2) }, snippet: snippet('Found') },
        { id: { kind: 'youtube#channel', channelId: CH }, snippet: { title: 'A channel', thumbnails: { default: { url: 'https://yt3.ggpht.com/c.jpg' } } } },
      ] });
    }
    if (path === 'channels') return ok({ items: [{ id: CH, snippet: { title: 'A channel', thumbnails: { medium: { url: 'https://yt3/c.jpg' } } }, contentDetails: { relatedPlaylists: { uploads: 'UU' + 'a'.repeat(22) } } }] });
    if (path === 'playlistItems') return ok({ items: [{ snippet: { title: 'Upload', resourceId: { videoId: VID(3) }, thumbnails: { medium: { url: 'https://i.ytimg.com/u.jpg' } } } }, { snippet: { title: 'Private video', resourceId: { videoId: VID(4) } } }] });
    throw new Error('unexpected ' + path);
  };
  return { calls, fetchImpl };
}

test('without a key every endpoint says not_configured and never calls Google', withEnv({ YOUTUBE_API_KEY: undefined, ACCESS_KEY: undefined }, async () => {
  for (const path of ['/api/yt/home', '/api/yt/search?q=x', `/api/yt/channel?id=${CH}`]) {
    const r = await invoke(path, () => assert.fail('no call'));
    assert.equal(r.status, 503, path);
    assert.equal(r.json.error, 'not_configured');
  }
}));

test('the access key gates the endpoints like the rest of the API', withEnv({ ACCESS_KEY: 'k1', YOUTUBE_API_KEY: API_KEY }, async () => {
  assert.equal((await invoke('/api/yt/home', () => assert.fail('no call'))).status, 403);
  assert.equal((await invoke('/api/services', null, handleServicesConfig)).status, 403);
}));

test('home builds every row, drops bad ids and missing charts, and is cached', withEnv({ YOUTUBE_API_KEY: API_KEY, ACCESS_KEY: undefined }, async () => {
  const api = fakeApi();
  const first = await invoke('/api/yt/home?region=IL&lang=he', api.fetchImpl);
  assert.equal(first.status, 200);
  const ids = first.json.sections.map(s => s.id);
  assert.deepEqual(ids, ['trending', 'music', 'gaming', 'sports', 'kids', 'shorts']); // news chart 404 → dropped
  assert.equal(first.json.sections[0].items.length, 1);
  assert.equal(first.json.sections[0].items[0].title, 'Trend &amp; co');
  assert.equal(first.json.sections.find(s => s.id === 'shorts').items[0].short, true);
  assert.equal(api.calls.length, HOME_ROWS.length);
  assert.ok(!first.body.includes(API_KEY));
  await invoke('/api/yt/home?region=IL&lang=he', api.fetchImpl);
  assert.equal(api.calls.length, HOME_ROWS.length, 'second visit is served from cache, including the failed row');
  const kids = api.calls.find(u => u.searchParams.get('safeSearch') === 'strict');
  assert.equal(kids.searchParams.get('q'), 'שירי ילדים');
  assert.equal(kids.searchParams.get('regionCode'), 'IL');
}));

test('search returns videos and channels; channel pages list uploads without private ones', withEnv({ YOUTUBE_API_KEY: API_KEY, ACCESS_KEY: undefined }, async () => {
  const api = fakeApi();
  const s = await invoke('/api/yt/search?q=cats&region=US', api.fetchImpl);
  assert.deepEqual(s.json.items.map(v => v.id), [VID(2)]);
  assert.deepEqual(s.json.channels.map(c => c.id), [CH]);
  assert.equal(api.calls[0].searchParams.get('type'), 'video,channel');
  await invoke('/api/yt/search?q=CATS&region=US', api.fetchImpl);
  assert.equal(api.calls.length, 1, 'searches are cached case-insensitively');
  const c = await invoke(`/api/yt/channel?id=${CH}`, api.fetchImpl);
  assert.equal(c.json.channel.title, 'A channel');
  assert.deepEqual(c.json.items.map(v => v.id), [VID(3)]);
  assert.equal((await invoke('/api/yt/channel?id=nope', api.fetchImpl)).status, 400);
  assert.equal((await invoke('/api/yt/search', api.fetchImpl)).status, 400);
}));

test('Google quota errors become daily_limit and never echo the key', withEnv({ YOUTUBE_API_KEY: API_KEY, ACCESS_KEY: undefined }, async () => {
  const leaky = { error: { message: `bad key=${API_KEY}`, errors: [{ reason: 'quotaExceeded' }] } };
  const r = await invoke('/api/yt/search?q=x', async () => ({ ok: false, status: 403, json: async () => leaky }));
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'daily_limit');
  assert.ok(!r.body.includes(API_KEY));
  const home = await invoke('/api/yt/home', async () => ({ ok: false, status: 403, json: async () => leaky }));
  assert.equal(home.status, 429);
  const down = await invoke('/api/yt/search?q=y', async () => { throw new Error(`fetch failed ${API_KEY}`); });
  assert.equal(down.status, 502);
  assert.ok(!down.body.includes(API_KEY));
}));

test('our own daily budget stops searches at 90 (100 units each) before Google\'s quota', withEnv({ YOUTUBE_API_KEY: API_KEY, ACCESS_KEY: undefined }, async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return ok({ items: [] }); };
  let last;
  for (let i = 0; i < 91; i++) last = await invoke(`/api/yt/search?q=q${i}`, fetchImpl);
  assert.equal(calls, 90);
  assert.equal(last.status, 429);
}));

test('row requests: charts by category, strict kids search, recent shorts', () => {
  const music = homeRowRequest({ id: 'music', category: '10' }, 'GB', 'en');
  assert.equal(music.path, 'videos');
  assert.equal(music.isSearch, false);
  assert.equal(music.params.videoCategoryId, '10');
  assert.equal(music.params.relevanceLanguage, undefined);
  const shorts = homeRowRequest({ id: 'shorts' }, 'xx;', 'ar');
  assert.equal(shorts.params.videoDuration, 'short');
  assert.equal(shorts.params.regionCode, undefined);
  assert.match(shorts.params.publishedAfter, /^\d{4}-\d{2}-\d{2}T00:00:00Z$/);
});

test('services config exposes only flags and a validated Dailymotion player id', withEnv({ YOUTUBE_API_KEY: API_KEY, DAILYMOTION_PLAYER_ID: 'x9abc', ACCESS_KEY: undefined }, async () => {
  const r = await invoke('/api/services', null, handleServicesConfig);
  assert.deepEqual(r.json, { youtubeApi: true, dailymotionPlayer: 'x9abc' });
  assert.ok(!r.body.includes(API_KEY));
}));
