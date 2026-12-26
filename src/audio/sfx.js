/* Web Audio 音效 + BGM 控制：合成 BGM 离线可用，文件型 BGM 走 HTMLAudioElement 桥接 */
import { BGM_TRACKS, isTrackStyle } from './track.js';

export { BGM_TRACKS };

let ctx = null;
let muted = false;
let master = null;

function ensureBgmRunning(force = false) {
  if (!bgmRequested || muted) return;
  if (isTrackStyle(bgmRequested)) {
    ensureBgmAudioPlaying();
    return;
  }
  const c = ctx;
  if (!c || c.state !== 'running') return;
  const alive =
    bgmRunning &&
    bgmStyleId === bgmRequested &&
    !!bgmBus &&
    !!bgmFilter &&
    bgmTimer != null;
  if (alive && !force) return;
  beginBgmLoop(bgmRequested);
}

function onCtxStateChange() {
  if (!ctx) return;
  if (ctx.state === 'running') {
    ensureBgmRunning(true);
  } else if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    stopBgmNodes();
  }
}

function resumeCtx(c) {
  if (!c || c.state === 'running' || c.state === 'closed') return;
  try {
    const pending = c.resume();
    if (pending && typeof pending.then === 'function') {
      pending
        .then(() => {
          if (ctx === c && c.state === 'running') ensureBgmRunning();
        })
        .catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', onCtxStateChange);
    } else {
      ctx.onstatechange = onCtxStateChange;
    }
  }
  if (ctx.state !== 'running') resumeCtx(ctx);
  return ctx;
}

export function setMuted(value) {
  muted = !!value;
  if (muted) {
    stopBgmNodes();
    stopBgmAudio();
  } else if (bgmRequested) {
    startBgm(bgmRequested);
  }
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

/* ---------- 背景音乐（BGM）：Web Audio 实时合成，离线可用 ---------- */

export const BGM_STYLE_IDS = ['quiet', 'groove', 'tense', 'laoqian'];
export const DEFAULT_BGM_STYLE = 'groove';
export const BGM_STORAGE_KEY = 'poker-trainer-bgm';
export const BGM_LABELS = { quiet: '安静', groove: '有节奏', tense: '紧张', laoqian: '老钱风', off: '关' };
export const BGM_OPTIONS = [
  { id: 'quiet', label: '安静' },
  { id: 'groove', label: '有节奏' },
  { id: 'tense', label: '紧张' },
  { id: 'off', label: '关' },
];
/* BGM 输出单独放大，保证低音量样式下也能明显听见（不改动样式 volume 定义） */
export const BGM_VOLUME_BOOST = 2.8;

export const BGM_STYLES = {
  /* 安静：低沉氛围铺底，几乎没节奏 */
  quiet: {
    id: 'quiet',
    label: '安静',
    volume: 0.06,
    filterFreq: 850,
    filterQ: 0.7,
    loop: 2.0,
    events: [
      { t: 0, freq: 55, dur: 2.35, type: 'sine', gain: 0.5, shape: 'pad', attack: 0.5, release: 0.95 },
      { t: 0, freq: 110, dur: 2.2, type: 'sine', gain: 0.42, shape: 'pad', attack: 0.7, release: 0.9 },
      { t: 0.15, freq: 164.81, dur: 2.0, type: 'triangle', gain: 0.16, shape: 'pad', attack: 0.8, release: 0.9 },
      { t: 0.9, freq: 329.63, dur: 1.15, type: 'sine', gain: 0.09, shape: 'pad', attack: 0.35, release: 0.55 },
    ],
    altEvents: [
      { t: 0, freq: 55, dur: 2.35, type: 'sine', gain: 0.5, shape: 'pad', attack: 0.5, release: 0.95 },
      { t: 0, freq: 110, dur: 2.2, type: 'sine', gain: 0.38, shape: 'pad', attack: 0.7, release: 0.9 },
      { t: 0.1, freq: 130.81, dur: 2.1, type: 'triangle', gain: 0.17, shape: 'pad', attack: 0.8, release: 0.95 },
      { t: 0.55, freq: 196, dur: 1.5, type: 'sine', gain: 0.1, shape: 'pad', attack: 0.45, release: 0.7 },
      { t: 1.25, freq: 293.66, dur: 1.0, type: 'sine', gain: 0.07, shape: 'pad', attack: 0.35, release: 0.5 },
    ],
  },
  /* 有节奏：低音律动 + 轻节拍 */
  groove: {
    id: 'groove',
    label: '有节奏',
    volume: 0.08,
    filterFreq: 2400,
    filterQ: 0.8,
    loop: 2.0,
    events: [
      { t: 0, freq: 55, dur: 0.34, type: 'triangle', gain: 0.62 },
      { t: 0.5, freq: 55, dur: 0.2, type: 'triangle', gain: 0.42 },
      { t: 0.75, freq: 65.41, dur: 0.2, type: 'triangle', gain: 0.38 },
      { t: 1.0, freq: 82.41, dur: 0.34, type: 'triangle', gain: 0.58 },
      { t: 1.5, freq: 73.42, dur: 0.2, type: 'triangle', gain: 0.42 },
      { t: 1.75, freq: 55, dur: 0.2, type: 'triangle', gain: 0.34 },
      { t: 0, freq: 92, slideTo: 44, dur: 0.16, type: 'sine', gain: 0.72 },
      { t: 1.0, freq: 92, slideTo: 44, dur: 0.16, type: 'sine', gain: 0.62 },
      { t: 1.75, freq: 88, slideTo: 46, dur: 0.1, type: 'sine', gain: 0.35 },
      { t: 0.25, freq: 2200, dur: 0.025, type: 'triangle', gain: 0.12 },
      { t: 0.75, freq: 2200, dur: 0.025, type: 'triangle', gain: 0.1 },
      { t: 1.25, freq: 2200, dur: 0.025, type: 'triangle', gain: 0.12 },
      { t: 1.75, freq: 2400, dur: 0.025, type: 'triangle', gain: 0.09 },
      { t: 0.25, freq: 164.81, dur: 0.55, type: 'sine', gain: 0.16, shape: 'pad', attack: 0.08, release: 0.25 },
      { t: 1.25, freq: 130.81, dur: 0.6, type: 'sine', gain: 0.16, shape: 'pad', attack: 0.08, release: 0.28 },
      { t: 1.75, freq: 196, dur: 0.4, type: 'sine', gain: 0.12, shape: 'pad', attack: 0.06, release: 0.2 },
    ],
    altEvents: [
      { t: 0, freq: 87.31, dur: 0.34, type: 'triangle', gain: 0.6 },
      { t: 0.5, freq: 87.31, dur: 0.2, type: 'triangle', gain: 0.4 },
      { t: 0.75, freq: 98, dur: 0.2, type: 'triangle', gain: 0.38 },
      { t: 1.0, freq: 82.41, dur: 0.34, type: 'triangle', gain: 0.55 },
      { t: 1.5, freq: 65.41, dur: 0.2, type: 'triangle', gain: 0.4 },
      { t: 1.75, freq: 73.42, dur: 0.2, type: 'triangle', gain: 0.34 },
      { t: 0, freq: 92, slideTo: 44, dur: 0.16, type: 'sine', gain: 0.72 },
      { t: 1.0, freq: 92, slideTo: 44, dur: 0.16, type: 'sine', gain: 0.62 },
      { t: 1.75, freq: 88, slideTo: 46, dur: 0.1, type: 'sine', gain: 0.35 },
      { t: 0.25, freq: 2200, dur: 0.025, type: 'triangle', gain: 0.12 },
      { t: 0.75, freq: 2200, dur: 0.025, type: 'triangle', gain: 0.1 },
      { t: 1.25, freq: 2200, dur: 0.025, type: 'triangle', gain: 0.12 },
      { t: 1.75, freq: 2400, dur: 0.025, type: 'triangle', gain: 0.09 },
      { t: 0.25, freq: 196, dur: 0.55, type: 'sine', gain: 0.16, shape: 'pad', attack: 0.08, release: 0.25 },
      { t: 1.25, freq: 146.83, dur: 0.6, type: 'sine', gain: 0.16, shape: 'pad', attack: 0.08, release: 0.28 },
      { t: 1.75, freq: 220, dur: 0.4, type: 'sine', gain: 0.12, shape: 'pad', attack: 0.06, release: 0.2 },
    ],
  },
  /* 紧张：更快、更密，有紧迫感 */
  tense: {
    id: 'tense',
    label: '紧张',
    volume: 0.085,
    filterFreq: 2200,
    filterQ: 1.0,
    loop: 1.2,
    events: [
      { t: 0, freq: 110, dur: 1.3, type: 'sine', gain: 0.35, shape: 'pad', attack: 0.14, release: 0.3 },
      { t: 0, freq: 164.81, dur: 1.25, type: 'triangle', gain: 0.12, shape: 'pad', attack: 0.18, release: 0.3 },
      { t: 0, freq: 55, dur: 0.13, type: 'sawtooth', gain: 0.55 },
      { t: 0.3, freq: 55, dur: 0.11, type: 'sawtooth', gain: 0.36 },
      { t: 0.6, freq: 55, dur: 0.13, type: 'sawtooth', gain: 0.55 },
      { t: 0.9, freq: 49, dur: 0.11, type: 'sawtooth', gain: 0.42 },
      { t: 0.15, freq: 164.81, dur: 0.1, type: 'triangle', gain: 0.22 },
      { t: 0.45, freq: 174.61, dur: 0.1, type: 'triangle', gain: 0.22 },
      { t: 0.75, freq: 164.81, dur: 0.1, type: 'triangle', gain: 0.22 },
      { t: 1.05, freq: 233.08, dur: 0.12, type: 'triangle', gain: 0.2 },
      { t: 0.15, freq: 1760, dur: 0.025, type: 'sine', gain: 0.1 },
      { t: 0.45, freq: 1760, dur: 0.025, type: 'sine', gain: 0.08 },
      { t: 0.75, freq: 1760, dur: 0.025, type: 'sine', gain: 0.1 },
      { t: 1.05, freq: 1760, dur: 0.025, type: 'sine', gain: 0.08 },
    ],
    altEvents: [
      { t: 0, freq: 110, dur: 1.3, type: 'sine', gain: 0.35, shape: 'pad', attack: 0.14, release: 0.3 },
      { t: 0, freq: 116.54, dur: 1.25, type: 'sine', gain: 0.14, shape: 'pad', attack: 0.18, release: 0.3 },
      { t: 0, freq: 55, dur: 0.13, type: 'sawtooth', gain: 0.55 },
      { t: 0.3, freq: 55, dur: 0.11, type: 'sawtooth', gain: 0.36 },
      { t: 0.6, freq: 65.41, dur: 0.13, type: 'sawtooth', gain: 0.52 },
      { t: 0.9, freq: 82.41, dur: 0.11, type: 'sawtooth', gain: 0.4 },
      { t: 0.15, freq: 164.81, dur: 0.1, type: 'triangle', gain: 0.22 },
      { t: 0.45, freq: 174.61, dur: 0.1, type: 'triangle', gain: 0.22 },
      { t: 0.75, freq: 207.65, dur: 0.1, type: 'triangle', gain: 0.22 },
      { t: 1.05, freq: 233.08, dur: 0.12, type: 'triangle', gain: 0.2 },
      { t: 0.15, freq: 1760, dur: 0.025, type: 'sine', gain: 0.1 },
      { t: 0.45, freq: 1760, dur: 0.025, type: 'sine', gain: 0.08 },
      { t: 0.75, freq: 1760, dur: 0.025, type: 'sine', gain: 0.1 },
      { t: 1.05, freq: 1760, dur: 0.025, type: 'sine', gain: 0.08 },
    ],
  },
};

let bgmRequested = null;
let bgmStyleId = null;
let bgmRunning = false;
let bgmTimer = null;
let bgmGen = 0;
let bgmNextTime = 0;
let bgmVariation = 0;
let bgmBus = null;
let bgmFilter = null;
const bgmNodes = new Set();

let bgmAudio = null;
let bgmAudioStyleId = null;
let bgmAudioPlaying = false;
let bgmAudioGen = 0;

export function normalizeBgmStyle(value) {
  if (value === 'off') return 'off';
  if (BGM_STYLE_IDS.includes(value)) return value;
  return DEFAULT_BGM_STYLE;
}

function stopBgmAudio() {
  bgmAudioGen += 1;
  const active = bgmAudioStyleId != null || bgmAudioPlaying;
  if (bgmAudio && active) {
    try {
      bgmAudio.pause();
    } catch {
      /* ignore */
    }
    try {
      bgmAudio.currentTime = 0;
    } catch {
      /* ignore */
    }
  }
  bgmAudioStyleId = null;
  bgmAudioPlaying = false;
}

function createBgmAudio(track) {
  if (!track) return null;
  let audio = null;
  if (typeof Audio !== 'undefined') {
    audio = new Audio(track.src);
  } else if (typeof window !== 'undefined' && window.Audio) {
    audio = new window.Audio(track.src);
  }
  if (!audio) return null;
  audio.loop = true;
  audio.preload = 'auto';
  try {
    audio.volume = track.volume;
  } catch {
    /* ignore */
  }
  return audio;
}

function ensureBgmAudio(track) {
  if (!bgmAudio) {
    bgmAudio = createBgmAudio(track);
  }
  return bgmAudio;
}

function playBgmAudio(audio, id) {
  const gen = ++bgmAudioGen;
  let pending;
  try {
    pending = audio.play();
  } catch {
    if (gen === bgmAudioGen && bgmAudio === audio && bgmAudioStyleId === id) {
      bgmAudioPlaying = false;
    }
    return;
  }
  if (pending && typeof pending.then === 'function') {
    bgmAudioPlaying = true;
    pending
      .then(() => {
        if (
          gen === bgmAudioGen &&
          bgmAudio === audio &&
          bgmAudioStyleId === id &&
          !muted &&
          bgmRequested === id
        ) {
          bgmAudioPlaying = true;
        }
      })
      .catch(() => {
        if (gen === bgmAudioGen && bgmAudio === audio && bgmAudioStyleId === id) {
          bgmAudioPlaying = false;
        }
      });
  } else {
    bgmAudioPlaying = true;
  }
}

function ensureBgmAudioPlaying() {
  if (!bgmRequested || muted) return;
  const id = bgmRequested;
  if (!BGM_TRACKS[id]) return;
  if (bgmAudioPlaying && bgmAudioStyleId === id && bgmAudio) return;
  startAudioBgm(id);
}

function startAudioBgm(id) {
  const track = BGM_TRACKS[id];
  if (!track || muted) return;
  stopBgmNodes();
  if (bgmAudioStyleId === id && bgmAudioPlaying && bgmAudio) return;
  const audio = ensureBgmAudio(track);
  if (!audio) return;
  bgmAudioStyleId = id;
  bgmAudioPlaying = false;
  audio.loop = true;
  audio.preload = 'auto';
  if (audio.volume !== track.volume) {
    try {
      audio.volume = track.volume;
    } catch {
      /* ignore */
    }
  }
  playBgmAudio(audio, id);
}

function clearBgmScheduler() {
  if (bgmTimer != null) {
    clearTimeout(bgmTimer);
    bgmTimer = null;
  }
  bgmGen += 1;
}

function stopBgmNodes() {
  clearBgmScheduler();
  bgmRunning = false;
  bgmStyleId = null;
  const now = ctx ? ctx.currentTime : 0;
  for (const entry of bgmNodes) {
    try {
      entry.osc.onended = null;
      entry.osc.stop(now);
    } catch {
      /* already stopped */
    }
    try {
      entry.osc.disconnect();
    } catch {
      /* ignore */
    }
    try {
      entry.gain.disconnect();
    } catch {
      /* ignore */
    }
  }
  bgmNodes.clear();
  if (bgmBus) {
    try {
      bgmBus.gain.cancelScheduledValues(now);
      bgmBus.gain.setValueAtTime(0, now);
      bgmBus.disconnect();
    } catch {
      /* ignore */
    }
    bgmBus = null;
  }
  if (bgmFilter) {
    try {
      bgmFilter.disconnect();
    } catch {
      /* ignore */
    }
    bgmFilter = null;
  }
}

function scheduleBgmNote(c, ev, t0) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = ev.type || 'sine';
  osc.frequency.setValueAtTime(ev.freq, t0);
  if (ev.slideTo) osc.frequency.exponentialRampToValueAtTime(ev.slideTo, t0 + ev.dur);
  const dur = Math.max(0.02, ev.dur ?? 0.12);
  const peak = Math.max(0.0002, ev.gain ?? 0.4);
  g.gain.setValueAtTime(0.0001, t0);
  if (ev.shape === 'pad') {
    const atk = Math.min(ev.attack ?? 0.08, dur * 0.5);
    const rel = Math.min(ev.release ?? 0.2, dur - atk);
    g.gain.linearRampToValueAtTime(peak, t0 + atk);
    g.gain.setValueAtTime(peak, t0 + dur - rel);
    g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
  } else {
    const atk = Math.min(ev.attack ?? 0.012, dur * 0.4);
    g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }
  osc.connect(g);
  g.connect(bgmFilter);
  const entry = { osc, gain: g };
  bgmNodes.add(entry);
  osc.onended = () => {
    bgmNodes.delete(entry);
    try {
      osc.disconnect();
    } catch {
      /* ignore */
    }
    try {
      g.disconnect();
    } catch {
      /* ignore */
    }
  };
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

function scheduleBgmTick(gen) {
  if (gen !== bgmGen || !bgmRunning) return;
  const c = ctx;
  const style = BGM_STYLES[bgmStyleId];
  if (!c || !style || !bgmFilter) return;
  const now = c.currentTime;
  if (bgmNextTime < now + 0.02) bgmNextTime = now + 0.06;
  const events = bgmVariation % 2 === 0 ? style.events : style.altEvents || style.events;
  const startAt = bgmNextTime;
  for (const ev of events) scheduleBgmNote(c, ev, startAt + ev.t);
  bgmNextTime += style.loop;
  bgmVariation += 1;
  const waitMs = Math.max(30, (bgmNextTime - c.currentTime - 0.2) * 1000);
  bgmTimer = setTimeout(() => {
    bgmTimer = null;
    scheduleBgmTick(gen);
  }, waitMs);
}

function beginBgmLoop(id) {
  const style = BGM_STYLES[id];
  const c = ensureCtx();
  if (!c || !style || muted) return;
  stopBgmNodes();
  if (c.state !== 'running') return;
  const t0 = c.currentTime;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = style.filterFreq;
  filter.Q.value = style.filterQ ?? 0.7;
  const bus = c.createGain();
  bus.gain.setValueAtTime(0.0001, t0);
  bus.gain.linearRampToValueAtTime(style.volume * BGM_VOLUME_BOOST, t0 + 0.8);
  filter.connect(bus);
  bus.connect(master);
  bgmFilter = filter;
  bgmBus = bus;
  bgmStyleId = id;
  bgmRunning = true;
  bgmVariation = 0;
  bgmNextTime = t0 + 0.08;
  const gen = bgmGen;
  scheduleBgmTick(gen);
}

export function startBgm(style) {
  const id = normalizeBgmStyle(style);
  if (id === 'off') {
    stopBgm();
    return;
  }
  bgmRequested = id;
  if (muted) return;
  if (isTrackStyle(id)) {
    startAudioBgm(id);
    return;
  }
  stopBgmAudio();
  const c = ensureCtx();
  if (!c) return;
  if (c.state !== 'running') return;
  ensureBgmRunning();
}

export function stopBgm() {
  bgmRequested = null;
  stopBgmNodes();
  stopBgmAudio();
}

export function setBgmStyle(style) {
  const id = normalizeBgmStyle(style);
  if (id === 'off') {
    stopBgm();
    return 'off';
  }
  startBgm(id);
  return id;
}

export function getBgmStyle() {
  return bgmRequested || 'off';
}

export function isBgmPlaying() {
  return (bgmRunning && !!bgmStyleId) || (bgmAudioPlaying && !!bgmAudioStyleId);
}

export function unlockAudio() {
  ensureBgmAudioPlaying();
  const c = ensureCtx();
  if (!c) return null;
  if (c.state === 'running') ensureBgmRunning();
  return c;
}
