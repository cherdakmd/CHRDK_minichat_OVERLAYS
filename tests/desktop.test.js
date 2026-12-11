'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const packageManifest = require('../package.json');
const mainProcess = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'main.cjs'), 'utf8');
const { getAllowedExternalUrl, isLocalPanelUrl } = require('../desktop/security.cjs');


test('desktop navigation only treats the loopback panel on its configured port as local', () => {
  for (const address of [
    'http://127.0.0.1:8765/obs-panel.html',
    'http://localhost:8765/overlay.html?type=alerts',
    'http://[::1]:8765/api/health',
  ]) {
    assert.equal(isLocalPanelUrl(address), true, address);
  }

  for (const address of [
    'https://127.0.0.1:8765/obs-panel.html',
    'http://127.0.0.1/obs-panel.html',
    'http://127.0.0.1:8766/obs-panel.html',
    'http://192.168.1.5:8765/obs-panel.html',
    'http://user:secret@127.0.0.1:8765/obs-panel.html',
    'not a url',
  ]) {
    assert.equal(isLocalPanelUrl(address), false, address);
  }
});


test('package exposes installable Windows targets and a desktop development command', () => {
  assert.equal(packageManifest.main, 'desktop/main.cjs');
  assert.equal(packageManifest.scripts['app:dev'], 'electron .');
  assert.match(packageManifest.scripts['dist:win'], /--win nsis portable/);
  assert.match(packageManifest.scripts['dist:win'], /--publish never/);
  assert.deepEqual(packageManifest.build.win.target.map((target) => target.target), ['nsis', 'portable']);
  assert.ok(packageManifest.build.files.includes('desktop/**/*'));
  assert.ok(packageManifest.build.files.includes('scripts/**/*'));
  assert.ok(packageManifest.build.files.includes('assets/**/*'));
  assert.ok(packageManifest.build.files.includes('themes/**/*'));
  assert.equal(packageManifest.build.icon, 'desktop/icon.ico');
  assert.equal(packageManifest.build.asar, true);
  const icon = fs.readFileSync(path.join(__dirname, '..', packageManifest.build.icon));
  assert.equal(icon.readUInt16LE(0), 0);
  assert.equal(icon.readUInt16LE(2), 1);
  assert.equal(icon.readUInt16LE(4), 7);
  assert.match(mainProcess, /server\.listen\(PORT, HOST\)/);
  assert.match(mainProcess, /const HOST = '127\.0\.0\.1'/);
  assert.match(mainProcess, /contextIsolation: true/);
  assert.match(mainProcess, /nodeIntegration: false/);
  assert.match(mainProcess, /sandbox: true/);
});


test('desktop opens only approved HTTPS account and project hosts externally', () => {
  assert.equal(getAllowedExternalUrl('https://www.donationalerts.com/oauth2/authorize'), 'https://www.donationalerts.com/oauth2/authorize');
  assert.equal(getAllowedExternalUrl('https://dalink.to/dedworkshop'), 'https://dalink.to/dedworkshop');
  assert.equal(getAllowedExternalUrl('https://t.me/cherdakmd'), 'https://t.me/cherdakmd');
  assert.equal(getAllowedExternalUrl('https://id.twitch.tv/oauth2/authorize'), 'https://id.twitch.tv/oauth2/authorize');
  assert.equal(getAllowedExternalUrl('https://dev.live.vkvideo.ru/docs/index'), 'https://dev.live.vkvideo.ru/docs/index');
  assert.equal(getAllowedExternalUrl('https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS'), 'https://github.com/cherdakmd/CHRDK_minichat_OVERLAYS');

  for (const address of [
    'http://www.donationalerts.com/',
    'https://donationalerts.com.attacker.example/',
    'https://dalink.to.attacker.example/',
    'https://t.me.attacker.example/',
    'https://github.com.attacker.example/',
    'https://user:secret@github.com/',
    'file:///C:/Windows/win.ini',
    'javascript:alert(1)',
  ]) {
    assert.equal(getAllowedExternalUrl(address), '', address);
  }
});
