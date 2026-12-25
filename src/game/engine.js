import { makeDeck, shuffle, cardLabel } from './cards.js';
import { evalBest, compareEval, handName, handStrength } from './evaluator.js';
import { OPPONENT_IDS } from './opponents.js';
import {
  BET_SIZING,
  POSITIONS_BY_TABLE,
  getOpponentParams,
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
const round2 = (n) => Math.round(n * 100) / 100;
const roundHalf = (n) => Math.round(n * 2) / 2;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export function fmtBb(n) {
  return String(round2(n));
}

function makeId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function totalPot(state) {
  return round2(state.players.reduce((a, p) => a + p.committed, 0));
}

export function createHand({
  heroSeat = 'random',
  stackDepth = 100,
  opponentStyle = 'mix',
  tableSize = 6,
} = {}) {
  const size = normalizeTableSize(tableSize);
  const seats = getPositions(size);
  const seatIdx = seats.indexOf(heroSeat);
  const heroIndex =
    heroSeat === 'random' || heroSeat == null || seatIdx < 0
      ? Math.floor(Math.random() * seats.length)
      : seatIdx;

  const mixOrder = shuffle(OPPONENT_IDS);
  let mixIdx = 0;

  const players = seats.map((position, seat) => {
    const isHero = seat === heroIndex;
    let type = null;
    if (!isHero) {
      if (opponentStyle === 'mix') {
        type = mixOrder[mixIdx % mixOrder.length];
        mixIdx++;
      } else {
        type = opponentStyle;
      }
    }
    return {
      seat,
      position,
      isHero,
      type,
      stack: stackDepth,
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
  for (const p of players) {
    p.hole = [deck.pop(), deck.pop()];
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
    config: { heroSeat: seats[heroIndex], stackDepth, opponentStyle, tableSize: size },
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
      { street: 'preflop', kind: 'info', text: `发牌：Hero 在 ${seats[heroIndex]}，${stackDepth}bb 深度（${size}-max）` },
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

export function decideOpponent(state, p) {
  const t = getOpponentParams(p.type, state.config.tableSize) || getOpponentParams(p.type, 6);
  const l = legalActions(state);
  const toCall = l.toCall;
  const pot = totalPot(state);
  const street = state.street;
  const strength = handStrength(p.hole, state.board);
  const r = Math.random() * 100;
  const r2 = Math.random() * 100;
  const fold = { type: 'fold' };
  const check = { type: 'check' };
  const call = { type: 'call' };

  const raiseTo = (target) => {
    let amt = clamp(roundHalf(target), l.minRaiseTo, l.maxRaiseTo);
    return { type: l.isRaise ? 'raise' : 'bet', amount: round2(amt) };
  };

  if (toCall <= 1e-9) {
    if (street === 'preflop') {
      const limpers = state.players.filter(
        (x) => x.position !== 'BB' && x.position !== 'SB' && x.committed >= BB_AMOUNT - 1e-9 && x.committed <= BB_AMOUNT + 1e-9,
      ).length;
      if (strength >= 62 && r < t.raise + 30) return raiseTo(3 + limpers);
      if (strength < 42 && r < t.bluff * 0.5) return raiseTo(3 + limpers);
      return check;
    }
    if (r < t.cbet) {
      const frac = strength >= 68 ? 0.75 : strength >= 50 ? 0.6 : 0.5;
      return raiseTo(Math.max(BB_AMOUNT, roundHalf(pot * frac)));
    }
    return check;
  }

  const callAdj = (t.call - 35) * 0.3;
  const preflopRaised = state.currentBet > BB_AMOUNT + 1e-9;

  if (street === 'preflop' && !preflopRaised) {
    if (r < t.vpip) {
      if (r2 < t.raise) {
        const limpers = state.players.filter(
          (x) => x.hasActed && x.bet >= BB_AMOUNT - 1e-9 && x.position !== 'BB',
        ).length;
        return raiseTo(2.5 + limpers);
      }
      return call;
    }
    return fold;
  }

  if (street === 'preflop') {
    let foldP;
    if (strength >= 80) foldP = 0;
    else if (strength >= 65) foldP = Math.max(3, t.fold * 0.2);
    else if (strength >= 50) foldP = t.fold * 0.55;
    else if (strength >= 38) foldP = t.fold + 10 - callAdj * 0.5;
    else foldP = t.fold + 32 - callAdj;
    foldP = clamp(foldP, 0, 95);
    if (r < foldP) return fold;

    if (strength < 45 && r2 < t.bluff) return raiseTo(state.currentBet * 2.8);
    const raiseChance = t.raise + (strength >= 78 ? 32 : strength >= 64 ? 12 : 0);
    if (r2 < raiseChance) return raiseTo(state.currentBet * 3);
    return call;
  }

  let foldP;
  const betPressure = toCall > pot * 0.6 ? 8 : 0;
  if (strength >= 80) foldP = 0;
  else if (strength >= 66) foldP = Math.max(3, t.fold * 0.18);
  else if (strength >= 50) foldP = t.fold * 0.55;
  else if (strength >= 36) foldP = t.fold + 8 - callAdj * 0.5 + betPressure;
  else foldP = t.fold + 36 - callAdj + betPressure;
  foldP = clamp(foldP, 0, 95);
  if (r < foldP) return fold;

  const bigRaise = state.currentBet + Math.max(BB_AMOUNT, roundHalf((pot + toCall) * 0.8));
  if (strength < 42 && r2 < t.bluff) return raiseTo(bigRaise);
  const raiseChance = t.raise + (strength >= 80 ? 32 : strength >= 66 ? 14 : 0);
  if (r2 < raiseChance) return raiseTo(bigRaise);
  return call;
}
