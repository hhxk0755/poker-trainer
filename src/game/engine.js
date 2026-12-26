import { makeDeck, shuffle, cardLabel, RANK_VAL } from './cards.js';
import { evalBest, compareEval, handName, handStrength } from './evaluator.js';
import { OPPONENT_IDS } from './opponents.js';
import { getPracticePlan, matchesHandType, normalizeHandTypeFilter, normalizeOpponentType, normalizePracticeDepth } from './practice.js';
import {
  BET_SIZING,
  OPPONENT_DEFAULTS,
  POSITIONS_BY_TABLE,
  getOpponentParams,
  getPositionVpipFactor,
  getPositions,
  normalizeTableSize,
} from './reference.js';

export const SEATS = POSITIONS_BY_TABLE[6];
export const SEATS_BY_SIZE = POSITIONS_BY_TABLE;
export function seatsFor(tableSize = 6) {
  return getPositions(tableSize);
}
export const STREET_NAMES = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌', showdown: '摊牌' };
export const SB_AMOUNT = 0.5;
export const BB_AMOUNT = 1;

const clone = (s) => JSON.parse(JSON.stringify(s));
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const roundHalf = (n) => Math.round(n * 2) / 2;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const roll = (pct) => Math.random() * 100 < pct;
const randBetween = (lo, hi) => lo + Math.random() * (hi - lo);

export function fmtBb(n) {
  return String(round2(n));
}

/* ---------- 动态下注尺度（场景 + 牌力 + 随机） ---------- */

const POSITION_LATE_SCORE = {
  6: { UTG: 0, HJ: 0.15, CO: 0.55, BTN: 0.85, SB: 0.7, BB: 0.35 },
  8: { UTG: 0, 'UTG+1': 0.1, MP: 0.22, HJ: 0.38, CO: 0.62, BTN: 0.88, SB: 0.72, BB: 0.35 },
};

export function openRaiseSize(position, tableSize = 6, limpers = 0) {
  const late = POSITION_LATE_SCORE[normalizeTableSize(tableSize)][position] ?? 0.4;
  const limpAdj = Math.min(limpers, 2) * 0.15;
  const raw = 2.5 + late * 0.55 + limpAdj + randBetween(-0.15, 0.15);
  return round1(clamp(raw, 2.5, 3.5));
}

export function threeBetRaiseSize(openAmount, strength) {
  const norm = clamp((strength - 40) / 55, 0, 1);
  const mult = clamp(3 + norm + randBetween(-0.15, 0.15), 3, 4);
  return openAmount * mult;
}

export function valueBetFraction(strength) {
  const norm = clamp((strength - 62) / 38, 0, 1);
  return clamp(2 / 3 + norm * (1 - 2 / 3) + randBetween(-0.04, 0.04), 2 / 3, 1);
}

export function bluffBetFraction() {
  return clamp(randBetween(1 / 3, 1 / 2), 1 / 3, 1 / 2);
}

export function boardWetness(board) {
  if (!board || board.length === 0) return 0;
  let wet = 0;
  const suits = {};
  for (const c of board) suits[c[1]] = (suits[c[1]] || 0) + 1;
  const maxSuit = Math.max(...Object.values(suits));
  if (maxSuit >= 3) wet += 0.55;
  else if (maxSuit === 2) wet += 0.3;

  const ranks = [...new Set(board.map((c) => RANK_VAL[c[0]]))].sort((a, b) => a - b);
  if (ranks.length >= 3 && ranks[ranks.length - 1] - ranks[0] <= 4) wet += 0.35;
  else if (ranks.length >= 3 && ranks[ranks.length - 1] - ranks[0] <= 6) wet += 0.18;
  else if (ranks.length === 2 && ranks[1] - ranks[0] <= 2) wet += 0.15;
  if (ranks.length < board.length) wet -= 0.12;
  return clamp(wet, 0, 1);
}

export function cbetFraction(board) {
  const wet = boardWetness(board);
  return clamp(
    1 / 3 + wet * (1 / 2 - 1 / 3) + randBetween(-0.02, 0.02),
    1 / 3,
    1 / 2,
  );
}

export function postflopRaiseSize(currentBet, strength) {
  const norm = clamp((strength - 35) / 60, 0, 1);
  const mult = clamp(2.5 + norm + randBetween(-0.15, 0.15), 2.5, 3.5);
  return currentBet * mult;
}

function makeId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function totalPot(state) {
  return round2(state.players.reduce((a, p) => a + p.committed, 0));
}

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);

function pickMatchingHole(deck, handTypes, rng = Math.random) {
  const filters = normalizeHandTypeFilter(handTypes);
  if (!filters || !filters.length) return null;
  const matches = [];
  for (let i = 0; i < deck.length; i++) {
    for (let j = i + 1; j < deck.length; j++) {
      if (matchesHandType([deck[i], deck[j]], filters)) {
        matches.push([deck[i], deck[j]]);
      }
    }
  }
  if (!matches.length) return null;
  const idx = Math.min(matches.length - 1, Math.max(0, Math.floor(rng() * matches.length)));
  return matches[idx].slice();
}

function removeFromDeck(deck, cards) {
  for (const card of cards) {
    const idx = deck.indexOf(card);
    if (idx >= 0) deck.splice(idx, 1);
  }
}

export function createHand({
  heroSeat = 'random',
  stackDepth,
  opponentStyle,
  tableSize = 6,
  focus = null,
  practice = null,
  positions = undefined,
  position = undefined,
  handType = undefined,
  handTypes = undefined,
  handClass = undefined,
  handFilter = undefined,
  opponentType = undefined,
  depth = undefined,
} = {}) {
  const size = normalizeTableSize(tableSize);
  const direct = {};
  if (positions !== undefined) direct.positions = positions;
  if (position !== undefined) direct.position = position;
  if (handType !== undefined) direct.handType = handType;
  if (handTypes !== undefined) direct.handTypes = handTypes;
  if (handClass !== undefined) direct.handClass = handClass;
  if (handFilter !== undefined) direct.handFilter = handFilter;
  if (opponentType !== undefined) direct.opponentType = opponentType;
  if (depth !== undefined) direct.stackDepth = depth;
  const hasDirect = Object.keys(direct).length > 0;
  const focusIsSpec = focus && typeof focus === 'object' && !Array.isArray(focus);
  const focusSpec = focusIsSpec ? { ...focus } : null;
  const optsBase = practice && typeof practice === 'object' ? { ...practice } : null;
  const opts =
    optsBase || focusSpec || hasDirect
      ? { ...(focusSpec || {}), ...(optsBase || {}), ...direct }
      : null;
  const focusArg = focusIsSpec ? focus.focus ?? focus.focusTag ?? null : focus ?? null;
  const effectiveFocus = opts && hasOwn(opts, 'focus') ? opts.focus ?? null : focusArg;
  const plan = effectiveFocus || opts ? getPracticePlan(effectiveFocus, size, opts || {}) : null;

  let resolvedDepth;
  const optHasDepth = opts && (hasOwn(opts, 'stackDepth') || hasOwn(opts, 'depth'));
  if (optHasDepth) {
    const raw = hasOwn(opts, 'stackDepth') ? opts.stackDepth : opts.depth;
    const parsed = normalizePracticeDepth(raw);
    if (parsed != null) resolvedDepth = parsed;
  }
  if (resolvedDepth === undefined) {
    if (stackDepth !== undefined && stackDepth !== null) resolvedDepth = stackDepth;
    else if (plan?.configPatch?.stackDepth != null) resolvedDepth = plan.configPatch.stackDepth;
    else resolvedDepth = 100;
  }
  const depthValue = resolvedDepth;

  let style;
  const optHasOpp = opts && (hasOwn(opts, 'opponentType') || hasOwn(opts, 'opponentStyle'));
  if (optHasOpp) {
    const raw = hasOwn(opts, 'opponentType') ? opts.opponentType : opts.opponentStyle;
    style = normalizeOpponentType(raw) || 'mix';
  } else if (opponentStyle !== undefined && opponentStyle !== null) {
    style = opponentStyle;
  } else if (plan?.configPatch?.opponentStyle) {
    style = plan.configPatch.opponentStyle;
  } else {
    style = 'mix';
  }
  if (style !== 'mix' && !OPPONENT_DEFAULTS[style]) style = 'mix';

  const seats = getPositions(size);
  let heroIndex;
  const positionPool = plan && plan.positions && plan.positions.length ? plan.positions : seats;
  if (plan) {
    const wanted =
      heroSeat !== 'random' &&
      heroSeat != null &&
      seats.includes(heroSeat) &&
      positionPool.includes(heroSeat)
        ? heroSeat
        : positionPool[Math.floor(Math.random() * positionPool.length)];
    heroIndex = seats.indexOf(wanted);
    if (heroIndex < 0) heroIndex = Math.floor(Math.random() * seats.length);
  } else {
    const seatIdx = seats.indexOf(heroSeat);
    heroIndex =
      heroSeat === 'random' || heroSeat == null || seatIdx < 0
        ? Math.floor(Math.random() * seats.length)
        : seatIdx;
  }

  const mixOrder = shuffle(OPPONENT_IDS);
  let mixIdx = 0;

  const players = seats.map((position, seat) => {
    const isHero = seat === heroIndex;
    let type = null;
    if (!isHero) {
      if (style === 'mix') {
        type = mixOrder[mixIdx % mixOrder.length];
        mixIdx++;
      } else {
        type = style;
      }
    }
    return {
      seat,
      position,
      isHero,
      type,
      stack: depthValue,
      hole: [],
      folded: false,
      allIn: false,
      bet: 0,
      committed: 0,
      hasActed: false,
      revealed: false,
      handLabel: null,
      lastAction: null,
    };
  });

  const deck = shuffle(makeDeck());
  const handFilters = plan?.handTypes || null;
  if (handFilters && handFilters.length) {
    const heroPair = pickMatchingHole(deck, handFilters);
    if (heroPair) {
      removeFromDeck(deck, heroPair);
      players[heroIndex].hole = heroPair;
      for (const p of players) {
        if (p.isHero) continue;
        p.hole = [deck.pop(), deck.pop()];
      }
    } else {
      for (const p of players) {
        p.hole = [deck.pop(), deck.pop()];
      }
    }
  } else {
    for (const p of players) {
      p.hole = [deck.pop(), deck.pop()];
    }
  }

  const postBlind = (p, amt) => {
    p.stack = round2(p.stack - amt);
    p.bet = round2(p.bet + amt);
    p.committed = round2(p.committed + amt);
  };
  const n = players.length;
  postBlind(players[n - 2], SB_AMOUNT);
  postBlind(players[n - 1], BB_AMOUNT);

  return {
    handId: makeId(),
    config: { heroSeat: seats[heroIndex], stackDepth: depthValue, opponentStyle: style, tableSize: size },
    heroSeat: heroIndex,
    players,
    deck,
    board: [],
    street: 'preflop',
    currentBet: BB_AMOUNT,
    minRaiseTo: BB_AMOUNT * 2,
    actor: 0,
    phase: 'betting',
    handOverReason: null,
    winners: [],
    showdown: [],
    potFinal: 0,
    log: [
      { street: 'preflop', kind: 'info', text: `发牌：Hero 在 ${seats[heroIndex]}，${depthValue}bb 深度（${size}-max）` },
      { street: 'preflop', kind: 'blind', text: 'SB 投入 0.5bb，BB 投入 1bb' },
    ],
    heroHistory: [],
  };
}

function buildPresets(state, l) {
  if (!l.canRaise) return [];
  const pot = totalPot(state);
  const toCall = l.toCall;
  const raw = [];
  if (state.street === 'preflop' && state.currentBet <= BB_AMOUNT + 1e-9) {
    raw.push(...BET_SIZING.preflopOpen.map((s) => ({ label: s.label, amount: s.amount })));
  } else if (state.street === 'preflop') {
    raw.push(
      ...BET_SIZING.preflopVsRaise.map((s) => ({ label: s.label, amount: state.currentBet * s.mult })),
    );
  } else {
    const frac = (f) =>
      state.currentBet === 0 ? pot * f : state.currentBet + (pot + toCall) * f;
    raw.push(...BET_SIZING.postflop.map((s) => ({ label: s.label, amount: frac(s.frac) })));
  }
  const seen = new Set();
  const out = [];
  for (const r of raw) {
    let amt = roundHalf(r.amount);
    amt = clamp(amt, l.minRaiseTo, l.maxRaiseTo);
    amt = round2(amt);
    if (seen.has(amt)) continue;
    seen.add(amt);
    out.push({ label: r.label, amount: amt });
  }
  return out;
}

export function legalActions(state) {
  if (!state || state.phase !== 'betting' || state.actor == null) return null;
  const p = state.players[state.actor];
  const toCall = Math.max(0, round2(state.currentBet - p.bet));
  const callAmount = round2(Math.min(toCall, p.stack));
  const maxRaiseTo = round2(p.bet + p.stack);
  const canRaise = maxRaiseTo > state.currentBet + 1e-9;
  const minRaiseTo = round2(Math.min(state.minRaiseTo, maxRaiseTo));
  const l = {
    toCall,
    callAmount,
    canCheck: toCall <= 1e-9,
    canCall: toCall > 1e-9,
    canRaise,
    minRaiseTo,
    maxRaiseTo,
    isRaise: state.currentBet > 1e-9,
  };
  l.presets = buildPresets(state, l);
  return l;
}

function normalizeAction(state, l, action) {
  if (!action) return null;
  switch (action.type) {
    case 'fold':
      return { type: 'fold' };
    case 'check':
      return l.canCheck ? { type: 'check' } : null;
    case 'call':
      return l.canCall ? { type: 'call' } : null;
    case 'bet':
      if (!l.canRaise || state.currentBet > 1e-9) return null;
      return { type: 'bet', amount: round2(clamp(action.amount, l.minRaiseTo, l.maxRaiseTo)) };
    case 'raise':
      if (!l.canRaise || state.currentBet <= 1e-9) return null;
      return { type: 'raise', amount: round2(clamp(action.amount, l.minRaiseTo, l.maxRaiseTo)) };
    default:
      return null;
  }
}

export function heroAct(state, action) {
  if (!state || state.phase !== 'betting' || state.actor !== state.heroSeat) return state;
  const l = legalActions(state);
  const a = normalizeAction(state, l, action);
  if (!a) return state;
  return applyAction(state, state.actor, a);
}

export function stepAuto(state) {
  if (!state || state.phase !== 'betting' || state.actor == null) return state;
  const p = state.players[state.actor];
  if (p.isHero) return state;
  const action = decideOpponent(state, p);
  return applyAction(state, p.seat, action);
}

function putChips(p, amount) {
  const amt = Math.max(0, Math.min(amount, p.stack));
  p.stack = round2(p.stack - amt);
  p.bet = round2(p.bet + amt);
  p.committed = round2(p.committed + amt);
  if (p.stack <= 1e-9) {
    p.stack = 0;
    p.allIn = true;
  }
  return amt;
}

function applyAction(state, seat, action) {
  const s = clone(state);
  const p = s.players[seat];
  const l = legalActions(s);
  const prevBet = state.currentBet;
  const toCall = l.toCall;
  const potBefore = totalPot(s);
  const strength = handStrength(p.hole, s.board);
  let text = '';
  let chipsPut = 0;

  if (action.type === 'fold') {
    p.folded = true;
    p.hasActed = true;
    text = '弃牌';
  } else if (action.type === 'check') {
    p.hasActed = true;
    text = '过牌';
  } else if (action.type === 'call') {
    chipsPut = putChips(p, toCall);
    p.hasActed = true;
    text = p.allIn ? `跟注 ${fmtBb(chipsPut)}bb（全下）` : `跟注 ${fmtBb(chipsPut)}bb`;
  } else if (action.type === 'bet' || action.type === 'raise') {
    const target = round2(action.amount);
    chipsPut = putChips(p, target - p.bet);
    const actualTo = p.bet;
    const increment = actualTo - prevBet;
    s.currentBet = actualTo;
    s.minRaiseTo = round2(actualTo + Math.max(increment, BB_AMOUNT));
    for (const o of s.players) {
      if (o.seat !== seat && !o.folded && !o.allIn) o.hasActed = false;
    }
    p.hasActed = true;
    text = `${action.type === 'bet' ? '下注' : '加注到'} ${fmtBb(actualTo)}bb${p.allIn ? '（全下）' : ''}`;
  }
  p.lastAction = text;

  s.log.push({
    street: s.street,
    kind: 'action',
    seat,
    position: p.position,
    text: `${p.position}${p.isHero ? '(你)' : ''} ${text}`,
  });

  if (p.isHero) {
    s.heroHistory.push({
      street: s.street,
      type: action.type,
      amount: action.type === 'bet' || action.type === 'raise' ? round2(p.bet) : round2(chipsPut),
      toCall: round2(toCall),
      potBefore: round2(potBefore),
      strength,
      facingBet: toCall > 1e-9,
      facingRaise: s.street === 'preflop' ? prevBet > BB_AMOUNT + 1e-9 : prevBet > 1e-9,
      prevBet: round2(prevBet),
      position: p.position,
      stackDepth: s.config.stackDepth,
    });
  }

  return advanceAfterAction(s, seat);
}

function advanceAfterAction(s, fromSeat) {
  const alive = s.players.filter((p) => !p.folded);
  if (alive.length === 1) return endByFold(s, alive[0]);

  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (fromSeat + k) % n;
    const c = s.players[i];
    if (c.folded || c.allIn) continue;
    const owes = s.currentBet - c.bet > 1e-9;
    if (!c.hasActed || owes) {
      s.actor = i;
      return s;
    }
  }
  return finishStreet(s);
}

function finishStreet(s) {
  const alive = s.players.filter((p) => !p.folded);
  if (alive.length === 1) return endByFold(s, alive[0]);

  for (const p of s.players) {
    p.bet = 0;
    p.hasActed = false;
    p.lastAction = null;
  }
  s.currentBet = 0;
  s.minRaiseTo = BB_AMOUNT;
  s.actor = null;

  if (s.street === 'river') return showdown(s);

  const next = s.street === 'preflop' ? 'flop' : s.street === 'flop' ? 'turn' : 'river';
  s.street = next;
  const dealCount = next === 'flop' ? 3 : 1;
  s.board.push(...s.deck.splice(0, dealCount));
  s.log.push({
    street: next,
    kind: 'street',
    text: `【${STREET_NAMES[next]}】${s.board.map(cardLabel).join(' ')}`,
  });

  const able = s.players.filter((p) => !p.folded && !p.allIn);
  if (able.length <= 1) return finishStreet(s);

  const seatsN = s.players.length;
  for (let k = 0; k < seatsN; k++) {
    const i = (seatsN - 2 + k) % seatsN;
    const c = s.players[i];
    if (!c.folded && !c.allIn) {
      s.actor = i;
      break;
    }
  }
  return s;
}

function endByFold(s, winner) {
  const pot = totalPot(s);
  winner.stack = round2(winner.stack + pot);
  s.winners = [
    { seat: winner.seat, position: winner.position, amount: round2(pot), hand: null, reason: 'fold' },
  ];
  s.potFinal = round2(pot);
  s.phase = 'hand-over';
  s.handOverReason = 'fold';
  s.actor = null;
  s.log.push({
    street: s.street,
    kind: 'result',
    text: `${winner.position}${winner.isHero ? '(你)' : ''} 赢得底池 ${fmtBb(pot)}bb（其余玩家弃牌）`,
  });
  return s;
}

function showdown(s) {
  const alive = s.players.filter((p) => !p.folded);
  const evals = new Map();
  for (const p of alive) {
    p.revealed = true;
    const ev = evalBest([...p.hole, ...s.board]);
    evals.set(p.seat, ev);
    p.handLabel = handName(ev);
  }

  const levels = [
    ...new Set(s.players.filter((p) => p.committed > 1e-9).map((p) => round2(p.committed))),
  ].sort((a, b) => a - b);

  const gains = new Map();
  let prev = 0;
  for (const lvl of levels) {
    let amount = 0;
    for (const p of s.players) {
      amount += Math.max(0, Math.min(p.committed, lvl) - prev);
    }
    amount = round2(amount);
    prev = lvl;
    if (amount <= 0) continue;

    const eligible = s.players.filter((p) => !p.folded && p.committed >= lvl - 1e-9);
    if (eligible.length === 0) continue;
    let bestEv = null;
    for (const p of eligible) {
      const ev = evals.get(p.seat);
      if (!bestEv || compareEval(ev, bestEv) > 0) bestEv = ev;
    }
    const winners = eligible.filter((p) => compareEval(evals.get(p.seat), bestEv) === 0);
    const base = Math.floor((amount / winners.length) * 100) / 100;
    const rem = round2(amount - base * winners.length);
    winners.forEach((w, i) => {
      const share = round2(base + (i === 0 ? rem : 0));
      gains.set(w.seat, round2((gains.get(w.seat) || 0) + share));
    });
  }

  s.winners = [...gains.entries()]
    .map(([seat, amount]) => {
      const p = s.players[seat];
      p.stack = round2(p.stack + amount);
      return { seat, position: p.position, amount, hand: p.handLabel, reason: 'showdown' };
    })
    .sort((a, b) => b.amount - a.amount);

  s.showdown = alive.map((p) => ({
    seat: p.seat,
    position: p.position,
    isHero: p.isHero,
    hole: p.hole,
    handLabel: p.handLabel,
    won: gains.get(p.seat) || 0,
  }));
  s.potFinal = totalPot(s);
  s.phase = 'hand-over';
  s.handOverReason = 'showdown';
  s.actor = null;
  const winText = s.winners
    .map((w) => `${w.position}${s.players[w.seat].isHero ? '(你)' : ''} 以「${w.hand}」赢得 ${fmtBb(w.amount)}bb`)
    .join('；');
  s.log.push({ street: 'showdown', kind: 'result', text: `摊牌：${winText}` });
  return s;
}

function curveAt(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

const PREFLOP_ENTER_CURVE = [
  [15, 1.5],
  [25, 4],
  [35, 13],
  [45, 34],
  [55, 62],
  [65, 84],
  [75, 94],
  [85, 98],
];

const PREFLOP_DEFEND_CURVE = [
  [15, 8],
  [25, 22],
  [32, 36],
  [40, 56],
  [50, 72],
  [60, 86],
  [70, 93],
  [80, 97],
  [90, 99],
];

const POSTFLOP_CONTINUE_CURVE = [
  [16, 18],
  [24, 40],
  [32, 58],
  [38, 72],
  [46, 87],
  [54, 94],
  [64, 97],
  [74, 98.5],
  [84, 99],
  [92, 99.5],
];

export function decideOpponent(state, p) {
  const tableSize = normalizeTableSize(state.config?.tableSize);
  const t =
    getOpponentParams(p.type, tableSize) ||
    getOpponentParams(p.type, 6) ||
    OPPONENT_DEFAULTS['calling-station'];
  const l = legalActions(state);
  const toCall = l.toCall;
  const pot = totalPot(state);
  const street = state.street;
  const strength = handStrength(p.hole, state.board);
  const posF = getPositionVpipFactor(p.position, tableSize);
  const fold = { type: 'fold' };
  const check = { type: 'check' };
  const call = { type: 'call' };

  const raiseTo = (target) => {
    if (!l.canRaise) return l.canCheck ? check : call;
    const amt = round2(clamp(round1(target), l.minRaiseTo, l.maxRaiseTo));
    return { type: l.isRaise ? 'raise' : 'bet', amount: amt };
  };

  const countLimpers = () =>
    state.players.filter(
      (x) =>
        x.position !== 'BB' &&
        x.position !== 'SB' &&
        x.committed >= BB_AMOUNT - 1e-9 &&
        x.committed <= BB_AMOUNT + 1e-9,
    ).length;

  /* ---------- 无人下注：翻前 BB 选择 / 翻后过牌或下注 ---------- */

  if (toCall <= 1e-9) {
    if (street === 'preflop') {
      let raiseP;
      if (strength >= 75) raiseP = 68 + (t.raise - 20) * 0.5 + (strength - 75) * 0.4;
      else if (strength >= 58) raiseP = 42 + (t.raise - 20) * 0.6;
      else if (strength >= 42) raiseP = 18 + (t.raise - 20) * 0.4;
      else raiseP = t.bluff * 0.6;
      raiseP = clamp(raiseP, 2, 84);
      if (roll(raiseP)) return raiseTo(openRaiseSize(p.position, tableSize, countLimpers()));
      return check;
    }

    let betP;
    let size;
    if (strength >= 62) {
      // 价值下注：2/3～满池，牌力越强越接近满池；强牌保留慢打概率
      betP = clamp(70 + (t.cbet - 45) * 0.25 + (strength - 62) * 0.4, 50, 84);
      size = pot * valueBetFraction(strength);
    } else if (strength >= 42) {
      // 持续下注：1/3～1/2 池，干面小、湿面大
      betP = clamp(t.cbet * (0.8 + (posF - 1) * 0.5) + (strength - 42) * 0.7, 8, 80);
      size = pot * cbetFraction(state.board);
    } else {
      // 诈唬下注：1/3～1/2 池，弱牌也有小概率开火
      betP = clamp(t.bluff * 0.75 + (strength - 20) * 0.2, 2, 40);
      size = pot * bluffBetFraction();
    }
    if (roll(betP)) return raiseTo(size);
    return check;
  }

  /* ---------- 翻前无加注：开池 / 跟注（limp）/ 弃牌 ---------- */

  if (street === 'preflop' && state.currentBet <= BB_AMOUNT + 1e-9) {
    const style = clamp(t.vpip / 45, 0.35, 1.65);
    let enterP = curveAt(PREFLOP_ENTER_CURVE, strength) * style * posF;
    if (strength >= 78) enterP = 100;
    else if (strength >= 62) enterP = Math.max(enterP, 72);
    enterP = clamp(enterP, 2.5, 100);
    if (!roll(enterP)) return fold;

    let raiseP;
    if (strength >= 75) raiseP = 62 + (t.raise - 15) * 0.5 + (strength - 60) * 0.2;
    else if (strength >= 63) raiseP = 52 + (t.raise - 15) * 0.5 + (strength - 60) * 0.2;
    else if (strength >= 52) raiseP = 34 + (t.raise - 15) * 0.6 + (strength - 60) * 0.2;
    else if (strength >= 40) raiseP = 16 + (t.raise - 15) * 0.6;
    else raiseP = t.bluff * 0.8;
    raiseP = clamp(raiseP, 2, 84);
    if (roll(raiseP)) {
      return raiseTo(openRaiseSize(p.position, tableSize, countLimpers()));
    }
    return call;
  }

  /* ---------- 翻前面对加注：弃牌 / 跟注 / 3-bet ---------- */

  if (street === 'preflop') {
    const callStyle = clamp(0.92 + t.call / 200 - t.fold / 500, 0.86, 1.28);
    const posDef = 1 + (posF - 1) * 0.55;
    let continueP = curveAt(PREFLOP_DEFEND_CURVE, strength) * callStyle * posDef;
    if (strength >= 82) continueP = 100;
    else if (strength >= 72) continueP = Math.max(continueP, 90);
    continueP = clamp(continueP, 2.5, 100);
    if (!roll(continueP)) return fold;

    let raiseP;
    if (strength >= 78) raiseP = 58 + (t.raise - 20) * 0.7 + (strength - 78) * 0.5;
    else if (strength >= 62) raiseP = 30 + (t.raise - 20) * 0.6;
    else if (strength >= 48) raiseP = 12 + (t.raise - 20) * 0.45;
    else raiseP = t.bluff * 0.45;
    raiseP = clamp(raiseP, 2, 84);
    if (roll(raiseP)) return raiseTo(threeBetRaiseSize(state.currentBet, strength));
    return call;
  }

  /* ---------- 翻后面对下注：弃牌 / 跟注 / 加注 ---------- */

  const posAdj = 1.03 + (posF - 1) * 0.45;
  const pressure = toCall > pot * 0.6 && strength < 58 ? 0.95 : 1;
  const callStyle = clamp(0.92 + t.call / 200 - t.fold / 500, 0.86, 1.28);
  let continueP = curveAt(POSTFLOP_CONTINUE_CURVE, strength) * callStyle * posAdj * pressure;
  if (strength >= 80) continueP = 100;
  else if (strength >= 68) continueP = Math.max(continueP, 90);
  continueP = clamp(continueP, 2.5, 100);
  if (!roll(continueP)) return fold;

  let raiseP;
  if (strength >= 78) raiseP = 52 + (t.raise - 20) * 0.65 + (strength - 78) * 0.5;
  else if (strength >= 64) raiseP = 22 + (t.raise - 20) * 0.5;
  else if (strength >= 48) raiseP = 8 + (t.raise - 20) * 0.35;
  else raiseP = t.bluff * 0.4;
  raiseP = clamp(raiseP, 2, 84);
  if (roll(raiseP)) return raiseTo(postflopRaiseSize(state.currentBet, strength));
  return call;
}
