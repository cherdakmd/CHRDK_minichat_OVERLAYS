/* Shared per-event animation controls for the builder and the local OBS Dock. */
(function (root) {
  'use strict';

  const Engine = root && root.MinichatOverlayEngine;
  if (!Engine || !root.document) return;

  const TYPE_NAMES = Object.freeze({
    donation: 'Донат',
    subscription: 'Подписка',
    giftSubscription: 'Подарочная подписка',
    follow: 'Фоллоу',
    raid: 'Рейд',
    reward: 'Награда',
    other: 'Другие Live-события',
  });
  const TYPE_ICONS = Object.freeze({
    donation: '✦', subscription: '★', giftSubscription: '🎁', follow: '＋', raid: '↗', reward: '◇', other: '●',
  });

  function makeOption(value, text) {
    const option = root.document.createElement('option');
    option.value = value;
    option.textContent = text;
    return option;
  }

  function styleFor(id) {
    return Engine.ALERT_ANIMATIONS.find((style) => style.id === id) || Engine.ALERT_ANIMATIONS[0];
  }

  function populateVariants(select, styleId, requestedVariant) {
    const style = styleFor(styleId);
    select.replaceChildren(...style.variants.map((variant) => makeOption(variant.id, variant.label)));
    select.value = style.variants.some((variant) => variant.id === requestedVariant)
      ? requestedVariant
      : style.variants[0].id;
  }

  function render(container, options) {
    if (!container) return;
    const settings = options || {};
    container.replaceChildren();
    Engine.TYPE_ORDER.forEach((kind, index) => {
      const initial = Engine.DEFAULT_ALERT_ANIMATIONS[kind];
      const row = root.document.createElement('section');
      row.className = 'alert-animation-row';
      row.dataset.kind = kind;

      const heading = root.document.createElement('div');
      heading.className = 'alert-animation-row__heading';
      const icon = root.document.createElement('span');
      icon.className = 'alert-animation-row__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = TYPE_ICONS[kind] || '●';
      const name = root.document.createElement('strong');
      name.className = 'alert-animation-row__name';
      name.textContent = TYPE_NAMES[kind] || kind;
      const number = root.document.createElement('span');
      number.className = 'alert-animation-row__number';
      number.textContent = `EVENT ${String(index + 1).padStart(2, '0')}`;
      heading.append(icon, name, number);

      const fields = root.document.createElement('div');
      fields.className = 'alert-animation-row__fields';
      const styleLabel = root.document.createElement('label');
      styleLabel.className = 'alert-animation-field';
      const styleCaption = root.document.createElement('span');
      styleCaption.textContent = 'Стиль появления';
      const styleSelect = root.document.createElement('select');
      styleSelect.dataset.kindAnimation = kind;
      styleSelect.setAttribute('aria-label', `Стиль появления для события «${TYPE_NAMES[kind] || kind}»`);
      Engine.ALERT_ANIMATIONS.forEach((style) => styleSelect.append(makeOption(style.id, style.label)));
      styleSelect.value = initial.style;
      styleLabel.append(styleCaption, styleSelect);

      const variantLabel = root.document.createElement('label');
      variantLabel.className = 'alert-animation-field';
      const variantCaption = root.document.createElement('span');
      variantCaption.textContent = 'Подстиль';
      const variantSelect = root.document.createElement('select');
      variantSelect.dataset.kindAnimationVariant = kind;
      variantSelect.setAttribute('aria-label', `Подстиль появления для события «${TYPE_NAMES[kind] || kind}»`);
      populateVariants(variantSelect, initial.style, initial.variant);
      variantLabel.append(variantCaption, variantSelect);
      fields.append(styleLabel, variantLabel);

      const description = root.document.createElement('p');
      description.className = 'alert-animation-row__description';
      description.dataset.animationDescription = kind;
      description.textContent = styleFor(initial.style).description;
      row.append(heading, fields, description);
      container.append(row);

      const changed = () => {
        if (typeof settings.onChange === 'function') settings.onChange(kind, styleSelect.value, variantSelect.value);
      };
      styleSelect.addEventListener('change', () => {
        populateVariants(variantSelect, styleSelect.value);
        description.textContent = styleFor(styleSelect.value).description;
        changed();
      });
      variantSelect.addEventListener('change', changed);
    });
  }

  function applyConfig(container, config) {
    if (!container || !config) return;
    Engine.TYPE_ORDER.forEach((kind) => {
      const styleSelect = container.querySelector(`[data-kind-animation="${kind}"]`);
      const variantSelect = container.querySelector(`[data-kind-animation-variant="${kind}"]`);
      if (!styleSelect || !variantSelect) return;
      const resolved = Engine.resolveAlertAnimation(
        config.typeAnimations && config.typeAnimations[kind],
        config.typeAnimationVariants && config.typeAnimationVariants[kind],
        kind,
      );
      styleSelect.value = resolved.style;
      populateVariants(variantSelect, resolved.style, resolved.variant);
      const description = container.querySelector(`[data-animation-description="${kind}"]`);
      if (description) description.textContent = styleFor(resolved.style).description;
    });
  }

  function writeParams(params, container) {
    if (!params || !container) return;
    Engine.TYPE_ORDER.forEach((kind) => {
      const styleSelect = container.querySelector(`[data-kind-animation="${kind}"]`);
      const variantSelect = container.querySelector(`[data-kind-animation-variant="${kind}"]`);
      if (!styleSelect || !variantSelect) return;
      const suffix = kind.charAt(0).toUpperCase() + kind.slice(1);
      params.set(`animation${suffix}`, styleSelect.value);
      params.set(`animationVariant${suffix}`, variantSelect.value);
    });
  }

  root.MinichatAlertAnimationDesigner = Object.freeze({ render, applyConfig, writeParams });
})(typeof window !== 'undefined' ? window : null);
