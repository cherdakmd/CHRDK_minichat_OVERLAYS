const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../assets/engine.js');

const catalog = [
  { id: 'Neon', accentColor: '#FF3EF0', backgroundColor: '#080C1E', backgroundOpacity: 55 },
  { id: 'Arcade', accentColor: '#FFD700', backgroundColor: '#080418', backgroundOpacity: 62 },
];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for the expected test state.');
    await delay(5);
  }
}

test('normalizes direct Donation and keeps the amount, currency and message', () => {
  const event = Engine.normalizeEvent({
    Type: 'Donation',
    GUID: 'don-1',
    UserName: 'Алиса',
    Amount: '1 234,50',
    Currency: 'RUB',
    Message: 'На свет и хорошие идеи',
  });

  assert.equal(event.kind, 'donation');
  assert.equal(event.name, 'Алиса');
  assert.equal(event.amount, 1234.5);
  assert.equal(event.currency, '₽');
  assert.equal(event.message, 'На свет и хорошие идеи');
  assert.equal(event.id, 'don-1');
});

test('normalizes direct-provider donations for alerts and matching-currency fundraiser counting', () => {
  const rubleDonation = Engine.normalizeEvent({
    provider: 'donatepay', id: 'donatepay:123', kind: 'donation', name: 'Ника', amount: 125.5, currency: 'RUB', message: 'На сбор', createdAt: '2026-11-30T12:15:00.000Z',
  }, { currency: '₽' });
  assert.equal(rubleDonation.kind, 'donation');
  assert.equal(rubleDonation.currency, '₽');
  assert.equal(rubleDonation.amount, 125.5);
  assert.equal(rubleDonation.name, 'Ника');
  assert.equal(rubleDonation.provider, 'donatepay');
  assert.equal(rubleDonation.createdAt, '2026-11-30T12:15:00.000Z');

  const fundraiser = new Engine.FundraiserProgress({ current: 10, currency: '₽' });
  assert.equal(fundraiser.countDonation(rubleDonation), true);
  assert.equal(fundraiser.current, 135.5);
  assert.equal(fundraiser.countDonation(rubleDonation), false);

  const euroDonation = Engine.normalizeEvent({
    provider: 'donationalerts', id: 'donationalerts:124', kind: 'donation', name: 'Оля', amount: 50, currency: 'EUR', message: 'Спасибо',
  }, { currency: '₽' });
  assert.equal(euroDonation.currency, '€');
  assert.equal(fundraiser.countDonation(euroDonation), false);
  assert.equal(fundraiser.current, 135.5);
});

test('MiniChat donation filtering is source-aware and direct-provider donations remain deduplicated', () => {
  const options = { currency: '₽', ignoreMinichatDonations: true };
  const minichatDonation = {
    Type: 'Live', EventType: 'Donation', GUID: 'da-test-701', UserName: 'Лена', Amount: 330.75, Currency: 'RUB',
  };
  assert.equal(Engine.normalizeRoutedEvent(minichatDonation, 'minichat', options), null);
  assert.equal(Engine.normalizeRoutedEvent(minichatDonation, 'minichat', { ...options, ignoreMinichatDonations: false }).kind, 'donation');
  assert.equal(Engine.normalizeRoutedEvent({ Type: 'Live', EventType: 'Follow', UserName: 'Лена' }, 'minichat', options).kind, 'follow');

  const providerDonation = {
    provider: 'donationalerts', id: 'donationalerts:da-test-701', kind: 'donation',
    name: 'Лена', amount: 330.75, currency: 'RUB', message: 'Спасибо!',
  };
  const normalizedProviderEvent = Engine.normalizeRoutedEvent(providerDonation, 'provider', options);
  assert.equal(normalizedProviderEvent.kind, 'donation');
  assert.equal(normalizedProviderEvent.id, providerDonation.id);

  const progress = new Engine.FundraiserProgress({ current: 0, currency: 'RUB' });
  assert.equal(progress.countDonation(normalizedProviderEvent, 1000), true);
  assert.equal(progress.countDonation(normalizedProviderEvent, 1001), false);
  assert.equal(progress.current, 330.75);
});

test('normalizes Twitch EventSub notifications as provider live events', () => {
  const twitchEvent = {
    provider: 'twitch', id: 'twitch:gift-1', kind: 'giftSubscription', name: 'Streamer',
    message: '', count: 3, customLabel: '1000', sourceType: 'Twitch', createdAt: '2026-12-01T12:00:00Z',
  };
  const normalized = Engine.normalizeRoutedEvent(twitchEvent, 'provider', { currency: '₽' });
  assert.equal(normalized.provider, 'twitch');
  assert.equal(normalized.kind, 'giftSubscription');
  assert.equal(normalized.id, twitchEvent.id);
  assert.equal(normalized.name, 'Streamer');
  assert.equal(normalized.count, 3);
  assert.equal(normalized.customLabel, '1000');
  assert.equal(normalized.sourceType, 'Twitch');
  assert.equal(normalized.createdAt, twitchEvent.createdAt);
});

test('normalizes Live subtypes from common Minichat envelope shapes', () => {
  const cases = [
    [{ Type: 'Live', EventType: 'Subscription', UserName: 'Иван' }, 'subscription'],
    [{ Type: 'Live', Data: { Type: 'GiftSubscription', UserName: 'Мария', GiftCount: 2 } }, 'giftSubscription'],
    [{ Type: 'Live', Event: { Type: 'Follow', UserName: 'Лена' } }, 'follow'],
    [{ Type: 'Live', LiveType: 'Raid', UserName: 'Pixel', ViewerCount: 42 }, 'raid'],
    [{ Type: 'Live', LiveEvent: { Type: 'Follow', UserName: 'Саша' } }, 'follow'],
    [{ Type: 'Live', Data: { Type: 'Reward', UserName: 'Рома', RewardName: 'Выбор игры' } }, 'reward'],
    [{ Type: 'Live', EventType: 'CommunityMoment', UserName: 'Гость' }, 'other'],
  ];
  for (const [payload, kind] of cases) {
    assert.equal(Engine.normalizeEvent(payload).kind, kind);
  }
});

test('ignores chat Message frames but accepts an event wrapper carrying an event type', () => {
  assert.equal(Engine.normalizeEvent({ Type: 'Message', UserName: 'viewer', Text: 'hello chat' }), null);
  assert.equal(Engine.normalizeEvent({ Type: 'Message', EventType: 'Follow', UserName: 'viewer' }).kind, 'follow');
});

test('parses JSON batches and nested payloads', () => {
  const parsed = Engine.parseFrame(JSON.stringify({
    Events: [
      { Type: 'Live', EventType: 'Follow', UserName: 'A' },
      { Type: 'Live', EventType: 'Raid', UserName: 'B' },
    ],
  }));
  assert.equal(parsed.length, 2);
  assert.equal(Engine.normalizeEvent(parsed[0]).kind, 'follow');
  assert.equal(Engine.normalizeEvent(parsed[1]).kind, 'raid');
  assert.deepEqual(Engine.parseFrame('{not-json'), []);
});

test('reads and clamps query-string settings, theme, type colors and event-specific duration', () => {
  const config = Engine.readConfig(
    '?theme=Arcade&demo=1&min=-10&duration=100&durationRaid=9&colorRaid=%23FF8855&types=donation,raid&sound=0&confetti=0&ws=javascript%3Aalert(1)',
    catalog,
  );
  assert.equal(config.themeId, 'Arcade');
  assert.equal(config.demo, true);
  assert.equal(config.minAmount, 0);
  assert.equal(config.durationMs, 30000);
  assert.equal(config.typeDurations.raid, 9000);
  assert.equal(config.typeColors.raid, '#FF8855');
  assert.equal(config.enabledTypes.has('donation'), true);
  assert.equal(config.enabledTypes.has('follow'), false);
  assert.equal(config.enabledTypes.has('other'), false);
  assert.equal(Engine.normalizeKind('Other'), 'other');
  assert.equal(Engine.readConfig('?types=other', catalog).enabledTypes.has('other'), true);
  assert.equal(config.sound, false);
  assert.equal(config.confetti, false);
  assert.equal(config.wsUrl, Engine.DEFAULT_WS);
  const defaults = Engine.readConfig('', catalog);
  assert.equal(defaults.status, true);
  assert.equal(defaults.ignoreMinichatDonations, false);
  assert.equal(Engine.readConfig('?ignoreMinichatDonations=1', catalog).ignoreMinichatDonations, true);
  assert.equal(Engine.readConfig('?ignoreMinichatDonations=0', catalog).ignoreMinichatDonations, false);
  assert.equal(defaults.durationMs, 6000);
  assert.equal(defaults.soundVolume, 70);
  assert.equal(defaults.maxQueue, 20);
  assert.equal(defaults.exitMs, 380);
  assert.equal(defaults.alertScale, 1);
  assert.equal(defaults.alertPosition, 'bottom');
  assert.equal(defaults.alertAlign, 'center');
  assert.equal(defaults.widgetType, 'alerts');
  assert.equal(defaults.eventSourceMode, 'both');
  assert.equal(Engine.readConfig('?sourceMode=providers', catalog).eventSourceMode, 'providers');
  assert.equal(Engine.readConfig('?sourceMode=minichat', catalog).eventSourceMode, 'minichat');
  assert.equal(Engine.readConfig('?sourceMode=untrusted', catalog).eventSourceMode, 'both');
  assert.equal(defaults.topDonorsPeriod, 'week');
  assert.equal(defaults.topDonorsLimit, 3);
  assert.equal(defaults.topDonorsCurrency, '₽');
  assert.equal(defaults.topDonorsTitle, 'Топ донатеров');
  assert.equal(defaults.topDonorsMetric, 'amount');
  assert.equal(defaults.topDonorsLayout, 'compact');
  assert.equal(defaults.topDonorsShowRank, true);
  assert.equal(defaults.topDonorsShowCount, true);
  assert.equal(defaults.recentDonationsLimit, 5);
  assert.equal(defaults.recentDonationsTitle, 'Последние донаты');
  assert.equal(defaults.recentDonationsLayout, 'compact');
  assert.equal(defaults.fundraiserTarget, 10000);
  assert.equal(defaults.fundraiserCurrent, 0);
  assert.equal(defaults.fundraiserCurrency, '₽');
  assert.equal(defaults.fundraiserAuto, true);
  assert.equal(defaults.fundraiserDesign, 'theme');
  assert.equal(defaults.fundraiserLayout, 'horizontal');
  assert.equal(defaults.fundraiserWidth, 740);
  assert.equal(defaults.fundraiserTitlePosition, 'top');
  assert.equal(defaults.fundraiserProgressPosition, 'below');
  assert.equal(defaults.fundraiserValueFormat, 'amount-target');
  assert.equal(defaults.fundraiserCountdownMode, 'hidden');
  assert.equal(defaults.fundraiserPanel, true);
  assert.equal(defaults.fundraiserIndicatorHeight, 14);
  const fundraiser = Engine.readConfig('?type=fundraiser&goalTitle=%D0%9D%D0%B0%20%D0%BC%D0%B8%D0%BA%D1%80%D0%BE%D1%84%D0%BE%D0%BD&goalTarget=50000&goalCurrent=1200&goalCurrency=USD&goalAuto=0', catalog);
  assert.equal(fundraiser.widgetType, 'fundraiser');
  assert.equal(fundraiser.fundraiserTitle, 'На микрофон');
  assert.equal(fundraiser.fundraiserTarget, 50000);
  assert.equal(fundraiser.fundraiserCurrent, 1200);
  assert.equal(fundraiser.fundraiserCurrency, '$');
  assert.equal(fundraiser.fundraiserCurrencyInput, 'USD');
  assert.equal(fundraiser.fundraiserAuto, false);
  const leaderboardConfig = Engine.readConfig('?type=top-donors&topPeriod=month&topLimit=5&topCurrency=USD&topTitle=%20Community%20top%20&topMetric=count&topLayout=cards&topRank=0&topCount=0', catalog);
  assert.equal(leaderboardConfig.widgetType, 'top-donors');
  assert.equal(leaderboardConfig.topDonorsPeriod, 'month');
  assert.equal(leaderboardConfig.topDonorsLimit, 5);
  assert.equal(leaderboardConfig.topDonorsCurrency, '$');
  assert.equal(leaderboardConfig.topDonorsTitle, 'Community top');
  assert.equal(leaderboardConfig.topDonorsMetric, 'count');
  assert.equal(leaderboardConfig.topDonorsLayout, 'cards');
  assert.equal(leaderboardConfig.topDonorsShowRank, false);
  assert.equal(leaderboardConfig.topDonorsShowCount, false);
  assert.equal(leaderboardConfig.eventSourceMode, 'providers');
  assert.equal(Engine.readConfig('?type=top-donors&sourceMode=minichat', catalog).eventSourceMode, 'providers');
  assert.equal(Engine.readConfig('?type=top-donors&demo=1', catalog).demo, false);
  const recentDonationsConfig = Engine.readConfig('?type=recent-donations&recentLimit=10&recentTitle=%20Recent%20&recentLayout=minimal&demo=1', catalog);
  assert.equal(recentDonationsConfig.widgetType, 'recent-donations');
  assert.equal(recentDonationsConfig.recentDonationsLimit, 10);
  assert.equal(recentDonationsConfig.recentDonationsTitle, 'Recent');
  assert.equal(recentDonationsConfig.recentDonationsLayout, 'minimal');
  assert.equal(recentDonationsConfig.eventSourceMode, 'both');
  assert.equal(Engine.readConfig('?type=recent-donations&sourceMode=providers', catalog).eventSourceMode, 'providers');
  assert.equal(recentDonationsConfig.demo, true);
  assert.equal(Engine.readConfig('?type=recent-donations&recentLimit=99', catalog).recentDonationsLimit, 5);
  assert.equal(Engine.readConfig('?type=top-donors&topPeriod=year&topLimit=99', catalog).topDonorsPeriod, 'week');
  assert.equal(Engine.readConfig('?type=top-donors&topPeriod=year&topLimit=99', catalog).topDonorsLimit, 3);
  assert.equal(Engine.readConfig('?goalCurrency=RUB&goalCurrencyDisplay=code', catalog).fundraiserCurrencyDisplay, 'code');
  const styledGoal = Engine.readConfig('?goalDesign=custom&goalLayout=vertical&goalWidth=1200&goalTitlePosition=bottom&goalTitleAlign=right&goalProgressPosition=inside&goalValueFormat=amount-target-percent&goalCountdownMode=deadline&goalDeadline=1800000000000&goalCardBorder=0&goalCardBorderWidth=12&goalCardRadius=72&goalPanel=0&goalPanelColor=%23abcdef&goalPanelOpacity=-10&goalIndicatorHeight=2&goalIndicatorRadius=60&goalIndicatorBorder=0&goalIndicatorBorderWidth=11&goalTrackColor=%23abcdef&goalGradient=0&goalFillColor=%23010203&goalFillEndColor=%23040506&goalGradientAngle=450&goalTitleFont=mono&goalTitleSize=100&goalTitleWeight=200&goalTitleColor=%23000000&goalValueFont=system&goalValueSize=5&goalValueWeight=950&goalValueColor=%23fff&goalShowNote=0', catalog);
  assert.equal(styledGoal.fundraiserDesign, 'custom');
  assert.equal(styledGoal.fundraiserLayout, 'vertical');
  assert.equal(styledGoal.fundraiserWidth, 1000);
  assert.equal(styledGoal.fundraiserTitlePosition, 'bottom');
  assert.equal(styledGoal.fundraiserTitleAlign, 'right');
  assert.equal(styledGoal.fundraiserProgressPosition, 'inside');
  assert.equal(styledGoal.fundraiserValueFormat, 'amount-target-percent');
  assert.equal(styledGoal.fundraiserDeadline, 1800000000000);
  assert.equal(styledGoal.fundraiserCardBorder, false);
  assert.equal(styledGoal.fundraiserCardBorderWidth, 10);
  assert.equal(styledGoal.fundraiserCardRadius, 64);
  assert.equal(styledGoal.fundraiserPanel, false);
  assert.equal(styledGoal.fundraiserPanelOpacity, 0);
  assert.equal(styledGoal.fundraiserIndicatorHeight, 4);
  assert.equal(styledGoal.fundraiserIndicatorRadius, 48);
  assert.equal(styledGoal.fundraiserIndicatorBorder, false);
  assert.equal(styledGoal.fundraiserIndicatorBorderWidth, 10);
  assert.equal(styledGoal.fundraiserGradientAngle, 360);
  assert.equal(styledGoal.fundraiserTitleFont, 'mono');
  assert.equal(styledGoal.fundraiserTitleSize, 72);
  assert.equal(styledGoal.fundraiserTitleWeight, 300);
  assert.equal(styledGoal.fundraiserValueFont, 'system');
  assert.equal(styledGoal.fundraiserValueSize, 8);
  assert.equal(styledGoal.fundraiserValueWeight, 900);
  assert.equal(styledGoal.fundraiserShowNote, false);
  assert.equal(Engine.readConfig('?type=untrusted&goalTarget=-1&goalCurrent=100000000000', catalog).widgetType, 'alerts');
  assert.equal(Engine.readConfig('?type=untrusted&goalTarget=-1&goalCurrent=100000000000', catalog).fundraiserTarget, 1);
  assert.equal(Engine.readConfig('?type=untrusted&goalTarget=-1&goalCurrent=100000000000', catalog).fundraiserCurrent, 1000000000);
  assert.equal(Engine.readConfig('?volume=0&alertScale=145&alertPosition=top&alertAlign=right', catalog).soundVolume, 0);
  assert.equal(Engine.readConfig('?volume=0&alertScale=145&alertPosition=top&alertAlign=right', catalog).alertScale, 1.45);
  assert.equal(Engine.readConfig('?volume=0&alertScale=145&alertPosition=top&alertAlign=right', catalog).alertPosition, 'top');
  assert.equal(Engine.readConfig('?volume=0&alertScale=145&alertPosition=top&alertAlign=right', catalog).alertAlign, 'right');
  assert.equal(Engine.readConfig('?status=0', catalog).status, false);
});

test('reads safe alert-card layouts, bounded shape controls, surfaces, and independent content visibility flags', () => {
  const defaults = Engine.readConfig('', catalog);
  assert.equal(Engine.ALERT_LAYOUTS.length, 12);
  assert.equal(new Set(Engine.ALERT_LAYOUTS.map((layout) => layout.id)).size, 12);
  assert.equal(Engine.ALERT_SURFACES.length, 4);
  assert.equal(defaults.alertLayout, 'classic');
  assert.equal(defaults.alertWidth, 640);
  assert.equal(defaults.alertSurface, 'theme');
  assert.equal(defaults.alertRadius, null);
  assert.equal(defaults.alertPadding, null);
  assert.equal(defaults.alertShowMessage, true);
  assert.equal(defaults.alertShowAmount, true);
  assert.equal(defaults.alertShowBadge, true);
  assert.equal(defaults.alertShowFooter, true);
  assert.equal(defaults.alertShowBrand, true);
  assert.equal(defaults.alertShowEyebrow, true);

  const customized = Engine.readConfig(
    '?alertLayout=stacked&alertWidth=1200&alertSurface=glass&alertRadius=60&alertPadding=6&showAlertMessage=0&showAlertAmount=off&showAlertBadge=no&showAlertFooter=false&showAlertBrand=0&showAlertEyebrow=off',
    catalog,
  );
  assert.equal(customized.alertLayout, 'stacked');
  assert.equal(customized.alertWidth, 960);
  assert.equal(customized.alertSurface, 'glass');
  assert.equal(customized.alertRadius, 40);
  assert.equal(customized.alertPadding, 10);
  assert.equal(customized.alertShowMessage, false);
  assert.equal(customized.alertShowAmount, false);
  assert.equal(customized.alertShowBadge, false);
  assert.equal(customized.alertShowFooter, false);
  assert.equal(customized.alertShowBrand, false);
  assert.equal(customized.alertShowEyebrow, false);

  assert.equal(Engine.readConfig('?alertLayout=untrusted&alertWidth=1&alertSurface=untrusted', catalog).alertLayout, 'classic');
  assert.equal(Engine.readConfig('?alertWidth=1', catalog).alertWidth, 380);
  assert.equal(Engine.readConfig('?alertRadius=-10&alertPadding=100', catalog).alertRadius, 0);
  assert.equal(Engine.readConfig('?alertRadius=-10&alertPadding=100', catalog).alertPadding, 48);
  assert.equal(Engine.readConfig('?alertSurface=outline', catalog).alertSurface, 'outline');
  assert.deepEqual(Engine.resolveAlertAnimation('__proto__', '__proto__', 'constructor'), { style: 'glitch', variant: 'scan' });
});

test('offers fifteen animation families with three named substyles and distinct event defaults', () => {
  assert.equal(Engine.ALERT_ANIMATIONS.length, 15);
  assert.equal(new Set(Engine.ALERT_ANIMATIONS.map((style) => style.id)).size, 15);
  Engine.ALERT_ANIMATIONS.forEach((style) => {
    assert.ok(style.label, style.id);
    assert.equal(style.variants.length, 3, style.id);
    assert.equal(new Set(style.variants.map((variant) => variant.id)).size, 3, style.id);
  });
  assert.deepEqual(Engine.DEFAULT_ALERT_ANIMATIONS.donation, { style: 'flash', variant: 'double' });
  assert.deepEqual(Engine.DEFAULT_ALERT_ANIMATIONS.subscription, { style: 'cloud', variant: 'puff' });
  assert.deepEqual(Engine.DEFAULT_ALERT_ANIMATIONS.giftSubscription, { style: 'lightning', variant: 'bolt' });
});

test('reads safe per-event animation settings and attaches them to queued alerts', () => {
  const config = Engine.readConfig(
    '?animationDonation=lightning&animationVariantDonation=storm&animationSubscription=spotlight&animationVariantSubscription=sweep&animationGiftSubscription=unknown&animationVariantGiftSubscription=invalid',
    catalog,
  );
  assert.equal(config.typeAnimations.donation, 'lightning');
  assert.equal(config.typeAnimationVariants.donation, 'storm');
  assert.equal(config.typeAnimations.subscription, 'spotlight');
  assert.equal(config.typeAnimationVariants.subscription, 'sweep');
  assert.equal(config.typeAnimations.giftSubscription, 'lightning');
  assert.equal(config.typeAnimationVariants.giftSubscription, 'bolt');
  assert.equal(config.typeAnimations.follow, 'slide');
  assert.equal(config.typeAnimationVariants.follow, 'from-left');

  const shown = [];
  const queue = new Engine.AlertQueue({
    config: { ...config, durationMs: 1000, exitMs: 0 },
    onShow: (event) => shown.push(event),
  });
  assert.equal(queue.enqueue(Engine.makeDemoEvent('subscription')), true);
  assert.equal(shown[0].animation, 'spotlight');
  assert.equal(shown[0].animationVariant, 'sweep');
  queue.destroy();
});

test('fundraiser progress counts only matching donations and deduplicates replayed IDs', () => {
  const progress = new Engine.FundraiserProgress({ current: 100, currency: 'RUB', auto: true });
  const donation = Engine.normalizeEvent({ Type: 'Live', EventType: 'Donation', GUID: 'don-1', UserName: 'Алиса', Amount: '250,50', Currency: 'RUB' });
  assert.equal(progress.countDonation(donation, 1000), true);
  assert.equal(progress.current, 350.5);
  assert.equal(progress.lastDonor, 'Алиса');
  assert.equal(progress.countDonation(donation, 1001), false);
  assert.equal(progress.current, 350.5);

  const wrongCurrency = Engine.normalizeEvent({ Type: 'Live', EventType: 'Donation', GUID: 'don-usd', UserName: 'Bob', Amount: 500, Currency: 'USD' });
  assert.equal(progress.countDonation(wrongCurrency, 1002), false);
  assert.equal(progress.current, 350.5);
  assert.equal(progress.countDonation(Object.assign({}, wrongCurrency, { currency: '₽' }), 1003), true);
  assert.equal(progress.current, 850.5);
  assert.equal(progress.countDonation({ kind: 'follow', amount: 99, currency: '₽' }, 1004), false);
  assert.equal(progress.countDonation({ kind: 'donation', amount: -5, currency: '₽' }, 1005), false);

  const noCurrency = { kind: 'donation', id: 'don-default', name: 'Вика', amount: 10 };
  assert.equal(progress.countDonation(noCurrency, 1006), true);
  assert.equal(progress.current, 860.5);
});

test('fundraiser progress restores its seed, amount, donor and dedupe window', () => {
  const original = new Engine.FundraiserProgress({ current: 200, currency: '₽' });
  assert.equal(original.countDonation({ kind: 'donation', id: 'persistent-donation', amount: 75, currency: '₽', name: 'Лев' }, 1000), true);
  const snapshot = original.snapshot();

  const restored = new Engine.FundraiserProgress({ current: 200, currency: 'RUB' });
  assert.equal(restored.restore(snapshot, 1001), true);
  assert.equal(restored.current, 275);
  assert.equal(restored.lastDonor, 'Лев');
  assert.equal(restored.countDonation({ kind: 'donation', id: 'persistent-donation', amount: 75, currency: '₽' }, 1002), false);

  const newSeed = new Engine.FundraiserProgress({ current: 500, currency: '₽' });
  assert.equal(newSeed.restore(snapshot, 1001), false);
  assert.equal(newSeed.current, 500);
  assert.equal(newSeed.lastDonor, '');

  const newCurrency = new Engine.FundraiserProgress({ current: 200, currency: 'USD' });
  assert.equal(newCurrency.restore(snapshot, 1001), false);
  assert.equal(newCurrency.current, 200);

  const expired = new Engine.FundraiserProgress({ current: 200, currency: '₽' });
  assert.equal(expired.restore(snapshot, 1000 + 86400001), true);
  assert.equal(expired.countDonation({ kind: 'donation', id: 'persistent-donation', amount: 75, currency: '₽' }, 1000 + 86400002), true);
});

test('provider-only donor leaderboard supports currency, selectable periods, replay protection and persistence', () => {
  const now = 1_700_000_000_000;
  const day = 24 * 60 * 60 * 1000;
  const board = new Engine.DonorLeaderboard();
  assert.equal(board.recordDonation({ kind: 'donation', id: 'mini-1', amount: 900, currency: 'RUB', name: 'MiniChat' }, now), false);
  assert.equal(board.recordDonation({ provider: 'minichat', kind: 'donation', id: 'mini-2', amount: 900, currency: 'RUB', name: 'MiniChat' }, now), false);
  assert.equal(board.recordDonation({ provider: 'donationalerts', kind: 'donation', id: 'da-old', amount: 100, currency: 'RUB', name: 'Ира', createdAt: now - 8 * day }, now), true);
  assert.equal(board.recordDonation({ provider: 'donationalerts', kind: 'donation', id: 'da-1', amount: 50, currency: 'RUB', name: 'Ира', createdAt: now - 2 * day }, now), true);
  assert.equal(board.recordDonation({ provider: 'donatepay', kind: 'donation', id: 'dp-1', amount: 70, currency: 'RUB', name: 'ира', createdAt: now - day }, now), true);
  assert.equal(board.recordDonation({ provider: 'donatepay', kind: 'donation', id: 'dp-2', amount: 150, currency: 'RUB', name: 'Борис', createdAt: now - day }, now), true);
  assert.equal(board.recordDonation({ provider: 'donatepay', kind: 'donation', id: 'dp-usd', amount: 999, currency: 'USD', name: 'Dollar' }, now), true);
  assert.equal(board.recordDonation({ provider: 'donatepay', kind: 'donation', id: 'dp-1', amount: 70, currency: 'RUB', name: 'ира' }, now), false);

  const weekly = board.ranking({ period: 'week', currency: 'RUB', limit: 3, now });
  assert.deepEqual(weekly.map((item) => [item.name, item.total, item.donations]), [['Борис', 150, 1], ['ира', 120, 2]]);
  const weeklyByCount = board.ranking({ period: 'week', currency: 'RUB', limit: 3, now, metric: 'count' });
  assert.deepEqual(weeklyByCount.map((item) => [item.name, item.total, item.donations]), [['ира', 120, 2], ['Борис', 150, 1]]);
  const allTime = board.ranking({ period: 'all', currency: 'RUB', limit: 3, now });
  assert.deepEqual(allTime.map((item) => [item.name, item.total]), [['ира', 220], ['Борис', 150]]);
  assert.equal(board.ranking({ period: 'day', currency: 'USD', now })[0].name, 'Dollar');

  const restored = new Engine.DonorLeaderboard();
  assert.equal(restored.restore(board.snapshot(), now + 1), true);
  assert.equal(restored.recordDonation({ provider: 'donatepay', kind: 'donation', id: 'dp-1', amount: 70, currency: 'RUB', name: 'ира' }, now + 2), false);
  assert.deepEqual(restored.ranking({ period: 'all', currency: 'RUB', limit: 3, now }).map((item) => item.total), [220, 150]);
  restored.clear();
  assert.deepEqual(restored.ranking({ period: 'all', currency: 'RUB', now }), []);
});

test('recent donations keep a deduplicated, persisted newest-first list across currencies', () => {
  const now = 1_700_000_000_000;
  const recent = new Engine.RecentDonations({ maxEvents: 3 });
  assert.equal(recent.recordDonation({ kind: 'follow', id: 'follow-1', name: 'Не донат' }, now), false);
  assert.equal(recent.recordDonation({ kind: 'donation', id: 'bad-amount', name: 'Ноль', amount: 0, currency: 'RUB' }, now), false);
  assert.equal(recent.recordDonation({ kind: 'donation', id: 'old', name: 'Старый донатер', amount: 100, currency: 'RUB', createdAt: now - 5000 }, now), true);
  assert.equal(recent.recordDonation({ kind: 'donation', id: 'new', name: 'Новый донатер', amount: 20.5, currency: 'USD', createdAt: now }, now), true);
  assert.equal(recent.recordDonation({ kind: 'donation', id: 'middle', name: 'Средний донатер', amount: 75, currency: 'EUR', createdAt: now - 2500 }, now), true);
  assert.equal(recent.recordDonation({ kind: 'donation', id: 'new', name: 'Повтор', amount: 99, currency: 'USD', createdAt: now }, now), false);
  assert.deepEqual(recent.latest(5).map((event) => [event.name, event.amount, event.currency]), [
    ['Новый донатер', 20.5, '$'], ['Средний донатер', 75, '€'], ['Старый донатер', 100, '₽'],
  ]);
  assert.equal(recent.latest(1).length, 1);

  assert.equal(recent.recordDonation({ kind: 'donation', id: 'newest', name: 'Самый новый', amount: 15, currency: 'RUB', createdAt: now + 1000 }, now), true);
  assert.deepEqual(recent.latest(10).map((event) => event.name), ['Самый новый', 'Новый донатер', 'Средний донатер']);
  const restored = new Engine.RecentDonations();
  assert.equal(restored.restore(recent.snapshot(), now + 1001), true);
  assert.deepEqual(restored.latest(10).map((event) => event.name), ['Самый новый', 'Новый донатер', 'Средний донатер']);
  assert.equal(restored.recordDonation({ kind: 'donation', id: 'new', name: 'Повтор', amount: 20, currency: 'USD' }, now + 1002), false);
  restored.clear();
  assert.deepEqual(restored.latest(5), []);
});

test('fundraiser progress clamps manual adjustments and respects disabled auto-counting', () => {
  const progress = new Engine.FundraiserProgress({ current: 50, currency: '₽', auto: false });
  assert.equal(progress.countDonation({ kind: 'donation', id: 'don-off', amount: 20, currency: '₽' }), false);
  assert.equal(progress.current, 50);
  assert.equal(progress.adjust(-100), true);
  assert.equal(progress.current, 0);
  assert.equal(progress.setCurrent(150, 'Ручная правка'), true);
  assert.equal(progress.current, 150);
  assert.equal(progress.lastDonor, 'Ручная правка');
  assert.equal(progress.adjust(2000000000), true);
  assert.equal(progress.current, 1000000000);
  assert.equal(progress.setCurrent('', ''), false);
  assert.equal(progress.adjust(Number.NaN), false);
});

test('alert queue filters by minimum amount and enabled types, then serializes alerts', async () => {
  const shown = [];
  const hidden = [];
  const queue = new Engine.AlertQueue({
    config: {
      enabledTypes: new Set(['donation', 'follow']),
      minAmount: 100,
      durationMs: 20,
      exitMs: 0,
      maxQueue: 3,
      theme: catalog[0],
      typeDurations: {},
    },
    onShow: (event) => shown.push(event),
    onHide: (event) => hidden.push(event),
  });

  assert.equal(queue.enqueue({ Type: 'Donation', UserName: 'Low', Amount: 50 }), false);
  assert.equal(queue.enqueue({ Type: 'Raid', UserName: 'Muted' }), false);
  assert.equal(queue.enqueue({ Type: 'Donation', GUID: 'd-2', UserName: 'A', Amount: 125 }), true);
  assert.equal(queue.enqueue({ Type: 'Live', EventType: 'Follow', UserName: 'B' }), true);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].name, 'A');

  await waitFor(() => shown.length === 2);
  assert.equal(shown[1].kind, 'follow');
  await waitFor(() => hidden.length === 2 && queue.active === null && queue.pending.length === 0);
  queue.destroy();
});

test('clear dismisses the active alert and discards pending test notifications', async () => {
  const shown = [];
  const hidden = [];
  const queue = new Engine.AlertQueue({
    config: { enabledTypes: new Set(Engine.TYPE_ORDER), durationMs: 5000, exitMs: 10, maxQueue: 5, theme: catalog[0] },
    onShow: (event) => shown.push(event),
    onHide: (event) => hidden.push(event),
  });

  queue.enqueue({ Type: 'Live', EventType: 'Follow', UserName: 'Активный тест' });
  queue.enqueue({ Type: 'Live', EventType: 'Raid', UserName: 'Тест в очереди' });
  queue.clear();
  assert.equal(queue.pending.length, 0);
  assert.equal(shown.length, 1);
  assert.equal(hidden.length, 1);
  assert.equal(queue.active.kind, 'follow');

  await waitFor(() => queue.active === null);
  assert.equal(shown.length, 1);
  queue.destroy();
});

test('deduplicates replayed IDs after reconnect and bounds the waiting queue', () => {
  const shown = [];
  const queue = new Engine.AlertQueue({
    config: { enabledTypes: new Set(Engine.TYPE_ORDER), durationMs: 5000, exitMs: 0, maxQueue: 2, theme: catalog[0] },
    onShow: (event) => shown.push(event),
  });
  assert.equal(queue.enqueue({ Type: 'Donation', GUID: 'same', UserName: 'A', Amount: 1 }), true);
  assert.equal(queue.enqueue({ Type: 'Donation', GUID: 'same', UserName: 'A', Amount: 1 }), false);
  queue.enqueue({ Type: 'Live', EventType: 'Follow', UserName: 'B' });
  queue.enqueue({ Type: 'Live', EventType: 'Raid', UserName: 'C' });
  queue.enqueue({ Type: 'Live', EventType: 'Reward', UserName: 'D' });
  assert.equal(queue.pending.length, 2);
  assert.deepEqual(queue.pending.map((event) => event.kind), ['raid', 'reward']);
  assert.equal(shown.length, 1);
  queue.destroy();
});

test('reconnecting WebSocket delivers MessageEvent.data and backs off after close', () => {
  class FakeSocket {
    static instances = [];
    constructor(url) { this.url = url; FakeSocket.instances.push(this); }
    close() { if (this.onclose) this.onclose(); }
  }
  FakeSocket.instances = [];
  const timers = [];
  const states = [];
  const received = [];
  const client = new Engine.ReconnectingSocket({
    url: 'ws://localhost:4848/Chat',
    WebSocketImpl: FakeSocket,
    minDelay: 100,
    maxDelay: 1000,
    random: () => 0.5,
    setTimeout: (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
    clearTimeout: (timer) => { timer.cleared = true; },
    onData: (event) => received.push(event),
    onState: (state) => states.push(state),
  });

  client.start();
  assert.equal(FakeSocket.instances.length, 1);
  FakeSocket.instances[0].onmessage({ data: JSON.stringify({ Type: 'Live', EventType: 'Follow', UserName: 'M' }) });
  assert.equal(received[0].EventType, 'Follow');
  FakeSocket.instances[0].onclose();
  assert.equal(timers[0].ms, 100);
  assert.equal(states.includes('reconnecting'), true);
  client.stop();
  assert.equal(timers[0].cleared, true);
});

test('short-lived WebSocket opens do not reset the retry backoff', () => {
  class FakeSocket {
    static instances = [];
    constructor() { FakeSocket.instances.push(this); }
    close() { if (this.onclose) this.onclose(); }
  }
  FakeSocket.instances = [];
  const timers = [];
  const client = new Engine.ReconnectingSocket({
    url: 'ws://localhost:4848/Chat',
    WebSocketImpl: FakeSocket,
    minDelay: 100,
    maxDelay: 1000,
    random: () => 0.5,
    setTimeout: (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
    clearTimeout: (timer) => { timer.cleared = true; },
  });

  client.start();
  FakeSocket.instances[0].onclose();
  assert.equal(timers[0].ms, 100);
  timers[0].fn();
  FakeSocket.instances[1].onopen();
  FakeSocket.instances[1].onclose();
  assert.equal(timers[1].ms, 200);
  client.stop();
});

test('accepts only ws/wss endpoints and normalizes URL defaults', () => {
  assert.equal(Engine.validSocketUrl('https://example.com'), Engine.DEFAULT_WS);
  assert.equal(Engine.validSocketUrl('ws://127.0.0.1:4848/Chat'), 'ws://127.0.0.1:4848/Chat');
  assert.equal(Engine.validSocketUrl('wss://chat.example/Chat'), 'wss://chat.example/Chat');
});

test('accepts only loopback control-bridge URLs and validates the source ID', () => {
  const id = '9ac17c25-ef8a-4be1-9131-4c9234d2f1a8';
  const config = Engine.readConfig(`?controlId=${id}&controlUrl=${encodeURIComponent('http://localhost:8765/')}`, catalog);
  assert.equal(config.controlId, id);
  assert.equal(config.controlUrl, 'http://localhost:8765');
  assert.equal(Engine.readConfig('?controlUrl=https%3A%2F%2Fevil.example', catalog).controlUrl, '');
  assert.equal(Engine.readConfig('?controlUrl=javascript%3Aalert(1)', catalog).controlUrl, '');
  assert.equal(Engine.readConfig('?controlId=short', catalog).controlId, '');
});

test('manual reconnect replaces a live WebSocket and clears a scheduled retry', () => {
  class FakeSocket {
    static instances = [];
    constructor(url) { this.url = url; this.closed = false; FakeSocket.instances.push(this); }
    close() { this.closed = true; if (this.onclose) this.onclose(); }
  }
  FakeSocket.instances = [];
  const timers = [];
  const states = [];
  const client = new Engine.ReconnectingSocket({
    url: 'ws://localhost:4848/Chat',
    WebSocketImpl: FakeSocket,
    setTimeout: (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
    clearTimeout: (timer) => { timer.cleared = true; },
    onState: (state) => states.push(state),
  });

  client.start();
  const first = FakeSocket.instances[0];
  first.onopen();
  client.reconnect();
  assert.equal(first.closed, true);
  assert.equal(FakeSocket.instances.length, 2);
  assert.equal(states.at(-1), 'connecting');
  FakeSocket.instances[1].onclose();
  assert.equal(timers.length, 1);
  client.reconnect();
  assert.equal(timers[0].cleared, true);
  assert.equal(FakeSocket.instances.length, 3);
  client.stop();
});
