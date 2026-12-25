import { RANK_VAL } from './cards.js';

export const CAT_NAMES = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺'];

export const OPEN_THRESHOLDS = { UTG: 54, HJ: 50, CO: 42, BTN: 33, SB: 36, BB: 34 };

const CAT_BASE = [16, 38, 56, 72, 82, 87, 93, 98, 100];

function eval5(cards) {
  const ranks = cards.map((c) => RANK_VAL[c[0]]).sort((a, b) => b - a);
  const suits = cards.map((c) => c[1]);
  const isFlush = suits.every((s) => s === suits[0]);
  const uniq = [...new Set(ranks)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 14 && uniq[1] === 5) straightHigh = 5;
  }
  if (isFlush && straightHigh) return { cat: 8, tie: [straightHigh] };

  const counts = new Map();
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
  const groups = [...counts.entries()]
    .map(([r, c]) => ({ r, c }))
    .sort((a, b) => b.c - a.c || b.r - a.r);

  if (groups[0].c === 4) return { cat: 7, tie: [groups[0].r, groups[1].r] };
  if (groups[0].c === 3 && groups[1].c === 2) return { cat: 6, tie: [groups[0].r, groups[1].r] };
  if (isFlush) return { cat: 5, tie: ranks };
  if (straightHigh) return { cat: 4, tie: [straightHigh] };
  if (groups[0].c === 3) {
    const kickers = groups.slice(1).map((g) => g.r).sort((a, b) => b - a);
    return { cat: 3, tie: [groups[0].r, ...kickers] };
  }
  if (groups[0].c === 2 && groups[1].c === 2) {
    const pairs = [groups[0].r, groups[1].r].sort((a, b) => b - a);
    return { cat: 2, tie: [pairs[0], pairs[1], groups[2].r] };
  }
  if (groups[0].c === 2) {
    const kickers = groups.slice(1).map((g) => g.r).sort((a, b) => b - a);
    return { cat: 1, tie: [groups[0].r, ...kickers] };
  }
  return { cat: 0, tie: ranks };
}

export function compareEval(a, b) {
  if (a.cat !== b.cat) return a.cat - b.cat;
  const n = Math.max(a.tie.length, b.tie.length);
  for (let i = 0; i < n; i++) {
    const x = a.tie[i] ?? 0;
    const y = b.tie[i] ?? 0;
    if (x !== y) return x - y;
  }
  return 0;
}

function combinations(arr, k) {
  const out = [];
  const pick = (start, cur) => {
    if (cur.length === k) {
      out.push(cur.slice());
      return;
    }
    for (let i = start; i < arr.length; i++) {
      cur.push(arr[i]);
      pick(i + 1, cur);
      cur.pop();
    }
  };
  pick(0, []);
  return out;
}

export function evalBest(cards) {
  if (cards.length < 5) throw new Error('evalBest needs at least 5 cards');
  if (cards.length === 5) return eval5(cards);
  let best = null;
  for (const combo of combinations(cards, 5)) {
    const ev = eval5(combo);
    if (!best || compareEval(ev, best) > 0) best = ev;
  }
  return best;
}

export function handName(ev) {
  return CAT_NAMES[ev.cat];
}

export function preflopStrength(hole) {
  if (!hole || hole.length < 2) return 0;
  const r1 = Math.max(RANK_VAL[hole[0][0]], RANK_VAL[hole[1][0]]);
  const r2 = Math.min(RANK_VAL[hole[0][0]], RANK_VAL[hole[1][0]]);
  const suited = hole[0][1] === hole[1][1];
  if (r1 === r2) return Math.round(42 + (r1 - 2) * (58 / 12));
  const gap = r1 - r2;
  let s = (r1 * 3 + r2 * 2) * 0.9;
  if (suited) s += 5;
  if (gap === 1) s += 2.5;
  else if (gap === 2) s += 1.2;
  return Math.max(5, Math.min(99, Math.round(s)));
}

export function postflopStrength(hole, board) {
  const cards = [...hole, ...board];
  const ev = evalBest(cards);
  let s = CAT_BASE[ev.cat];
  if (ev.cat === 1) s += Math.min(8, Math.max(0, (ev.tie[0] - 2) * 0.5));
  else if (ev.cat === 0) s += Math.min(6, Math.max(0, (ev.tie[0] - 10) * 0.6));

  if (board.length < 5 && ev.cat < 4) {
    const suitCount = {};
    for (const c of cards) suitCount[c[1]] = (suitCount[c[1]] || 0) + 1;
    if (Object.values(suitCount).some((n) => n === 4)) s += 5;

    const rv = [...new Set(cards.map((c) => RANK_VAL[c[0]]))];
    if (rv.includes(14)) rv.push(1);
    let draw = false;
    for (let low = 1; low <= 10 && !draw; low++) {
      let cnt = 0;
      for (let r = low; r < low + 5; r++) {
        if (rv.includes(r)) cnt++;
      }
      if (cnt === 4) draw = true;
    }
    if (draw) s += 4;
  }
  return Math.min(100, Math.round(s));
}

export function handStrength(hole, board) {
  if (!board || board.length === 0) return preflopStrength(hole);
  return postflopStrength(hole, board);
}
