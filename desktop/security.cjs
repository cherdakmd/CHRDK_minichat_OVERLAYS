'use strict';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const ALLOWED_EXTERNAL_HOSTS = Object.freeze([
  'donationalerts.com',
  'dalink.to',
  't.me',
  'twitch.tv',
  'vkplay.live',
  'vkvideo.ru',
  'vk.com',
  'github.com',
]);

function isLocalPanelUrl(value, port = 8765) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return url.protocol === 'http:'
      && LOOPBACK_HOSTS.has(hostname)
      && Number(url.port || 80) === port
      && !url.username
      && !url.password;
  } catch (_) {
    return false;
  }
}

function getAllowedExternalUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    const allowed = url.protocol === 'https:'
      && !url.username
      && !url.password
      && ALLOWED_EXTERNAL_HOSTS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
    return allowed ? url.href : '';
  } catch (_) {
    return '';
  }
}

module.exports = {
  ALLOWED_EXTERNAL_HOSTS,
  getAllowedExternalUrl,
  isLocalPanelUrl,
};
