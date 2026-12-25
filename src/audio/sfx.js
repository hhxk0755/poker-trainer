/* Web Audio 合成音效：不依赖任何音频文件，离线可用 */

let ctx = null;
let muted = false;
let master = null;

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function setMuted(value) {
  muted = !!value;
}

export function isMuted() {
  return muted;
}

function tone({ freq = 440, dur = 0.12, type = 'sine', gain = 0.2, slideTo = null, delay = 0 }) {
  const c = ensureCtx();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo != null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst({ dur = 0.08, gain = 0.18, filterFreq = 1800, delay = 0, type = 'bandpass' }) {
  const c = ensureCtx();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = filterFreq;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/* 发牌：两下短促的啪 */
export function sfxDeal() {
  noiseBurst({ dur: 0.045, gain: 0.16, filterFreq: 2600, delay: 0 });
  noiseBurst({ dur: 0.045, gain: 0.13, filterFreq: 2200, delay: 0.07 });
}

/* 翻牌/转牌/河牌：啪，音高随街道变化 */
export function sfxFlip(street = 'flop') {
  const map = { flop: 900, turn: 1100, river: 1300 };
  noiseBurst({ dur: 0.05, gain: 0.17, filterFreq: map[street] || 900 });
}

/* 下注/加注：筹码哗啦 */
export function sfxChips() {
  for (let i = 0; i < 3; i++) {
    noiseBurst({ dur: 0.035, gain: 0.1, filterFreq: 3400 + i * 300, delay: i * 0.025 });
  }
  tone({ freq: 720, dur: 0.05, type: 'triangle', gain: 0.06, delay: 0.02 });
}

/* 弃牌：轻轻一声 */
export function sfxFold() {
  noiseBurst({ dur: 0.06, gain: 0.09, filterFreq: 700, type: 'lowpass' });
}

/* 轮到你：一声提示 */
export function sfxYourTurn() {
  tone({ freq: 880, dur: 0.1, type: 'sine', gain: 0.1 });
  tone({ freq: 1320, dur: 0.12, type: 'sine', gain: 0.08, delay: 0.1 });
}

/* 胜利 / 摊牌 */
export function sfxWin() {
  tone({ freq: 660, dur: 0.12, type: 'triangle', gain: 0.14 });
  tone({ freq: 880, dur: 0.14, type: 'triangle', gain: 0.13, delay: 0.11 });
  tone({ freq: 1100, dur: 0.18, type: 'triangle', gain: 0.12, delay: 0.23 });
}

/* 行动者提示：极轻的滴 */
export function sfxTick() {
  tone({ freq: 1000, dur: 0.04, type: 'sine', gain: 0.045 });
}
