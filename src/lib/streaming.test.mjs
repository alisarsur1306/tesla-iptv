import test from 'node:test';
import assert from 'node:assert/strict';
Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: (() => {
  const store = new Map();
  return { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
})() });
const { parseVideoLink, embedUrl, watchPageUrl, rememberVideo, readRecentVideos, browserRegion, saveProgress, resumeAt, watchedFraction, SHORTCUTS } = await import('./streaming.ts');
const { decodeEntities } = await import('./text.ts');

const page = { hostname: 'tesla-iptv.onrender.com', origin: 'https://tesla-iptv.onrender.com' };

test('YouTube links in every common shape resolve to the video id', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?si=x',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/live/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ',
  ]) assert.deepEqual(parseVideoLink(link), { service: 'youtube', id: 'dQw4w9WgXcQ', kind: 'video' }, link);
});

test('Twitch channels and VODs, Vimeo (with unlisted hash) and Dailymotion links parse', () => {
  assert.deepEqual(parseVideoLink('https://www.twitch.tv/SomeStreamer'), { service: 'twitch', id: 'somestreamer', kind: 'channel' });
  assert.deepEqual(parseVideoLink('https://www.twitch.tv/videos/123456789'), { service: 'twitch', id: '123456789', kind: 'video' });
  assert.equal(parseVideoLink('https://www.twitch.tv/directory'), null);
  assert.deepEqual(parseVideoLink('https://vimeo.com/76979871'), { service: 'vimeo', id: '76979871', kind: 'video' });
  assert.deepEqual(parseVideoLink('https://vimeo.com/76979871/abc123def0'), { service: 'vimeo', id: '76979871', kind: 'video', hash: 'abc123def0' });
  assert.deepEqual(parseVideoLink('https://www.dailymotion.com/video/x8abcd1_some-title'), { service: 'dailymotion', id: 'x8abcd1', kind: 'video' });
  assert.deepEqual(parseVideoLink('https://dai.ly/x8abcd1'), { service: 'dailymotion', id: 'x8abcd1', kind: 'video' });
});

test('unknown, unsafe or malformed input is rejected', () => {
  for (const bad of ['', 'cats', 'https://www.netflix.com/watch/123', 'javascript:alert(1)', 'https://evil.example/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ']) {
    assert.equal(parseVideoLink(bad), null, bad);
  }
});

test('embeds use each service\'s official player URL', () => {
  assert.equal(embedUrl({ service: 'youtube', id: 'dQw4w9WgXcQ', kind: 'video' }, page),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=https%3A%2F%2Ftesla-iptv.onrender.com');
  assert.match(embedUrl({ service: 'youtube', id: 'dQw4w9WgXcQ', kind: 'video' }, { ...page, start: 95.7 }), /&start=95$/);
  assert.doesNotMatch(embedUrl({ service: 'youtube', id: 'dQw4w9WgXcQ', kind: 'video' }, { ...page, start: 3 }), /start=/);
  assert.equal(embedUrl({ service: 'twitch', id: 'somestreamer', kind: 'channel' }, page),
    'https://player.twitch.tv/?channel=somestreamer&parent=tesla-iptv.onrender.com&autoplay=true');
  assert.equal(embedUrl({ service: 'twitch', id: '123', kind: 'video' }, page), 'https://player.twitch.tv/?video=v123&parent=tesla-iptv.onrender.com&autoplay=true');
  assert.equal(embedUrl({ service: 'vimeo', id: '1', kind: 'video', hash: 'abc123' }, page), 'https://player.vimeo.com/video/1?autoplay=1&h=abc123');
  assert.equal(embedUrl({ service: 'dailymotion', id: 'x8abcd1', kind: 'video' }, page), null);
  assert.equal(embedUrl({ service: 'dailymotion', id: 'x8abcd1', kind: 'video' }, { ...page, dailymotionPlayer: 'x1abc' }),
    'https://geo.dailymotion.com/player/x1abc.html?video=x8abcd1');
  assert.equal(embedUrl({ service: 'dailymotion', id: 'x8abcd1', kind: 'video' }, { ...page, dailymotionPlayer: '../evil' }), null);
  assert.equal(watchPageUrl({ service: 'twitch', id: 'somestreamer', kind: 'channel' }), 'https://www.twitch.tv/somestreamer');
});

test('recently watched videos dedupe, cap at twelve and survive a reload', () => {
  let list = [];
  for (let i = 0; i < 14; i++) list = rememberVideo(list, { service: 'dailymotion', kind: 'video', id: `x${1000 + i}`, title: `v${i}` });
  list = rememberVideo(list, { service: 'dailymotion', kind: 'video', id: 'x1005', title: 'again' });
  assert.equal(list.length, 12);
  assert.equal(list[0].title, 'again');
  assert.equal(list.filter(v => v.id === 'x1005').length, 1);
  assert.deepEqual(readRecentVideos(), list);
});

test('titles decode entities', () => {
  assert.equal(decodeEntities('Rock &amp; Roll &#39;Live&#39; &lt;b&gt; &#x1F600;'), "Rock & Roll 'Live' <b> 😀");
});

test('region comes from the browser language, defaulting to US', () => {
  assert.equal(browserRegion('he-IL'), 'IL');
  assert.equal(browserRegion('ar'), 'US');
});

test('continue watching resumes mid-video, but not at the very start or end', () => {
  saveProgress('aaaaaaaaaaa', 120.4, 600);
  assert.equal(resumeAt('aaaaaaaaaaa'), 120);
  assert.equal(watchedFraction('aaaaaaaaaaa'), 120 / 600);
  saveProgress('bbbbbbbbbbb', 2, 600);
  assert.equal(resumeAt('bbbbbbbbbbb'), 0);
  saveProgress('ccccccccccc', 595, 600);
  assert.equal(resumeAt('ccccccccccc'), 0);
  saveProgress('not-an-id', 50, 100);
  assert.equal(resumeAt('not-an-id'), 0);
});

test('the YouTube player can be loaded from either official address, and no other', () => {
  const video = { service: 'youtube', id: 'dQw4w9WgXcQ', kind: 'video' };
  assert.match(embedUrl(video, { ...page, youtubeHost: 'https://www.youtube.com' }), /^https:\/\/www\.youtube\.com\/embed\/dQw4w9WgXcQ\?autoplay=1/);
  assert.match(embedUrl(video, { ...page, youtubeHost: 'https://evil.example' }), /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
});

test('youtube.com is not the first or biggest thing on the Services screen: it leaves the page', () => {
  assert.equal(SHORTCUTS.at(-1).id, 'youtube');
  assert.ok(SHORTCUTS.every(s => !s.featured));
});
