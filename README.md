<div align="center">

<img src="docs/cover.svg" alt="Minichat OBS Overlays — прозрачные алерты для стрима" width="100%">

**Прозрачные алерты для OBS на события MiniChat.** Донаты, подписки, фоллоу и рейды — в стиле темы твоего стрима, с очередью, звуком и конфетти.

[![проверки](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/actions/workflows/ci.yml/badge.svg)](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/actions/workflows/ci.yml)
[![лицензия](https://img.shields.io/github/license/cherdakmd/CHRDK_minichat_OVERLAYS?style=for-the-badge&label=лицензия)](LICENSE)
![темы](https://img.shields.io/badge/темы-6%20из%2039-9c8bff?style=for-the-badge)
![OBS](https://img.shields.io/badge/OBS-Browser%20Source-302E31?style=for-the-badge&logo=obsstudio&logoColor=white)
![зависимости](https://img.shields.io/badge/runtime-без%20зависимостей-69d9b5?style=for-the-badge)

### [🎛 Конструктор](#start) · [🧪 Демо и тесты](#demo) · [🎨 Темы](#themes) · [🔌 MiniChat API](#api) · [⚙ Синхронизация](#sync) · [❔ Помощь](#help)

**[💜 Автор — @cherdakmd](https://github.com/cherdakmd)** ·
[🟣 Twitch — @dedworkshop](https://www.twitch.tv/dedworkshop) ·
[✈️ Telegram — @cherdakmd](https://t.me/cherdakmd) ·
[💰 Поддержать](https://dalink.to/dedworkshop)

[README in English](README.en.md) · [Issues и идеи](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/issues) · [Темы MiniChat](https://github.com/cherdakmd/minichat_THEMES)

</div>

---

<a id="start"></a>

## 🚀 Запуск за 3 минуты

> Это статический проект: **Node.js и установка пакетов не нужны**. Открой конструктор с локального HTTP-сервера — он соберёт готовую ссылку для OBS.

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

<a id="demo"></a>

### 🧪 Демо и тест в OBS

- В конструкторе нажми **Донат / Подписка / Фоллоу / Рейд / Подарок / Награда** — события можно отправлять одно за другим, чтобы проверить очередь.
- В ссылке оверлея параметр `demo=1` показывает пример и **не подключается** к MiniChat. Для реального эфира конструктор выставляет `demo=0`.
- Для первого запуска в OBS оставь `debug=1`: увидишь статус соединения и число алертов в очереди. Удали параметр перед эфиром.
- Если используешь звук, включи у Browser Source **Control audio via OBS / Управлять звуком через OBS** и проверь микшер.

> GitHub Pages (если включить в **Settings → Pages → GitHub Actions**) отдаёт страницу по HTTPS. Браузер может заблокировать запрос к `ws://localhost` из HTTPS-страницы. Для живого MiniChat запускай конструктор локально и используй локальный HTTP URL; Pages-версия предназначена для демо.

<a id="themes"></a>

## 🎨 Шесть тем — один движок

На старте доступны **6 контрастных тем** из [minichat_THEMES](https://github.com/cherdakmd/minichat_THEMES). CSS, палитра и локальные шрифты идут рядом с оверлеем — внешние CDN не нужны.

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

Общий движок отвечает за подключение, повторное соединение, разбор событий и очередь; тема меняет внешний вид. Текущий набор — **первая шестерка из 39**. Инструмент синхронизации готов переносить остальные темы.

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
| **Параметры** | всё в URL — удобно сохранить отдельные настройки для разных сцен |

<a id="settings"></a>

### ⚙ Параметры URL

Конструктор формирует URL сам; основные значения можно задать и вручную:

| Параметр | Что меняет | По умолчанию |
|---|---|---|
| `theme` | `Neon`, `CRT`, `Space`, `Cyberpunk`, `Arcade`, `Matrix` | `Neon` |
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
| `debug` | показать статус соединения и очередь | `0` |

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

- **Нет подключения** — проверь, что MiniChat запущен и WebSocket слушает порт `4848`. Временно включи `debug=1`.
- **С GitHub Pages API недоступен** — это ограничение HTTPS → `ws://localhost`. Проверь оверлей с локального HTTP-сервера.
- **Нет звука** — активируй звук в конструкторе, разреши аудио для OBS Browser Source и посмотри на микшер.
- **Не видно алерт** — проверь включён ли тип, порог `min` и порядок событий в очереди.
- **Хочешь сообщить о проблеме** — создай [Issue](https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS/issues).

## 🗺 План

- [x] Общий движок: WebSocket, reconnect, парсер и последовательная очередь
- [x] Первый набор алертов и ThemeFX на 6 темах
- [x] Конструктор, живое превью и демо без MiniChat
- [ ] Проверка браузерного источника в OBS с реальным MiniChat
- [ ] Цель сбора с сохранением суммы и ручным редактированием
- [ ] Последние события и топ-3 донатеров (блок и тикер)
- [ ] Заставки «Скоро начнём», «Перерыв», «Конец стрима»
- [ ] Все 39 тем и публичная галерея GitHub Pages

## Для разработчиков

```text
.
├── index.html                 # конструктор / галерея тем
├── overlay.html               # прозрачный OBS Browser Source
├── assets/engine.js           # WebSocket, разбор событий, очередь
├── assets/overlay.js          # отрисовка алертов и ThemeFX
├── assets/builder.js          # настройки, URL и тестовые кнопки
├── assets/themefx.js / .css   # эффекты из minichat_THEMES
├── themes/                    # первая шестерка локальных стилей и шрифтов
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
