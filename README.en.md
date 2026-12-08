# Minichat OBS Overlays

**Transparent Browser Source alerts for Minichat.** The builder gallery includes local assets for all 39 themes from [cherdakmd/minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES). The first six—Neon, CRT, Space, Cyberpunk, Arcade, and Matrix—have tailored alert treatments; the other themes currently apply their palette and fonts. Visual OBS validation is still pending.

- **Author:** [@cherdakmd](https://github.com/cherdakmd) · [Twitch](https://www.twitch.tv/dedworkshop) · [Telegram](https://t.me/cherdakmd) · [support](https://dalink.to/dedworkshop)
- **Minichat themes:** [github.com/cherdakmd/minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES)
- **Current phase:** alert engine and a searchable 39-theme asset gallery. Only the first six have tailored alert treatments; the remaining 33 need theme-specific styling. Real OBS verification of the first six is still required before that work or other overlay types.
- **Live builder:** [cherdakmd.github.io/CHRDK_minichat_OVERLAYS](https://cherdakmd.github.io/CHRDK_minichat_OVERLAYS/)
- **Package dependencies:** none. The static builder and overlay work without a CDN; the optional OBS Dock bridge uses Node.js 22 built-ins.

## Quick start

### Try the builder

1. Open `index.html` from a local web server; do not use the builder page itself as an OBS source.
2. Pick a theme, set the donation threshold, choose event types, and configure effects.
3. Click **Donation / Subscription / Follow / Raid** below the preview. These tests do not require Minichat.
4. Click **Copy OBS link**, then add that URL as a **Browser Source** in OBS.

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

**Quick OBS smoke test:** add a URL with `demo=1` first and check transparency/placement; then rapidly click several builder test buttons to verify the queue. Test **Neon, CRT, Space, Cyberpunk, Arcade, and Matrix** one by one; send a test donation and another Live alert in each, and check fonts, clipping, transparency, and the queue. Turn demo off, keep `debug=1` during setup, trigger real Minichat Live events, and check the amount, threshold, OBS mixer audio, and reconnect after restarting Minichat. Remove `debug=1` before going live. Theme-specific styling for the remaining 33 themes and the other overlay types are intentionally deferred until this real OBS check is complete.

### OBS Dock: overlay settings and MiniChat status

1. In OBS, enable **Tools → WebSocket Server Settings**. The default WebSocket port is `4455`; set a password there if desired.
2. On Windows, double-click `start.bat`. It checks for Node.js 22+, prints the Dock URL, and starts the local bridge; if Node is missing or too old, it opens the installation page. On macOS/Linux, run `npm run obs-panel` from the repository root. No `npm install` is needed. The server binds to `127.0.0.1:8765`; keep its window open while using the Dock.
3. In OBS, open **View → Docks → Custom Browser Docks…** and add a dock named `MiniChat` with URL `http://127.0.0.1:8765/obs-panel.html`.
4. Click **Connect OBS**, enter the WebSocket password if configured, and select the Browser Source whose URL contains `overlay.html`. Add that source manually in OBS first if needed, then click **Refresh Browser Source list**.
5. Set the theme, event filters, minimum donation, duration, sound/effects and status indicator. Test-event buttons and **Reconnect module** send commands only to the selected overlay. MiniChat connection state appears in the Dock and in the overlay (the overlay indicator is enabled by default and can be hidden in the Dock).

The Dock does not create sources or control scenes; it discovers the target Browser Source and edits only that overlay's URL settings. The OBS password stays in the local process memory and is never written to disk. For the simplest same-origin setup, use `http://127.0.0.1:8765/overlay.html` as the Browser Source URL. If the overlay is hosted elsewhere, OBS Browser Source may ask for local-network permission to reach the bridge.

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
| `demo` | `1` — no API connection, show a sample; `0` — live | `0` |
| `ws` | WebSocket URL; `ws://` and `wss://` only | `ws://localhost:4848/Chat` |
| `min` | Minimum donation amount | `0` |
| `duration` | Common alert duration in seconds (`2–30`) | `6` |
| `types` | Comma-separated enabled types | all types |
| `sound` / `confetti` | `1` or `0` | `1` |
| `soundScheme` | `classic`, `retro`, `bubble`, `crystal`, `spooky` | `classic` |
| `colorDonation`, etc. | Per-event HEX color, e.g. `colorRaid=%23FF8855` | theme/event palette |
| `durationDonation`, etc. | Per-event duration in seconds (`2–30`) | common `duration` |
| `fx` | `1` enables theme background details | `0` |
| `status` | `1` shows MiniChat connection state and queue in the overlay; `0` hides it | `1` |
| `debug` | `1` forces the status/queue indicator for troubleshooting | `0` |

Color and duration suffixes: `Donation`, `Subscription`, `GiftSubscription`, `Follow`, `Raid`, `Reward`, and `Other`. The minimum threshold applies to donations only. Alerts are shown **one at a time**; the queue is bounded, and repeated event IDs are ignored.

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

There are no npm package dependencies. The optional OBS Dock bridge uses Node.js 22's built-in WebSocket support and binds only to loopback. The GitHub Pages workflow deploys the static gallery on `main` once **Settings → Pages → GitHub Actions** is selected. A `v*` release tag produces a ZIP archive.

## Roadmap

- [x] Shared WebSocket engine, reconnects, queue, ThemeFX, alert builder, and demo.
- [x] All 39 theme assets are bundled and searchable in the builder; the first six stay first in the catalog.
- [x] Local OBS Dock for overlay settings, MiniChat status, test events and reconnect.
- [ ] Verify the Browser Source in OBS with real Minichat events using the six baseline themes.
- [ ] After that OBS check: add theme-specific styling for the other 33 themes and implement the fundraising goal, recent events/top-three block or ticker, and full-screen stingers.
- [ ] Visually check all 39 themes in OBS and confirm compatibility.

> Actual OBS verification requires OBS and Minichat installed on the streamer’s machine. This environment can verify the parser, queue, filters, URL settings, and mock-WebSocket retry/backoff logic with tests, but cannot launch OBS. See also the [Russian README](README.md).
