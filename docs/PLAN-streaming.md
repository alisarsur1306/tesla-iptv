# Streaming services in Tesla IPTV — plan and what was built

Approval: `tesla-iptv-streaming` (Ali, 2026-12-20). Branch: `feat/streaming-services`.
Rule: play inside the app **only** through a service's official embeddable player; everything
else is a shortcut to the service's own site. $0: free API quotas only. No downloading,
re-streaming, proxying of video, or ad removal.

## 1. What plays inside the app (official embeds)

| Service | How it plays | Browse/search | Cost | Terms |
|---|---|---|---|---|
| **YouTube** | IFrame player, `youtube-nocookie.com/embed/ID` (privacy-enhanced mode) | Search + "Popular now" via YouTube Data API v3, called by **our server** (key never sent to the browser), cached 6 h. Without a key: paste any YouTube link. | Free default quota: 10,000 units/day; `videos.list` = 1 unit; `search.list` = 1 unit but its own bucket of 100 calls/day ([quota costs](https://developers.google.com/youtube/v3/determine_quota_cost), [getting started](https://developers.google.com/youtube/v3/getting-started)). We cap at 95 searches + 9,000 units/day, so we can't go over. Extra quota is via a compliance audit, not payment ([audits](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits)). | [API Services Terms / Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality) |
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
- YouTube search asks only for `videoEmbeddable=true` videos, `safeSearch=moderate`.

**Found while building:** Dailymotion now requires a Player ID in embed URLs; the old
`dailymotion.com/embed/video/ID` redirects to a URL that returns **403** (checked 2026-12-20,
[changelog](https://developers.dailymotion.com/changelog/api-player-id-required-in-embed-urls.md)).
So until a free Player ID is set (`DAILYMOTION_PLAYER_ID`), Dailymotion results **open on
dailymotion.com** instead of playing inside. Creating the Player ID needs a Dailymotion account
(free) — a new account, so it needs Ali's OK.

Not added (checked, not good enough): Kick (no official embed doc/terms found), Rumble and
Internet Archive (test embeds failed). Possible later: PeerTube, TED, SoundCloud/Spotify audio
embeds.

## 2. Shortcuts only (DRM / no public embed)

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

- YouTube Data API: free default quota with hard daily caps in code; an API key needs a Google
  Cloud project **without billing**. If no key is set, the app still works (paste links).
- Dailymotion API and all embeds: free, no key. Dailymotion Player ID: free (needs an account).
- No new server, worker or paid plan; runs on the existing Render free service.

## 6. To turn it on (after CEO OK)

1. Merge `feat/streaming-services` and deploy (Render auto-deploys `main` after checks pass).
2. Optional, free: set `YOUTUBE_API_KEY` in Render (Google Cloud project, enable YouTube Data
   API v3, create an API key, restrict it to that API). Without it: paste-a-link only.
3. Optional, free: set `DAILYMOTION_PLAYER_ID` (Dailymotion Studio → Players). Without it:
   Dailymotion opens on its own site.
Both need an account action → Ali's approval (new accounts rule).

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
