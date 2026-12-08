'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../assets/themefx.js'), 'utf8');

class FakeAudioContext {
  constructor() {
    this.state = 'suspended';
    this.currentTime = 0;
    this.destination = {};
    this.resumeCalls = 0;
    this.oscillators = [];
  }

  resume() {
    this.resumeCalls += 1;
    return Promise.resolve().then(() => { this.state = 'running'; });
  }

  createOscillator() {
    const oscillator = {
      frequency: {
        setValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect() {},
      start() {},
      stop() {},
    };
    this.oscillators.push(oscillator);
    return oscillator;
  }

  createGain() {
    return {
      gain: {
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect() {},
    };
  }
}

function createThemeFx() {
  const window = { AudioContext: FakeAudioContext };
  vm.runInNewContext(source, { window });
  return window.ThemeFX;
}

test('ThemeFX resumes a suspended audio context before scheduling the notification sound', async () => {
  const themeFx = createThemeFx();
  themeFx._glue.vm = { EnableSound: true, SoundVolume: 70, SoundScheme: 'classic' };

  const playback = themeFx.playSound('donation');
  const context = themeFx._glue.audioCtx;
  assert.equal(context.resumeCalls, 1);
  assert.equal(context.oscillators.length, 0);

  assert.equal(await playback, true);
  assert.equal(context.state, 'running');
  assert.ok(context.oscillators.length > 0);
});

test('ThemeFX respects a zero volume without silently restoring the default volume', async () => {
  const themeFx = createThemeFx();
  themeFx._glue.vm = { EnableSound: true, SoundVolume: 0, SoundScheme: 'classic' };

  assert.equal(await themeFx.playSound('donation'), false);
  assert.equal(themeFx._glue.audioCtx, null);
});

test('ThemeFX does not attempt playback when the sound toggle is disabled', async () => {
  const themeFx = createThemeFx();
  themeFx._glue.vm = { EnableSound: false, SoundVolume: 70, SoundScheme: 'classic' };

  assert.equal(await themeFx.playSound('donation'), false);
  assert.equal(themeFx._glue.audioCtx, null);
});
