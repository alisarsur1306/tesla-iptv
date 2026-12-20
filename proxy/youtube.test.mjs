import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { useIsolatedCacheDir } from './testCacheDir.mjs';

useIsolatedCacheDir();
const { handleYouTube, handleServicesConfig, buildYouTubeRequest, _resetYouTubeState } = await import('./youtube.mjs');
const API_KEY = 'private-youtube-key-123';

function invoke(url, fetchImpl) {
  return new Promise((resolve, reject) => {
    const res = new EventEmitter();
    let status = 0; let headers = {};
    res.writeHead = (code, h) => { status = code; headers = h || {}; };
    res.end = (body) => resolve({ status, headers, body: String(body || ''), json: JSON.parse(String(body || '{}')) });
    handleYouTube({ url, headers: {} }, res, { fetchImpl }).catch(reject);
  });
}

function withEnv(env, fn) {
  return async () => {
    const before = { ...process.env };
    Object.assign(process.env, env);
    _resetYouTubeState();
    try { await fn(); } finally {
      for (const key of Object.keys(env)) if (!(key in before)) delete process.env[key]; else process.env[key] = before[key];
    }
  };
}

const sample = { items: [
  { id: { videoId: 'dQw4w9WgXcQ' }, snippet: { title: 'A &amp; B', channelTitle: 'Chan', liveBroadcastContent: 'none', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/x/mq.jpg' } } } },
  { id: { videoId: 'bad' }, snippet: { title: 'dropped' } },
] };

test('without a key the endpoint says not_configured and never calls Google', withEnv({}, async () => {
  delete process.env.YOUTUBE_API_KEY;
  let called = false;
  const r = await invoke('/api/yt/search?q=cats', () => { called = true; });
  assert.equal(r.status, 503);
  assert.equal(r.json.error, 'not_configured');
  assert.equal(called, false);
}));

test('the access key gates the endpoint like the rest of the API', withEnv({ ACCESS_KEY: 'k1', YOUTUBE_API_KEY: API_KEY }, async () => {
  assert.equal((await invoke('/api/yt/popular', async () => assert.fail('no call'))).status, 403);
}));

test('search returns only metadata, filters bad ids, and caches repeats', withEnv({ YOUTUBE_API_KEY: API_KEY }, async () => {
  delete process.env.ACCESS_KEY;
  const calls = [];
  const fetchImpl = async (url) => { calls.push(url); return { ok: true, status: 200, json: async () => sample }; };
  const first = await invoke('/api/yt/search?q=cats&region=IL&lang=he', fetchImpl);
  const second = await invoke('/api/yt/search?q=CATS&region=IL&lang=he', fetchImpl);
  assert.equal(first.status, 200);
  assert.deepEqual(first.json.items, [{ service: 'youtube', kind: 'video', id: 'dQw4w9WgXcQ', title: 'A &amp; B', channel: 'Chan', thumbnail: 'https://i.ytimg.com/vi/x/mq.jpg', live: false }]);
  assert.deepEqual(second.json, first.json);
  assert.equal(calls.length, 1);
  const sent = new URL(calls[0]);
  assert.equal(sent.pathname, '/youtube/v3/search');
  assert.equal(sent.searchParams.get('videoEmbeddable'), 'true');
  assert.equal(sent.searchParams.get('regionCode'), 'IL');
  assert.ok(!first.body.includes(API_KEY));
}));

test('upstream errors never echo the key; quota errors read as daily_limit', withEnv({ YOUTUBE_API_KEY: API_KEY }, async () => {
  const leaky = { error: { message: `bad request for key=${API_KEY}`, errors: [{ reason: 'quotaExceeded' }] } };
  const r = await invoke('/api/yt/popular?region=US', async () => ({ ok: false, status: 403, json: async () => leaky }));
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'daily_limit');
  assert.ok(!r.body.includes(API_KEY));
  const down = await invoke('/api/yt/popular?region=GB', async () => { throw new Error(`fetch failed ${API_KEY}`); });
  assert.equal(down.status, 502);
  assert.ok(!down.body.includes(API_KEY));
}));

test('search stops at 95 calls a day, inside YouTube\'s 100-call search bucket', withEnv({ YOUTUBE_API_KEY: API_KEY }, async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, status: 200, json: async () => ({ items: [] }) }; };
  let last;
  for (let i = 0; i < 96; i++) last = await invoke(`/api/yt/search?q=q${i}`, fetchImpl);
  assert.equal(calls, 95);
  assert.equal(last.status, 429);
  assert.equal((await invoke('/api/yt/popular?region=FR', fetchImpl)).status, 200); // popular uses the unit pool
  assert.equal((await invoke('/api/yt/search', fetchImpl)).status, 400);
}));

test('services config exposes only flags and a validated Dailymotion player id', withEnv({ YOUTUBE_API_KEY: API_KEY, DAILYMOTION_PLAYER_ID: 'x9abc' }, async () => {
  const r = await new Promise((resolve) => {
    const res = { writeHead(code) { this.code = code; }, end(body) { resolve({ status: this.code, body: String(body) }); } };
    handleServicesConfig({ url: '/api/services' }, res);
  });
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.body), { youtubeSearch: true, dailymotionPlayer: 'x9abc' });
  assert.ok(!r.body.includes(API_KEY));
}));

test('popular lists cost one unit and validate region/lang', () => {
  const p = buildYouTubeRequest('popular', { region: 'xx;', lang: 'he' }, 'K');
  assert.equal(p.units, 1);
  assert.equal(new URL(p.url).searchParams.get('regionCode'), null);
  assert.equal(new URL(p.url).searchParams.get('chart'), 'mostPopular');
  assert.equal(buildYouTubeRequest('search', { q: 'x' }, 'K').units, 1);
});
