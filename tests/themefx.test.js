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

function createCanvasThemeFx(maxFps) {
  let currentTime = 1000;
  const frames = [];
  const timers = [];
  const context2d = {
    clearCount: 0,
    clearRect() { this.clearCount += 1; },
    save() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, fillRect() {}, restore() {},
  };
  const canvas = { style: {}, width: 0, height: 0, getContext: () => context2d };
  const performance = { now: () => currentTime };
  const window = { AudioContext: FakeAudioContext, innerWidth: 1280, innerHeight: 720, performance };
  const document = { createElement: () => canvas, body: { appendChild() {} }, documentElement: { appendChild() {} } };
  const requestAnimationFrame = callback => { frames.push(callback); return frames.length; };
  const setTimeout = (callback, delay) => { timers.push({ callback, delay }); return timers.length; };
  vm.runInNewContext(source, { window, document, performance, requestAnimationFrame, setTimeout, clearTimeout() {} });
  window.ThemeFX._glue.vm = { MaxFPS: maxFps, LightMode: false };

  return {
    themeFx: window.ThemeFX,
    frames,
    timers,
    context2d,
    setNow(value) { currentTime = value; },
  };
}

test('ThemeFX starts the first confetti burst and schedules capped frames without extra RAF callbacks', () => {
  const { themeFx, frames, timers, context2d, setNow } = createCanvasThemeFx(30);

  themeFx.burst(12);
  assert.equal(themeFx._glue.confetti.parts.length, 12);
  assert.equal(themeFx._glue.confetti.running, true);
  assert.equal(frames.length, 1);

  frames.shift()(1000);
  assert.equal(context2d.clearCount, 1);
  assert.equal(frames.length, 0);
  assert.equal(timers.length, 1);
  assert.ok(timers[0].delay >= 32 && timers[0].delay <= 34);

  const firstTimer = timers.shift();
  setNow(1034);
  firstTimer.callback();
  assert.equal(context2d.clearCount, 2);
  assert.equal(frames.length, 0);
  assert.equal(timers.length, 1);
});

test('ThemeFX keeps requestAnimationFrame scheduling when the FPS limit is disabled', () => {
  const { themeFx, frames, timers } = createCanvasThemeFx(0);

  themeFx.burst(4);
  frames.shift()(1000);
  assert.equal(frames.length, 1);
  assert.equal(timers.length, 0);
});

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
