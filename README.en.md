# Minichat OBS Overlays

**Transparent Browser Source alerts, fundraiser, Top Donors leaderboard, and a compact Recent Donations list for MiniChat and direct donation services.** Each module gets a separate OBS Browser Source and independent Dock settings. Top Donors counts only direct DonationAlerts and DonatePay donations, with a selectable ranking period. Recent Donations shows donor names and amounts from MiniChat, DonationAlerts, and DonatePay; it keeps up to 100 entries locally per source. Alert cards support 12 layouts plus width, surface, radius, padding, and per-element visibility alongside all 39 themes. Card-design changes appear in the builder preview immediately without reloading its iframe; each event can also use one of 15 entrance styles, each with three substyles. Real OBS validation is still pending.

- **Author:** [@cherdakmd](https://github.com/cherdakmd) · [Twitch](https://www.twitch.tv/dedworkshop) · [Telegram](https://t.me/cherdakmd) · [support](https://dalink.to/dedworkshop)
- **Minichat themes:** [github.com/cherdakmd/minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES)
- **Current phase:** alert engine, searchable 39-theme gallery, separate fundraiser, Top Donors, and Recent Donations modules. All four widgets use the selected theme palette; real OBS and MiniChat verification is still pending.
- **Live builder:** [cherdakmd.github.io/CHRDK_minichat_OVERLAYS](https://cherdakmd.github.io/CHRDK_minichat_OVERLAYS/)
- **Runtime:** the static builder and overlay need no CDN; the OBS Dock uses Node.js built-ins. The optional Windows desktop package bundles Electron and its local bridge.

## Quick start

### Try the builder

1. Open `index.html` from a local web server; do not use the builder page itself as an OBS source.
2. Pick a theme, set the donation threshold, choose event types, and configure effects.
3. Choose one of 12 alert-card layouts, tune its surface, width, radius, padding, and visible fields, then switch among **Alerts**, **Fundraiser**, **Top Donors**, and **Recent Donations**. Card-design changes update the preview immediately without reloading its iframe. Assign each event one of 15 entrance styles with three substyles, then use the test buttons to preview donations, subscriptions, and other events. The fundraiser demo controls title/amount/target/currency; Top Donors controls title, period, limit, currency, sort metric, and row template; Recent Donations controls title, row count, and compact-list template. Both donation-list previews use synthetic entries that are not saved. None of the previews connects to MiniChat or providers.
4. Click **Copy OBS link** to add the alerts Browser Source. Add fundraiser, Top Donors, and Recent Donations as separate Browser Sources in the OBS Dock; the builder does not overwrite those module links.

Run a local server from the repository root:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
# builder: http://localhost:8000/
```

Use the generated `http://localhost:8000/overlay.html?...` URL on the same machine as OBS. The HTTPS GitHub Pages gallery is intended for demos; browsers may block a connection from an HTTPS page to `ws://localhost` as mixed content. For a live Minichat connection, use the local HTTP version or a local page in OBS.

### Windows desktop app

The installable app bundles Electron and the local bridge, so streamers do not need to install Node.js separately. On first launch, a setup wizard guides OBS connection, optional donation-service setup, and copying the active Browser Source URL. The **Copy OBS link** button copies the active module; choose the Fundraiser, Top Donors, or Recent Donations tab for those links.

- `v*` releases include a `MiniChat OBS Overlays-…-Setup.exe` installer and a portable `…-Portable.exe` build.
- To build on Windows with Node.js 22.12+, run `npm ci`, then `npm run app:dev` to launch or `npm run dist:win` to create the `.exe` files under `dist/`.
- The app binds the local bridge to `127.0.0.1:8765`. Use only one local Dock instance at a time; do not launch `start.bat` alongside the app. OAuth pages open in the system browser, and local service secrets are held in memory, not saved to files.
- The Windows executables are currently unsigned and may trigger a SmartScreen warning. DonationAlerts/DonatePay forward cash donations; Twitch OAuth/EventSub and experimental VK Video Live CodeFlow/PubSub/WebHook add live events. VK normalizes known follow, subscription/gift, raid, and channel-point event types, but the current VK contract and payloads have not been verified on a real account. The inspected catalog did not expose a dedicated cash-donation event, and points are not money. Integrations are mock-tested only.

### OBS setup

- Source: **Browser**.
- Width and height: **1920 × 1080** (or your canvas size).
- The page background is transparent; no chroma key is needed.
- To hear ThemeFX, enable **Control audio via OBS** and check the source in the OBS mixer/monitoring.
- Leave **Shutdown source when not visible** disabled if you want the WebSocket to stay connected. The engine reconnects automatically after a close.

**Quick OBS smoke test:** use the builder's **Alerts**, **Fundraiser**, synthetic **Top Donors**, and synthetic **Recent Donations** demos, then add four Browser Sources in OBS: alerts, fundraiser, Top Donors, and Recent Donations. Check transparency, placement, styling, and audio; verify fundraiser progress/manual controls, the leaderboard period/test/reset controls, and the recent list row-limit/test/reset controls. Confirm MiniChat events do not enter Top Donors, while direct DonationAlerts/DonatePay donations do; Recent Donations should accept MiniChat and provider donations. Turn demo off, verify one matching-currency fundraiser increment, reconnect after restarting MiniChat, and remove `debug=1` before going live.

### OBS Dock: overlay settings and MiniChat status

1. In OBS, enable **Tools → WebSocket Server Settings**. The default WebSocket port is `4455`; set a password there if desired.
2. On Windows, double-click `start.bat`. It checks for Node.js 22+, prints the Dock URL, and starts the local bridge; if Node is missing or too old, it opens the installation page. On macOS/Linux, run `npm run obs-panel` from the repository root. No `npm install` is needed. The server binds to `127.0.0.1:8765`; keep its window open while using the Dock.
3. In OBS, open **View → Docks → Custom Browser Docks…** and add a dock named `MiniChat` with URL `http://127.0.0.1:8765/obs-panel.html`.
4. In OBS, add four separate Browser Sources with **Local file** unchecked: `http://127.0.0.1:8765/overlay.html?type=alerts`, `http://127.0.0.1:8765/overlay.html?type=fundraiser`, `http://127.0.0.1:8765/overlay.html?type=top-donors`, and `http://127.0.0.1:8765/overlay.html?type=recent-donations`.
5. Click **Connect OBS**, enter the WebSocket password if configured, then bind each source in its own Dock tab: **Notifications**, **Fundraiser**, **Top Donors**, and **Recent Donations**. Each module has its own URL, status, and settings; the Dock adds local control parameters when you select the source.
6. Every module now has shared **Settings** and **Design** tabs plus a live demo preview using synthetic data only—it does not connect to MiniChat/providers or save sample events. In **Notifications**, configure one of 12 card layouts, width, surface, spacing, visible fields, event filters, threshold, duration, and per-event entrance animations (15 styles × 3 substyles). For **Fundraiser**, set its title, target, currency, and source-aware auto-counting; the designer controls layout, progress, fonts, and presets. For **Top Donors**, set the title, period (24 hours / 7 days / 30 days / all time), currency, and row count; choose sorting by donated amount or donation count, a row template, and whether rank/count are shown. For **Recent Donations**, choose its title, 3/5/10 rows, and a compact-list template. It shows donor names and amounts only, stays static, and is never a ticker. Alerts, Fundraiser, and Recent Donations can use MiniChat plus platforms, platforms only (no MiniChat), or MiniChat only; Top Donors always uses direct DonationAlerts/DonatePay events.
7. The fundraiser designer includes tabs for elements, indicator, fonts, and presets; a live preview; horizontal/vertical layouts; 18 built-in presets; and saved presets with JSON import/export. **Game Background** only changes the Dock preview.

The Dock does not create sources or control scenes: add all four Browser Sources manually. Each module tab binds an independent URL and settings. Fundraiser progress and presets are stored per source. To prevent MiniChat and direct provider donations from being counted twice in alerts, fundraising, or Recent Donations, enable **Ignore MiniChat donations in this Browser Source** in the relevant module and click **Apply to OBS**. The filter is scoped to MiniChat events only, so direct donations stay enabled. Top Donors has its own local history (up to 5,000 recent events per Browser Source); it groups by donor name and currency and supports rolling periods of 24 hours, 7 days, 30 days, or all time. Recent Donations stores up to 100 recent entries per source and shows each donor name and amount. It accepts MiniChat and direct provider events, preserves each donation currency, and displays 3, 5, or 10 rows. The OBS password and provider credentials stay in local process memory. Use the same-origin localhost URLs above for the most reliable connection.

#### DonationAlerts, DonatePay, Twitch, and VK Video Live connections

**Where to connect donation platforms:** start the local OBS Dock (`start.bat` on Windows or `npm run obs-panel` on macOS/Linux), click **Connect platforms** in the header, then use the **Event Services** card. These are direct integrations—MiniChat is not required. After authorizing DonationAlerts/DonatePay, select **Platforms only — no MiniChat** in the target Browser Source settings. GitHub Pages and the public builder preview do not accept credentials; keep the local bridge running. The latest 30 accepted events appear below the providers for troubleshooting and stay in memory only.

1. **DonationAlerts:** create an OAuth app and register the exact callback shown in the Dock (default: `http://127.0.0.1:8765/api/donations/donationalerts/callback`). MiniChat's `http://localhost:42424/DonationAlerts` callback belongs to a different process and cannot be reused. The Dock opens `/auth/login`, then sends a nested `/oauth/authorize` URL back to its own callback. Grant only `oauth-user-show` and `oauth-donation-subscribe`; `oauth-donation-index` is not requested because account history is not imported. Click **Connect DonationAlerts**, enter the app Client ID/Secret, and approve access.
2. **DonatePay:** click **Connect DonatePay** and enter an API token in its advanced setting. Use the API token from your account—not your password or a widget URL.
3. **Twitch:** create an OAuth app in Twitch Developer Console and register the Dock callback (normally `http://127.0.0.1:8765/api/providers/twitch/callback`) plus a Website URL. MiniChat's `http://localhost:42424/Twitch` callback belongs to MiniChat and does not work for this Dock. Enter the Client ID/Secret and exact channel login; authorize the channel owner. The Dock requests only `moderator:read:followers`, `channel:read:subscriptions`, and `channel:read:redemptions` for EventSub—not chat or moderation permissions. EventSub over WebSocket forwards follows, subscriptions/gifts, incoming raids, and channel-point redemptions.
4. **VK Video Live (experimental):** create a DevAPI app, register the exact callback shown in the Dock (default: `http://127.0.0.1:8765/api/providers/vklive/callback`), and enter its Client ID/Secret. Click **Connect VK Video Live** and authorize the account that owns the channel. The prototype uses CodeFlow with the `channel:points` scope and PubSub WebSocket, subscribing to available `info`/`channel_points` topics (private topics only when VK grants a token). Candidate event names from community implementations, not verified on a real account, include follow create/delete, subscription create/renew/change/delete, subscription gift buy/give, raids, channel-point reward demands, and stream-state/record notifications. Stream-state events may appear as generic live alerts; the app does not call stream-control methods. For WebHooks, enable the required permissions and event types in DevAPI, set a public HTTPS `web-push URL` that your own reverse proxy/tunnel routes to the local receiver shown in the Dock, and save the `App signature key` (not the Client Secret) in the Dock. The bridge verifies `sha256(event + key)` and the linked CodeFlow user's ID; the local server does not make itself public. Do not share the key. The app does not subscribe to regular chat or control the stream.
5. **VK rewards are not cash donations:** the VK event catalog we could inspect did not list a dedicated cash-donation event. Channel-point redemptions become **Reward** alerts; they do not add money to the fundraiser or Top Donors. Use DonationAlerts or DonatePay for cash donations.
6. DonationAlerts and DonatePay forward cash donations to active alerts, fundraiser, Top Donors, and Recent Donations sources. Twitch and VK Video Live can trigger live-event alerts; only cash donations from DonationAlerts/DonatePay count toward the fundraiser and cash Top Donors, with matching currencies; Recent Donations lists cash donations from MiniChat and both providers. VK channel-point rewards remain non-monetary. Demo overlays do not receive live provider events.
7. If MiniChat already forwards the same donations, enable **Ignore MiniChat donations in this Browser Source** in the relevant module tab and click **Apply to OBS**. The setting is per source; other MiniChat events continue to work.
8. OAuth secrets, tokens, and the WebHook App signature key stay only in local bridge memory; stopping the bridge or disconnecting VK clears the WebHook key. Reauthorize services and re-enter the key when needed. Do not paste secrets into URLs, chat, or source files.

> **Verification status:** DonationAlerts/DonatePay, Twitch, and VK Video Live have mock tests, but real accounts, OAuth apps, and live OBS events have not been tested. Access to current official VK DevAPI documentation could not be verified; transport, OAuth permissions, and payloads were checked only against the [community docs archive](https://github.com/acylut88/live_vkvideo_ru__API_docs), [Ettychel's event list](https://github.com/Ettychel/vkpl-server-client/tree/d72acc2a6dc5af60d3fdfaecd2adcd09691c0cef), and independent [PointAuc](https://github.com/Pointauc/pointauc_frontend/tree/7d166f3cf9e0057d6708f0e38c3f1700cc2f4579) / [ODA](https://github.com/OpenDonationAssistant/oda-widget-page/tree/c2d2a980554ee2169b0df3221e23cb40bd782eda) implementations. These are community sources; Ettychel references legacy VK Play domains. There is no confirmed complete event list or real credential/live-event validation. Keep the VK PubSub/WebHook prototype experimental until verified against the current official contract and a real channel. VK cash donations are not implemented because a dedicated cash-donation event could not be confirmed; channel-point rewards are not money.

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
| `type` | `alerts`, `fundraiser`, `top-donors`, or `recent-donations` | `alerts` |
| `sourceMode` | `both` — MiniChat and connected services; `providers` — direct platforms only, no MiniChat; `minichat` — MiniChat only. Top Donors always uses `providers` | `both` |
| `topPeriod` | leaderboard period: `day`, `week`, `month`, or `all` (rolling 24h / 7d / 30d / all time) | `week` |
| `topLimit` | leaderboard rows: `3`, `5`, or `10` | `3` |
| `topCurrency` | currency included in the Top Donors ranking | `₽` |
| `recentLimit` | Recent Donations rows: `3`, `5`, or `10` | `5` |
| `goalTitle` | Fundraiser label (up to 80 characters) | `Цель стрима` |
| `goalTarget` / `goalCurrent` | Target (`1–1,000,000,000`) and initial amount (`0–1,000,000,000`) | `10000` / `0` |
| `goalCurrency` | Fundraiser currency; only matching donations count | `₽` |
| `goalAuto` | `1` adds new MiniChat and connected-provider donations, `0` disables auto-counting | `1` |
| `goalDesign`, `goalLayout`, other `goal*` fields | style, layout, card, indicator, fonts, and note; generated by the Dock designer | theme / horizontal / designer values |
| `demo` | `1` — demo alerts/fundraiser/recent donations; `0` — live. A regular `top-donors` source uses direct events; builder previews show synthetic, non-persistent rows | `0` |
| `ws` | WebSocket URL; `ws://` and `wss://` only | `ws://localhost:4848/Chat` |
| `min` | Minimum donation amount | `0` |
| `duration` | Common alert duration in seconds (`2–30`) | `6` |
| `animation<Kind>` / `animationVariant<Kind>` | Per-event style and substyle; 15 styles (`flash`, `cloud`, `lightning`, `slide`, `drop`, `rise`, `pop`, `zoom`, `glitch`, `spin`, `flip`, `ripple`, `dissolve`, `bounce`, `spotlight`), each with three substyles | donation: `flash` / `double`; subscription: `cloud` / `puff` |
| `types` | Comma-separated enabled types | all types |
| `sound` / `confetti` | `1` or `0` | `1` |
| `soundScheme` | `classic`, `retro`, `bubble`, `crystal`, `spooky` | `classic` |
| `volume` | ThemeFX volume (`0–100`) | `70` |
| `alertScale` | Alert scale in percent (`50–150`) | `100` |
| `alertPosition` | `top`, `center`, or `bottom` | `bottom` |
| `alertAlign` | `left`, `center`, or `right` | `center` |
| `alertLayout` | card layout: `classic`, `compact`, `banner`, `centered`, `bubble`, `minimal`, `poster`, `split`, `glass`, `ticket`, `terminal`, or `stacked` | `classic` |
| `alertWidth` | card width in CSS pixels (`380–960`) | `640` |
| `alertSurface` | `theme`, `glass`, `solid`, or `outline` | `theme` |
| `alertRadius`, `alertPadding` | radius (`0–40` px) and inner spacing (`10–48` px); omitted values follow the layout preset | layout preset |
| `showAlertMessage`, `showAlertAmount`, `showAlertBadge`, `showAlertFooter`, `showAlertBrand`, `showAlertEyebrow` | show the message, amount, badge, footer, MiniChat brand, and event heading (`1` / `0`) | all `1` |
| `colorDonation`, etc. | Per-event HEX color, e.g. `colorRaid=%23FF8855` | theme/event palette |
| `durationDonation`, etc. | Per-event duration in seconds (`2–30`) | common `duration` |
| `fx` | `1` enables theme background details | `0` |
| `status` | `1` shows source mode/state and queue for widgets; hidden in Top Donors | `1` |
| `ignoreMinichatDonations` | `1` ignores MiniChat donations in `both` mode when the same services are connected directly; other MiniChat events still work | `0` |
| `debug` | `1` forces the status/queue indicator for troubleshooting | `0` |

Color and duration suffixes: `Donation`, `Subscription`, `GiftSubscription`, `Follow`, `Raid`, `Reward`, and `Other`. The minimum threshold applies to donation alerts from MiniChat and connected services; fundraiser mode counts each new positive donation in the selected currency regardless of alert filters. Top Donors only counts direct DonationAlerts/DonatePay events and excludes MiniChat. Recent Donations lists donor names and amounts from MiniChat and direct providers, preserving each donation currency. Alerts are shown **one at a time**; the queue is bounded, and repeated event IDs are ignored.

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

The static builder and OBS overlay have no runtime package dependencies. The optional OBS Dock bridge uses Node.js 22's built-in WebSocket support for OBS, DonationAlerts/DonatePay, Twitch EventSub, and the experimental VK Video Live PubSub integration; it binds only to loopback. The optional VK WebHook receiver needs a user-managed public HTTPS reverse proxy/tunnel. Desktop packaging uses Electron and electron-builder as development dependencies. Provider credentials remain in process memory. The GitHub Pages workflow deploys the static gallery on `main` once **Settings → Pages → GitHub Actions** is selected. A `v*` release tag produces the source ZIP plus Windows installer and portable executables.

## Roadmap

- [x] Shared WebSocket engine, reconnects, queue, ThemeFX, alert builder, and demo.
- [x] All 39 theme assets are bundled and searchable in the builder; the first six stay first in the catalog.
- [x] Local OBS Dock with independent Browser Source bindings/settings for alerts, fundraiser, Top Donors, and Recent Donations.
- [x] Direct DonationAlerts OAuth and DonatePay API connections through the loopback bridge; provider events are mock-tested.
- [x] Twitch OAuth/EventSub over WebSocket for channel follows, subscriptions/gifts, incoming raids, and channel-point redemptions; mock-tested.
- [x] Experimental VK Video Live CodeFlow OAuth, PubSub/WebHook prototype, and normalization for known follow/subscription/gift/raid/points events; mock-tested, not verified against a real VK contract.
- [x] Separate fundraiser widget with matching-currency donations from MiniChat and connected services, manual corrections and per-source progress persistence.
- [x] Top Donors leaderboard for direct DonationAlerts/DonatePay events, with selectable periods, currency, rank limit, local history, and replay protection.
- [x] Recent Donations widget with donor names, amounts, MiniChat/provider event support, configurable row limit, local history, and replay protection.
- [ ] Verify DonationAlerts, DonatePay, Twitch, and VK Video Live with real service accounts and live OBS events.
- [ ] Confirm real VK PubSub payloads on a channel and check whether a dedicated cash-donation event becomes available.
- [ ] Revisit Boosty if a stable documented realtime event API becomes available.
- [x] Add theme-specific alert and fundraiser card skins for all 39 themes, plus a four-mode builder preview with non-persistent synthetic Top Donors and Recent Donations rows.
- [ ] Verify all Browser Sources in OBS with real MiniChat and provider events.
- [ ] Consider additional event types, tickers, or full-screen stingers.
- [ ] Visually check all 39 themes in OBS and confirm compatibility.

> Actual OBS verification requires OBS and Minichat installed on the streamer’s machine. This environment can verify the parser, queue, filters, URL settings, and mock-WebSocket retry/backoff logic with tests, but cannot launch OBS. See also the [Russian README](README.md).
