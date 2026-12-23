import test from 'node:test';
import assert from 'node:assert/strict';
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: {
  getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)),
} });
const {
  YOUTUBE_HOSTS, preferredHost, otherHost, rememberWorkingHost, newPlayer, onPlayerMessage, onPlayTapped, onMutedStart, screenFor, errorKind,
  parsePlayerMessage, commandMessage, browserVersions, stateName, SUBSCRIPTIONS,
} = await import('./youtubePlayer.ts');

const msg = (event, info) => ({ event, info });
const play = (...steps) => steps.reduce((s, [at, m]) => onPlayerMessage(s, m, at), newPlayer(0));
const ready = [600, msg('initialDelivery', { playerState: 3, currentTime: 0, videoData: { errorCode: null } })];

// The message sequences below were recorded from the real player (2026-12-23).

test('autoplay refused by the browser asks for a tap straight away', () => {
  const s = play(ready, [610, msg('onReady', null)], [1380, msg('onStateChange', -1)], [1388, msg('onAutoplayBlocked', null)]);
  assert.equal(s.blocked, true);
  assert.equal(screenFor(s, 1400).kind, 'tapToPlay');
});

test('a video that is playing shows nothing extra, even after autoplay was refused earlier', () => {
  const s = play(ready, [1388, msg('onAutoplayBlocked', null)], [4000, msg('onStateChange', 1)], [4500, msg('infoDelivery', { currentTime: 1 })]);
  assert.equal(screenFor(s, 5000).kind, 'none');
});

test('a player that is ready but never starts also asks for a tap, without the blocked event', () => {
  const s = play(ready, [1263, msg('onStateChange', -1)]);
  assert.equal(screenFor(s, 5000).kind, 'none');
  assert.equal(screenFor(s, 10_000).kind, 'tapToPlay');
});

test('when the tap did not start it, starting without sound is offered', () => {
  const blocked = play(ready, [1388, msg('onAutoplayBlocked', null)]);
  const tapped = onPlayTapped(blocked, 5000);
  assert.equal(screenFor(tapped, 5500).kind, 'none');
  assert.equal(screenFor(tapped, 9000).kind, 'startMuted');
  assert.equal(screenFor(onPlayerMessage(tapped, msg('onAutoplayBlocked', null), 5200), 5300).kind, 'startMuted');
});

test('a muted start that works offers the sound back; one that fails offers a retry', () => {
  const s = onMutedStart(onPlayTapped(play(ready, [1388, msg('onAutoplayBlocked', null)]), 5000), 9000);
  assert.equal(screenFor(s, 9100).kind, 'none');
  const playing = onPlayerMessage(onPlayerMessage(s, msg('infoDelivery', { muted: true }), 9200), msg('onStateChange', 1), 9300);
  assert.equal(screenFor(playing, 9400).kind, 'soundOff');
  assert.equal(screenFor(onPlayerMessage(playing, msg('infoDelivery', { muted: false }), 9900), 10_000).kind, 'none');
  assert.equal(screenFor(s, 14_000).kind, 'stuck');
});

test('someone muting the video themselves gets no prompt', () => {
  const s = play(ready, [2000, msg('onStateChange', 1)], [3000, msg('infoDelivery', { muted: true, currentTime: 1 })]);
  assert.equal(screenFor(s, 3100).kind, 'none');
});

test('a player error wins over everything and keeps its code and reason', () => {
  const s = play([596, msg('initialDelivery', { playerState: -1, videoData: { errorCode: 'auth' } })], [596, msg('onError', 150)], [700, msg('onAutoplayBlocked', null)]);
  assert.equal(s.errorCode, 150);
  assert.equal(s.reason, 'auth');
  assert.deepEqual(screenFor(s, 800), { kind: 'error', error: 'notAllowed' });
});

test('every documented error code has its own meaning; anything else is still an error', () => {
  assert.deepEqual([2, 5, 100, 101, 150, 153, 999].map(errorKind),
    ['badLink', 'html5', 'removed', 'notAllowed', 'notAllowed', 'identity', 'unknown']);
});

test('a player that never answers is reported, and only after a fair wait', () => {
  assert.equal(screenFor(newPlayer(1000), 12_000).kind, 'none');
  assert.equal(screenFor(newPlayer(1000), 17_000).kind, 'noAnswer');
});

test('endless buffering and a picture that does not move are both called stuck', () => {
  const buffering = play(ready, [2000, msg('onStateChange', 3)]);
  assert.equal(screenFor(buffering, 15_000).kind, 'none');
  assert.equal(screenFor(buffering, 24_000).kind, 'stuck');
  const frozen = play(ready, [2000, msg('onStateChange', 1)], [2500, msg('infoDelivery', { currentTime: 4 })], [9000, msg('infoDelivery', { currentTime: 4 })]);
  assert.equal(screenFor(frozen, 24_000).kind, 'stuck');
  assert.equal(screenFor(onPlayerMessage(frozen, msg('infoDelivery', { currentTime: 5 }), 23_000), 24_000).kind, 'none');
});

test('paused is left alone for as long as the viewer likes; ended gets its own screen', () => {
  const s = play(ready, [2000, msg('onStateChange', 1)], [3000, msg('infoDelivery', { currentTime: 3 })], [4000, msg('onStateChange', 2)]);
  assert.equal(screenFor(s, 4_000_000).kind, 'none');
  assert.equal(screenFor(onPlayerMessage(s, msg('onStateChange', 0), 5000), 5100).kind, 'ended');
});

test('state changes arrive through infoDelivery too, and are logged once', () => {
  const s = play(ready, [1000, msg('infoDelivery', { playerState: 1 })], [1000, msg('onStateChange', 1)], [1100, msg('infoDelivery', { currentTime: 0.2 })]);
  assert.equal(s.state, 1);
  assert.equal(s.log.filter(l => l.text === 'playing').length, 1);
});

test('the log stays short enough for one photo', () => {
  let s = newPlayer(0);
  for (let i = 0; i < 50; i++) s = onPlayerMessage(s, msg('onStateChange', i % 2 ? 1 : 3), i * 100);
  assert.ok(s.log.length <= 8);
  assert.equal(s.log.at(-1).at, 4900);
});

test('messages: JSON text or object is read, junk is ignored', () => {
  assert.deepEqual(parsePlayerMessage('{"event":"onError","info":5}'), { event: 'onError', info: 5 });
  assert.deepEqual(parsePlayerMessage({ event: 'onReady', info: null }), { event: 'onReady', info: null });
  for (const junk of ['not json', '42', 'null', null, undefined, 7, '{}', '{"event":3}']) assert.equal(parsePlayerMessage(junk), null);
  const odd = onPlayerMessage(newPlayer(0), msg('infoDelivery', null), 10);
  assert.equal(odd.errorCode, null);
  assert.equal(onPlayerMessage(odd, msg('onError', 'x'), 20).errorCode, null);
});

test('commands use the player API wire format and cover the events we need', () => {
  assert.deepEqual(JSON.parse(commandMessage('playVideo')), { event: 'command', func: 'playVideo', args: [], id: 'tesla-iptv', channel: 'widget' });
  for (const e of ['onStateChange', 'onError', 'onAutoplayBlocked']) assert.ok(SUBSCRIPTIONS.includes(e));
});

test('each retry switches between YouTube\'s two official player addresses, starting from the one that last worked', () => {
  assert.deepEqual([...YOUTUBE_HOSTS], ['https://www.youtube-nocookie.com', 'https://www.youtube.com']);
  assert.equal(preferredHost(), YOUTUBE_HOSTS[0]);
  assert.equal(otherHost(YOUTUBE_HOSTS[0]), YOUTUBE_HOSTS[1]);
  assert.equal(otherHost(YOUTUBE_HOSTS[1]), YOUTUBE_HOSTS[0]);
  rememberWorkingHost('https://www.youtube.com');
  assert.equal(preferredHost(), YOUTUBE_HOSTS[1]);
  store.set('tesla-iptv:yt-host', 'https://evil.example');
  assert.equal(preferredHost(), YOUTUBE_HOSTS[0]);
});

test('browser and car versions are read from every Tesla user agent shape seen', () => {
  assert.deepEqual(browserVersions('Mozilla/5.0 (X11; GNU/Linux) AppleWebKit/537.36 (KHTML, like Gecko) Chromium/88.0.4324.150 Chrome/88.0.4324.150 Safari/537.36 Tesla/2021.32.10-3c29056621af'),
    { chrome: '88.0.4324.150', tesla: '2021.32.10' });
  assert.deepEqual(browserVersions('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.7103.92 Safari/537.36 Tesla/terminal-2025.44.25.3.1-3-5bdd3e9050'),
    { chrome: '136.0.7103.92', tesla: '2025.44.25.3.1' });
  assert.deepEqual(browserVersions('Mozilla/5.0 Firefox/140.0'), { chrome: null, tesla: null });
});

test('player states have readable names', () => {
  assert.deepEqual([-1, 0, 1, 2, 3, 5, null].map(stateName), ['not started', 'ended', 'playing', 'paused', 'loading', 'ready, waiting', 'no answer yet']);
});
