import { TAG_PRIORITY } from '../game/reference.js';
import { NO_TAG } from './stats.js';

export const MISTAKE_SORT_OPTIONS = [
  { id: 'loss', label: '损失最大' },
  { id: 'time', label: '按时间' },
  { id: 'tag', label: '按标签' },
];

export function isMistakeHand(hand) {
  if (!hand) return false;
  if (hand.evSign === '-') return true;
  return typeof hand.evEstimate === 'number' && Number.isFinite(hand.evEstimate) && hand.evEstimate < 0;
}

export function mistakeLoss(hand) {
  const est = Number(hand?.evEstimate);
  return Number.isFinite(est) && est < 0 ? Math.abs(est) : 0;
}

export function isCorrected(hand) {
  return !!(hand && hand.corrected);
}

export function getMistakeHands(hands = [], { onlyUncorrected = false } = {}) {
  const list = (hands || []).filter(isMistakeHand);
  return onlyUncorrected ? list.filter((h) => !isCorrected(h)) : list;
}

function tagRank(tag) {
  if (!tag || tag === NO_TAG) return TAG_PRIORITY.length + 1;
  const idx = TAG_PRIORITY.indexOf(tag);
  return idx >= 0 ? idx : TAG_PRIORITY.length;
}

function cmpTimeDesc(a, b) {
  return String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
}

export function sortMistakes(hands = [], sort = 'loss') {
  const list = (hands || []).slice();
  if (sort === 'time') return list.sort(cmpTimeDesc);
  if (sort === 'tag') {
    return list.sort((a, b) => {
      const ta = a.tag || NO_TAG;
      const tb = b.tag || NO_TAG;
      const ra = tagRank(ta);
      const rb = tagRank(tb);
      if (ra !== rb) return ra - rb;
      if (ta !== tb) return ta.localeCompare(tb);
      const lossDiff = mistakeLoss(b) - mistakeLoss(a);
      return lossDiff || cmpTimeDesc(a, b);
    });
  }
  return list.sort((a, b) => {
    const lossDiff = mistakeLoss(b) - mistakeLoss(a);
    return lossDiff || cmpTimeDesc(a, b);
  });
}

export function summarizeMistakes(hands = []) {
  let lossRaw = 0;
  let correctedCount = 0;
  for (const h of hands || []) {
    lossRaw += mistakeLoss(h);
    if (isCorrected(h)) correctedCount += 1;
  }
  return {
    count: (hands || []).length,
    loss: Math.round(lossRaw * 10) / 10 || 0,
    correctedCount,
  };
}

export function summarizeMistakesByTag(hands = []) {
  const map = new Map();
  for (const h of hands || []) {
    if (!isMistakeHand(h)) continue;
    const tag = h.tag || NO_TAG;
    if (!map.has(tag)) {
      map.set(tag, { tag, count: 0, lossRaw: 0, correctedCount: 0, hands: [] });
    }
    const group = map.get(tag);
    group.count += 1;
    group.lossRaw += mistakeLoss(h);
    if (isCorrected(h)) group.correctedCount += 1;
    group.hands.push(h);
  }
  return [...map.values()]
    .map((g) => ({
      tag: g.tag,
      label: g.tag,
      count: g.count,
      loss: Math.round(g.lossRaw * 10) / 10 || 0,
      correctedCount: g.correctedCount,
      hands: g.hands,
    }))
    .sort((a, b) => {
      const ra = tagRank(a.tag);
      const rb = tagRank(b.tag);
      if (ra !== rb) return ra - rb;
      return a.tag.localeCompare(b.tag);
    });
}
