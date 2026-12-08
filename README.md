<div align="center">

<img src="docs/cover.svg" alt="Minichat OBS Overlays — прозрачные алерты для стрима" width="100%">

**Прозрачные алерты для OBS на события MiniChat.** Донаты, подписки, фоллоу и рейды — в стиле темы твоего стрима, с очередью, звуком и конфетти.

[![проверки](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/actions/workflows/ci.yml/badge.svg)](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/actions/workflows/ci.yml)
[![лицензия](https://img.shields.io/github/license/cherdakmd/CHRDK_minichat_OVERLAYS?style=for-the-badge&label=лицензия)](LICENSE)
![темы](https://img.shields.io/badge/темы-39-9c8bff?style=for-the-badge)
![OBS](https://img.shields.io/badge/OBS-Browser%20Source-302E31?style=for-the-badge&logo=obsstudio&logoColor=white)
![зависимости](https://img.shields.io/badge/runtime-без%20зависимостей-69d9b5?style=for-the-badge)

### [🌐 Открыть конструктор](https://cherdakmd.github.io/CHRDK_minichat_OVERLAYS/) · [🧪 Демо и тесты](#demo) · [🎨 Темы](#themes) · [🔌 MiniChat API](#api) · [🧩 OBS Dock](#dock) · [⚙ Синхронизация](#sync) · [❔ Помощь](#help)

**[💜 Автор — @cherdakmd](https://github.com/cherdakmd)** ·
[🟣 Twitch — @dedworkshop](https://www.twitch.tv/dedworkshop) ·
[✈️ Telegram — @cherdakmd](https://t.me/cherdakmd) ·
[💰 Поддержать](https://dalink.to/dedworkshop)

[README in English](README.en.md) · [Issues и идеи](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/issues) · [Темы MiniChat](https://github.com/cherdakmd/minichat_THEMES)

</div>

---

<a id="start"></a>

## 🚀 Запуск за 3 минуты

> Конструктор и оверлей — статические страницы без npm-пакетов. **Для OBS Dock и связи с OBS нужен Node.js 22+**: локальный мост запускается отдельной командой ниже.

| Шаг | Что делать |
|---|---|
| **1. Запусти конструктор** | В корне репозитория выполни `python3 -m http.server 8000 --bind 0.0.0.0` |
| **2. Открой страницу** | Перейди на [http://localhost:8000](http://localhost:8000) и выбери тему и события |
| **3. Проверь алерты** | Нажми тестовые кнопки под предпросмотром — MiniChat для этого не нужен |
| **4. Добавь в OBS** | Нажми **«Скопировать ссылку»** → в OBS: **Источники → + → Браузер** → вставь адрес |

Размер Browser Source — **1920 × 1080** (или под размер своего холста). Фон прозрачный — хромакей не нужен.

```bash
# открыть конструктор на этом компьютере
python3 -m http.server 8000 --bind 0.0.0.0
```

<a id="dock"></a>

### OBS Dock: статус и настройки оверлея

1. В OBS включи **Tools → WebSocket Server Settings**. Порт по умолчанию — `4455`; пароль можно оставить пустым или задать в OBS.
2. На Windows запусти `start.bat` двойным щелчком. Он проверит Node.js 22+, покажет адрес Dock и запустит локальный мост; если Node.js не найден или устарел, откроется страница установки. На macOS/Linux запусти из корня репозитория `npm run obs-panel`. `npm install` не нужен. Сервер слушает только `127.0.0.1:8765`; не закрывай окно, пока используешь Dock.
3. В OBS открой **View → Docks → Custom Browser Docks…**, создай Dock `MiniChat` с URL `http://127.0.0.1:8765/obs-panel.html`.
4. В Dock нажми **Подключить OBS**, введи пароль WebSocket, если он задан, и выбери Browser Source с `overlay.html`. Если источника ещё нет — добавь его вручную в OBS, затем нажми **Обновить список Browser Source**.
5. Управляй темой, типами событий, порогом доната, длительностью и эффектами; кнопки отправляют тестовые события или команду переподключения именно выбранному оверлею. Статус MiniChat виден в Dock и в самом оверлее (индикатор включён по умолчанию, его можно скрыть в настройках).

Dock не создаёт источники и не переключает сцены. Он находит Browser Source с `overlay.html` и меняет только параметры URL этого оверлея. Пароль OBS остаётся в памяти локального процесса и не записывается на диск. Для надёжной связи можно указать в Browser Source локальный URL `http://127.0.0.1:8765/overlay.html`; если оверлей загружается с другого сайта, OBS Browser Source может запросить разрешение на доступ к локальному мосту.

<a id="demo"></a>

### 🧪 Демо и тест в OBS

- В конструкторе нажми **Донат / Подписка / Фоллоу / Рейд / Подарок / Награда** — события можно отправлять одно за другим, чтобы проверить очередь.
- В ссылке оверлея параметр `demo=1` показывает пример и **не подключается** к MiniChat. Для реального эфира конструктор выставляет `demo=0`.
- Для первого запуска в OBS оставь `debug=1`: увидишь статус соединения и число алертов в очереди. Удали параметр перед эфиром.
- Если используешь звук, включи у Browser Source **Control audio via OBS / Управлять звуком через OBS** и проверь микшер.

#### Чек-лист OBS перед следующими этапами

1. Добавь Browser Source с демо-ссылкой и проверь прозрачность, позицию и звук.
2. По очереди выбери **Neon, CRT, Space, Cyberpunk, Arcade и Matrix**; отправь тестовый донат и ещё один Live-алерт в каждой теме, проверь шрифты, обрезку и очередь.
3. Выключи демо, подключи MiniChat, проверь живое событие, минимальный донат и переподключение после перезапуска MiniChat.
4. Только после этой проверки переходи к новым типам оверлеев; все 39 тем остаются доступными для отдельной визуальной проверки.

> GitHub Pages (если включить в **Settings → Pages → GitHub Actions**) отдаёт страницу по HTTPS. Браузер может заблокировать запрос к `ws://localhost` из HTTPS-страницы. Для живого MiniChat запускай конструктор локально и используй локальный HTTP URL; Pages-версия предназначена для демо.

<a id="themes"></a>

## 🎨 39 тем — один движок

В галерее конструктора доступны **все 39 тем** из [minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES). Поиск работает по названию, ID и описанию. CSS, палитры, иконки и локальные шрифты поставляются вместе с проектом — внешние CDN не нужны. Первые шесть (Neon, CRT, Space, Cyberpunk, Arcade и Matrix) остаются базовым набором для первоначальной проверки в OBS.

<div align="center">

<table>
<tr>
<td align="center" width="33%"><img src="themes/Neon/icon.svg" width="68" alt="Иконка Neon"><br><b>Neon</b><br><sub>неон и стекло</sub></td>
<td align="center" width="33%"><img src="themes/CRT/icon.svg" width="68" alt="Иконка CRT"><br><b>CRT</b><br><sub>телетекст и экран ЭЛТ</sub></td>
<td align="center" width="33%"><img src="themes/Space/icon.svg" width="68" alt="Иконка Space"><br><b>Space</b><br><sub>миссионный HUD</sub></td>
</tr>
<tr>
<td align="center"><img src="themes/Cyberpunk/icon.svg" width="68" alt="Иконка Cyberpunk"><br><b>Cyberpunk</b><br><sub>Night City и глитч</sub></td>
<td align="center"><img src="themes/Arcade/icon.svg" width="68" alt="Иконка Arcade"><br><b>Arcade</b><br><sub>пиксельная аркада</sub></td>
<td align="center"><img src="themes/Matrix/icon.svg" width="68" alt="Иконка Matrix"><br><b>Matrix</b><br><sub>зелёный терминал</sub></td>
</tr>
</table>

</div>

Общий движок отвечает за подключение, повторное соединение, разбор событий и очередь. Каталог и локальные ресурсы всех 39 тем синхронизированы; первые шесть имеют отдельные оформления алертов, остальные пока используют палитру и шрифты темы. Визуальная проверка в OBS ещё не проводилась. По заданному порядку сначала проверь Browser Source в OBS на первых шести темах, а уже затем переходи к полной стилизации оставшихся тем и новым типам оверлеев.

<a id="api"></a>

## 🔌 MiniChat API и события

По умолчанию оверлей подключается к **`ws://localhost:4848/Chat`**. Подключение повторяется автоматически с растущим интервалом, если MiniChat перезапустился или временно потерял связь.

| Событие | Что покажет алерт |
|---|---|
| `Donation` | имя, сумма, валюта и сообщение |
| `Subscription` | новый подписчик и текст события |
| `GiftSubscription` | подарочные подписки и их количество |
| `Follow` | новый фолловер |
| `Raid` | имя рейдера и количество зрителей |
| `Reward` и другие `Live` | награда или типизированное Live-событие |

`Message` распознаётся как событие транспорта, но обычное сообщение чата не превращается в алерт. Live-подтип читается из распространённых полей (`EventType`, `LiveType`, `SubType`, `Data.Type`, `Event.Type` и похожих обёрток). Если твоя версия MiniChat присылает другое поле, его можно добавить в `assets/engine.js`.

### Что уже умеет

| Возможность | Подробности |
|---|---|
| **Очередь** | несколько событий показываются последовательно; очередь ограничена, повторные ID не дублируются |
| **Фильтр** | минимальная сумма для доната, включение и отключение каждого типа |
| **Вид события** | общая длительность и индивидуальная длительность/цвет для каждого типа |
| **ThemeFX** | синтезированный Web Audio, 5 звуковых схем, конфетти в цвет события |
| **Конструктор** | живой предпросмотр, демо без API, тестовые кнопки, готовая ссылка для OBS |
| **OBS Dock** | статус MiniChat в панели и оверлее; настройки, тестовые события и переподключение |
| **Параметры** | всё в URL — удобно сохранить отдельные настройки для разных сцен |

<a id="settings"></a>

### ⚙ Параметры URL

Конструктор формирует URL сам; основные значения можно задать и вручную:

| Параметр | Что меняет | По умолчанию |
|---|---|---|
| `theme` | ID любой из 39 тем; первые в каталоге: `Neon`, `CRT`, `Space`, `Cyberpunk`, `Arcade`, `Matrix` | `Neon` |
| `demo` | `1` — демо без подключения, `0` — живой режим | `0` |
| `ws` | адрес `ws://` или `wss://` | `ws://localhost:4848/Chat` |
| `min` | минимальная сумма доната | `0` |
| `duration` | длительность алерта в секундах (`2–30`) | `6` |
| `types` | список типов через запятую | все |
| `sound`, `confetti` | включить или выключить ThemeFX (`1` / `0`) | `1` |
| `soundScheme` | `classic`, `retro`, `bubble`, `crystal`, `spooky` | `classic` |
| `colorRaid` | индивидуальный HEX-цвет типа (`%23` вместо `#`) | тема/тип |
| `durationRaid` | отдельная длительность для типа в секундах | `duration` |
| `fx` | декоративные фоновые детали темы | `0` |
| `status` | показать в кадре статус подключения к MiniChat и очередь (`1` / `0`) | `1` |
| `debug` | принудительно показать статус и очередь при отладке | `0` |

Поддерживаются суффиксы `Donation`, `Subscription`, `GiftSubscription`, `Follow`, `Raid`, `Reward`, `Other`. Минимальная сумма применяется только к донатам.

<a id="sync"></a>

## 🔄 Обновить темы из upstream

Скрипт переносит манифест, CSS, иконки, локальные шрифты и общий ThemeFX из checkout `minichat_THEMES` и обновляет каталог конструктора.

```bash
git clone https://github.com/cherdakmd/minichat_THEMES.git ../minichat_THEMES

# Первые шесть тем
python3 scripts/sync_themes.py --source ../minichat_THEMES

# Полный набор upstream (39 тем) и удаление остальных сгенерированных папок
python3 scripts/sync_themes.py --source ../minichat_THEMES --all --clean
```

Не синхронизируй непроверенный checkout: CSS и эффекты темы исполняются в Browser Source. Лицензии upstream и bundled fonts — в [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) и [`themes/`](themes/).

<a id="help"></a>

## ❔ Если что-то не работает

- **Нет подключения к MiniChat** — проверь, что MiniChat запущен и WebSocket слушает порт `4848`. Временно включи `debug=1` или посмотри статус в OBS Dock.
- **Dock не видит оверлей** — в OBS проверь, что Browser Source действительно открывает страницу `overlay.html`, и нажми «Обновить список Browser Source».
- **Статус Dock не обновляется** — не закрывай процесс `npm run obs-panel`, оставь Browser Source включённым и разреши ему доступ к локальному мосту, если OBS спросит.
- **С GitHub Pages API недоступен** — браузер может блокировать HTTPS → `ws://localhost`. Проверь оверлей с локального HTTP-сервера.
- **Нет звука** — активируй звук в конструкторе, разреши аудио для OBS Browser Source и посмотри на микшер.
- **Не видно алерт** — проверь включён ли тип, порог `min` и порядок событий в очереди.
- **Хочешь сообщить о проблеме** — создай [Issue](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/issues).

## 🗺 План

- [x] Общий движок: WebSocket, reconnect, парсер и последовательная очередь
- [x] Алерты и ThemeFX на базовых 6 темах
- [x] Конструктор, живое превью, тестовые события и поиск по галерее
- [x] Все 39 тем, иконок и локальных ресурсов включены в каталог
- [x] Локальная OBS Dock-панель: статус, настройки оверлея, тесты и переподключение
- [ ] Проверить Browser Source в OBS с реальным MiniChat на первых шести темах
- [ ] После OBS-проверки: полная стилизация оставшихся 33 тем, цель сбора, события/топ-3 и заставки
- [ ] Визуально пройти все 39 тем в OBS и подтвердить совместимость

## Для разработчиков

```text
.
├── index.html                 # конструктор / галерея тем
├── overlay.html               # прозрачный OBS Browser Source
├── obs-panel.html             # OBS Custom Browser Dock
├── start.bat                   # запуск локального OBS Dock на Windows
├── assets/engine.js           # WebSocket, разбор событий, очередь
├── assets/overlay.js          # отрисовка алертов и ThemeFX
├── assets/builder.js          # настройки, URL и тестовые кнопки
├── assets/obs-panel.js / .css # интерфейс OBS Dock
├── scripts/obs-control-server.js  # локальный мост OBS и overlay
├── scripts/obs-websocket-client.js # клиент obs-websocket v5
├── assets/theme-catalog.js    # поиск и фильтрация галереи
├── assets/themefx.js / .css   # эффекты из minichat_THEMES
├── themes/                    # 39 локальных стилей, иконок и шрифтов
├── scripts/sync_themes.py     # синхронизация тем из upstream
├── tests/                     # Node и Python тесты
└── .github/workflows/         # CI, GitHub Pages и ZIP-релизы
```

```bash
npm test
python3 -m unittest discover -s tests -p 'test_*.py'
npm run check
```

## 📄 Лицензия и автор

Код проекта — [MIT](LICENSE). ThemeFX и темы — см. оригинальную [лицензию minichat_THEMES](themes/MINICHAT_THEMES-LICENSE.txt); отдельные лицензии шрифтов перечислены в [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

---

<div align="center">

**Minichat OBS Overlays** · работает с [MiniChat](https://minichat.pro) · для [OBS Studio](https://obsproject.com/)

[⭐ Поставить звезду](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS) ·
[💰 Поддержать](https://dalink.to/dedworkshop) ·
[🟣 Twitch](https://www.twitch.tv/dedworkshop) ·
[✈️ Telegram](https://t.me/cherdakmd) ·
[🐛 Сообщить о баге](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/issues)

</div>
