# Minichat OBS Overlays

**Transparent Browser Source alerts and fundraiser for Minichat.** The builder gallery includes local assets for all 39 themes from [cherdakmd/minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES). Both notification cards and the separate fundraiser card have theme-specific styling for all 39 themes. The local OBS Dock supports direct DonationAlerts and DonatePay connections, while the builder can preview either widget in demo mode without live provider connections; real OBS validation is still pending.

- **Author:** [@cherdakmd](https://github.com/cherdakmd) · [Twitch](https://www.twitch.tv/dedworkshop) · [Telegram](https://t.me/cherdakmd) · [support](https://dalink.to/dedworkshop)
- **Minichat themes:** [github.com/cherdakmd/minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES)
- **Current phase:** alert engine, searchable 39-theme gallery, and a separate fundraiser widget. Both widget cards are theme-styled across all 39 themes and have separate demo-preview modes in the builder. Real OBS and MiniChat verification of both sources is still pending.
- **Live builder:** [cherdakmd.github.io/CHRDK_minichat_OVERLAYS](https://cherdakmd.github.io/CHRDK_minichat_OVERLAYS/)
- **Package dependencies:** none. The static builder and overlay work without a CDN; the optional OBS Dock bridge uses Node.js 22 built-ins.

## Quick start

### Try the builder

1. Open `index.html` from a local web server; do not use the builder page itself as an OBS source.
2. Pick a theme, set the donation threshold, choose event types, and configure effects.
3. Switch the preview between **Alerts** and **Fundraiser**. Test buttons show sample alerts; the fundraiser fields let you adjust a demo title, current amount, target, and currency. Neither demo connects to MiniChat.
4. Click **Copy OBS link** to add the alert widget as a **Browser Source** in OBS. Configure fundraising as a separate Browser Source in the OBS Dock; the builder preview does not change the copied alert link.

Run a local server from the repository root:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
# builder: http://localhost:8000/
```

Use the generated `http://localhost:8000/overlay.html?...` URL on the same machine as OBS. The HTTPS GitHub Pages gallery is intended for demos; browsers may block a connection from an HTTPS page to `ws://localhost` as mixed content. For a live Minichat connection, use the local HTTP version or a local page in OBS.

### OBS setup

- Source: **Browser**.
- Width and height: **1920 × 1080** (or your canvas size).
- The page background is transparent; no chroma key is needed.
- To hear ThemeFX, enable **Control audio via OBS** and check the source in the OBS mixer/monitoring.
- Leave **Shutdown source when not visible** disabled if you want the WebSocket to stay connected. The engine reconnects automatically after a close.

**Quick OBS smoke test:** use the builder to switch between the **Alerts** and **Fundraiser** demos, choose themes, and inspect a sample event or goal without connecting to MiniChat. In OBS, add an alert Browser Source with `demo=1`, check transparency, placement, fonts, clipping, queue, and audio, then add a second Browser Source in **Fundraiser** mode and verify progress plus manual set/adjust/reset. Turn demo off, connect MiniChat, and confirm one matching-currency donation increments the goal once. Test the full 39-theme set visually, reconnect after restarting MiniChat, and remove `debug=1` before going live.

### OBS Dock: overlay settings and MiniChat status

1. In OBS, enable **Tools → WebSocket Server Settings**. The default WebSocket port is `4455`; set a password there if desired.
2. On Windows, double-click `start.bat`. It checks for Node.js 22+, prints the Dock URL, and starts the local bridge; if Node is missing or too old, it opens the installation page. On macOS/Linux, run `npm run obs-panel` from the repository root. No `npm install` is needed. The server binds to `127.0.0.1:8765`; keep its window open while using the Dock.
3. In OBS, open **View → Docks → Custom Browser Docks…** and add a dock named `MiniChat` with URL `http://127.0.0.1:8765/obs-panel.html`.
4. Click **Connect OBS**, enter the WebSocket password if configured, and select the Browser Source whose URL contains `overlay.html`. Add that source manually in OBS first if needed, then click **Refresh Browser Source list**.
5. Set the theme, event filters, donation threshold, and duration. The Dock can also change Browser Source dimensions, alert/widget scale and placement, sound volume, and sound scheme. Test buttons check events and audio; **Clear queue** dismisses the active alert and pending alerts.
6. Choose **Alerts** or **Fundraiser** for the selected Browser Source. To show both simultaneously, add a second Browser Source manually and configure each one in the Dock.
7. In Fundraiser mode, use the Widget Designer tabs for elements, indicator, fonts, and presets. It includes a live preview, horizontal/vertical layouts, 18 built-in presets and saved presets. User presets can be renamed, duplicated, deleted, and imported/exported as JSON. The **Game Background** toggle is preview-only and is never applied to OBS.

The Dock does not create sources or control scenes; it discovers and configures only the selected Browser Source. **Fundraiser** displays a target and progress bar, automatically adds new MiniChat and connected-provider donations in the matching currency, and supports manual set/add/subtract/reset controls. Progress is stored separately for each Browser Source. Add two Browser Sources manually to show alerts and fundraising at the same time. The OBS password and donation-service credentials stay in the local process memory and are never written to disk. For the simplest same-origin setup, use `http://127.0.0.1:8765/overlay.html` as the Browser Source URL. If the overlay is hosted elsewhere, OBS Browser Source may ask for local-network permission to reach the bridge.

#### Direct DonationAlerts and DonatePay connections

Connect services in the **Donation Services** card in the local OBS Dock. The public preview and GitHub Pages do not accept credentials.

1. **DonationAlerts:** create an OAuth app, then add the callback URI shown in the Dock (by default, `http://127.0.0.1:8765/api/donations/donationalerts/callback`). Enable the `oauth-user-show` and `oauth-donation-subscribe` scopes, enter the app Client ID and Client Secret in the Dock, and approve access in the pop-up window.
2. **DonatePay:** enter an API token from your account's API section. Use the API token—not your account password or a widget URL.
3. Both services forward donations only. They feed alerts and the fundraiser; the fundraiser counts a donation only when its currency matches. Demo overlays do not receive live provider events.
4. If MiniChat already forwards the same donations, enable **Ignore MiniChat donations…** in that Browser Source to prevent duplicate alerts and counting. Other MiniChat events continue to work.
5. OAuth secrets and tokens stay in the local bridge's memory and are cleared when it stops. Do not paste them into URLs, chat, or source files.

> **Verification status:** The OAuth/API and Centrifugo details are currently based on third-party examples; current official contracts have not been confirmed in this iteration. Tests use mock APIs/WebSockets and do not establish compatibility with real accounts. Treat the integration as experimental until verified against provider documentation and live OBS events.

Boosty is intentionally deferred: a stable, documented realtime event stream was not confirmed, while available third-party clients use an internal API. The app does not request Boosty session cookies.

`overlay.html` is the OBS source. `index.html` is the builder and theme gallery.

## Connection and event types

The engine connects to `ws://localhost:4848/Chat` by default. It connects only in live mode (`demo=0`) and retries with exponential backoff up to 30 seconds.

The parser accepts Minichat JSON frames with `Type: "Message"` and `Type: "Live"`. Ordinary chat messages are ignored by the alert layer. Live subtypes include `Donation`, `Subscription`, `GiftSubscription`, `Follow`, `Raid`, `Reward`, and unknown Live events. The subtype is read from common fields such as `EventType`, `LiveType`, `SubType`, `Data.Type`, and `Event.Type`; names, amount, currency, text, viewer/gift counts, and IDs are read from their corresponding event fields.

If your Minichat build uses a different Live subtype field, add its alias in `assets/engine.js` (`ALIASES` / `collectKinds`). The event parser is covered by unit tests.

## OBS URL parameters

The builder creates the URL automatically. The main query parameters are:

| Parameter | Meaning | Default |
| --- | --- | --- |
| `theme` | Any of the 39 catalog IDs; the initial six are `Neon`, `CRT`, `Space`, `Cyberpunk`, `Arcade`, `Matrix` | `Neon` |
| `type` | `alerts` or the separate `fundraiser` widget | `alerts` |
| `goalTitle` | Fundraiser label (up to 80 characters) | `Цель стрима` |
| `goalTarget` / `goalCurrent` | Target (`1–1,000,000,000`) and initial amount (`0–1,000,000,000`) | `10000` / `0` |
| `goalCurrency` | Fundraiser currency; only matching donations count | `₽` |
| `goalAuto` | `1` adds new MiniChat and connected-provider donations, `0` disables auto-counting | `1` |
| `goalDesign`, `goalLayout`, other `goal*` fields | style, layout, card, indicator, fonts, and note; generated by the Dock designer | theme / horizontal / designer values |
| `demo` | `1` — no API connection, show a sample; `0` — live | `0` |
| `ws` | WebSocket URL; `ws://` and `wss://` only | `ws://localhost:4848/Chat` |
| `min` | Minimum donation amount | `0` |
| `duration` | Common alert duration in seconds (`2–30`) | `6` |
| `types` | Comma-separated enabled types | all types |
| `sound` / `confetti` | `1` or `0` | `1` |
| `soundScheme` | `classic`, `retro`, `bubble`, `crystal`, `spooky` | `classic` |
| `volume` | ThemeFX volume (`0–100`) | `70` |
| `alertScale` | Alert scale in percent (`50–150`) | `100` |
| `alertPosition` | `top`, `center`, or `bottom` | `bottom` |
| `alertAlign` | `left`, `center`, or `right` | `center` |
| `colorDonation`, etc. | Per-event HEX color, e.g. `colorRaid=%23FF8855` | theme/event palette |
| `durationDonation`, etc. | Per-event duration in seconds (`2–30`) | common `duration` |
| `fx` | `1` enables theme background details | `0` |
| `status` | `1` shows MiniChat connection state and queue in the overlay; `0` hides it | `1` |
| `ignoreMinichatDonations` | `1` ignores MiniChat donations when the same services are connected directly; other MiniChat events still work | `0` |
| `debug` | `1` forces the status/queue indicator for troubleshooting | `0` |

Color and duration suffixes: `Donation`, `Subscription`, `GiftSubscription`, `Follow`, `Raid`, `Reward`, and `Other`. The minimum threshold applies to donation alerts from MiniChat and connected services; fundraiser mode counts each new positive donation in the selected currency regardless of alert filters. Alerts are shown **one at a time**; the queue is bounded, and repeated event IDs are ignored.

## Syncing themes

Theme files and fonts are bundled locally, not loaded from a CDN. The script copies the theme stylesheet, manifest, icon, fonts, and shared ThemeFX library from a local `minichat_THEMES` checkout, then refreshes the builder catalog.

```bash
git clone https://github.com/cherdakmd/minichat_THEMES.git ../minichat_THEMES

# First milestone: the six selected themes
python3 scripts/sync_themes.py --source ../minichat_THEMES

# Every theme in upstream (the current upstream set has 39)
python3 scripts/sync_themes.py --source ../minichat_THEMES --all --clean
```

`--clean` removes only other generated theme folders containing a `manifest.json` inside `themes/`; use it when regenerating the complete asset set. Do not sync from an unreviewed checkout: theme CSS and JavaScript run in the browser. ThemeFX and fonts retain their upstream licenses; see `themes/MINICHAT_THEMES-LICENSE.txt` and the original font notices in the theme repository.

To sync a selected set:

```bash
python3 scripts/sync_themes.py --source ../minichat_THEMES --themes Neon CRT Space Cyberpunk Arcade Matrix
```

## Development and checks

```bash
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
npm run check
```

There are no npm package dependencies. The optional OBS Dock bridge uses Node.js 22's built-in WebSocket support for OBS and the DonationAlerts/DonatePay connections, and binds only to loopback. Provider credentials remain in process memory. The GitHub Pages workflow deploys the static gallery on `main` once **Settings → Pages → GitHub Actions** is selected. A `v*` release tag produces a ZIP archive.

## Roadmap

- [x] Shared WebSocket engine, reconnects, queue, ThemeFX, alert builder, and demo.
- [x] All 39 theme assets are bundled and searchable in the builder; the first six stay first in the catalog.
- [x] Local OBS Dock for alert settings, Browser Source size, audio testing, MiniChat status and reconnect.
- [x] Direct DonationAlerts OAuth and DonatePay API connections through the loopback bridge; provider events are mock-tested.
- [x] Separate fundraiser widget with matching-currency donations from MiniChat and connected services, manual corrections and per-source progress persistence.
- [ ] Verify DonationAlerts and DonatePay donations in OBS using the user's service accounts.
- [ ] Revisit Boosty if a stable documented realtime event API becomes available.
- [x] Add theme-specific alert and fundraiser card skins for all 39 themes and a separate fundraiser demo preview.
- [ ] Verify alert and fundraiser Browser Sources in OBS with real MiniChat events.
- [ ] Implement recent-events/top-three blocks, tickers, or full-screen stingers.
- [ ] Visually check all 39 themes in OBS and confirm compatibility.

> Actual OBS verification requires OBS and Minichat installed on the streamer’s machine. This environment can verify the parser, queue, filters, URL settings, and mock-WebSocket retry/backoff logic with tests, but cannot launch OBS. See also the [Russian README](README.md).
