# Streaming services in Tesla IPTV — plan and what was built

Approval: `tesla-iptv-streaming` (Ali, 2026-12-20). Branch: `feat/streaming-services`.
Update 2026-12-21: two changes the same day. (1) Ali asked for the YouTube home page as a shortcut
(`tesla-iptv-youtube-home`). (2) Then for our **own YouTube home inside the app**
(`tesla-iptv-youtube-home-api`, supersedes "no API key"): rows, Shorts, search, channel pages,
continue watching, all playing in YouTube's official IFrame player. The youtube.com shortcut stays.
See §8.

Rule: play inside the app **only** through a service's official embeddable player; everything
else is a shortcut to the service's own site. $0: free API quotas only. No downloading,
re-streaming, proxying of video, or ad removal.

## 1. What plays inside the app (official embeds)

| Service | How it plays | Browse/search | Cost | Terms |
|---|---|---|---|---|
| **YouTube** | IFrame player, `youtube-nocookie.com/embed/ID` (privacy-enhanced mode) | Our own YouTube home (§8): Trending (by country), Music, Gaming, Sports, News, Kids (strict SafeSearch), Shorts rail, search (videos + channels), channel pages, continue watching. Paste a link also works. Data API calls go through **our server** (key never sent to the browser) and are cached. | Free default quota 10,000 units/day; lists cost 1 unit; `search.list` is counted as 100 units *and* capped at 95 calls/day (docs differ: 1 unit in a separate 100-call bucket, [quota costs](https://developers.google.com/youtube/v3/determine_quota_cost), vs. 100 units in older docs) so we're safe either way; our budget stops at 9,000 units/day. | [API Services Terms / Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality) |
| **Twitch** | `player.twitch.tv/?channel=NAME&parent=HOST` (live) or `video=vID` (VOD) | Type a channel name or paste a link (Twitch's search API needs a registered app + token; skipped to stay $0 and account-free) | $0 | [Embed docs](https://dev.twitch.tv/docs/embed/video-and-clips/), [Developer Agreement](https://legal.twitch.com/en/legal/developer-agreement/) |
| **Dailymotion** | `geo.dailymotion.com/player/{PLAYER_ID}.html?video=ID` | Search + Trending from Dailymotion's public API, called from the browser (no key, CORS allowed — tested) | $0 | [Iframe embed](https://developers.dailymotion.com/docs/iframe-web.md), [Terms of use](https://legal.dailymotion.com/en/terms-of-use/) |
| **Vimeo** | `player.vimeo.com/video/ID` (unlisted `h=` hash kept) | Paste a link (owners can block embedding; the player then says so) | $0 | [Terms §2, §5.4](https://vimeo.com/terms), [embed privacy](https://help.vimeo.com/hc/en-us/articles/12426259908881-Embed-privacy-settings) |

Rules we follow because of those terms (built in):
- The service's player is shown unmodified and nothing is drawn over it; our back button and
  "Open on YouTube/Twitch…" link sit in a bar **above** the player (YouTube Developer Policies
  I.4–I.6, RMF "no overlays"; Dailymotion terms §6.6). Ads stay (YouTube I.5, Dailymotion §1.10).
- Player is full-screen (far above YouTube's 200×200 and Twitch's 400×300 minimums), one player
  at a time, autoplay only when it is visible.
- The page sends a Referer (`strict-origin-when-cross-origin`) as YouTube's RMF requires.
- Only metadata (title, channel, thumbnail URL) passes through our server; video never does
  (YouTube policy E.1: no download/caching).
- Search and rows ask only for embeddable videos where the API allows (`videoEmbeddable=true`),
  SafeSearch moderate (strict for the Kids row).
- "Continue watching" reads the playback position from the official IFrame API messages
  (`enablejsapi=1`) and resumes with `start=`; stored only in the browser.

**Found while building:** Dailymotion now requires a Player ID in embed URLs; the old
`dailymotion.com/embed/video/ID` redirects to a URL that returns **403** (checked 2026-12-20,
[changelog](https://developers.dailymotion.com/changelog/api-player-id-required-in-embed-urls.md)).
So until a free Player ID is set (`DAILYMOTION_PLAYER_ID`), Dailymotion results **open on
dailymotion.com** instead of playing inside. Creating the Player ID needs a Dailymotion account
(free) — a new account, so it needs Ali's OK.

Not added (checked, not good enough): Kick (no official embed doc/terms found), Rumble and
Internet Archive (test embeds failed). Possible later: PeerTube, TED, SoundCloud/Spotify audio
embeds.

## 2. Shortcuts only (no framing / DRM / no public embed)

**YouTube home page** (youtube.com) is the last tile since 2026-12-23 (§9; it was first and largest). YouTube only allows its `/embed/VIDEO_ID` player inside
other sites; `www.youtube.com` itself refuses to load in a frame, so the home page, feed and
subscriptions can only open on youtube.com as a shortcut (in a new tab, signed in with the user's
own account). Single videos still play inside the app from a pasted link.

These open the service's **own site in a new tab**; the user signs in there with their own
account. We don't frame, fetch or touch their video. Their terms forbid circumventing content
protection / framing:

| Service | Link | Terms |
|---|---|---|
| Netflix | netflix.com | [Terms §1.8](https://help.netflix.com/legal/termsofuse) |
| Disney+ (and Hulu) | disneyplus.com | [Terms §2.B (DRM, "framing, mirroring")](https://disneytermsofuse.com/english/) |
| Prime Video | primevideo.com | [Terms §4(k)](https://www.primevideo.com/help?nodeId=202095490) |
| Apple TV+ | tv.apple.com | [Media Services terms §F](https://www.apple.com/legal/internet-services/itunes/us/terms.html) |
| HBO Max | hbomax.com | [Terms of use](https://www.hbomax.com/terms-of-use/en-us) |
| Shahid | shahid.mbc.net | [T&C](https://shahid.mbc.net/en/terms-and-conditions) |
| Paramount+ | paramountplus.com | [Terms of use](https://www.pplus.legal/tou) |
| Spotify | open.spotify.com | (shortcut; an official embed exists, could be added later) |

Whether each DRM site actually plays in the Tesla browser is **not confirmed** (no official
statement; owner reports differ, e.g. [TMC thread](https://teslamotorsclub.com/tmc/threads/disney-on-model-3.173443/)).
Tesla's built-in Theater app already covers Netflix, YouTube, Disney+ and Hulu.

## 3. UI

- New **Services** button (red) in the channel list header, on the login screen ("Watch here:
  YouTube, Twitch…") and on the channel-load error screen — so YouTube works even when the IPTV
  source is down or not set up.
- Services screen: service chips (YouTube · Twitch · Dailymotion · Vimeo), one big search box
  that also takes any pasted link, result cards (thumbnail, title, channel, LIVE badge),
  "Recently watched" (last 12, stored in the browser), and an "Open on their site" grid of shortcuts.
- English / Hebrew / Arabic with RTL, ≥56 px touch targets, no horizontal scroll at 1200 px.
- A note in the header: "Tesla plays video only while the car is in Park."

## 4. Tesla browser limits

- Video plays only while parked; shifting out of Park pauses video (Tesla owner's manual,
  [touchscreen](https://www.tesla.com/ownersmanual/model3/en_us/GUID-112F2BAE-A049-46E2-B652-6B0ABB792D62.html)
  and [Theater](https://www.tesla.com/ownersmanual/model3/en_co/GUID-79A49D40-A028-435B-A7F6-8E48846AB9E9.html)
  pages — these returned 403 to our fetcher; wording taken from search snippets, open them to confirm).
- Needs Wi-Fi or Premium Connectivity.
- Not tested on real Tesla hardware yet.

## 5. Cost: $0

- YouTube Data API: free default quota (10,000 units/day), key restricted to the YouTube Data API
  (created by the CEO, set on Render as `YOUTUBE_API_KEY`, saved in the Mac secret store as
  `YOUTUBE_API_KEY_TESLA_IPTV`). Our server caps itself at 9,000 units and 95 searches a day.
  Cost of one full home load: 5 list calls (5 units) + 2 searches (Kids, Shorts), cached
  1–12 h per country/language, so repeat visits are free. When the budget is spent the screen
  says so in plain words and paste-a-link and the youtube.com shortcut keep working.
- Dailymotion API and all embeds: free, no key. Dailymotion Player ID: free (needs an account).
- No new server, worker or paid plan; runs on the existing Render free service.

## 6. Configuration

- `YOUTUBE_API_KEY` (set on Render by the CEO 2026-12-21). Without it: the YouTube tab shows
  "not set up" and paste-a-link only.
- Optional, free: `DAILYMOTION_PLAYER_ID` (Dailymotion Studio → Players); without it Dailymotion
  opens on its own site. Needs a new account → Ali's approval.

## 7. Verification (local, 2026-12-20)

- `npm run check` (lint + 191 tests + production build): pass. New tests: link parsing for all
  four services, embed URLs, unsafe links rejected, recent list, YouTube endpoint (no key →
  `not_configured`, access-key gate, caching, key never echoed, quota → `daily_limit`,
  95-search cap), services config.
- Desktop ego browser at 1200×844 against `node server.js` (production build): login →
  Services; YouTube link plays in-app (Big Buck Bunny); Twitch channel embed loads (its own
  player, works on `127.0.0.1`); Dailymotion trending shows 24 results; Hebrew RTL layout.
  Screenshots in `docs/screenshots/`.
- Not verified: YouTube search/popular with a real key (no key on this Mac), Dailymotion
  in-app playback (needs a Player ID), the Services button inside the channel list (needs an
  IPTV account locally; covered by build/type checks), Tesla hardware.

## 8. Our own YouTube home (2026-12-21, branch `feat/youtube-home`)

What it is: a YouTube screen we built ourselves on the YouTube Data API v3 (our own design and
code; nothing copied from any other product). It never frames youtube.com: YouTube only allows
its `/embed/VIDEO_ID` player inside other sites, and `www.youtube.com` refuses to load in a
frame, so the real YouTube home page (your account, feed, subscriptions) stays a shortcut that
opens youtube.com in a new tab (the last tile in "Open on their site" since 2026-12-23, §9).

- Rows: Continue watching (local, with a progress bar), Trending (by country), Music, Gaming,
  Sports, News (`chart=mostPopular` + category), Kids (strict SafeSearch search in the app
  language), Shorts (recent short videos, vertical 9:16 rail). A row that a country doesn't have
  (e.g. some category charts) is skipped and remembered for 6 h.
- Search box: searches videos and channels, or plays a pasted YouTube link directly.
- Channel pages: tap a channel name or a channel result → its latest 24 uploads.
- Country picker (12 countries; default from the browser language, Hebrew → Israel), saved locally.
- Big touch targets (all ≥ 44 px), horizontal rails scroll by swipe, RTL in Hebrew/Arabic.
- Server: `/api/yt/home`, `/api/yt/search`, `/api/yt/channel` (access-key gated, cached: rows
  1–12 h, searches 24 h, channels 6 h). Errors never echo Google's body (it can quote the key).

**"Connect Google" (designed, kept off).** Subscriptions and "your" home need OAuth with the
`youtube.readonly` scope. Google treats it as a sensitive scope: a public app needs Google's
OAuth verification (privacy policy, domain verification, demo video) before strangers can sign
in. Design for later: a "Connect Google" button → Google OAuth (authorization code + PKCE) →
our server keeps only a refresh token per user (encrypted) → `subscriptions.list` (1 unit) +
each channel's uploads → a "Subscriptions" row. Until verification it shows disabled with
"coming after Google approves it".

**Tesla browser test** (ego lite, 2026-12-21), with the Tesla user agent
`Mozilla/5.0 (X11; GNU/Linux) … Chromium/130.0.6723.58 Chrome/130.0.6723.58 Safari/537.36 Tesla/2025.20.6`
(representative of current Tesla firmware, not captured from a car), touch emulation (10 points,
`pointer: coarse`), all input by touch events:
- 1920×1200, English/US: 8 rows loaded from the real API; swipe scrolled Trending 676 px; tap on a
  Trending card opened YouTube's player and it autoplayed; closing added "Continue watching".
  No horizontal page scroll; 0 interactive elements under 44 px.
- 1200×844, Hebrew/Israel: RTL, all rows in Hebrew, Shorts rail, search "חדשות 12" → 3 channels +
  23 videos, channel page → 24 uploads.
- Screenshots: `docs/screenshots/7-…` to `12-…`.
- "Parked": the Tesla browser itself blocks video unless the car is in Park; a web page can't
  see the gear, so we can't emulate it. The app shows the Park note in the header.
- Not tested: a real car; YouTube's ads/consent behaviour in the car's Chromium build.
- `npm run check`: lint, 194 tests, build pass.

## 9. YouTube in the parked car (2026-12-23, branch `fix/youtube-parked`)

Goal: a YouTube video starts inside our page in the Tesla browser while parked, and if it does not,
the screen says why. Still only YouTube's official player: nothing is downloaded, proxied, redrawn
or covered. The channel player (WebCodecs/canvas) must not be used for YouTube.

**What can stop it.** "Proven" = reproduced on the Mac with a Tesla user agent. Nothing is proven in a car yet.

| Cause | Status | Now |
|---|---|---|
| Browser refuses to start with sound | Proven: the player stops at "not started" and the old app showed nothing. Whether the car refuses: guess | Tap to play, then "Start without sound", then "Turn sound on" |
| Our app ignored the player's messages (errors, refused start) | Proven | Every state and error is read and shown |
| Error 150 (owner blocks other sites, removed; perhaps a sign-in demand) | Proven for blocked and missing videos (YouTube sends 150 for both). Sign-in demand: guess | Message, retry, other video |
| Error 153 (no referrer) | Proven when the referrer is removed; `origin` and `widget_referrer` do not replace it. We send it; our server sets no conflicting header. The car removing it: guess | Message, retry |
| youtube-nocookie.com against youtube.com | Both play and fail alike on the Mac. A difference in the car: guess | Each retry switches; the one that played is remembered |
| "Confirm you're not a bot" | Guess, not reproduced | youtube.com address on retry; YouTube's own text stays visible |
| Our "hello" to the player was sent once, on load | Guess for a slow car (worked every time on the Mac) | Repeated until the player answers |
| Tap not reaching the player, overlay, focus | Not the cause: a touch inside the player starts it, nothing covers it | - |
| Old browser, missing formats, blocked storage | Guess | Listed on the check panel |

**Staying in the page.** "Open on YouTube" shows only after an error or when the player never
loads: small, with "This leaves the app". YouTube's own logo, title and "Watch on YouTube" are links
that its policies forbid removing or disabling (Developer Policies: "you must not remove, obscure,
alter, or disable any links that appear in YouTube players"), so the iframe is not sandboxed. Tapping the title
opens a new tab and our page stays open (tested on the Mac). When a video ends the player closes and
our own "Back to videos / Play again" screen shows.

**YouTube check.** "YouTube not playing? Run the check" plays a test video beside a panel with
browser and car version, player state, last error, refused start, formats, storage, network and the
last steps. No page address, key, account or watched video on it.

**Tested** (ego lite, Tesla user agent, touch, 1920×1200 English and 1200×844 Hebrew): refused start →
tap → plays; refused tap → muted start → sound on; tap inside the player; error 150 and retry on the
other address; player never loads → retry plays; end → replay; panel fits without scrolling.
**Not tested:** a real car, a real sign-in/bot demand, YouTube ads (a long ad may show the "not
moving" line, which says to wait), an old browser version.
