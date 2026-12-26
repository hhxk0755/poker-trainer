import assert from 'node:assert/strict';
import { createHand, heroAct, stepAuto, legalActions, totalPot, SEATS } from '../src/game/engine.js';
import { evalBest, compareEval, preflopStrength } from '../src/game/evaluator.js';
import { buildFeedback } from '../src/game/feedback.js';
import { seatsFor } from '../src/game/engine.js';
import {
  OPPONENT_DEFAULTS,
  TABLE_SIZE_ADJUST,
  TABLE_SIZE_ADJUST_TEXT,
  getOpponentParams,
  getPositions,
  TAG_PRIORITY,
  BET_SIZING,
  POSTFLOP_DIRECTIONS,
  PREFLOP_DIRECTIONS,
  FEEDBACK_TEMPLATES,
  DISCLAIMER,
} from '../src/game/reference.js';
import { aggregateHands } from '../src/storage/stats.js';
import { buildHandRecord } from '../src/storage/record.js';
import { handsToCSV, handsToJSON } from '../src/storage/export.js';

/* ---------- evaluator ---------- */

assert.equal(evalBest(['As', 'Ks', 'Qs', 'Js', 'Ts']).cat, 8, 'royal flush');
assert.equal(evalBest(['Ah', '2d', '3c', '4s', '5h']).cat, 4, 'wheel straight');
assert.ok(
  compareEval(evalBest(['Ah', '2h', '3h', '4h', '5h']), evalBest(['2h', '3h', '4h', '5h', '6h'])) < 0,
  '6-high straight flush beats 5-high',
);
assert.ok(
  compareEval(evalBest(['Ah', 'Ad', 'Ac', 'Kh', 'Kd']), evalBest(['Ah', 'Kh', 'Qh', 'Jh', '2h'])) > 0,
  'full house beats flush',
);
assert.ok(
  compareEval(evalBest(['Ah', 'Ad', 'Kh', 'Kd', '2c']), evalBest(['Ah', 'Ad', 'Qh', 'Qd', 'Kc'])) > 0,
  'two pair kicker',
);
assert.ok(
  compareEval(evalBest(['Ah', 'Kd', 'Qc', 'Js', '9h']), evalBest(['Ah', 'Kd', 'Qc', 'Js', '8h'])) > 0,
  'high card kicker',
);
assert.ok(
  evalBest(['As', 'Kh', 'Qd', 'Jc', '9s', '2d', '3c']).cat === 0 &&
    evalBest(['As', 'Ah', 'Qd', 'Jc', '9s', '2d', '3c']).cat === 1,
  '7-card best hand',
);
assert.ok(preflopStrength(['As', 'Ah']) > preflopStrength(['Ks', 'Kh']), 'AA > KK');
assert.ok(preflopStrength(['As', 'Ks']) > preflopStrength(['As', 'Kh']), 'AKs > AKo');
assert.ok(preflopStrength(['As', 'Kh']) > preflopStrength(['7s', '2h']), 'AKo > 72o');
assert.ok(preflopStrength(['7s', '2h']) < 30, '72o is trash');

/* ---------- createHand / legalActions ---------- */

{
  const s = createHand({ heroSeat: 'UTG', stackDepth: 100, opponentStyle: 'mix' });
  assert.equal(s.heroSeat, 0);
  assert.equal(s.actor, 0);
  assert.equal(s.players.filter((p) => p.hole.length === 2).length, 6);
  assert.equal(new Set(s.players.flatMap((p) => p.hole)).size, 12, 'no duplicate hole cards');
  assert.equal(s.deck.length, 40);
  assert.equal(s.board.length, 0);
  assert.equal(totalPot(s), 1.5);
  assert.equal(s.players.filter((p) => p.isHero).length, 1);
  assert.ok(s.players.filter((p) => !p.isHero).every((p) => p.type), 'every opponent has a type');

  const l = legalActions(s);
  assert.equal(l.toCall, 1);
  assert.equal(l.canCheck, false);
  assert.equal(l.canRaise, true);
  assert.deepEqual(l.presets.map((p) => p.amount), [2.5, 3, 4]);

  assert.equal(heroAct(s, { type: 'check' }), s, 'invalid check is ignored');
  const s2 = heroAct(s, { type: 'raise', amount: 2.5 });
  assert.equal(s2.players[0].stack, 97.5);
  assert.equal(s2.currentBet, 2.5);
  assert.equal(s2.actor, 1, 'HJ acts after UTG raises');
  assert.equal(s2.heroHistory.length, 1);
  assert.equal(s2.heroHistory[0].facingRaise, false);
}

{
  const s = createHand({ heroSeat: 'BB', stackDepth: 50, opponentStyle: 'tight-weak' });
  assert.equal(s.heroSeat, 5);
  assert.equal(s.players[5].stack, 49);
  assert.equal(s.players[4].stack, 49.5);
  assert.ok(s.players.filter((p) => !p.isHero).every((p) => p.type === 'tight-weak'));
}

/* ---------- feedback (synthetic states) ---------- */

function synthGame({
  heroSeat = 0, stackDepth = 100, potFinal = 1.5, heroCommitted = 0, heroHistory = [], handOverReason = 'fold',
}) {
  const players = SEATS.map((position, seat) => ({
    seat, position, isHero: seat === heroSeat, type: seat === heroSeat ? null : 'calling-station',
    stack: stackDepth, hole: [], folded: false, allIn: false, bet: 0,
    committed: seat === heroSeat ? heroCommitted : 0,
    hasActed: false, revealed: false, handLabel: null, lastAction: null,
  }));
  return {
    handId: 'test', config: { heroSeat: SEATS[heroSeat], stackDepth, opponentStyle: 'mix' },
    heroSeat, players, board: [], street: 'river', phase: 'hand-over', handOverReason,
    winners: [{ seat: heroSeat, position: SEATS[heroSeat], amount: potFinal, hand: null, reason: handOverReason }],
    showdown: [], potFinal, log: [], heroHistory,
  };
}

{
  const fb = buildFeedback(synthGame({
    heroSeat: 0,
    heroHistory: [{ street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false }],
  }), 'test');
  assert.equal(fb.tag, '翻前放宽');
  assert.equal(fb.direction, '更紧');
  assert.ok(fb.freqLine.includes('方向性建议，精确频率需 solver 验证'));
  assert.equal(fb.freqLabel, '开池');
}
{
  const fb = buildFeedback(synthGame({
    heroSeat: 2,
    heroHistory: [
      { street: 'preflop', type: 'call', amount: 1, toCall: 1, potBefore: 1.5, strength: 60, facingBet: true, facingRaise: false },
      { street: 'flop', type: 'bet', amount: 3, toCall: 0, potBefore: 4, strength: 30, facingBet: false, facingRaise: false },
    ],
  }), 'test');
  assert.equal(fb.tag, 'bluff 失控');
  assert.equal(fb.direction, '更紧');
  assert.ok(fb.reason.includes('弃牌率只有 20%'));
  assert.equal(fb.mainOpponent.name, '跟注站');
  assert.equal(fb.freqLabel, '入池');
}
{
  const fb = buildFeedback(synthGame({
    heroSeat: 3,
    heroHistory: [{ street: 'preflop', type: 'fold', amount: 0, toCall: 1, potBefore: 1.5, strength: 40, facingBet: true, facingRaise: false }],
  }), 'test');
  assert.equal(fb.direction, '更宽');
  assert.equal(fb.tag, null);
}
{
  const fb = buildFeedback(synthGame({
    heroSeat: 1,
    heroHistory: [
      { street: 'preflop', type: 'call', amount: 1, toCall: 1, potBefore: 1.5, strength: 50, facingBet: true, facingRaise: false },
      { street: 'flop', type: 'call', amount: 2, toCall: 2, potBefore: 5, strength: 45, facingBet: true, facingRaise: false },
    ],
  }), 'test');
  assert.equal(fb.tag, '跟注过多');
  assert.equal(fb.direction, '更紧');
}
{
  const fb = buildFeedback(synthGame({
    heroSeat: 3, stackDepth: 200, potFinal: 80, heroCommitted: 40,
    heroHistory: [{ street: 'preflop', type: 'raise', amount: 3, toCall: 1, potBefore: 1.5, strength: 70, facingBet: true, facingRaise: false }],
  }), 'test');
  assert.equal(fb.tag, '深筹码乱打');
  assert.equal(fb.direction, '维持当前');
}

/* ---------- random full-hand simulation ---------- */

const styles = ['mix', 'calling-station', 'fish', 'loose-passive', 'tight-weak', 'pro'];
const depths = [50, 100, 200];
const tagCount = {};
let hands = 0;
let showdowns = 0;
let foldWins = 0;
let maxActions = 0;

for (let i = 0; i < 800; i++) {
  const depth = depths[i % 3];
  const style = styles[i % 6];
  let s = createHand({ heroSeat: 'random', stackDepth: depth, opponentStyle: style });
  let guard = 0;

  while (s.phase === 'betting' && guard < 500) {
    guard++;
    const actor = s.players[s.actor];
    if (actor.isHero) {
      const l = legalActions(s);
      const r = Math.random();
      let act;
      if (r < 0.2) act = { type: 'fold' };
      else if (l.canRaise && r > 0.58) {
        act = { type: l.isRaise ? 'raise' : 'bet', amount: l.presets[Math.floor(Math.random() * l.presets.length)].amount };
      } else {
        act = l.canCheck ? { type: 'check' } : { type: 'call' };
      }
      const before = s;
      s = heroAct(s, act);
      assert.notEqual(s, before, `heroAct must advance (hand ${i}, ${JSON.stringify(act)})`);
    } else {
      const before = s;
      s = stepAuto(s);
      assert.notEqual(s, before, `stepAuto must advance (hand ${i})`);
    }
    for (const p of s.players) {
      assert.ok(p.stack >= -1e-9, 'stack must never go negative');
      assert.ok(p.bet >= -1e-9, 'bet must never go negative');
    }
  }

  assert.ok(guard < 500, `hand ${i} did not terminate`);
  maxActions = Math.max(maxActions, guard);
  assert.equal(s.phase, 'hand-over', `hand ${i} should be over`);

  const expected = 6 * depth;
  const total = s.players.reduce((a, p) => a + p.stack, 0);
  assert.ok(Math.abs(total - expected) < 0.12, `chip conservation broken: ${total} vs ${expected}`);

  if (s.handOverReason === 'showdown') {
    showdowns++;
    assert.equal(s.board.length, 5, 'showdown has full board');
    assert.ok(s.showdown.length >= 2, 'showdown has 2+ players');
  } else {
    foldWins++;
  }

  const fb = buildFeedback(s, '我的判断');
  assert.ok(fb.directionLine.includes('方向'), 'feedback has direction');
  assert.ok(fb.reason.length > 5, 'feedback has reason');
  assert.ok(fb.freqLine.includes('方向性建议，精确频率需 solver 验证'), 'feedback has disclaimer');
  assert.ok(fb.tag === null || typeof fb.tag === 'string');
  const key = fb.tag || '无标签';
  tagCount[key] = (tagCount[key] || 0) + 1;
  hands++;
}

console.log(`OK ${hands} hands · showdown ${showdowns} · fold-win ${foldWins} · max actions/hand ${maxActions}`);
console.log('tag distribution:', tagCount);

/* ---------- reference table / 8-max / storage helpers ---------- */

assert.equal(OPPONENT_DEFAULTS['calling-station'].vpip, 45);
assert.equal(OPPONENT_DEFAULTS['calling-station'].call, 60);
assert.equal(OPPONENT_DEFAULTS['calling-station'].raise, 8);
assert.equal(OPPONENT_DEFAULTS['calling-station'].cbet, 40);
assert.equal(OPPONENT_DEFAULTS['calling-station'].fold, 20);
assert.equal(OPPONENT_DEFAULTS['calling-station'].bluff, 5);
assert.equal(OPPONENT_DEFAULTS.fish.vpip, 70);
assert.equal(OPPONENT_DEFAULTS.fish.call, 35);
assert.equal(OPPONENT_DEFAULTS.fish.raise, 40);
assert.equal(OPPONENT_DEFAULTS.fish.cbet, 65);
assert.equal(OPPONENT_DEFAULTS.fish.fold, 10);
assert.equal(OPPONENT_DEFAULTS.fish.bluff, 45);
assert.equal(OPPONENT_DEFAULTS['loose-passive'].vpip, 55);
assert.equal(OPPONENT_DEFAULTS['loose-passive'].call, 50);
assert.equal(OPPONENT_DEFAULTS['loose-passive'].raise, 12);
assert.equal(OPPONENT_DEFAULTS['loose-passive'].cbet, 35);
assert.equal(OPPONENT_DEFAULTS['loose-passive'].fold, 15);
assert.equal(OPPONENT_DEFAULTS['loose-passive'].bluff, 10);
assert.equal(OPPONENT_DEFAULTS['tight-weak'].vpip, 18);
assert.equal(OPPONENT_DEFAULTS['tight-weak'].call, 20);
assert.equal(OPPONENT_DEFAULTS['tight-weak'].raise, 8);
assert.equal(OPPONENT_DEFAULTS['tight-weak'].cbet, 25);
assert.equal(OPPONENT_DEFAULTS['tight-weak'].fold, 45);
assert.equal(OPPONENT_DEFAULTS['tight-weak'].bluff, 5);
assert.equal(OPPONENT_DEFAULTS.pro.name, '职业玩家');
assert.equal(OPPONENT_DEFAULTS.pro.vpip, 24);
assert.equal(OPPONENT_DEFAULTS.pro.call, 28);
assert.equal(OPPONENT_DEFAULTS.pro.raise, 22);
assert.equal(OPPONENT_DEFAULTS.pro.cbet, 62);
assert.equal(OPPONENT_DEFAULTS.pro.fold, 38);
assert.equal(OPPONENT_DEFAULTS.pro.bluff, 28);
assert.equal(Object.keys(OPPONENT_DEFAULTS).length, 5);

assert.equal(TABLE_SIZE_ADJUST[6].vpip, 1);
assert.equal(TABLE_SIZE_ADJUST[8].vpip, 0.85);
assert.equal(TABLE_SIZE_ADJUST[8].threeBet, 1.1);
assert.equal(TABLE_SIZE_ADJUST[8].fold, 1.05);
assert.equal(getOpponentParams('calling-station', 6).vpip, 45);
assert.equal(getOpponentParams('calling-station', 8).vpip, 38);
assert.equal(getOpponentParams('calling-station', 8).raise, 9);
assert.equal(getOpponentParams('calling-station', 8).fold, 21);
assert.equal(getOpponentParams('fish', 8).vpip, 60);
assert.equal(getOpponentParams('fish', 8).raise, 44);
assert.equal(getOpponentParams('fish', 8).fold, 11);
assert.ok(TABLE_SIZE_ADJUST_TEXT.includes('VPIP×0.85'));
assert.ok(TABLE_SIZE_ADJUST_TEXT.includes('3bet×1.1'));
assert.ok(TABLE_SIZE_ADJUST_TEXT.includes('Fold×1.05'));

assert.deepEqual(TAG_PRIORITY, ['翻前放宽', '跟注过多', 'bluff 失控', '深筹码乱打', '局选错']);
assert.deepEqual(getPositions(6), ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
assert.deepEqual(getPositions(8), ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
assert.equal(Object.keys(PREFLOP_DIRECTIONS[8]).length, 8);
assert.ok(POSTFLOP_DIRECTIONS.value && POSTFLOP_DIRECTIONS.bluff && POSTFLOP_DIRECTIONS.cbet);
assert.equal(BET_SIZING.preflopOpen.length, 3);
assert.equal(BET_SIZING.postflop.length, 3);
assert.equal(
  FEEDBACK_TEMPLATES.frequency('开池', 20),
  `参考方向：开池范围约 20%（${DISCLAIMER}）`,
);

/* ---------- 8-max engine ---------- */

{
  const s8 = createHand({ heroSeat: 'UTG+1', stackDepth: 100, opponentStyle: 'mix', tableSize: 8 });
  assert.equal(s8.players.length, 8);
  assert.equal(s8.heroSeat, 1);
  assert.equal(s8.players[1].position, 'UTG+1');
  assert.equal(s8.actor, 0);
  assert.equal(s8.players.filter((p) => p.isHero).length, 1);
  assert.equal(new Set(s8.players.flatMap((p) => p.hole)).size, 16);
  assert.equal(s8.players[6].position, 'SB');
  assert.equal(s8.players[6].stack, 99.5);
  assert.equal(s8.players[7].position, 'BB');
  assert.equal(s8.players[7].stack, 99);
  assert.equal(totalPot(s8), 1.5);
  assert.equal(s8.config.tableSize, 8);
  assert.equal(s8.config.heroSeat, 'UTG+1');
  assert.equal(s8.deck.length, 52 - 16);
  const l8 = legalActions(s8);
  assert.equal(l8.toCall, 1);
  assert.equal(l8.canRaise, true);
  assert.deepEqual(l8.presets.map((p) => p.amount), [2.5, 3, 4]);
  assert.equal(seatsFor(8).length, 8);
  assert.equal(seatsFor(6).length, 6);
}

{
  const styles8 = ['mix', 'calling-station', 'fish', 'loose-passive', 'tight-weak', 'pro'];
  let count8 = 0;
  for (let i = 0; i < 40; i++) {
    let s = createHand({
      heroSeat: 'random',
      stackDepth: [50, 100, 200][i % 3],
      opponentStyle: styles8[i % 6],
      tableSize: 8,
    });
    let guard = 0;
    while (s.phase === 'betting' && guard < 600) {
      guard++;
      const actor = s.players[s.actor];
      if (actor.isHero) {
        const l = legalActions(s);
        const r = Math.random();
        if (r < 0.2) s = heroAct(s, { type: 'fold' });
        else if (l.canRaise && r > 0.6) {
          s = heroAct(s, {
            type: l.isRaise ? 'raise' : 'bet',
            amount: l.presets[Math.floor(Math.random() * l.presets.length)].amount,
          });
        } else {
          s = heroAct(s, l.canCheck ? { type: 'check' } : { type: 'call' });
        }
      } else {
        s = stepAuto(s);
      }
    }
    assert.ok(guard < 600, `8-max hand ${i} did not terminate`);
    assert.equal(s.phase, 'hand-over');
    const total = s.players.reduce((a, p) => a + p.stack, 0);
    assert.ok(
      Math.abs(total - 8 * s.config.stackDepth) < 0.15,
      `8-max chip conservation broken: ${total} vs ${8 * s.config.stackDepth}`,
    );
    const fb = buildFeedback(s, '8max test');
    assert.ok(fb.directionLine.includes('方向'));
    assert.ok(fb.reason.length > 5);
    assert.ok(fb.tableSizeAdjust.text.includes('VPIP×0.85'));
    assert.ok(fb.tableSizeAdjust.text.includes('3bet×1.1'));
    assert.ok(fb.tableSizeAdjust.text.includes('Fold×1.05'));
    count8++;
  }
  assert.equal(count8, 40);
}

/* ---------- 8-max feedback & tag priority ---------- */

{
  const positions8 = getPositions(8);
  const players = positions8.map((position, seat) => ({
    seat,
    position,
    isHero: seat === 0,
    type: seat === 0 ? null : 'calling-station',
    stack: 200,
    hole: [],
    folded: false,
    allIn: false,
    bet: 0,
    committed: seat === 0 ? 40 : 0,
    hasActed: false,
    revealed: false,
    handLabel: null,
    lastAction: null,
  }));
  const g8 = {
    handId: 'test8',
    config: { heroSeat: 'UTG', stackDepth: 200, opponentStyle: 'mix', tableSize: 8 },
    heroSeat: 0,
    players,
    board: [],
    street: 'river',
    phase: 'hand-over',
    handOverReason: 'fold',
    winners: [{ seat: 0, position: 'UTG', amount: 80, hand: null, reason: 'fold' }],
    showdown: [],
    potFinal: 80,
    log: [],
    heroHistory: [
      {
        street: 'preflop',
        type: 'raise',
        amount: 2.5,
        toCall: 1,
        potBefore: 1.5,
        strength: 40,
        facingBet: true,
        facingRaise: false,
      },
    ],
  };
  const fb8 = buildFeedback(g8, 'test');
  assert.equal(fb8.tag, '翻前放宽');
  assert.equal(fb8.direction, '更紧');
  assert.equal(fb8.tableSize, 8);
  assert.equal(fb8.freqLabel, '开池');
  assert.equal(fb8.tableSizeAdjust.notes.length, 3);
  assert.ok(fb8.tableSizeAdjust.text.includes('方向性建议，精确频率需 solver 验证'));
  assert.equal(fb8.mainOpponent.fold, 21);
  assert.ok(fb8.sizing && fb8.sizing.verdict === '合理');
}

{
  const fbMulti = buildFeedback(
    synthGame({
      heroSeat: 0,
      stackDepth: 200,
      potFinal: 80,
      heroCommitted: 40,
      heroHistory: [
        {
          street: 'preflop',
          type: 'raise',
          amount: 2.5,
          toCall: 1,
          potBefore: 1.5,
          strength: 30,
          facingBet: true,
          facingRaise: false,
        },
      ],
    }),
    'test',
  );
  assert.equal(fbMulti.tag, '翻前放宽');
  assert.equal(fbMulti.direction, '更紧');
}

{
  const fbSizing = buildFeedback(
    synthGame({
      heroSeat: 2,
      heroHistory: [
        { street: 'preflop', type: 'call', amount: 1, toCall: 1, potBefore: 1.5, strength: 60, facingBet: true, facingRaise: false },
        { street: 'flop', type: 'bet', amount: 3, toCall: 0, potBefore: 4, strength: 30, facingBet: false, facingRaise: false },
      ],
    }),
    'test',
  );
  assert.ok(fbSizing.sizing);
  assert.equal(fbSizing.sizing.verdict, '偏大');
  assert.equal(fbSizing.postflopDir.id, 'bluff');
}

/* ---------- storage helpers ---------- */

{
  const rows = [
    {
      id: 'h1',
      timestamp: '2026-12-01T10:00:00.000Z',
      month: '2026-12',
      opponentType: 'calling-station',
      tag: 'bluff 失控',
      userJudgment: '含"引号", 逗号',
    },
    {
      id: 'h2',
      timestamp: '2026-12-02T10:00:00.000Z',
      month: '2026-12',
      opponentType: 'fish',
      tag: null,
      userJudgment: '第二行\n换行',
    },
    {
      id: 'h3',
      timestamp: '2026-11-15T10:00:00.000Z',
      month: '2026-11',
      opponentType: 'calling-station',
      tag: '翻前放宽',
      userJudgment: 'x',
    },
  ];
  const agg = aggregateHands(rows);
  assert.equal(agg.total, 3);
  assert.equal(agg.byTag.find((x) => x.label === '无标签').count, 1);
  assert.equal(agg.byTag.find((x) => x.label === '翻前放宽').count, 1);
  assert.equal(agg.byTag.find((x) => x.label === 'bluff 失控').count, 1);
  assert.equal(agg.byOpponent.find((x) => x.key === 'calling-station').count, 2);
  assert.equal(agg.byOpponent.find((x) => x.key === 'fish').count, 1);
  assert.equal(agg.byMonth.length, 2);
  assert.equal(agg.byMonth[0].month, '2026-12');
  assert.equal(agg.byMonth[0].total, 2);
  assert.equal(agg.byMonth[1].month, '2026-11');
  assert.equal(JSON.parse(handsToJSON(rows)).length, 3);
  const csv = handsToCSV(rows);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('""引号""'));
  assert.ok(csv.includes('2026-12'));
  console.log('OK reference / 8-max / storage checks');
}

/* ---------- pro opponent feedback ---------- */

{
  const gPro = synthGame({
    heroSeat: 0,
    stackDepth: 100,
    potFinal: 6,
    heroCommitted: 3,
    heroHistory: [
      { street: 'preflop', type: 'call', amount: 1, toCall: 1, potBefore: 1.5, strength: 50, facingBet: true, facingRaise: false },
      { street: 'flop', type: 'call', amount: 2, toCall: 2, potBefore: 5, strength: 45, facingBet: true, facingRaise: false },
    ],
  });
  gPro.players = gPro.players.map((p) => (p.isHero ? p : { ...p, type: 'pro' }));
  const fbPro = buildFeedback(gPro, 'pro test');
  assert.equal(fbPro.mainOpponent.type, 'pro');
  assert.equal(fbPro.mainOpponent.name, '职业玩家');
  assert.equal(fbPro.mainOpponent.vpip, 24);
  assert.equal(fbPro.mainOpponent.fold, 38);
  assert.ok(fbPro.reason.length > 5);
}

/* ---------- EV directional evaluation ---------- */

{
  const fbNoAct = buildFeedback(synthGame({ heroSeat: 0, potFinal: 1.5, heroHistory: [] }), 'test');
  assert.equal(fbNoAct.ev, null, 'no heroHistory -> ev null');

  const fbNeg = buildFeedback(
    synthGame({
      heroSeat: 0,
      potFinal: 1.5,
      heroCommitted: 0,
      heroHistory: [
        { street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
      ],
    }),
    'test',
  );
  assert.equal(fbNeg.tag, '翻前放宽');
  assert.ok(fbNeg.ev, 'tagged hand has ev');
  assert.equal(fbNeg.ev.sign, '-');
  assert.ok(fbNeg.ev.estimate < 0 && fbNeg.ev.estimate >= -8, 'negative ev within cap');
  assert.equal(Number(fbNeg.ev.estimate.toFixed(1)), fbNeg.ev.estimate, 'ev one decimal');
  assert.equal(fbNeg.ev.directionText, '负 EV');
  assert.equal(fbNeg.ev.note, '方向性估算，非 solver 精确值');
  assert.equal(fbNeg.ev.result, 1.5);
  assert.ok(fbNeg.ev.reason.length > 5);
  assert.ok(fbNeg.ev.compareLine.includes('决策 EV'));
  assert.ok(fbNeg.ev.compareLine.includes('实际结果'));

  const fbCap = buildFeedback(
    synthGame({
      heroSeat: 3,
      stackDepth: 200,
      potFinal: 80,
      heroCommitted: 40,
      heroHistory: [
        { street: 'preflop', type: 'raise', amount: 3, toCall: 1, potBefore: 1.5, strength: 70, facingBet: true, facingRaise: false },
      ],
    }),
    'test',
  );
  assert.equal(fbCap.tag, '深筹码乱打');
  assert.equal(fbCap.ev.estimate, -8);
  assert.equal(fbCap.ev.result, 40);

  const fbKeep = buildFeedback(
    synthGame({
      heroSeat: 0,
      potFinal: 1.5,
      heroHistory: [
        { street: 'preflop', type: 'fold', amount: 0, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
      ],
    }),
    'test',
  );
  assert.equal(fbKeep.tag, null);
  assert.equal(fbKeep.direction, '维持当前');
  assert.equal(fbKeep.ev.sign, '+');
  assert.ok(fbKeep.ev.estimate >= 0.3 && fbKeep.ev.estimate <= 1.0, 'no-tag keep ev +0.3..+1.0');
  assert.equal(fbKeep.ev.directionText, '正 EV');

  const fbWide = buildFeedback(
    synthGame({
      heroSeat: 3,
      potFinal: 1.5,
      heroHistory: [
        { street: 'preflop', type: 'fold', amount: 0, toCall: 1, potBefore: 1.5, strength: 40, facingBet: true, facingRaise: false },
      ],
    }),
    'test',
  );
  assert.equal(fbWide.tag, null);
  assert.equal(fbWide.direction, '更宽');
  assert.ok(Math.abs(fbWide.ev.estimate) <= 0.2 + 1e-9, 'no-tag directional ev within ±0.2');
  assert.equal(fbWide.ev.directionText, '接近 0（中性）');
  assert.ok(fbWide.ev.sign === '+' || fbWide.ev.sign === '-');

  const recGame = synthGame({
    heroSeat: 0,
    potFinal: 1.5,
    heroCommitted: 0,
    heroHistory: [
      { street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
    ],
  });
  const recFb = buildFeedback(recGame, 'test');
  const rec = buildHandRecord(recGame, 'test', recFb);
  assert.equal(rec.evSign, '-');
  assert.equal(rec.evEstimate, recFb.ev.estimate);
  assert.equal(rec.evResult, 1.5);
  assert.ok(handsToJSON([rec]).includes('"evSign": "-"'));
  const recCsvHead = handsToCSV([rec]).split('\r\n')[0];
  assert.ok(recCsvHead.includes('evSign'));
  assert.ok(recCsvHead.includes('evEstimate'));
  assert.ok(recCsvHead.includes('evResult'));
  assert.ok(handsToCSV([rec]).includes(`"${rec.evEstimate}"`));

  const evRows = [
    { id: 'e1', timestamp: '2026-12-01T10:00:00.000Z', month: '2026-12', opponentType: 'fish', tag: null, evSign: '+', evEstimate: 0.4, evResult: 1.5 },
    { id: 'e2', timestamp: '2026-12-02T10:00:00.000Z', month: '2026-12', opponentType: 'fish', tag: 'bluff 失控', evSign: '-', evEstimate: -1.2, evResult: -2 },
    { id: 'e3', timestamp: '2026-12-03T10:00:00.000Z', month: '2026-12', opponentType: 'fish', tag: null, evSign: '+', evEstimate: 0.8, evResult: 3 },
  ];
  const evAgg = aggregateHands(evRows);
  assert.equal(evAgg.evCount, 3);
  assert.equal(evAgg.evTotal, 0);
  assert.equal(evAgg.evPositiveCount, 2);
  assert.equal(evAgg.evPositivePct, 67);
  assert.equal(evAgg.evCurve.length, 3);
  assert.equal(evAgg.evCurve[0].id, 'e1');
  assert.equal(evAgg.evCurve[2].id, 'e3');

  const manyEv = Array.from({ length: 25 }, (_, i) => ({
    id: `m${i}`,
    timestamp: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
    month: '2026-12',
    opponentType: 'fish',
    tag: null,
    evSign: i % 2 ? '-' : '+',
    evEstimate: i % 2 ? -1 : 0.5,
    evResult: 0,
  }));
  const manyAgg = aggregateHands(manyEv);
  assert.equal(manyAgg.evCurve.length, 20);
  assert.equal(manyAgg.evCurve[0].id, 'm5');
  assert.equal(manyAgg.evCurve[19].id, 'm24');
  assert.equal(manyAgg.evTotal, -5.5);
  assert.equal(manyAgg.evPositiveCount, 13);
  assert.equal(manyAgg.evPositivePct, 52);

  let s = createHand({ heroSeat: 'BTN', stackDepth: 50, opponentStyle: 'mix' });
  let guard = 0;
  while (s.phase === 'betting' && guard < 500) {
    guard++;
    const actor = s.players[s.actor];
    if (actor.isHero) {
      const l = legalActions(s);
      s = heroAct(s, l.canCheck ? { type: 'check' } : { type: 'call' });
    } else {
      s = stepAuto(s);
    }
  }
  assert.equal(s.phase, 'hand-over');
  const fbNet = buildFeedback(s, 'ev net test');
  const heroNet = Math.round((s.players[s.heroSeat].stack - s.config.stackDepth) * 100) / 100;
  assert.ok(fbNet.ev, 'played hand has ev');
  assert.ok(Math.abs(fbNet.ev.result - heroNet) < 1e-9, 'ev.result matches hero net');
  assert.ok(fbNet.ev.sign === '+' || fbNet.ev.sign === '-');
  assert.equal(fbNet.ev.note, '方向性估算，非 solver 精确值');
  assert.equal(Number(fbNet.ev.estimate.toFixed(1)), fbNet.ev.estimate);
  console.log('OK EV evaluation / record / stats checks');
}

/* ---------- negative EV mistake book ---------- */

{
  const {
    isMistakeHand,
    mistakeLoss,
    getMistakeHands,
    sortMistakes,
    summarizeMistakes,
    summarizeMistakesByTag,
    MISTAKE_SORT_OPTIONS,
  } = await import('../src/storage/mistakes.js');

  assert.deepEqual(MISTAKE_SORT_OPTIONS.map((o) => o.id), ['loss', 'time', 'tag']);

  const mistakeRows = [
    { id: 'm1', timestamp: '2026-12-01T10:00:00.000Z', tag: '翻前放宽', evSign: '-', evEstimate: -1.5, evResult: -1, corrected: false },
    { id: 'm2', timestamp: '2026-12-03T10:00:00.000Z', tag: 'bluff 失控', evSign: '-', evEstimate: -4.0, evResult: -2, corrected: true },
    { id: 'm3', timestamp: '2026-12-02T10:00:00.000Z', tag: '翻前放宽', evSign: '-', evEstimate: -0.5, evResult: 1.5 },
    { id: 'p1', timestamp: '2026-12-04T10:00:00.000Z', tag: null, evSign: '+', evEstimate: 0.6, evResult: 2 },
    { id: 'm4', timestamp: '2026-12-05T10:00:00.000Z', tag: null, evSign: '-', evEstimate: null, evResult: 0 },
  ];

  assert.equal(isMistakeHand(mistakeRows[0]), true, 'evSign - is a mistake');
  assert.equal(isMistakeHand(mistakeRows[1]), true, 'negative ev with corrected true is still a mistake');
  assert.equal(isMistakeHand(mistakeRows[3]), false, 'positive ev is not a mistake');
  assert.equal(isMistakeHand(mistakeRows[4]), true, 'evSign - without estimate still counts');
  assert.equal(isMistakeHand({ evSign: '+', evEstimate: -0.2 }), true, 'negative estimate counts');
  assert.equal(mistakeLoss(mistakeRows[1]), 4);
  assert.equal(mistakeLoss(mistakeRows[4]), 0);

  const allMistakes = getMistakeHands(mistakeRows);
  assert.equal(allMistakes.length, 4);
  assert.deepEqual(sortMistakes(allMistakes, 'loss').map((h) => h.id), ['m2', 'm1', 'm3', 'm4']);
  assert.deepEqual(sortMistakes(allMistakes, 'time').map((h) => h.id), ['m4', 'm2', 'm3', 'm1']);
  assert.deepEqual(sortMistakes(allMistakes, 'tag').map((h) => h.id), ['m1', 'm3', 'm2', 'm4']);

  const uncorrectedMistakes = getMistakeHands(mistakeRows, { onlyUncorrected: true });
  assert.deepEqual(uncorrectedMistakes.map((h) => h.id).sort(), ['m1', 'm3', 'm4']);
  const mistakeSum = summarizeMistakes(allMistakes);
  assert.equal(mistakeSum.count, 4);
  assert.equal(mistakeSum.loss, 6);
  assert.equal(mistakeSum.correctedCount, 1);

  const mistakeGroups = summarizeMistakesByTag(allMistakes);
  assert.deepEqual(mistakeGroups.map((g) => g.tag), ['翻前放宽', 'bluff 失控', '无标签']);
  assert.equal(mistakeGroups[0].count, 2);
  assert.equal(mistakeGroups[0].loss, 2);
  assert.equal(mistakeGroups[0].correctedCount, 0);
  assert.equal(mistakeGroups[1].count, 1);
  assert.equal(mistakeGroups[1].loss, 4);
  assert.equal(mistakeGroups[1].correctedCount, 1);
  assert.equal(mistakeGroups[2].count, 1);
  assert.equal(mistakeGroups[2].loss, 0);

  const freshMistake = {
    id: 'm5',
    timestamp: '2026-12-06T10:00:00.000Z',
    tag: 'bluff 失控',
    evSign: '-',
    evEstimate: -2,
    evResult: -2,
    corrected: false,
  };
  const repeatedMistakes = [...mistakeRows, freshMistake];
  assert.equal(
    repeatedMistakes.find((h) => h.id === 'm2').corrected,
    true,
    'old corrected hand stays corrected after a repeat mistake with the same tag',
  );
  assert.equal(
    getMistakeHands(repeatedMistakes, { onlyUncorrected: true }).some((h) => h.id === 'm2'),
    false,
  );
  assert.equal(
    getMistakeHands(repeatedMistakes, { onlyUncorrected: true }).some((h) => h.id === 'm5'),
    true,
  );

  const mistakeGame = synthGame({
    heroSeat: 0,
    potFinal: 1.5,
    heroCommitted: 0,
    heroHistory: [
      { street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
    ],
  });
  const mistakeFb = buildFeedback(mistakeGame, 'mistake test');
  const mistakeRec = buildHandRecord(mistakeGame, 'mistake test', mistakeFb);
  assert.equal(mistakeRec.corrected, false, 'new record carries corrected=false');
  assert.equal(mistakeRec.tagInfo.rule, mistakeFb.tagInfo.rule);
  assert.ok(handsToJSON([{ ...mistakeRec, corrected: true }]).includes('"corrected": true'));
  const mistakeCsvHead = handsToCSV([mistakeRec]).split('\r\n')[0];
  assert.ok(mistakeCsvHead.includes('corrected'), 'CSV header includes corrected');
  assert.ok(handsToCSV([{ ...mistakeRec, corrected: true }]).includes('"true"'));
  console.log('OK mistake book / corrected export checks');
}

/* ---------- 50-hand round evaluation ---------- */

{
  const {
    ROUND_SIZE,
    getRoundHands,
    getRoundState,
    pickRoundCloseTarget,
    buildRoundReport,
  } = await import('../src/storage/rounds.js');

  assert.equal(ROUND_SIZE, 50);

  const roundGame = synthGame({
    heroSeat: 0,
    potFinal: 1.5,
    heroCommitted: 0,
    heroHistory: [
      { street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
    ],
  });
  const roundFb = buildFeedback(roundGame, 'round test');
  const legacyRec = buildHandRecord(roundGame, 'round test', roundFb);
  assert.equal(legacyRec.roundIndex, null, '3-arg record stays roundIndex null');
  const roundRec = buildHandRecord(roundGame, 'round test', roundFb, 3);
  assert.equal(roundRec.roundIndex, 3, '4th arg sets roundIndex');
  assert.ok(handsToJSON([roundRec]).includes('"roundIndex": 3'));
  assert.ok(handsToCSV([roundRec]).split('\r\n')[0].includes('roundIndex'));

  let seq = 0;
  const mk = (patch = {}) => {
    seq += 1;
    const mm = String(Math.floor(seq / 60)).padStart(2, '0');
    const ss = String(seq % 60).padStart(2, '0');
    return {
      id: `r${seq}`,
      timestamp: `2026-12-01T10:${mm}:${ss}.000Z`,
      month: '2026-12',
      roundIndex: 1,
      position: 'UTG',
      opponentType: 'calling-station',
      heroCards: ['As', 'Kd'],
      tag: null,
      evSign: '+',
      evEstimate: 0.4,
      evResult: 0,
      direction: '维持当前',
      directionLine: '你这手应该是【维持当前】的方向',
      reason: '测试理由：方向基本一致。',
      heroHistory: [{ street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, strength: 30 }],
      ...patch,
    };
  };

  const legacyOnly = getRoundState([{ id: 'old', timestamp: '2026-11-01T10:00:00.000Z', tag: '翻前放宽', evSign: '-', evEstimate: -2 }]);
  assert.equal(legacyOnly.currentRound, 1);
  assert.equal(legacyOnly.currentCount, 0);
  assert.equal(legacyOnly.rounds.length, 0, 'legacy hands without roundIndex are ignored');

  const hands17 = Array.from({ length: 17 }, (_, i) =>
    mk({ id: `a${i}`, timestamp: `2026-12-01T10:${String(i).padStart(2, '0')}:00.000Z` }),
  );
  const st17 = getRoundState(hands17);
  assert.equal(st17.currentRound, 1);
  assert.equal(st17.currentCount, 17);
  assert.equal(st17.rounds[0].closed, false);
  assert.equal(st17.completedRounds.length, 0);

  const hands50 = Array.from({ length: 50 }, (_, i) =>
    mk({ id: `b${i}`, timestamp: `2026-12-01T11:${String(i).padStart(2, '0')}:00.000Z` }),
  );
  const st50 = getRoundState(hands50);
  assert.equal(st50.rounds[0].closed, true, '50 hands closes the round');
  assert.equal(st50.currentRound, 2, 'next round starts automatically');
  assert.equal(st50.currentCount, 0);
  assert.equal(st50.completedRounds.length, 1);

  const earlyHands = [
    mk({ id: 'e1', timestamp: '2026-12-01T12:01:00.000Z' }),
    mk({ id: 'e2', timestamp: '2026-12-01T12:02:00.000Z', roundClosed: true }),
    mk({ id: 'e3', timestamp: '2026-12-01T12:03:00.000Z' }),
    mk({ id: 'e4', timestamp: '2026-12-01T12:04:00.000Z', roundIndex: 2 }),
    mk({ id: 'e5', timestamp: '2026-12-01T12:05:00.000Z', roundIndex: 2 }),
  ];
  const stEarly = getRoundState(earlyHands);
  assert.equal(stEarly.rounds[0].closed, true, 'early close marker closes the round');
  assert.equal(stEarly.rounds[0].count, 3);
  assert.equal(stEarly.currentRound, 2);
  assert.equal(stEarly.currentCount, 2);
  assert.equal(pickRoundCloseTarget(earlyHands, 2).id, 'e5', 'close target is the latest hand in round');
  assert.equal(pickRoundCloseTarget([], 1), null);
  assert.deepEqual(getRoundHands(earlyHands, 2).map((h) => h.id), ['e4', 'e5']);

  const prev = [
    mk({ id: 'p1', timestamp: '2026-12-01T09:01:00.000Z', roundIndex: 1, tag: '翻前放宽', evSign: '-', evEstimate: -5, evResult: -2, position: 'UTG' }),
    mk({ id: 'p2', timestamp: '2026-12-01T09:02:00.000Z', roundIndex: 1, tag: '翻前放宽', evSign: '-', evEstimate: -5, evResult: -2, position: 'UTG' }),
    mk({ id: 'p3', timestamp: '2026-12-01T09:03:00.000Z', roundIndex: 1, evEstimate: 0.3, evResult: 1, position: 'BTN', opponentType: 'fish' }),
  ];

  const cur = [];
  cur.push(mk({ id: 'c1', roundIndex: 2, tag: '翻前放宽', evSign: '-', evEstimate: -4, evResult: -2, position: 'UTG' }));
  cur.push(mk({ id: 'c2', roundIndex: 2, tag: '翻前放宽', evSign: '-', evEstimate: -4, evResult: -2, position: 'HJ' }));
  for (let i = 0; i < 10; i++) {
    cur.push(
      mk({
        id: `c${i + 3}`,
        roundIndex: 2,
        tag: '跟注过多',
        evSign: '-',
        evEstimate: -0.2,
        evResult: -0.2,
        position: 'CO',
      }),
    );
  }
  const wonHand = mk({
    id: 'c13',
    roundIndex: 2,
    tag: 'bluff 失控',
    evSign: '-',
    evEstimate: -5,
    evResult: 6,
    position: 'BTN',
    directionLine: '你这手应该是【更紧】的方向',
  });
  cur.push(wonHand);
  cur.push(mk({ id: 'c14', roundIndex: 2, evSign: '-', evEstimate: -1, evResult: -1, position: 'CO', opponentType: 'fish' }));
  cur.push(mk({ id: 'c15', roundIndex: 2, evEstimate: 0.5, evResult: 1, position: 'BTN', opponentType: 'fish' }));

  const rep = buildRoundReport(2, cur, prev);
  assert.equal(rep.roundIndex, 2);
  assert.equal(rep.handCount, 15);
  assert.equal(rep.disclaimer, DISCLAIMER);
  assert.equal(rep.focus.tag, '翻前放宽', 'focus weights EV loss over raw frequency');
  assert.ok(rep.focus.basis.includes('UTG/HJ'), 'focus basis mentions positions');
  assert.ok(rep.focus.basis.includes('-8.0bb'), 'focus basis mentions cumulative loss');
  assert.ok(rep.focus.basis.includes('跟注站'), 'focus basis mentions main opponent');
  assert.ok(rep.goal.startsWith('下一轮：'));
  assert.ok(rep.goal.includes('UTG/HJ'));
  assert.ok(rep.goal.includes('只用强度达标的牌开池'));

  assert.equal(rep.reviewHands.length, 3);
  assert.equal(rep.reviewHands[0].id, wonHand.id, 'biggest loss ranked first');
  assert.equal(rep.reviewHands[0].wonButWrong, true, 'won-but-wrong hand is flagged and reviewed');
  assert.equal(rep.reviewHands[0].evEstimate, -5);
  assert.equal(rep.reviewHands[0].evResult, 6);
  assert.ok(rep.reviewHands[0].whatDone.includes('翻前 加注 2.5bb'));
  assert.ok(rep.reviewHands[0].shouldDo.includes('更紧'));
  assert.equal(rep.reviewHands[0].reason, '测试理由：方向基本一致。');
  assert.equal(rep.reviewHands[1].loss, 4);
  assert.equal(rep.reviewHands[2].loss, 4);

  assert.equal(rep.evTotal, -15.5);
  assert.equal(rep.comparison.prevHandCount, 3);
  assert.equal(rep.comparison.prevEvTotal, -9.7);
  assert.equal(rep.comparison.curEvTotal, -15.5);
  assert.equal(rep.comparison.evDelta, -5.8);
  const prevFocusRow = rep.comparison.tags.find((t) => t.label === '翻前放宽');
  assert.equal(prevFocusRow.current, 2);
  assert.equal(prevFocusRow.previous, 2);
  assert.equal(prevFocusRow.delta, 0);
  const callRow = rep.comparison.tags.find((t) => t.label === '跟注过多');
  assert.equal(callRow.current, 10);
  assert.equal(callRow.previous, 0);
  assert.equal(rep.comparison.focusCompare.status, 'improved', 'prev focus loss 10 -> current 8 is improved');
  assert.equal(rep.comparison.focusCompare.statusText, '改善');
  assert.ok(rep.comparison.focusCompare.text.includes('翻前放宽'));
  assert.equal(rep.comparison.focusCompare.focusChanged, false);

  const rep1 = buildRoundReport(1, prev, null);
  assert.equal(rep1.comparison, null, 'round 1 has no previous-round comparison');

  const cleanHands = [
    mk({ id: 'q1', roundIndex: 3, evEstimate: 0.5, evResult: 1 }),
    mk({ id: 'q2', roundIndex: 3, evEstimate: 0.4, evResult: 0.5 }),
  ];
  const repClean = buildRoundReport(3, cleanHands, null);
  assert.equal(repClean.focus.tag, null);
  assert.equal(repClean.focus.title, '维持当前');
  assert.equal(repClean.reviewHands.length, 0);
  assert.ok(repClean.goal.startsWith('下一轮：保持'));
  assert.ok(repClean.focus.basis.includes('未触发错误标签'));

  const repNew = buildRoundReport(
    3,
    cleanHands.map((h, i) => (i === 0 ? { ...h, tag: '跟注过多', evSign: '-', evEstimate: -2 } : h)),
    cleanHands,
  );
  assert.equal(repNew.comparison.focusCompare.status, 'worse');
  assert.equal(repNew.comparison.focusCompare.focusChanged, true);
  assert.ok(repNew.comparison.focusCompare.text.includes('跟注过多'));

  console.log('OK round evaluation checks');
}

/* ---------- judgment review / templates / terms ---------- */

{
  const { buildHandReview, buildQuickTemplates, insertTerm, JUDGMENT_TERMS } = await import(
    '../src/game/judgment.js'
  );

  const reviewPlayers = SEATS.map((position, seat) => ({
    seat,
    position,
    isHero: seat === 3,
    type: seat === 3 ? null : seat === 1 ? 'calling-station' : 'tight-weak',
    stack: 100,
    hole: seat === 3 ? ['As', 'Kh'] : ['2c', '3d'],
    folded: seat !== 1,
    allIn: false,
    bet: 0,
    committed: seat === 1 ? 9.5 : seat === 3 ? 6 : 0,
    hasActed: true,
    revealed: false,
    handLabel: null,
    lastAction: null,
  }));

  const reviewGame = {
    handId: 'review-test',
    config: { heroSeat: 'BTN', stackDepth: 100, opponentStyle: 'mix', tableSize: 6 },
    heroSeat: 3,
    players: reviewPlayers,
    board: ['Kd', '7h', '2c', '9s'],
    street: 'turn',
    phase: 'hand-over',
    handOverReason: 'fold',
    winners: [{ seat: 1, position: 'HJ', amount: 17.5, hand: null, reason: 'fold' }],
    showdown: [],
    potFinal: 17.5,
    log: [
      { street: 'preflop', kind: 'info', text: '发牌：Hero 在 BTN，100bb 深度（6-max）' },
      { street: 'preflop', kind: 'blind', text: 'SB 投入 0.5bb，BB 投入 1bb' },
      { street: 'preflop', kind: 'action', seat: 0, position: 'UTG', text: 'UTG 弃牌' },
      { street: 'preflop', kind: 'action', seat: 1, position: 'HJ', text: 'HJ 跟注 1bb' },
      { street: 'preflop', kind: 'action', seat: 3, position: 'BTN', text: 'BTN(你) 加注到 2.5bb' },
      { street: 'preflop', kind: 'action', seat: 4, position: 'SB', text: 'SB 弃牌' },
      { street: 'preflop', kind: 'action', seat: 5, position: 'BB', text: 'BB 跟注 1.5bb' },
      { street: 'preflop', kind: 'street', street: 'flop', text: '【翻牌】K♥ 7♦ 2♣' },
      { street: 'flop', kind: 'action', seat: 3, position: 'BTN', text: 'BTN(你) 下注 3bb' },
      { street: 'flop', kind: 'action', seat: 1, position: 'HJ', text: 'HJ 跟注 3bb' },
      { street: 'turn', kind: 'street', street: 'turn', text: '【转牌】9♠' },
      { street: 'turn', kind: 'action', seat: 3, position: 'BTN', text: 'BTN(你) 过牌' },
      { street: 'turn', kind: 'action', seat: 1, position: 'HJ', text: 'HJ 下注 9bb' },
      { street: 'turn', kind: 'action', seat: 3, position: 'BTN', text: 'BTN(你) 弃牌' },
      { street: 'turn', kind: 'result', text: 'HJ 赢得底池 17.5bb（其余玩家弃牌）' },
    ],
    heroHistory: [
      {
        street: 'preflop',
        type: 'raise',
        amount: 2.5,
        toCall: 1,
        potBefore: 1.5,
        strength: 60,
        facingBet: true,
        facingRaise: false,
      },
      {
        street: 'flop',
        type: 'bet',
        amount: 3,
        toCall: 0,
        potBefore: 5,
        strength: 70,
        facingBet: false,
        facingRaise: false,
      },
      {
        street: 'turn',
        type: 'fold',
        amount: 0,
        toCall: 9,
        potBefore: 11,
        strength: 70,
        facingBet: true,
        facingRaise: true,
      },
    ],
  };

  const recap = buildHandReview(reviewGame);
  assert.deepEqual(recap.hole, ['As', 'Kh']);
  assert.equal(recap.holeText, 'A♠K♥');
  assert.equal(recap.position, 'BTN');
  assert.equal(recap.stackDepth, 100);
  assert.equal(recap.opponentType, 'calling-station');
  assert.equal(recap.opponentName, '跟注站');
  assert.deepEqual(recap.board, ['Kd', '7h', '2c', '9s']);
  assert.equal(recap.boardText, 'K♦ 7♥ 2♣ 9♠');
  assert.ok(recap.actionLine.includes('UTG 弃牌'));
  assert.ok(recap.actionLine.includes('你加注到 2.5bb'));
  assert.ok(recap.actionLine.includes('翻牌 K♥7♦2♣'));
  assert.ok(recap.actionLine.includes('你弃牌'));
  assert.ok(recap.actionLine.includes(' → '));
  assert.ok(!recap.actionLine.includes('发牌'), 'info log excluded from action line');
  assert.ok(!recap.actionLine.includes('投入'), 'blind log excluded from action line');
  assert.ok(recap.result.includes('你已弃牌'));
  assert.ok(recap.result.includes('17.5bb'));
  const recapJson = JSON.stringify(recap);
  for (const leak of ['方向', '参考', '更紧', '更宽', '维持当前', 'EV', '理由', '建议', '应该', '因为']) {
    assert.ok(!recapJson.includes(leak), `review must not leak "${leak}"`);
  }

  const tpls = buildQuickTemplates(reviewGame);
  assert.equal(tpls.length, 3);
  const openTpl = tpls.find((t) => t.id === 'preflop-open');
  assert.ok(openTpl, 'preflop raise produces open template');
  assert.equal(openTpl.label, '翻前加注');
  assert.equal(openTpl.text, '我在 BTN 用 A♠K♥ 加注开池，是因为……');
  const foldTpl = tpls.find((t) => t.id.startsWith('post-fold'));
  assert.ok(foldTpl, 'postflop fold produces fold template');
  assert.equal(foldTpl.label, '翻后弃牌');
  assert.equal(foldTpl.text, '面对跟注站的加注我弃牌，因为……');
  const betTpl = tpls.find((t) => t.id.startsWith('post-bet'));
  assert.ok(betTpl, 'postflop bet produces bet template');
  assert.equal(betTpl.label, '翻后下注');
  assert.equal(betTpl.text, '翻牌 我下注，是因为……');
  for (const t of tpls) {
    assert.ok(t.text.endsWith('……'), 'template leaves room for user to finish');
    assert.equal(t.cursor, t.text.indexOf('……'), 'cursor sits at ellipsis');
    for (const leak of ['方向', '更紧', '更宽', '维持当前', '建议', '应该']) {
      assert.ok(!t.text.includes(leak), `template must not leak "${leak}"`);
    }
  }

  const callGame = {
    ...reviewGame,
    handId: 'review-call',
    heroSeat: 2,
    config: { heroSeat: 'CO', stackDepth: 50, opponentStyle: 'mix', tableSize: 6 },
    players: reviewPlayers.map((p) => ({
      ...p,
      isHero: p.seat === 2,
      type: p.seat === 2 ? null : p.seat === 5 ? 'fish' : 'tight-weak',
      hole: p.seat === 2 ? ['Qc', 'Qs'] : ['2c', '3d'],
      committed: p.seat === 5 ? 4 : p.seat === 2 ? 3 : 0,
    })),
    board: [],
    street: 'preflop',
    heroHistory: [
      {
        street: 'preflop',
        type: 'call',
        amount: 3,
        toCall: 3,
        potBefore: 4,
        strength: 65,
        facingBet: true,
        facingRaise: false,
      },
    ],
  };
  const callRecap = buildHandReview(callGame);
  assert.equal(callRecap.position, 'CO');
  assert.equal(callRecap.stackDepth, 50);
  assert.equal(callRecap.opponentName, '疯鱼');
  assert.equal(callRecap.boardText, '');
  const callTpls = buildQuickTemplates(callGame);
  assert.equal(callTpls.length, 3);
  assert.equal(callTpls[0].id, 'preflop-call');
  assert.equal(callTpls[0].text, '我在 CO 用 Q♣Q♠ 跟注，是因为……');
  assert.ok(callTpls.some((t) => t.label === '对手类型' && t.text.includes('疯鱼')));

  assert.deepEqual(JUDGMENT_TERMS, ['开池', '3-bet', '持续下注', '价值下注', '诈唬', '弃牌率', '范围']);
  assert.deepEqual(insertTerm('', 0, 0, '开池'), { text: '开池', cursor: 2 });
  const insEnd = insertTerm('翻前我加注', 5, 5, '范围');
  assert.equal(insEnd.text, '翻前我加注 范围');
  assert.equal(insEnd.cursor, insEnd.text.length);
  const insEllipsis = insertTerm('因为……', 2, 2, '弃牌率');
  assert.equal(insEllipsis.text, '因为 弃牌率……');
  assert.equal(insEllipsis.cursor, '因为 弃牌率'.length);
  const insReplace = insertTerm('我 下注 是因为', 2, 4, '持续下注');
  assert.equal(insReplace.text, '我 持续下注 是因为');
  assert.equal(insReplace.cursor, '我 持续下注'.length);

  let live = createHand({ heroSeat: 'BTN', stackDepth: 100, opponentStyle: 'mix' });
  let liveGuard = 0;
  while (live.phase === 'betting' && liveGuard < 500) {
    liveGuard++;
    if (live.actor === live.heroSeat) live = heroAct(live, { type: 'fold' });
    else live = stepAuto(live);
  }
  assert.equal(live.phase, 'hand-over');
  const liveRecap = buildHandReview(live);
  assert.ok(liveRecap.actionLine.includes('你弃牌'));
  assert.ok(liveRecap.actionLine.includes(' → '));
  assert.ok(liveRecap.holeText.length >= 4);
  assert.ok(liveRecap.result.length > 5);
  const liveTpls = buildQuickTemplates(live);
  assert.equal(liveTpls.length, 3);
  assert.ok(liveTpls.some((t) => t.id === 'preflop-fold'));
  console.log('OK judgment review / templates / terms checks');
}

/* ---------- judgment template append (regression) ---------- */

{
  const { appendTemplate, isTemplateInserted } = await import('../src/game/judgment.js');

  const existing = '翻前我加注，是因为对手是跟注站';
  const tpl = {
    id: 'opponent',
    label: '对手类型',
    text: '对手是跟注站，这手我的判断是……',
    cursor: '对手是跟注站，这手我的判断是'.length,
  };
  const appended = appendTemplate(existing, tpl);
  assert.ok(appended.text.startsWith(existing), 'append keeps existing judgment content');
  assert.ok(appended.text.includes(tpl.text), 'append adds template text after existing content');
  assert.ok(appended.text.length > existing.length, 'append must not overwrite existing content');
  assert.equal(appended.cursor, appended.text.length, 'cursor moves to the end after append');
  assert.equal(appendTemplate('', tpl).text, tpl.text, 'empty input receives template directly');
  assert.equal(appendTemplate(appended.text, tpl).text, appended.text, 'same template is not appended twice');
  assert.equal(isTemplateInserted(appended.text, tpl), true, 'inserted template is recognized');
  assert.equal(isTemplateInserted(existing, tpl), false, 'unrelated text is not marked inserted');
  console.log('OK judgment template append checks');
}

/* ---------- opponent counter cards / six-layer review ---------- */

{
  const {
    OPPONENT_COUNTER_CARDS,
    COUNTER_CARD_IDS,
    COUNTER_CARD_LIST,
    getCounterCard,
  } = await import('../src/game/reference.js');
  const { buildReviewLayers, REVIEW_LAYER_DEFS, EV_CAUSES } = await import('../src/game/review.js');
  const { pickReviewHands } = await import('../src/storage/rounds.js');

  const cardIds = ['calling-station', 'fish', 'loose-passive', 'tight-weak', 'pro'];
  assert.equal(COUNTER_CARD_IDS.length, 5);
  assert.equal(COUNTER_CARD_LIST.length, 5);
  assert.deepEqual([...COUNTER_CARD_IDS].sort(), [...cardIds].sort());
  for (const id of cardIds) {
    const card = OPPONENT_COUNTER_CARDS[id];
    assert.ok(card && card.name && card.coreFeature && card.preflop && card.postflop && card.deepStack);
    assert.ok(card.mantra && Array.isArray(card.points) && card.points.length >= 3 && card.points.length <= 4);
    assert.equal(card.disclaimer, DISCLAIMER);
    assert.equal(getCounterCard(id), card);
  }
  assert.equal(OPPONENT_COUNTER_CARDS.pro.role, 'strong');
  assert.equal(OPPONENT_COUNTER_CARDS['calling-station'].role, 'weak');
  assert.equal(getCounterCard('unknown'), null);

  const fbCounter = buildFeedback(
    synthGame({
      heroSeat: 0,
      heroHistory: [
        { street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
      ],
    }),
    'counter test',
  );
  assert.equal(fbCounter.counterCard.id, 'calling-station');
  assert.equal(fbCounter.mainOpponent.counterCard, fbCounter.counterCard);
  assert.equal(fbCounter.counterCard.mantra, '价值变薄、诈唬砍半、大池只给强牌');

  assert.equal(REVIEW_LAYER_DEFS.length, 6);
  assert.deepEqual(
    REVIEW_LAYER_DEFS.map((d) => d.title),
    ['场景还原', '主决策点', 'EV 归因', '对手角色对策', '基线 vs 剥削', '可执行修正'],
  );
  assert.deepEqual(EV_CAUSES, ['范围', '尺度', '频率']);

  const weakReview = buildReviewLayers({
    id: 'rv-weak',
    tableSize: 6,
    position: 'UTG',
    stackDepth: 200,
    potFinal: 80,
    opponentType: 'calling-station',
    tag: '翻前放宽',
    heroCards: ['As', 'Kd'],
    heroHistory: [
      { street: 'preflop', type: 'raise', amount: 2.5, strength: 30, facingBet: true, facingRaise: false },
    ],
    directionLine: '你这手应该是【更紧】的方向',
    reason: '测试理由',
  });
  assert.equal(weakReview.layers.length, 6);
  assert.equal(weakReview.scene.tableSizeText, '6-max');
  assert.ok(weakReview.scene.rows.find((r) => r.label === 'SPR').value.includes('推算'));
  assert.equal(weakReview.decision.streetText, '翻前');
  assert.ok(weakReview.decision.actionText.includes('加注 2.5bb'));
  assert.equal(weakReview.evCause.cause, '范围');
  assert.equal(weakReview.counter.name, '跟注站');
  assert.equal(weakReview.counter.role, 'weak');
  assert.equal(weakReview.baseline.opponentClass, 'weak');
  assert.ok(weakReview.baseline.opponentClassText.includes('对弱对手'));
  assert.ok(weakReview.baseline.exploitBadge.includes('剥削偏离，非 GTO 基线'));
  assert.ok(weakReview.baseline.gtoDirection.includes(DISCLAIMER));
  assert.equal(weakReview.fix.tag, '翻前放宽');
  assert.ok(weakReview.fix.nextRule.includes('开池'));
  assert.ok(weakReview.fix.summary.includes('主要负 EV 来源'));
  assert.equal(weakReview.counter.origin, 'supplement');
  assert.equal(weakReview.scene.origin, 'record');

  const proReview = buildReviewLayers({
    id: 'rv-pro',
    position: 'BTN',
    opponentType: 'pro',
    direction: '维持当前',
    heroHistory: [],
  });
  assert.equal(proReview.counter.role, 'strong');
  assert.equal(proReview.baseline.opponentClass, 'strong');
  assert.ok(proReview.baseline.opponentClassText.includes('对强对手'));
  assert.ok(proReview.baseline.exploitDirection.includes('GTO 基线'));
  assert.equal(proReview.baseline.exploitBadge, '剥削偏离，非 GTO 基线');
  assert.equal(proReview.decision.available, false);

  const fishReview = buildReviewLayers({
    id: 'rv-fish',
    position: 'BTN',
    opponentType: 'fish',
    heroHistory: [],
  });
  assert.equal(fishReview.baseline.opponentClass, 'weak');
  assert.ok(fishReview.baseline.exploitNote.includes('剥削偏离，非 GTO 基线'));

  const picked = pickReviewHands(
    [
      {
        id: 'rvh',
        timestamp: '2026-12-08T10:00:00.000Z',
        tag: 'bluff 失控',
        evSign: '-',
        evEstimate: -3,
        evResult: -2,
        opponentType: 'fish',
        position: 'BTN',
        heroHistory: [{ street: 'flop', type: 'bet', amount: 3, strength: 30 }],
        actions: ['翻前 BB 跟注', '翻牌 BTN 下注 3bb'],
        directionLine: '你这手应该是【更紧】的方向',
        reason: '测试理由',
      },
    ],
    3,
  );
  assert.equal(picked.length, 1);
  assert.ok(picked[0].whatDone.includes('翻牌 下注 3bb'));
  assert.equal(picked[0].review.layers.length, 6);
  assert.equal(picked[0].layers.length, 6);
  assert.equal(picked[0].review.scene.actionLine, '翻前 BB 跟注 → 翻牌 BTN 下注 3bb');

  console.log('OK counter cards / six-layer review checks');
}

/* ---------- optional judgment / auto evaluation / hand-over flow ---------- */

{
  const { readFileSync } = await import('node:fs');
  const { buildGameFeedback } = await import('../src/game/feedback.js');
  const { buildReviewLayers } = await import('../src/game/review.js');

  const noJudgeGame = synthGame({
    heroSeat: 0,
    potFinal: 1.5,
    heroCommitted: 0,
    heroHistory: [
      { street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
    ],
  });

  const fbEmpty = buildFeedback(noJudgeGame, '');
  assert.equal(fbEmpty.tag, '翻前放宽', 'empty judgment still computes tag');
  assert.equal(fbEmpty.direction, '更紧', 'empty judgment still computes direction');
  assert.ok(fbEmpty.reason.length > 5, 'empty judgment still computes reason');
  assert.ok(fbEmpty.ev, 'empty judgment still computes ev');
  assert.equal(fbEmpty.ev.sign, '-', 'empty judgment still computes ev sign');
  assert.ok(fbEmpty.ev.estimate < 0, 'empty judgment ev estimate is negative for mistake');
  assert.equal(fbEmpty.judgment, '', 'empty judgment stays empty string');
  assert.ok(fbEmpty.summary.includes('赢得'), 'empty judgment still summarizes result');

  const fbOmitted = buildFeedback(noJudgeGame);
  assert.equal(fbOmitted.tag, '翻前放宽', 'omitted judgment still computes tag');
  assert.equal(fbOmitted.judgment, '', 'omitted judgment defaults to empty string');

  const fbGameOnly = buildGameFeedback(noJudgeGame);
  assert.equal(fbGameOnly.tag, '翻前放宽', 'game-only feedback computes tag');
  assert.equal(fbGameOnly.ev.sign, '-', 'game-only feedback computes ev');
  assert.equal(fbGameOnly.judgment, '', 'game-only feedback has empty judgment');

  const recEmpty = buildHandRecord(noJudgeGame, '', fbEmpty, 1);
  assert.equal(recEmpty.userJudgment, '', 'record stores empty judgment safely');
  assert.equal(recEmpty.tag, '翻前放宽', 'record saves tag without judgment');
  assert.equal(recEmpty.direction, '更紧', 'record saves direction without judgment');
  assert.equal(recEmpty.reason, fbEmpty.reason, 'record saves reason without judgment');
  assert.equal(recEmpty.evSign, '-', 'record saves evSign without judgment');
  assert.equal(recEmpty.evEstimate, fbEmpty.ev.estimate, 'record saves evEstimate without judgment');
  assert.ok(recEmpty.tagInfo && recEmpty.tagInfo.label === '翻前放宽', 'record saves tagInfo without judgment');

  const emptyLayers = buildReviewLayers(recEmpty);
  assert.equal(emptyLayers.layers.length, 6, 'six-layer review works for no-judgment record');
  assert.equal(emptyLayers.fix.tag, '翻前放宽');
  assert.ok(emptyLayers.fix.summary.includes('主要负 EV 来源'));

  const legacyFb = buildFeedback(noJudgeGame, '旧的判断仍可用');
  assert.equal(legacyFb.judgment, '旧的判断仍可用', 'existing judgment still attached');
  const legacyRec = buildHandRecord(noJudgeGame, '旧的判断仍可用', legacyFb, 1);
  assert.equal(legacyRec.userJudgment, '旧的判断仍可用', 'legacy judgment record preserved');
  assert.equal(legacyRec.tag, '翻前放宽', 'legacy judgment record still has tag');
  assert.equal(legacyRec.evSign, '-', 'legacy judgment record still has ev');

  const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const autoJudge = /if\s*\(\s*phase\s*===\s*'hand-over'\s*\)[^{]*\{[\s\S]{0,160}?setModal\(\s*'judge'\s*\)/.test(
    appSrc,
  );
  assert.equal(autoJudge, false, 'hand-over must not auto-open judgment modal');
  assert.ok(appSrc.includes('sfxWin'), 'win sound remains on hand-over');
  assert.ok(appSrc.includes("buildHandRecord(game, '', fb, handRoundIndex)"), 'hand-over auto-archives without judgment');

  const tableSrc = readFileSync(new URL('../src/components/Table.jsx', import.meta.url), 'utf8');
  assert.ok(tableSrc.includes('summarizeResult(game)'), 'table renders result bar from summarizeResult');
  assert.ok(tableSrc.includes("phase === 'hand-over'"), 'result bar shows only when hand is over');

  const actionBarSrc = readFileSync(new URL('../src/components/ActionBar.jsx', import.meta.url), 'utf8');
  assert.ok(actionBarSrc.includes('复盘这一手'), 'action bar exposes review entry');
  assert.ok(actionBarSrc.includes('下一手'), 'action bar keeps next-hand button');

  const judgeSrc = readFileSync(new URL('../src/components/JudgmentModal.jsx', import.meta.url), 'utf8');
  assert.ok(judgeSrc.includes('跳过，直接看反馈'), 'review judgment modal offers skip');
  assert.ok(judgeSrc.includes('（可选）'), 'judgment is optional in review mode');

  const feedbackSrc = readFileSync(new URL('../src/components/FeedbackModal.jsx', import.meta.url), 'utf8');
  assert.ok(feedbackSrc.includes('ReviewLayers'), 'feedback modal includes six-layer review');
  assert.ok(feedbackSrc.includes('未写判断'), 'feedback modal handles empty judgment');

  console.log('OK optional judgment / auto evaluation / hand-over flow checks');
}

/* ---------- plain feedback (大白话) ---------- */

{
  const { readFileSync } = await import('node:fs');
  const { buildPlainFeedback, PLAIN_OPPONENT_TIPS, PLAIN_TAG_EXPLANATIONS } = await import(
    '../src/game/plain.js'
  );
  const referenceModule = await import('../src/game/reference.js');
  assert.equal(referenceModule.buildPlainFeedback, buildPlainFeedback, 'reference re-exports buildPlainFeedback');

  const oppTypes = ['calling-station', 'fish', 'loose-passive', 'tight-weak', 'pro'];
  assert.deepEqual(Object.keys(PLAIN_OPPONENT_TIPS).sort(), [...oppTypes].sort());

  const tagLabels = ['翻前放宽', '跟注过多', 'bluff 失控', '深筹码乱打', '局选错'];
  assert.deepEqual(Object.keys(PLAIN_TAG_EXPLANATIONS).sort(), [...tagLabels].sort());

  const jargon = ['范围', '频率', 'EV', 'SPR', '剥削', 'GTO', 'VPIP', 'solver', '赔率', '基线', '归因', '偏离', '六层', '薄价值'];
  const dirCues = {
    更紧: ['收着', '少打', '少跟'],
    更宽: ['放开', '多打', '多下注'],
    维持当前: ['保持', '没问题'],
  };
  const oppositeCues = {
    更紧: ['放开点', '多打多下注'],
    更宽: ['收着点'],
    维持当前: ['收着点', '放开点'],
  };

  const scenarios = [];
  const withType = (g, type) => ({
    ...g,
    players: g.players.map((p) => (p.isHero ? p : { ...p, type })),
  });

  for (const type of oppTypes) {
    const gTight = withType(
      synthGame({
        heroSeat: 0,
        potFinal: 1.5,
        heroCommitted: 0,
        heroHistory: [
          { street: 'preflop', type: 'raise', amount: 2.5, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
        ],
      }),
      type,
    );
    const fbTight = buildFeedback(gTight, 'plain test');
    scenarios.push({ type, fb: fbTight, plain: buildPlainFeedback(fbTight) });

    const gWide = withType(
      synthGame({
        heroSeat: 3,
        potFinal: 1.5,
        heroCommitted: 0,
        heroHistory: [
          { street: 'preflop', type: 'fold', amount: 0, toCall: 1, potBefore: 1.5, strength: 40, facingBet: true, facingRaise: false },
        ],
      }),
      type,
    );
    const fbWide = buildFeedback(gWide, 'plain test');
    scenarios.push({ type, fb: fbWide, plain: buildPlainFeedback(fbWide) });

    const gKeep = withType(
      synthGame({
        heroSeat: 0,
        potFinal: 1.5,
        heroCommitted: 0,
        heroHistory: [
          { street: 'preflop', type: 'fold', amount: 0, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
        ],
      }),
      type,
    );
    const fbKeep = buildFeedback(gKeep, 'plain test');
    scenarios.push({ type, fb: fbKeep, plain: buildPlainFeedback(fbKeep) });
  }

  for (const { type, fb, plain } of scenarios) {
    assert.equal(typeof plain.headline, 'string');
    assert.ok(plain.headline.length > 8, 'plain headline exists');
    assert.ok(Array.isArray(plain.bullets), 'plain bullets is array');
    assert.ok(plain.bullets.length >= 3 && plain.bullets.length <= 4, 'plain bullets 3-4');
    assert.ok(plain.bullets.every((b) => typeof b === 'string' && b.length > 0));
    assert.ok(plain.headline.includes(PLAIN_OPPONENT_TIPS[type].name), 'headline names opponent');
    assert.ok(
      plain.bullets.some((b) => b.includes(PLAIN_OPPONENT_TIPS[type].mantra)),
      'bullets include opponent mantra',
    );

    const text = `${plain.headline}\n${plain.bullets.join('\n')}`;
    for (const term of jargon) {
      assert.ok(!text.includes(term), `plain feedback must not contain "${term}" (${type})`);
    }
    const cues = dirCues[fb.direction];
    assert.ok(cues, `known direction ${fb.direction}`);
    assert.ok(
      cues.some((cue) => text.includes(cue)),
      `plain conclusion matches direction ${fb.direction} (${type})`,
    );
    for (const bad of oppositeCues[fb.direction]) {
      assert.ok(!text.includes(bad), `plain must not contradict direction ${fb.direction}: ${bad}`);
    }
  }

  {
    const callGame = synthGame({
      heroSeat: 1,
      heroHistory: [
        { street: 'preflop', type: 'call', amount: 1, toCall: 1, potBefore: 1.5, strength: 50, facingBet: true, facingRaise: false },
        { street: 'flop', type: 'call', amount: 2, toCall: 2, potBefore: 5, strength: 45, facingBet: true, facingRaise: false },
      ],
    });
    const callFb = buildFeedback(callGame, 'test');
    assert.equal(callFb.tag, '跟注过多');
    const callPlain = buildPlainFeedback(callFb);
    const callText = `${callPlain.headline}\n${callPlain.bullets.join('\n')}`;
    assert.ok(callText.includes('跟了 2 次'), 'plain call-too-much includes call count from reason');
    assert.ok(callText.includes('弱牌不该跟'), 'plain call-too-much explains the fix');
  }

  for (const label of tagLabels) {
    const fakeFb = {
      tag: label,
      direction: '更紧',
      reason: '',
      ev: null,
      mainOpponent: { type: 'calling-station', name: '跟注站' },
    };
    const plain = buildPlainFeedback(fakeFb);
    const text = `${plain.headline}\n${plain.bullets.join('\n')}`;
    const core = PLAIN_TAG_EXPLANATIONS[label].replace(/（.*$/, '');
    assert.ok(text.includes(core), `tag plain explanation included: ${label}`);
    for (const term of jargon) {
      assert.ok(!text.includes(term), `tag plain feedback must not contain "${term}" (${label})`);
    }
  }

  {
    const deepFb = buildFeedback(
      synthGame({
        heroSeat: 3,
        stackDepth: 200,
        potFinal: 80,
        heroCommitted: 40,
        heroHistory: [
          { street: 'preflop', type: 'raise', amount: 3, toCall: 1, potBefore: 1.5, strength: 70, facingBet: true, facingRaise: false },
        ],
      }),
      'test',
    );
    assert.equal(deepFb.tag, '深筹码乱打');
    const deepPlain = buildPlainFeedback(deepFb);
    assert.ok(
      deepPlain.bullets.some((b) => b.includes('亏的打法') && b.includes('8 个底池')),
      'plain EV loss bullet',
    );

    const keepFb = buildFeedback(
      synthGame({
        heroSeat: 0,
        potFinal: 1.5,
        heroCommitted: 0,
        heroHistory: [
          { street: 'preflop', type: 'fold', amount: 0, toCall: 1, potBefore: 1.5, strength: 30, facingBet: true, facingRaise: false },
        ],
      }),
      'test',
    );
    assert.equal(keepFb.direction, '维持当前');
    assert.equal(keepFb.ev.sign, '+');
    const keepPlain = buildPlainFeedback(keepFb);
    assert.ok(keepPlain.bullets.some((b) => b.includes('赚')), 'plain EV gain bullet');

    const neutralFb = buildFeedback(
      synthGame({
        heroSeat: 3,
        potFinal: 1.5,
        heroCommitted: 0,
        heroHistory: [
          { street: 'preflop', type: 'fold', amount: 0, toCall: 1, potBefore: 1.5, strength: 40, facingBet: true, facingRaise: false },
        ],
      }),
      'test',
    );
    assert.equal(neutralFb.direction, '更宽');
    const neutralPlain = buildPlainFeedback(neutralFb);
    assert.ok(neutralPlain.bullets.some((b) => b.includes('不赚不亏')), 'plain neutral EV bullet');
  }

  const modalSrc = readFileSync(new URL('../src/components/FeedbackModal.jsx', import.meta.url), 'utf8');
  assert.ok(modalSrc.includes('buildPlainFeedback'), 'feedback modal uses plain feedback builder');
  assert.ok(modalSrc.includes('大白话'), 'feedback modal offers plain mode toggle');
  assert.ok(modalSrc.includes('看专业版'), 'feedback modal can switch back to pro mode');
  assert.ok(modalSrc.includes('ReviewLayers'), 'pro mode keeps six-layer review');

  console.log('OK plain feedback checks');
}

/* ---------- BGM synth / preference checks ---------- */

{
  const { readFileSync } = await import('node:fs');
  const sfxBgm = await import('../src/audio/sfx.js');

  assert.deepEqual(Object.keys(sfxBgm.BGM_STYLES).sort(), ['groove', 'quiet', 'tense']);
  assert.equal(sfxBgm.DEFAULT_BGM_STYLE, 'groove');
  assert.deepEqual(
    sfxBgm.BGM_OPTIONS.map((o) => o.label),
    ['安静', '有节奏', '紧张', '关'],
  );
  assert.equal(sfxBgm.normalizeBgmStyle('quiet'), 'quiet');
  assert.equal(sfxBgm.normalizeBgmStyle('groove'), 'groove');
  assert.equal(sfxBgm.normalizeBgmStyle('tense'), 'tense');
  assert.equal(sfxBgm.normalizeBgmStyle('off'), 'off');
  assert.equal(sfxBgm.normalizeBgmStyle('bogus'), 'groove');
  assert.equal(sfxBgm.normalizeBgmStyle(undefined), 'groove');

  for (const id of ['quiet', 'groove', 'tense']) {
    const st = sfxBgm.BGM_STYLES[id];
    assert.equal(st.label, sfxBgm.BGM_LABELS[id]);
    assert.ok(st.volume >= 0.05 && st.volume <= 0.1, `${id} bgm volume stays light`);
    assert.ok(st.loop >= 1 && st.loop <= 2, `${id} bgm loop 1-2s`);
    assert.ok(st.filterFreq > 0, `${id} bgm has lowpass filter`);
    assert.ok(Array.isArray(st.events) && st.events.length >= 3, `${id} has note sequence`);
    assert.ok(Array.isArray(st.altEvents) && st.altEvents.length >= 3, `${id} has variation sequence`);
    for (const ev of [...st.events, ...st.altEvents]) {
      assert.ok(ev.t >= 0 && ev.t < st.loop, `${id} note offset within loop`);
      assert.ok(ev.freq > 0 && ev.dur > 0, `${id} note synth params valid`);
      assert.ok(ev.gain > 0 && ev.gain <= 1, `${id} note gain valid`);
    }
  }

  sfxBgm.setMuted(false);
  sfxBgm.startBgm('quiet');
  assert.equal(sfxBgm.getBgmStyle(), 'quiet', 'bgm style recorded');
  assert.equal(sfxBgm.isBgmPlaying(), false, 'no AudioContext in node -> not playing');
  sfxBgm.setBgmStyle('tense');
  assert.equal(sfxBgm.getBgmStyle(), 'tense');
  sfxBgm.setMuted(true);
  assert.equal(sfxBgm.isMuted(), true);
  assert.equal(sfxBgm.getBgmStyle(), 'tense', 'mute keeps requested bgm style');
  sfxBgm.setMuted(false);
  assert.equal(sfxBgm.isMuted(), false);
  sfxBgm.stopBgm();
  assert.equal(sfxBgm.getBgmStyle(), 'off');
  assert.equal(sfxBgm.setBgmStyle('off'), 'off');

  const appSrcBgm = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(appSrcBgm.includes('poker-trainer-bgm'), 'bgm preference persisted');
  assert.ok(appSrcBgm.includes('localStorage.setItem(BGM_KEY'), 'bgm style saved to localStorage');
  assert.ok(appSrcBgm.includes('startBgm') && appSrcBgm.includes('stopBgm'), 'app controls bgm lifecycle');
  for (const word of ['安静', '有节奏', '紧张', '关']) {
    assert.ok(appSrcBgm.includes(word), `music menu label ${word}`);
  }
  const sfxSrcBgm = readFileSync(new URL('../src/audio/sfx.js', import.meta.url), 'utf8');
  assert.ok(sfxSrcBgm.includes('createOscillator'), 'bgm uses oscillators');
  assert.ok(sfxSrcBgm.includes('createBiquadFilter'), 'bgm uses filter');
  assert.ok(sfxSrcBgm.includes('clearTimeout'), 'bgm clears scheduler timer');
  assert.ok(!/\.(mp3|wav|ogg|m4a|aac)(['"`?]|$)/i.test(sfxSrcBgm), 'bgm does not reference audio files');

  console.log('OK BGM synth / preference checks');
}

/* ---------- BGM volume boost / AudioContext unlock regression ---------- */

{
  const sfx = await import('../src/audio/sfx.js?bgm-unlock-regression=1');
  const boost = sfx.BGM_VOLUME_BOOST;
  assert.ok(boost > 1, 'bgm has dedicated output boost');
  for (const id of ['quiet', 'groove', 'tense']) {
    const effective = sfx.BGM_STYLES[id].volume * boost;
    assert.ok(effective >= 0.15 && effective <= 0.25, `${id} effective bgm volume audible (${effective})`);
  }

  const contexts = [];
  class MockParam {
    constructor(value = 0) {
      this.value = value;
      this.history = [];
    }
    setValueAtTime(v, t) {
      this.history.push(['set', v, t]);
      this.value = v;
    }
    linearRampToValueAtTime(v, t) {
      this.history.push(['linear', v, t]);
      this.value = v;
    }
    exponentialRampToValueAtTime(v, t) {
      this.history.push(['exp', v, t]);
      this.value = v;
    }
    cancelScheduledValues() {}
  }
  class MockGain {
    constructor() {
      this.gain = new MockParam(1);
    }
    connect() {}
    disconnect() {}
  }
  class MockFilter {
    constructor() {
      this.type = '';
      this.frequency = new MockParam(0);
      this.Q = new MockParam(0);
    }
    connect() {}
    disconnect() {}
  }
  class MockOscillator {
    constructor() {
      this.type = '';
      this.frequency = new MockParam(0);
      this.onended = null;
    }
    connect() {}
    disconnect() {}
    start(t) {
      this.startedAt = t;
    }
    stop(t) {
      this.stoppedAt = t;
    }
  }
  class MockAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = {};
      this.listeners = {};
      this.gains = [];
      this.filters = [];
      this.oscillators = [];
      this.resumeCalls = 0;
      contexts.push(this);
    }
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    }
    emit(type) {
      for (const fn of this.listeners[type] || []) fn({ type });
    }
    resume() {
      this.resumeCalls += 1;
      return Promise.resolve().then(() => {
        if (this.state !== 'running') {
          this.state = 'running';
          this.emit('statechange');
        }
      });
    }
    createGain() {
      const g = new MockGain();
      this.gains.push(g);
      return g;
    }
    createBiquadFilter() {
      const f = new MockFilter();
      this.filters.push(f);
      return f;
    }
    createOscillator() {
      const o = new MockOscillator();
      this.oscillators.push(o);
      return o;
    }
  }

  const prevWindow = globalThis.window;
  try {
    globalThis.window = { AudioContext: MockAudioContext };

    sfx.setMuted(false);
    sfx.startBgm('groove');
    assert.equal(contexts.length, 1, 'audio context created lazily');
    const mc = contexts[0];
    assert.equal(sfx.isBgmPlaying(), false, 'suspended ctx must not mark bgm playing');
    assert.equal(mc.oscillators.length, 0, 'no notes scheduled while ctx suspended');

    sfx.unlockAudio();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(mc.state, 'running', 'unlock resumes the audio context');
    assert.equal(sfx.isBgmPlaying(), true, 'unlock starts bgm once ctx is running');
    assert.ok(mc.oscillators.length > 0, 'bgm notes scheduled after unlock');
    const expectedBus = sfx.BGM_STYLES.groove.volume * boost;
    const busTargets = mc.gains
      .flatMap((g) => g.gain.history)
      .filter(([, v, t]) => t > 0 && Math.abs(v - expectedBus) < 1e-9);
    assert.ok(busTargets.length > 0, 'bgm bus ramps up to boosted style volume');

    sfx.stopBgm();
    assert.equal(sfx.isBgmPlaying(), false, 'stopBgm stops bgm');

    mc.state = 'suspended';
    sfx.startBgm('tense');
    assert.equal(sfx.isBgmPlaying(), false, 'startBgm stays pending while ctx suspended');
    mc.state = 'running';
    const beforeStale = mc.oscillators.length;
    sfx.unlockAudio();
    assert.equal(sfx.isBgmPlaying(), true, 'unlockAudio force-starts pending bgm in running ctx');
    assert.ok(mc.oscillators.length > beforeStale, 'pending bgm schedules fresh notes');
    sfx.stopBgm();

    mc.state = 'suspended';
    sfx.startBgm('quiet');
    mc.state = 'running';
    mc.emit('statechange');
    assert.equal(sfx.isBgmPlaying(), true, 'statechange to running auto-starts bgm');

    sfx.setMuted(true);
    assert.equal(sfx.isBgmPlaying(), false, 'mute stops bgm nodes');
    assert.equal(sfx.getBgmStyle(), 'quiet', 'mute keeps requested bgm style');
    sfx.setMuted(false);
    assert.equal(sfx.isBgmPlaying(), true, 'unmute restarts requested bgm');

    mc.state = 'suspended';
    mc.emit('statechange');
    assert.equal(sfx.isBgmPlaying(), false, 'suspended ctx stops scheduler');
    assert.equal(sfx.getBgmStyle(), 'quiet', 'suspension keeps requested bgm style');
    mc.state = 'running';
    mc.emit('statechange');
    assert.equal(sfx.isBgmPlaying(), true, 'resume after suspension restarts bgm');
    sfx.stopBgm();
    assert.equal(sfx.getBgmStyle(), 'off', 'stopBgm clears requested style');
  } finally {
    sfx.stopBgm();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }

  console.log('OK BGM volume boost / AudioContext unlock regression checks');
}

/* ---------- probabilistic opponent / dynamic sizing / position factors ---------- */

{
  const eng = await import('../src/game/engine.js');
  const refMod = await import('../src/game/reference.js');
  const {
    decideOpponent,
    openRaiseSize,
    threeBetRaiseSize,
    valueBetFraction,
    bluffBetFraction,
    cbetFraction,
    postflopRaiseSize,
  } = eng;

  const withRandom = (value, fn) => {
    const orig = Math.random;
    Math.random = () => value;
    try {
      return fn();
    } finally {
      Math.random = orig;
    }
  };

  assert.equal(refMod.getPositionVpipFactor('UTG', 6), 0.8);
  assert.equal(refMod.getPositionVpipFactor('HJ', 6), 0.8);
  assert.equal(refMod.getPositionVpipFactor('CO', 6), 1.15);
  assert.equal(refMod.getPositionVpipFactor('BTN', 6), 1.15);
  assert.equal(refMod.getPositionVpipFactor('SB', 6), 1.15);
  assert.equal(refMod.getPositionVpipFactor('BB', 6), 1);
  assert.deepEqual(refMod.getPositions(8), ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
  for (const pos of ['UTG', 'UTG+1', 'MP', 'HJ']) {
    assert.ok(refMod.getPositionVpipFactor(pos, 8) < 1, `8-max early position tightens: ${pos}`);
  }
  for (const pos of ['CO', 'BTN', 'SB']) {
    assert.ok(refMod.getPositionVpipFactor(pos, 8) > 1, `8-max late position widens: ${pos}`);
  }

  withRandom(0.5, () => {
    const openUtg = openRaiseSize('UTG', 6);
    const openBtn = openRaiseSize('BTN', 6);
    assert.ok(openUtg >= 2.5 && openUtg <= 3.5, 'UTG open within 2.5-3.5bb');
    assert.ok(openBtn >= 2.5 && openBtn <= 3.5, 'BTN open within 2.5-3.5bb');
    assert.ok(openBtn > openUtg, 'late position opens larger');
    assert.ok(openRaiseSize('UTG', 6, 3) <= 3.5, 'open with limpers stays <= 3.5bb');

    const threeBetStrong = threeBetRaiseSize(3, 95);
    const threeBetWeak = threeBetRaiseSize(3, 30);
    assert.ok(threeBetStrong >= threeBetWeak, 'stronger hand takes upper 3bet sizing');
    assert.ok(threeBetStrong / 3 >= 3 && threeBetStrong / 3 <= 4, '3bet is 3-4x open');
    assert.ok(threeBetWeak / 3 >= 3 && threeBetWeak / 3 <= 4, 'weak 3bet is 3-4x open');

    const raiseStrong = postflopRaiseSize(10, 95);
    const raiseWeak = postflopRaiseSize(10, 30);
    assert.ok(raiseStrong > raiseWeak, 'stronger hand raises larger');
    assert.ok(raiseStrong >= 25 && raiseStrong <= 35, 'postflop raise 2.5-3.5x current bet');
    assert.ok(raiseWeak >= 25 && raiseWeak <= 35, 'postflop weak raise 2.5-3.5x current bet');

    const valueStrong = valueBetFraction(95);
    const valueWeak = valueBetFraction(63);
    assert.ok(valueStrong > valueWeak, 'stronger value bet closer to pot');
    assert.ok(valueStrong >= 2 / 3 && valueStrong <= 1, 'value bet 2/3-pot to pot');
    assert.ok(valueWeak >= 2 / 3 && valueWeak <= 1, 'value bet within range');

    const bluff = bluffBetFraction();
    assert.ok(bluff >= 1 / 3 && bluff <= 1 / 2, 'bluff bet 1/3-1/2 pot');
    assert.ok(bluff < valueWeak, 'bluff sizing smaller than value sizing');

    const dry = cbetFraction(['Kc', '7d', '2h']);
    const wet = cbetFraction(['9h', 'Th', 'Jh']);
    assert.ok(dry >= 1 / 3 && dry <= 1 / 2, 'dry cbet 1/3-1/2 pot');
    assert.ok(wet >= 1 / 3 && wet <= 1 / 2, 'wet cbet 1/3-1/2 pot');
    assert.ok(wet > dry, 'wet board cbet larger than dry board');
  });

  const preflopSpot = (type, position, hole) => {
    const s = eng.createHand({ heroSeat: 'BB', stackDepth: 100, opponentStyle: type });
    const p = s.players.find((x) => x.position === position);
    p.hole = hole;
    s.actor = p.seat;
    return s;
  };
  const act = (s) => decideOpponent(s, s.players[s.actor]);

  const strongSpot = preflopSpot('pro', 'BTN', ['As', 'Ah']);
  const strongRaise = withRandom(0, () => act(strongSpot));
  const strongCall = withRandom(0.999, () => act(strongSpot));
  assert.equal(strongRaise.type, 'raise', 'strong hand raises on some rolls');
  assert.equal(strongCall.type, 'call', 'strong hand slow-plays on other rolls');

  const weakSpot = preflopSpot('pro', 'UTG', ['7s', '2h']);
  const weakBluff = withRandom(0, () => act(weakSpot));
  const weakFold = withRandom(0.999, () => act(weakSpot));
  assert.notEqual(weakBluff.type, 'fold', 'weak hand occasionally continues/bluffs');
  assert.equal(weakFold.type, 'fold', 'weak hand folds on most rolls');

  const utgSpot = preflopSpot('calling-station', 'UTG', ['Qs', 'Jh']);
  const btnSpot = preflopSpot('calling-station', 'BTN', ['Qs', 'Jh']);
  const utgAct = withRandom(0.6, () => act(utgSpot));
  const btnAct = withRandom(0.6, () => act(btnSpot));
  assert.equal(utgAct.type, 'fold', 'early position tightens open/limp range');
  assert.equal(btnAct.type, 'call', 'late position widens open/limp range');

  const postflopSpot = preflopSpot('pro', 'BTN', ['Ks', 'Kd']);
  postflopSpot.street = 'flop';
  postflopSpot.board = ['2c', '7d', 'Kh'];
  postflopSpot.currentBet = 0;
  postflopSpot.minRaiseTo = 1;
  for (const p of postflopSpot.players) {
    p.bet = 0;
    p.hasActed = false;
  }
  const strongBet = withRandom(0, () => act(postflopSpot));
  const strongCheck = withRandom(0.999, () => act(postflopSpot));
  assert.equal(strongBet.type, 'bet', 'strong postflop hand bets on some rolls');
  assert.equal(strongCheck.type, 'check', 'strong postflop hand checks (slow-play) on other rolls');
  assert.ok(
    strongBet.amount >= (2 / 3) * 1.5 - 0.1 && strongBet.amount <= 1.5 + 0.1,
    'value bet size 2/3-pot to pot',
  );

  const mixedActions = new Set();
  for (let i = 0; i < 20; i++) {
    withRandom(i / 20, () => mixedActions.add(act(strongSpot).type));
  }
  assert.ok(mixedActions.size > 1, 'same opponent + same hand yields varied actions');

  const modalSrc = (await import('node:fs')).readFileSync(
    new URL('../src/components/FeedbackModal.jsx', import.meta.url),
    'utf8',
  );
  assert.ok(modalSrc.includes("'poker-trainer-feedback-mode'"), 'feedback mode preference key');
  assert.ok(modalSrc.includes('useState(loadPlainMode)'), 'feedback modal defaults to plain mode');
  assert.ok(modalSrc.includes('localStorage.setItem(FB_MODE_KEY'), 'feedback mode saved to localStorage');

  console.log('OK probabilistic opponent / dynamic sizing / position factor checks');
}

/* ---------- 新增：评分徽章 / 教练路线 / 胜率与范围 / 目标练习 ---------- */

{
  const { buildHandGrade } = await import('../src/game/grade.js');

  const goodFb = buildFeedback(
    synthGame({
      heroSeat: 0,
      heroHistory: [
        {
          street: 'preflop',
          type: 'fold',
          amount: 0,
          toCall: 1,
          potBefore: 1.5,
          strength: 30,
          facingBet: true,
          facingRaise: false,
        },
      ],
    }),
    'test',
  );
  const goodGrade = buildHandGrade(goodFb);
  assert.equal(goodFb.tag, null);
  assert.ok(goodFb.ev.estimate > 0);
  assert.equal(goodGrade.level, 'good');
  assert.equal(goodGrade.label, '打对了');
  assert.equal(goodGrade.icon, '✓');
  assert.ok(goodGrade.hint.includes('更好的打法'));
  assert.ok(goodFb.grade && goodFb.grade.label === '打对了', 'feedback carries grade');

  const warnFb = buildFeedback(
    synthGame({
      heroSeat: 0,
      potFinal: 1.5,
      heroHistory: [
        {
          street: 'preflop',
          type: 'raise',
          amount: 2.5,
          toCall: 1,
          potBefore: 1.5,
          strength: 30,
          facingBet: true,
          facingRaise: false,
        },
      ],
    }),
    'test',
  );
  const warnGrade = buildHandGrade(warnFb);
  assert.equal(warnFb.tag, '翻前放宽');
  assert.ok(warnFb.ev.estimate > -1.5, 'small loss');
  assert.equal(warnGrade.level, 'warn');
  assert.equal(warnGrade.label, '小问题');
  assert.equal(warnGrade.icon, '⚠');
  assert.ok(warnGrade.hint.includes('更好的打法'));

  const badFb = buildFeedback(
    synthGame({
      heroSeat: 3,
      stackDepth: 200,
      potFinal: 80,
      heroCommitted: 40,
      heroHistory: [
        {
          street: 'preflop',
          type: 'raise',
          amount: 3,
          toCall: 1,
          potBefore: 1.5,
          strength: 70,
          facingBet: true,
          facingRaise: false,
        },
      ],
    }),
    'test',
  );
  const badGrade = buildHandGrade(badFb);
  assert.equal(badFb.tag, '深筹码乱打');
  assert.ok(badFb.ev.estimate <= -1.5, 'large loss');
  assert.equal(badGrade.level, 'bad');
  assert.equal(badGrade.label, '打错了');
  assert.equal(badGrade.icon, '✗');

  const gradeSync = await import('node:fs');
  const gradeSrc = gradeSync.readFileSync(new URL('../src/game/grade.js', import.meta.url), 'utf8');
  assert.ok(gradeSrc.includes('打对了') && gradeSrc.includes('小问题') && gradeSrc.includes('打错了'));
  assert.ok(gradeSrc.includes('更好的打法'));

  console.log('OK hand grade badge checks');
}

{
  const { buildCoachRoute, COACH_ROUTE_TITLE } = await import('../src/game/coach.js');

  const divergeGame = synthGame({
    heroSeat: 0,
    heroHistory: [
      {
        street: 'preflop',
        type: 'raise',
        amount: 2.5,
        toCall: 1,
        potBefore: 1.5,
        strength: 30,
        facingBet: true,
        facingRaise: false,
      },
    ],
  });
  divergeGame.players[0].hole = ['7s', '2h'];
  const route = buildCoachRoute(divergeGame);
  assert.equal(COACH_ROUTE_TITLE, '教练参考路线（方向性建议，非 solver 精确值）');
  assert.equal(route.title, COACH_ROUTE_TITLE);
  assert.equal(route.steps.length, 4);
  assert.deepEqual(
    route.steps.map((s) => s.street),
    ['preflop', 'flop', 'turn', 'river'],
  );
  assert.equal(route.steps[0].action, 'fold');
  assert.equal(route.steps[0].status, 'diverge');
  assert.equal(route.steps[0].divergenceText, '⚠ 分歧点：你加注，教练弃牌');
  assert.equal(route.steps[1].dealt, false);
  assert.equal(route.steps[1].status, 'undealt');
  assert.equal(route.divergenceCount, 1);

  const agreeGame = synthGame({
    heroSeat: 0,
    heroHistory: [
      {
        street: 'preflop',
        type: 'raise',
        amount: 2.5,
        toCall: 1,
        potBefore: 1.5,
        strength: 99,
        facingBet: true,
        facingRaise: false,
      },
      {
        street: 'flop',
        type: 'bet',
        amount: 3,
        toCall: 0,
        potBefore: 4,
        strength: 80,
        facingBet: false,
        facingRaise: false,
      },
    ],
  });
  agreeGame.players[0].hole = ['Ks', 'Kh'];
  agreeGame.board = ['Kd', '7h', '2c'];
  const agreeRoute = buildCoachRoute(agreeGame);
  assert.equal(agreeRoute.steps[0].action, 'raise');
  assert.equal(agreeRoute.steps[0].status, 'agree');
  assert.equal(agreeRoute.steps[0].statusLabel, '✓ 一致');
  assert.equal(agreeRoute.steps[1].dealt, true);
  assert.equal(agreeRoute.steps[1].action, 'bet');
  assert.equal(agreeRoute.steps[1].status, 'agree');
  assert.ok(agreeRoute.steps[1].text.includes('下注'));
  assert.ok(agreeRoute.steps[1].why.includes('价值'));
  assert.equal(agreeRoute.steps[2].dealt, false);
  assert.equal(agreeRoute.divergenceCount, 0);
  assert.ok(route.steps.every((s) => typeof s.why === 'string' && s.why.length > 0));

  console.log('OK coach route + divergence checks');
}

{
  const {
    estimateEquity,
    estimateHitProbability,
    buildOpponentRange,
    buildHandDataSupport,
  } = await import('../src/game/equity.js');

  const lcg = (seed = 123456) => {
    let s = seed >>> 0;
    return () => {
      s = (1664525 * s + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  const aa = estimateEquity(['As', 'Ah'], { iterations: 500, rng: lcg(1) });
  const trash = estimateEquity(['7s', '2h'], { iterations: 500, rng: lcg(2) });
  assert.ok(aa.equity > 75, `AA equity ${aa.equity}`);
  assert.ok(trash.equity < 45, `72o equity ${trash.equity}`);
  assert.ok(aa.equity > trash.equity);
  assert.equal(aa.note, '方向性估算，非 solver 精确值');
  assert.equal(aa.iterations, 500);

  const range = buildOpponentRange('calling-station', 6);
  assert.equal(range.vpip, 45);
  assert.equal(range.rangePct, 45);
  assert.ok(range.note.includes('VPIP 45%'));
  assert.ok(range.note.includes('45% 的牌'));
  assert.ok(range.comboCount > 500 && range.comboCount < 700);
  assert.ok(range.topHands.includes('AA'));

  const vsRange = estimateEquity(['As', 'Ks'], { range, iterations: 300, rng: lcg(3) });
  assert.ok(vsRange.equity > trash.equity, 'AKs vs range beats 72o vs random');
  assert.equal(vsRange.rangeName, '跟注站');

  const pairHit = estimateHitProbability(['7c', '7d']);
  assert.equal(pairHit.kind, 'pair');
  assert.equal(pairHit.probability, 11.8);
  assert.equal(pairHit.pct, 12);
  assert.ok(pairHit.line.includes('暗三'));

  const unpairedHit = estimateHitProbability(['As', 'Kh']);
  assert.equal(unpairedHit.kind, 'unpaired');
  assert.equal(unpairedHit.pct, 32);
  assert.ok(unpairedHit.probability > 32 && unpairedHit.probability < 33);

  const suitedHit = estimateHitProbability(['As', 'Ks']);
  assert.ok(suitedHit.flushDrawPct > 11 && suitedHit.flushDrawPct < 13);

  const support = buildHandDataSupport(
    { heroCards: ['As', 'Ah'], opponentType: 'calling-station', tableSize: 6 },
    { iterations: 200, rng: lcg(4) },
  );
  assert.ok(support.randomLine.includes('翻前胜率 vs 随机手牌约'));
  assert.ok(support.rangeLine.includes('VPIP 45%'));
  assert.ok(support.vsRangeLine.includes('你的牌 vs 他的范围'));
  assert.ok(support.hitLine.includes('暗三'));
  assert.ok(support.note.includes('非 solver'));

  console.log('OK equity / hit probability / opponent range checks');
}

{
  const {
    PRACTICE_TARGET_STREAK,
    getPracticePlan,
    updatePracticeProgress,
    nextFocusTag,
    createPracticeState,
  } = await import('../src/game/practice.js');
  const { createHand: createFocusHand } = await import('../src/game/engine.js');

  assert.equal(PRACTICE_TARGET_STREAK, 10);
  const planEarly = getPracticePlan('翻前放宽', 6);
  assert.deepEqual(planEarly.positions, ['UTG', 'HJ']);
  assert.deepEqual(getPracticePlan('翻前放宽', 8).positions, ['UTG', 'UTG+1', 'MP']);
  const planCall = getPracticePlan('跟注过多', 6);
  assert.ok(planCall.positions.includes('CO') && planCall.positions.includes('BB'));
  assert.equal(getPracticePlan('深筹码乱打', 6).configPatch.stackDepth, 200);

  for (let i = 0; i < 12; i++) {
    const s = createFocusHand({
      heroSeat: 'random',
      stackDepth: 100,
      opponentStyle: 'mix',
      tableSize: 6,
      focus: '翻前放宽',
    });
    assert.ok(['UTG', 'HJ'].includes(s.config.heroSeat), 'focus deals early positions');
    assert.equal(s.players[s.heroSeat].position, s.config.heroSeat);
  }
  const sDeep = createFocusHand({ focus: '深筹码乱打', tableSize: 6 });
  assert.equal(sDeep.config.stackDepth, 200);
  const sStation = createFocusHand({ focus: 'bluff 失控', tableSize: 6 });
  assert.ok(
    sStation.players.filter((p) => !p.isHero).every((p) => p.type === 'calling-station'),
    'focus uses low-fold opponent',
  );
  const sEight = createFocusHand({ focus: '翻前放宽', tableSize: 8 });
  assert.ok(['UTG', 'UTG+1', 'MP'].includes(sEight.config.heroSeat));

  let p = createPracticeState('翻前放宽', PRACTICE_TARGET_STREAK);
  p = updatePracticeProgress(p, '跟注过多');
  assert.equal(p.streak, 1);
  p = updatePracticeProgress(p, '翻前放宽');
  assert.equal(p.streak, 0);
  assert.equal(p.misses, 1);
  for (let i = 0; i < 10; i++) p = updatePracticeProgress(p, null);
  assert.equal(p.streak, 10);
  assert.equal(p.done, true);
  assert.equal(p.doneAt != null, true);
  assert.equal(nextFocusTag('翻前放宽'), '跟注过多');

  const practiceMod = await import('node:fs');
  const roundReportSrc = practiceMod.readFileSync(
    new URL('../src/components/RoundReport.jsx', import.meta.url),
    'utf8',
  );
  assert.ok(roundReportSrc.includes('开始目标练习'), 'round report has goal practice entry');
  const practiceBarSrc = practiceMod.readFileSync(
    new URL('../src/components/PracticeBar.jsx', import.meta.url),
    'utf8',
  );
  assert.ok(practiceBarSrc.includes('目标达成'), 'practice bar shows achieved prompt');
  assert.ok(practiceBarSrc.includes('退出'), 'practice bar can exit midway');

  const appSrc = practiceMod.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(appSrc.includes('PracticeBar') && appSrc.includes('CoachRouteModal'));
  const tableSrc = practiceMod.readFileSync(
    new URL('../src/components/Table.jsx', import.meta.url),
    'utf8',
  );
  assert.ok(tableSrc.includes('hand-grade') && tableSrc.includes('summarizeResult(game)'));
  const actionSrc = practiceMod.readFileSync(
    new URL('../src/components/ActionBar.jsx', import.meta.url),
    'utf8',
  );
  assert.ok(actionSrc.includes('教练这手会怎么打'));
  assert.ok(actionSrc.includes('复盘这一手') && actionSrc.includes('下一手'));
  const coachModalSrc = practiceMod.readFileSync(
    new URL('../src/components/CoachRouteModal.jsx', import.meta.url),
    'utf8',
  );
  assert.ok(coachModalSrc.includes('buildCoachRoute'));
  assert.ok(coachModalSrc.includes('buildHandDataSupport'));

  console.log('OK goal practice mode checks');
}

{
  const gradeMod = await import('../src/game/grade.js');
  const practiceMod = await import('../src/game/practice.js');
  const engineMod = await import('../src/game/engine.js');
  const feedbackMod = await import('../src/game/feedback.js');
  const fsMod = await import('node:fs');

  /* ---------- A1/A2 大错徽章 ---------- */

  const {
    HAND_GRADE_BIG_LOSS,
    buildBigMistakeBadge,
    isBigMistake,
    buildBigMistakeOneLiner,
  } = gradeMod;
  assert.equal(HAND_GRADE_BIG_LOSS, -3, 'big mistake threshold is -3bb');
  assert.equal(isBigMistake({ estimate: -2.9 }), false, '-2.9bb is not a big mistake');
  assert.equal(buildBigMistakeBadge({ estimate: -2.9 }), null);
  assert.equal(isBigMistake({ ev: { estimate: -3 } }), true, '-3bb is a big mistake');
  assert.equal(isBigMistake({ ev: { estimate: -8.2 } }), true);

  const fakeBadge = buildBigMistakeBadge({
    estimate: -8.2,
    position: 'UTG',
    heroCards: ['7s', '2h'],
    heroAction: 'raise',
    tag: '翻前放宽',
  });
  assert.ok(fakeBadge && fakeBadge.isBig);
  assert.equal(fakeBadge.text, '✗ -8.2bb 差');
  assert.equal(fakeBadge.badgeText, '✗ -8.2bb 差');
  assert.ok(fakeBadge.oneLiner.includes('UTG'));
  assert.ok(fakeBadge.oneLiner.includes('7♠2♥'));
  assert.ok(fakeBadge.oneLiner.includes('加注'));
  assert.ok(fakeBadge.oneLiner.includes('该弃牌'));

  const dirLine = buildBigMistakeOneLiner({
    position: 'CO',
    heroCards: ['As', 'Kh'],
    heroAction: 'call',
    direction: '更紧',
  });
  assert.ok(dirLine.includes('CO') && dirLine.includes('跟注') && dirLine.includes('该收着点'));

  const badGame = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 100,
    opponentStyle: 'tight-weak',
    tableSize: 6,
  });
  badGame.phase = 'hand-over';
  badGame.handOverReason = 'fold';
  badGame.potFinal = 30;
  badGame.winners = [{ seat: badGame.heroSeat, position: 'UTG', amount: 30 }];
  badGame.players[badGame.heroSeat].hole = ['7s', '2h'];
  badGame.players[badGame.heroSeat].committed = 2.5;
  badGame.heroHistory = [
    {
      street: 'preflop',
      type: 'raise',
      amount: 2.5,
      toCall: 1,
      potBefore: 1.5,
      strength: 20,
      facingBet: true,
      facingRaise: false,
    },
  ];
  const badFb = feedbackMod.buildFeedback(badGame, '');
  assert.equal(badFb.tag, '翻前放宽');
  assert.equal(badFb.position, 'UTG');
  assert.equal(badFb.heroAction, 'raise');
  assert.equal(badFb.heroCards.length, 2);
  assert.equal(badFb.opponentType, 'tight-weak');
  assert.equal(badFb.handType, '72o');
  assert.equal(badFb.stackDepth, 100);
  assert.ok(badFb.ev.estimate <= HAND_GRADE_BIG_LOSS);
  assert.equal(badFb.grade.level, 'bad');
  assert.ok(badFb.bigMistake && badFb.bigMistake.isBig);
  assert.ok(badFb.bigMistake.text.includes('✗'));
  assert.ok(badFb.bigMistake.text.includes('差'));
  assert.ok(badFb.bigMistake.evText.endsWith('bb'));
  assert.ok(badFb.bigMistake.oneLiner.includes('UTG'));
  assert.ok(badFb.bigMistake.oneLiner.includes('加注'));
  assert.ok(badFb.bigMistake.oneLiner.includes('该弃牌'));

  /* ---------- B3 牌型分类 / 维度目标 / 过滤发牌 ---------- */

  const {
    classifyStartingHand,
    matchesHandType,
    normalizeHandTypeFilter,
    buildPracticeTarget,
    getPracticePlan,
    createPracticeState,
    updatePracticeProgress,
    PRACTICE_TARGET_STREAK,
  } = practiceMod;

  const akOff = classifyStartingHand(['As', 'Kh']);
  assert.equal(akOff.key, 'AKo');
  assert.ok(akOff.tags.includes('broadway'));
  assert.ok(akOff.tags.includes('offsuit'));
  assert.ok(akOff.tags.includes('strong'));
  assert.equal(classifyStartingHand(['As', 'Ks']).key, 'AKs');
  assert.ok(classifyStartingHand(['As', 'Ks']).tags.includes('suited'));
  const trashHand = classifyStartingHand(['7s', '2h']);
  assert.equal(trashHand.key, '72o');
  assert.ok(trashHand.tags.includes('weak'));
  const qqHand = classifyStartingHand(['Qh', 'Qd']);
  assert.equal(qqHand.key, 'QQ');
  assert.ok(qqHand.tags.includes('pair'));
  assert.equal(classifyStartingHand(['As']), null);

  assert.equal(matchesHandType(['7s', '2h'], '弱牌'), true);
  assert.equal(matchesHandType(['As', 'Kh'], '弱牌'), false);
  assert.equal(matchesHandType(['As', 'Kh'], '对子'), false);
  assert.equal(matchesHandType(['Qh', 'Qd'], '对子'), true);
  assert.equal(matchesHandType(['As', 'Kh'], 'AK'), true);
  assert.equal(matchesHandType(['As', 'Kh'], 'AKo'), true);
  assert.equal(matchesHandType(['As', 'Kh'], 'aks'), false);
  assert.equal(matchesHandType(['As', 'Ks'], 'aks'), true);
  assert.deepEqual(normalizeHandTypeFilter('对子'), ['pair']);
  assert.deepEqual(normalizeHandTypeFilter('10Js'), ['JTs']);

  const sampleSource = {
    position: 'UTG',
    heroCards: ['7s', '2h'],
    stackDepth: 50,
    opponentType: 'fish',
    tag: '翻前放宽',
  };
  const tHand = buildPracticeTarget(sampleSource, 'hand');
  assert.deepEqual(tHand.positions, ['UTG']);
  assert.equal(tHand.handType, '72o');
  assert.deepEqual(tHand.handTypes, ['72o']);
  assert.equal(tHand.opponentType, null);
  assert.equal(tHand.stackDepth, 50);
  assert.equal(tHand.focus, '翻前放宽');

  const tOpp = buildPracticeTarget(sampleSource, 'opponent', { stackDepth: 200 });
  assert.equal(tOpp.positions, null);
  assert.equal(tOpp.handType, null);
  assert.equal(tOpp.opponentType, 'fish');
  assert.equal(tOpp.stackDepth, 200);

  const tBoth = buildPracticeTarget(sampleSource, 'both', { stackDepth: 100 });
  assert.deepEqual(tBoth.positions, ['UTG']);
  assert.equal(tBoth.handType, '72o');
  assert.equal(tBoth.opponentType, 'fish');
  assert.equal(tBoth.stackDepth, 100);
  assert.equal(buildPracticeTarget(sampleSource, 'both').stackDepth, 50);
  assert.equal(
    buildPracticeTarget({ ...sampleSource, stackDepth: 75 }, 'hand').stackDepth,
    100,
    'unsupported depth falls back to 100bb',
  );

  const planHand = getPracticePlan(tHand.focus, 6, tHand);
  assert.deepEqual(planHand.positions, ['UTG']);
  assert.deepEqual(planHand.handTypes, ['72o']);
  assert.equal(planHand.handType, '72o');
  assert.equal(planHand.configPatch.opponentStyle, undefined);
  assert.equal(planHand.configPatch.stackDepth, 50);
  assert.equal(planHand.opponentType, null);
  assert.equal(planHand.stackDepth, 50);
  assert.ok(planHand.hint.includes('只发指定场景的牌'));

  const planOpp = getPracticePlan(tOpp.focus, 6, tOpp);
  assert.deepEqual(planOpp.positions, getPositions(6));
  assert.equal(planOpp.handTypes, null);
  assert.equal(planOpp.configPatch.opponentStyle, 'fish');
  assert.equal(planOpp.configPatch.stackDepth, 200);
  assert.equal(planOpp.opponentType, 'fish');

  const planBoth = getPracticePlan(tBoth.focus, 6, tBoth);
  assert.deepEqual(planBoth.positions, ['UTG']);
  assert.deepEqual(planBoth.handTypes, ['72o']);
  assert.equal(planBoth.configPatch.opponentStyle, 'fish');
  assert.equal(planBoth.configPatch.stackDepth, 100);

  const createPracticeHand = engineMod.createHand;
  for (let i = 0; i < 12; i++) {
    const s = createPracticeHand({
      tableSize: 6,
      heroSeat: 'random',
      ...tHand,
    });
    assert.equal(s.config.heroSeat, 'UTG');
    assert.equal(s.config.stackDepth, 50);
    assert.equal(s.config.opponentStyle, 'mix');
    const heroP = s.players[s.heroSeat];
    assert.equal(classifyStartingHand(heroP.hole).key, '72o');
    assert.ok(matchesHandType(heroP.hole, ['72o']));
    const allCards = [...s.players.flatMap((p) => p.hole), ...s.board, ...s.deck];
    assert.equal(allCards.length, 52);
    assert.equal(new Set(allCards).size, 52, 'filtered deal keeps 52 unique cards');
  }

  for (let i = 0; i < 8; i++) {
    const s = createPracticeHand({
      tableSize: 6,
      heroSeat: 'random',
      ...tOpp,
    });
    assert.equal(s.config.stackDepth, 200);
    assert.equal(s.config.opponentStyle, 'fish');
    assert.ok(getPositions(6).includes(s.config.heroSeat));
    assert.ok(
      s.players.filter((p) => !p.isHero).every((p) => p.type === 'fish'),
      'opponent mode deals only target opponent type',
    );
    const allCards = [...s.players.flatMap((p) => p.hole), ...s.board, ...s.deck];
    assert.equal(new Set(allCards).size, 52);
  }

  const sBoth = createPracticeHand({
    tableSize: 6,
    heroSeat: 'random',
    ...tBoth,
  });
  assert.equal(sBoth.config.heroSeat, 'UTG');
  assert.equal(sBoth.config.stackDepth, 100);
  assert.equal(sBoth.config.opponentStyle, 'fish');
  assert.equal(classifyStartingHand(sBoth.players[sBoth.heroSeat].hole).key, '72o');
  assert.ok(sBoth.players.filter((p) => !p.isHero).every((p) => p.type === 'fish'));

  for (let i = 0; i < 5; i++) {
    const s = createPracticeHand({ handType: 'AA', tableSize: 6 });
    const heroP = s.players[s.heroSeat];
    assert.equal(classifyStartingHand(heroP.hole).key, 'AA');
    const allCards = [...s.players.flatMap((p) => p.hole), ...s.board, ...s.deck];
    assert.equal(new Set(allCards).size, 52);
  }

  const sDepth = createPracticeHand({ depth: 50, tableSize: 6, heroSeat: 'UTG' });
  assert.equal(sDepth.config.stackDepth, 50);
  assert.equal(sDepth.players[sDepth.heroSeat].stack, 50);

  /* ---------- B4 纯练达标 / 维度保持 ---------- */

  const specState = createPracticeState(
    { ...tBoth, label: tBoth.label, hint: tBoth.hint },
    PRACTICE_TARGET_STREAK,
  );
  assert.equal(specState.focus, '翻前放宽');
  assert.deepEqual(specState.dimensions.positions, ['UTG']);
  assert.deepEqual(specState.dimensions.handTypes, ['72o']);
  assert.equal(specState.dimensions.opponentType, 'fish');
  assert.equal(specState.dimensions.stackDepth, 100);
  assert.ok(specState.label);

  const resetState = updatePracticeProgress(specState, '翻前放宽');
  assert.equal(resetState.streak, 0);
  assert.equal(resetState.misses, 1);
  assert.deepEqual(resetState.dimensions.positions, ['UTG']);

  let doneState = specState;
  for (let i = 0; i < PRACTICE_TARGET_STREAK; i++) {
    doneState = updatePracticeProgress(doneState, '跟注过多');
  }
  assert.equal(doneState.streak, 10);
  assert.equal(doneState.done, true);
  assert.equal(doneState.dimensions.opponentType, 'fish');
  assert.equal(updatePracticeProgress(doneState, '翻前放宽').done, true);

  const oppState = createPracticeState({ ...tOpp, focus: null }, PRACTICE_TARGET_STREAK);
  assert.equal(oppState.focus, null);
  assert.equal(oppState.dimensions.opponentType, 'fish');
  assert.equal(updatePracticeProgress(oppState, null).streak, 1);
  assert.equal(updatePracticeProgress(oppState, '跟注过多').misses, 1);

  /* ---------- A/B 组件接线检查 ---------- */

  const readSrc = (rel) => fsMod.readFileSync(new URL(rel, import.meta.url), 'utf8');

  const practiceEntrySrc = readSrc('../src/components/PracticeEntry.jsx');
  assert.ok(practiceEntrySrc.includes('针对这类牌练'));
  assert.ok(practiceEntrySrc.includes('针对这个对手练'));
  assert.ok(practiceEntrySrc.includes('两个一起练'));
  assert.ok(practiceEntrySrc.includes('PRACTICE_DEPTHS'));
  assert.ok(practiceEntrySrc.includes('buildPracticeTarget'));

  const feedbackModalSrc = readSrc('../src/components/FeedbackModal.jsx');
  assert.ok(feedbackModalSrc.includes('PracticeEntry'));
  assert.ok(feedbackModalSrc.includes('针对训练'));
  assert.ok(feedbackModalSrc.includes('onStartPractice'));

  const coachRouteModalSrc = readSrc('../src/components/CoachRouteModal.jsx');
  assert.ok(coachRouteModalSrc.includes('PracticeEntry'));
  assert.ok(coachRouteModalSrc.includes('针对训练'));
  assert.ok(coachRouteModalSrc.includes('onStartPractice'));

  const mistakeBookSrc = readSrc('../src/components/MistakeBook.jsx');
  assert.ok(mistakeBookSrc.includes('PracticeEntry'));
  assert.ok(mistakeBookSrc.includes('针对这手练'));
  assert.ok(mistakeBookSrc.includes('onStartPractice'));

  const statsPanelSrc = readSrc('../src/components/StatsPanel.jsx');
  assert.ok(statsPanelSrc.includes('onStartPractice={onStartPractice}'));
  assert.ok(statsPanelSrc.includes('MistakeBook'));

  const tableSrc2 = readSrc('../src/components/Table.jsx');
  assert.ok(tableSrc2.includes('big-mistake-badge'));
  assert.ok(tableSrc2.includes('onOpenReview'));
  assert.ok(tableSrc2.includes('bigMistake'));
  assert.ok(tableSrc2.includes('hand-grade'));

  const appSrc2 = readSrc('../src/App.jsx');
  assert.ok(appSrc2.includes('buildBigMistakeBadge'));
  assert.ok(appSrc2.includes('bigMistake'));
  assert.ok(appSrc2.includes('onStartPractice'));
  assert.ok(appSrc2.includes('PracticeBar') && appSrc2.includes('CoachRouteModal'));

  const cssSrc = readSrc('../src/styles.css');
  assert.ok(cssSrc.includes('.big-mistake-badge'));
  assert.ok(cssSrc.includes('.practice-entry'));
  assert.ok(cssSrc.includes('.practice-depth-btn'));
  assert.ok(cssSrc.includes('.mb-practice-btn'));

  console.log('OK instant big-mistake badge + review-to-practice loop checks');
}

/* ---------- 新增：牌桌对策卡 / 手牌参考强度 / 金额换算 / 对在哪 / 折叠日志 / 自选重点 / 快捷判断 ---------- */

{
  const equityMod = await import('../src/game/equity.js');
  const moneyMod = await import('../src/game/money.js');
  const gradeMod = await import('../src/game/grade.js');
  const judgmentMod = await import('../src/game/judgment.js');
  const fsMod = await import('node:fs');

  const lcg = (seed = 987654) => {
    let s = seed >>> 0;
    return () => {
      s = (1664525 * s + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  /* ---------- #2 手牌参考强度（胜率 + 开池门槛） ---------- */

  const {
    buildHandReference,
    buildPreflopHandReference,
  } = equityMod;
  assert.equal(buildPreflopHandReference, buildHandReference, 'preflop hand reference alias exported');

  const refTrash = buildHandReference(
    { hole: ['7s', '2h'], position: 'UTG', tableSize: 6 },
    { iterations: 600, rng: lcg(11) },
  );
  assert.equal(refTrash.available, true);
  assert.equal(refTrash.holeText, '7♠2♥');
  assert.equal(refTrash.position, 'UTG');
  assert.equal(refTrash.threshold, PREFLOP_DIRECTIONS[6].UTG.openThreshold);
  assert.equal(refTrash.threshold, 54);
  assert.equal(refTrash.equityPct, Math.round(refTrash.equity));
  assert.ok(refTrash.equityPct < refTrash.threshold, '72o below UTG open threshold');
  assert.equal(refTrash.above, false);
  assert.equal(refTrash.verdict, '该弃');
  assert.equal(
    refTrash.line,
    `UTG · 7♠2♥ · 翻前胜率约 ${refTrash.equityPct}% · 低于 UTG 开池门槛 → 该弃`,
  );
  assert.equal(refTrash.note, '方向性估算，非 solver 精确值');

  const refAA = buildHandReference(
    { hole: ['As', 'Ah'], position: 'UTG', tableSize: 6 },
    { iterations: 600, rng: lcg(12) },
  );
  assert.equal(refAA.available, true);
  assert.ok(refAA.equityPct > refTrash.equityPct, 'AA stronger than 72o');
  assert.equal(refAA.above, true);
  assert.equal(refAA.verdict, '该打');
  assert.ok(refAA.line.includes('高于 UTG 开池门槛 → 该打'));

  const refEight = buildHandReference(
    { hole: ['As', 'Ah'], position: 'UTG+1', tableSize: 8 },
    { iterations: 400, rng: lcg(13) },
  );
  assert.equal(refEight.tableSize, 8);
  assert.equal(refEight.threshold, PREFLOP_DIRECTIONS[8]['UTG+1'].openThreshold);

  const refGame = createHand({ heroSeat: 'UTG', tableSize: 6 });
  refGame.players[refGame.heroSeat].hole = ['7s', '2h'];
  const refFromGame = buildHandReference(refGame, { iterations: 500, rng: lcg(14) });
  assert.equal(refFromGame.available, true);
  assert.equal(refFromGame.position, 'UTG');
  assert.equal(refFromGame.holeText, '7♠2♥');
  assert.ok(refFromGame.line.includes('UTG · 7♠2♥ · 翻前胜率约'));
  assert.equal(refFromGame.above, false);

  const refShort = buildHandReference({ hole: ['As'], position: 'UTG', tableSize: 6 });
  assert.equal(refShort.available, false);
  assert.equal(refShort.error, '需要 2 张起手牌');
  assert.equal(refShort.line, '');
  const refNoPos = buildHandReference({ hole: ['As', 'Ks'], position: 'MP', tableSize: 6 });
  assert.equal(refNoPos.available, false);
  assert.ok(refNoPos.error.includes('当前桌型暂无该位置的开池参考'));

  /* ---------- #3 bb → 金额换算与 localStorage 键 ---------- */

  assert.equal(moneyMod.BB_AMOUNT_KEY, 'poker-trainer-bb-amount');
  assert.deepEqual(moneyMod.BB_AMOUNT_PRESETS, [10, 100]);
  assert.equal(moneyMod.normalizeBbAmount(''), null);
  assert.equal(moneyMod.normalizeBbAmount(null), null);
  assert.equal(moneyMod.normalizeBbAmount(undefined), null);
  assert.equal(moneyMod.normalizeBbAmount('abc'), null);
  assert.equal(moneyMod.normalizeBbAmount('0'), null);
  assert.equal(moneyMod.normalizeBbAmount('-5'), null);
  assert.equal(moneyMod.normalizeBbAmount('10'), 10);
  assert.equal(moneyMod.normalizeBbAmount(' 20 '), 20);
  assert.equal(moneyMod.normalizeBbAmount('12.5'), 12.5);
  assert.equal(moneyMod.formatMoneyText(-8.2, 100), '≈ -820 元');
  assert.equal(moneyMod.formatMoneyText(8.2, 100), '≈ +820 元');
  assert.equal(moneyMod.formatMoneyText(-8.2, 10), '≈ -82 元');
  assert.equal(moneyMod.formatMoneyText(1.25, 10), '≈ +12.5 元');
  assert.equal(moneyMod.formatMoneyText(0, 100), '≈ 0 元');
  assert.equal(moneyMod.formatMoneyText(-8.2, null), '');
  assert.equal(moneyMod.formatMoneyText(-8.2, 0), '');
  assert.equal(moneyMod.formatMoneyText(-8.2, 'abc'), '');
  assert.equal(moneyMod.formatMoneyNote(-8.2, 100), '（≈ -820 元）');
  assert.equal(moneyMod.formatMoneyNote(-8.2, null), '');
  assert.equal(moneyMod.withMoneyConversion('-8.2bb', -8.2, 100), '-8.2bb（≈ -820 元）');
  assert.equal(moneyMod.withMoneyConversion('-8.2bb', -8.2, null), '-8.2bb');
  assert.equal(moneyMod.withMoneyConversion('+1.5bb', 1.5, 10), '+1.5bb（≈ +15 元）');
  assert.equal(moneyMod.loadBbAmount(), null, 'node 无 localStorage 时安全返回 null');
  assert.equal(moneyMod.saveBbAmount('100'), 100, 'node 无 localStorage 时仍返回规范化值');
  assert.equal(moneyMod.saveBbAmount(''), null);

  /* ---------- #4 徽章「对在哪」 ---------- */

  const {
    buildHandGrade,
    buildBigMistakeBadge,
  } = gradeMod;
  const goodRight = buildHandGrade({
    position: 'UTG',
    heroCards: ['7s', '2h'],
    heroAction: 'fold',
    direction: '更紧',
    ev: { estimate: 0.4 },
  });
  assert.equal(goodRight.level, 'good');
  assert.equal(goodRight.rightLine, 'UTG 弃掉 7♠2♥，符合这个位置只开强牌的方向');

  const earlyFoldKeep = buildHandGrade({
    position: 'UTG',
    heroCards: ['7s', '2h'],
    heroAction: 'fold',
    direction: '维持当前',
    ev: { estimate: 0.4 },
  });
  assert.equal(earlyFoldKeep.level, 'good');
  assert.equal(earlyFoldKeep.rightLine, 'UTG 弃掉 7♠2♥，符合这个位置只开强牌的方向');

  const widerRight = buildHandGrade({
    position: 'BTN',
    heroCards: ['As', 'Kh'],
    heroAction: 'raise',
    direction: '更宽',
    ev: { estimate: 0.5 },
  });
  assert.equal(widerRight.level, 'good');
  assert.ok(widerRight.rightLine.includes('BTN 用 A♠K♥ 加注'));
  assert.ok(widerRight.rightLine.includes('可以更宽'));

  const keepRight = buildHandGrade({
    position: 'CO',
    heroCards: ['Qh', 'Qd'],
    heroAction: 'call',
    direction: '维持当前',
    ev: { estimate: 0.5 },
  });
  assert.equal(keepRight.level, 'good');
  assert.ok(keepRight.rightLine.includes('CO 用 Q♥Q♦ 跟注'));
  assert.ok(keepRight.rightLine.includes('符合这个位置的参考方向'));

  const fallbackRight = buildHandGrade({
    position: 'UTG',
    heroAction: 'fold',
    ev: { estimate: 0.4 },
  });
  assert.equal(fallbackRight.rightLine, 'UTG 弃牌，符合参考思路。');

  const warnRight = buildHandGrade({
    position: 'UTG',
    heroCards: ['7s', '2h'],
    heroAction: 'raise',
    tag: '翻前放宽',
    direction: '更紧',
    ev: { estimate: -1 },
  });
  assert.equal(warnRight.level, 'warn');
  assert.equal(warnRight.rightLine, '');
  const badRight = buildHandGrade({
    position: 'UTG',
    heroCards: ['7s', '2h'],
    heroAction: 'raise',
    tag: '翻前放宽',
    direction: '更紧',
    ev: { estimate: -8.2 },
  });
  assert.equal(badRight.level, 'bad');
  assert.equal(badRight.rightLine, '');

  const badgeMoney = buildBigMistakeBadge({
    estimate: -8.2,
    position: 'UTG',
    heroCards: ['7s', '2h'],
    heroAction: 'raise',
    tag: '翻前放宽',
  });
  assert.equal(badgeMoney.estimate, -8.2);
  assert.equal(badgeMoney.evText, '-8.2bb');

  /* ---------- #7 一句话快捷选项 ---------- */

  const { buildQuickJudgmentOptions } = judgmentMod;
  assert.equal(typeof buildQuickJudgmentOptions, 'function');
  const quickGame = createHand({ heroSeat: 'UTG', tableSize: 6 });
  quickGame.players[quickGame.heroSeat].hole = ['7s', '2h'];
  quickGame.heroHistory = [
    { street: 'preflop', type: 'call', amount: 1, toCall: 1, facingBet: true },
    { street: 'flop', type: 'call', amount: 2, toCall: 2, facingBet: true },
  ];
  const quickOpts = buildQuickJudgmentOptions(quickGame);
  assert.ok(Array.isArray(quickOpts));
  assert.ok(quickOpts.length >= 2 && quickOpts.length <= 3);
  const forbiddenQuickTerms = ['方向', '更紧', '更宽', '维持当前', '建议', '应该'];
  for (const opt of quickOpts) {
    assert.ok(opt.id && opt.label && typeof opt.text === 'string' && opt.text.length > 0);
    assert.ok(opt.text.endsWith('。'), `quick option complete sentence: ${opt.text}`);
    assert.ok(!opt.text.includes('……'), 'quick option has no fill-in blank');
    for (const term of forbiddenQuickTerms) {
      assert.ok(!opt.text.includes(term), `quick option must not leak "${term}": ${opt.text}`);
    }
  }
  assert.ok(quickOpts.some((o) => o.text.includes('UTG')));
  assert.ok(quickOpts.some((o) => o.text.includes('7♠2♥')));
  assert.ok(quickOpts.some((o) => o.text.includes('跟注')));
  assert.equal(new Set(quickOpts.map((o) => o.text)).size, quickOpts.length);

  const foldQuickGame = createHand({ heroSeat: 'UTG', tableSize: 6 });
  foldQuickGame.players[foldQuickGame.heroSeat].hole = ['7s', '2h'];
  foldQuickGame.heroHistory = [{ street: 'preflop', type: 'fold' }];
  const foldQuickOpts = buildQuickJudgmentOptions(foldQuickGame);
  assert.ok(foldQuickOpts.some((o) => o.text.includes('弃牌')));
  assert.deepEqual(buildQuickJudgmentOptions({ players: [], heroSeat: 0 }), []);

  /* ---------- 组件接线 / 文案 / 样式检查 ---------- */

  const readSrc = (rel) => fsMod.readFileSync(new URL(rel, import.meta.url), 'utf8');

  const tableSrc = readSrc('../src/components/Table.jsx');
  assert.ok(tableSrc.includes('getCounterCard'), 'table popover uses counter card data');
  assert.ok(tableSrc.includes('对手对策卡摘要'), 'table opponent popover label');
  assert.ok(tableSrc.includes('table-popover'), 'table popover markup');
  assert.ok(tableSrc.includes('buildHandReference'), 'table hero popover uses hand reference');
  assert.ok(tableSrc.includes('手牌参考强度'), 'table hero popover label');
  assert.ok(tableSrc.includes('非教练路线'), 'hand reference is not coach route');
  assert.ok(!tableSrc.includes('buildCoachRoute'), 'table does not embed coach route');
  assert.ok(tableSrc.includes('rightLine'), 'table shows right-line explanation');
  assert.ok(tableSrc.includes('withMoneyConversion'), 'table badge applies money conversion');

  const seatSrc = readSrc('../src/components/Seat.jsx');
  assert.ok(seatSrc.includes('onSelect') && seatSrc.includes('tappable'), 'seats are tappable');

  const setupSrc = readSrc('../src/components/SetupPanel.jsx');
  assert.ok(setupSrc.includes('大盲金额'), 'setup exposes bb amount setting');
  assert.ok(setupSrc.includes('BB_AMOUNT_PRESETS'));
  assert.ok(setupSrc.includes('onChangeBbAmount'));

  const appSrc = readSrc('../src/App.jsx');
  assert.ok(appSrc.includes('loadBbAmount') && appSrc.includes('saveBbAmount'));
  assert.ok(appSrc.includes('bbAmount={bbAmount}'), 'app passes bbAmount into views');

  const feedbackModalSrc = readSrc('../src/components/FeedbackModal.jsx');
  assert.ok(feedbackModalSrc.includes('withMoneyConversion'));
  assert.ok(feedbackModalSrc.includes('fb-grade-right'), 'feedback modal shows right-line');
  assert.ok(feedbackModalSrc.includes('bbAmount={bbAmount}'));

  const reviewLayersSrc = readSrc('../src/components/ReviewLayers.jsx');
  assert.ok(reviewLayersSrc.includes('bbAmount') && reviewLayersSrc.includes('withMoneyConversion'));

  const roundReportSrc = readSrc('../src/components/RoundReport.jsx');
  assert.ok(roundReportSrc.includes('PRACTICE_FOCUS_TAGS'), 'round report lets user pick all focus tags');
  assert.ok(roundReportSrc.includes('selectedTag'));
  assert.ok(roundReportSrc.includes('本轮重点'), 'round report keeps system recommended tag');
  assert.ok(roundReportSrc.includes('withMoneyConversion'));

  const roundModalSrc = readSrc('../src/components/RoundReportModal.jsx');
  assert.ok(roundModalSrc.includes('bbAmount={bbAmount}'));

  const statsPanelSrc = readSrc('../src/components/StatsPanel.jsx');
  assert.ok(statsPanelSrc.includes('bbAmount={bbAmount}'));
  assert.ok(statsPanelSrc.includes('withMoneyConversion'));

  const mistakeBookSrc = readSrc('../src/components/MistakeBook.jsx');
  assert.ok(mistakeBookSrc.includes('bbAmount={bbAmount}'));
  assert.ok(mistakeBookSrc.includes('withMoneyConversion'));

  const actionLogSrc = readSrc('../src/components/ActionLog.jsx');
  assert.ok(actionLogSrc.includes('log-toggle'), 'action log has collapse toggle');
  assert.ok(actionLogSrc.includes('useState(false)'), 'action log defaults to collapsed');
  assert.ok(actionLogSrc.includes('log-scroll'), 'expanded action log keeps scrolling');

  const judgeModalSrc = readSrc('../src/components/JudgmentModal.jsx');
  assert.ok(judgeModalSrc.includes('buildQuickJudgmentOptions'));
  assert.ok(judgeModalSrc.includes('一句话快捷选项'));
  assert.ok(judgeModalSrc.includes('judge-quick-btn'));

  const cssSrc = readSrc('../src/styles.css');
  for (const selector of [
    '.table-popover-layer',
    '.table-popover',
    '.seat.tappable',
    '.seat.selected',
    '.hand-grade-right',
    '.big-mistake-money',
    '.fb-grade-right',
    '.bb-input',
    '.round-practice-picker',
    '.round-practice-tag',
    '.round-practice-rec',
    '.log-toggle',
    '.log-scroll',
    '.judge-quick-btn',
  ]) {
    assert.ok(cssSrc.includes(selector), `styles contains ${selector}`);
  }

  console.log(
    'OK table counter/hand reference + money conversion + right-line + collapsible log + focus picker + quick judgment checks',
  );
}

/* ---------- 体验修复：设置持久化 / 轮到你提示 / 复盘分层 / 徽章去重 / 手牌记录入口 ---------- */

{
  const fsMod = await import('node:fs');
  const readSrc = (rel) => fsMod.readFileSync(new URL(rel, import.meta.url), 'utf8');

  const {
    CONFIG_KEY,
    DEFAULT_CONFIG,
    normalizeConfig,
    loadConfig,
    saveConfig,
  } = await import('../src/game/config.js');

  assert.equal(CONFIG_KEY, 'poker-trainer-config', 'config storage key');
  assert.deepEqual(DEFAULT_CONFIG, {
    heroSeat: 'random',
    stackDepth: 100,
    opponentStyle: 'mix',
    tableSize: 6,
  });
  assert.deepEqual(normalizeConfig(null), DEFAULT_CONFIG, 'null config falls back to defaults');
  assert.deepEqual(
    normalizeConfig({ tableSize: 8, heroSeat: 'UTG+1', stackDepth: 200, opponentStyle: 'fish' }),
    { heroSeat: 'UTG+1', stackDepth: 200, opponentStyle: 'fish', tableSize: 8 },
    'valid config normalized',
  );
  assert.equal(
    normalizeConfig({ tableSize: 6, heroSeat: 'UTG+1' }).heroSeat,
    'random',
    'seat invalid for table size falls back to random',
  );
  assert.equal(normalizeConfig({ tableSize: 7 }).tableSize, 6, 'invalid table size falls back');
  assert.equal(normalizeConfig({ stackDepth: 75 }).stackDepth, 100, 'invalid stack depth falls back');
  assert.equal(normalizeConfig({ opponentStyle: 'bogus' }).opponentStyle, 'mix', 'invalid opponent style falls back');
  assert.deepEqual(normalizeConfig('oops'), DEFAULT_CONFIG, 'non-object config falls back');

  assert.deepEqual(loadConfig(), DEFAULT_CONFIG, 'node without localStorage returns defaults');

  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const mem = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
    },
    configurable: true,
    writable: true,
  });
  try {
    assert.deepEqual(loadConfig(), DEFAULT_CONFIG, 'missing saved config returns defaults');
    saveConfig({ tableSize: 8, heroSeat: 'CO', stackDepth: 50, opponentStyle: 'fish' });
    assert.deepEqual(
      loadConfig(),
      { heroSeat: 'CO', stackDepth: 50, opponentStyle: 'fish', tableSize: 8 },
      'saved config is restored on next load',
    );
    mem.set(CONFIG_KEY, '{bad json');
    assert.deepEqual(loadConfig(), DEFAULT_CONFIG, 'corrupt JSON falls back to defaults');
    mem.set(
      CONFIG_KEY,
      JSON.stringify({ tableSize: 8, stackDepth: 75, opponentStyle: 'bogus', heroSeat: 'UTG+1' }),
    );
    assert.deepEqual(
      loadConfig(),
      { heroSeat: 'UTG+1', stackDepth: 100, opponentStyle: 'mix', tableSize: 8 },
      'invalid fields fall back individually',
    );
  } finally {
    if (prevDesc) Object.defineProperty(globalThis, 'localStorage', prevDesc);
    else delete globalThis.localStorage;
  }

  const appSrc = readSrc('../src/App.jsx');
  assert.ok(appSrc.includes("from './game/config.js'"), 'app imports config helpers');
  assert.ok(appSrc.includes('useState(loadConfig)'), 'app restores config on load');
  assert.ok(appSrc.includes('saveConfig(config)'), 'app persists config changes');

  const actionBarSrc = readSrc('../src/components/ActionBar.jsx');
  assert.ok(actionBarSrc.includes('turn-banner'), 'turn banner markup');
  assert.ok(actionBarSrc.includes('aria-live="polite"'), 'turn banner is announced politely');
  assert.ok(actionBarSrc.includes('turn-banner-pot'), 'turn banner shows pot');
  assert.ok(actionBarSrc.includes('need-call'), 'turn banner shows call amount');
  assert.ok(actionBarSrc.includes('turn-banner-note'), 'turn banner handles check option');

  const feedbackModalSrc = readSrc('../src/components/FeedbackModal.jsx');
  assert.ok(
    feedbackModalSrc.includes('const [reviewOpen, setReviewOpen] = useState(false)'),
    'six-layer review collapses by default',
  );
  assert.ok(
    feedbackModalSrc.includes('const [practiceOpen, setPracticeOpen] = useState(false)'),
    'practice entry collapses by default',
  );
  assert.ok(feedbackModalSrc.includes('fb-collapse-btn'), 'collapse controls use shared class');
  assert.ok(feedbackModalSrc.includes('aria-expanded={reviewOpen}'), 'review toggle exposes expanded state');
  assert.ok(feedbackModalSrc.includes('{reviewOpen && <ReviewLayers'), 'review layers render only when expanded');
  assert.ok(feedbackModalSrc.includes('{practiceOpen && ('), 'practice entry renders only when expanded');
  assert.ok(feedbackModalSrc.includes('六层复盘'), 'review collapse label');
  assert.ok(feedbackModalSrc.includes('教练路线'), 'coach route remains a button');

  const tableSrc = readSrc('../src/components/Table.jsx');
  assert.ok(
    /grade\s*&&\s*!bigMistake/.test(tableSrc),
    'hand grade badge is hidden when big mistake badge shows',
  );
  assert.ok(tableSrc.includes('big-mistake-badge'), 'big mistake badge still renders');

  const setupSrc = readSrc('../src/components/SetupPanel.jsx');
  assert.ok(setupSrc.includes('我的手牌记录'), 'setup has records entry');
  assert.ok(setupSrc.includes('setup-records-top'), 'setup header has top records button');
  assert.ok(setupSrc.includes('setup-records-btn'), 'setup footer has records button');

  const statsPanelSrc = readSrc('../src/components/StatsPanel.jsx');
  assert.ok(statsPanelSrc.includes('stats-records-entry'), 'stats page has prominent records entry');
  assert.ok(statsPanelSrc.includes('我的手牌记录'), 'stats records entry label');
  assert.ok(statsPanelSrc.includes("setTab('mistakes')"), 'stats records entry links to mistake book');
  assert.ok(statsPanelSrc.includes("setTab('rounds')"), 'stats records entry links to rounds');

  const roundModalSrc = readSrc('../src/components/RoundReportModal.jsx');
  assert.ok(roundModalSrc.includes('我的手牌记录'), 'round report modal links to records');

  assert.ok(appSrc.includes('round-record-btn'), 'table topbar has records entry');
  assert.ok(appSrc.includes('aria-label="我的手牌记录"'), 'table records entry accessible name');
  assert.ok(appSrc.includes('openRecords'), 'app opens records view');

  const cssSrc = readSrc('../src/styles.css');
  for (const selector of [
    '.turn-banner',
    '.turn-banner-pot',
    '.turn-banner-note',
    'turn-banner-pulse',
    '.fb-collapse-btn',
    '.fb-collapse-title',
    '.fb-collapse-caret',
    '.fb-more',
    '.setup-head-row',
    '.setup-records-top',
    '.setup-records-btn',
    '.round-record-btn',
    '.stats-records-entry',
    '.stats-records-link',
  ]) {
    assert.ok(cssSrc.includes(selector), `styles contains ${selector}`);
  }

  console.log(
    'OK UX fixes: config persistence + turn banner + layered feedback + single badge + records entries checks',
  );
}

/* ---------- 新增：老钱风文件 BGM（HTMLAudioElement） ---------- */

{
  const { readFileSync } = await import('node:fs');
  const sfxTrack = await import('../src/audio/sfx.js?bgm-track-check=1');

  assert.ok(sfxTrack.BGM_STYLE_IDS.includes('laoqian'), 'laoqian is selectable');
  assert.equal(sfxTrack.BGM_LABELS.laoqian, '老钱风');
  assert.equal(sfxTrack.normalizeBgmStyle('laoqian'), 'laoqian');
  assert.equal(sfxTrack.BGM_TRACKS.laoqian.label, '老钱风');
  assert.ok(
    sfxTrack.BGM_TRACKS.laoqian.src.endsWith('/audio/laoqianfeng.wav'),
    'laoqian track points to the audio file',
  );
  assert.ok(
    sfxTrack.BGM_TRACKS.laoqian.volume >= 0.3 && sfxTrack.BGM_TRACKS.laoqian.volume <= 0.5,
    'laoqian track volume stays moderate',
  );

  const appSrcTrack = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(appSrcTrack.includes("'laoqian'"), 'music menu includes laoqian');
  assert.ok(appSrcTrack.includes('老钱风'), 'music menu label 老钱风');

  const audios = [];
  class MockAudio {
    constructor(src) {
      this.src = src;
      this.loop = false;
      this.preload = '';
      this.volume = 1;
      this.currentTime = 0;
      this.playCalls = 0;
      this.pauseCalls = 0;
      this.rejectNext = false;
      audios.push(this);
    }
    play() {
      this.playCalls += 1;
      if (this.rejectNext) {
        this.rejectNext = false;
        return Promise.reject(new Error('autoplay blocked'));
      }
      return Promise.resolve();
    }
    pause() {
      this.pauseCalls += 1;
    }
  }

  const prevWindowTrack = globalThis.window;
  const prevAudioTrack = globalThis.Audio;
  try {
    globalThis.window = { Audio: MockAudio };
    delete globalThis.Audio;

    sfxTrack.setMuted(false);
    sfxTrack.setBgmStyle('laoqian');
    assert.equal(audios.length, 1, 'creates a single Audio element');
    const audio = audios[0];
    assert.ok(audio.src.includes('audio/laoqianfeng.wav'), 'audio element uses laoqianfeng file');
    assert.equal(audio.loop, true, 'laoqian audio loops');
    assert.equal(audio.preload, 'auto', 'laoqian audio preloads automatically');
    assert.ok(audio.volume >= 0.3 && audio.volume <= 0.5, 'laoqian audio volume moderate');
    await Promise.resolve();
    assert.equal(sfxTrack.getBgmStyle(), 'laoqian');
    assert.equal(sfxTrack.isBgmPlaying(), true, 'laoqian starts playing');
    assert.equal(audio.playCalls, 1, 'audio.play called');

    sfxTrack.setBgmStyle('groove');
    assert.equal(sfxTrack.getBgmStyle(), 'groove');
    assert.equal(sfxTrack.isBgmPlaying(), false, 'switching to synth stops laoqian');
    assert.ok(audio.pauseCalls >= 1, 'switching away pauses laoqian audio');

    sfxTrack.setBgmStyle('laoqian');
    await Promise.resolve();
    assert.equal(sfxTrack.isBgmPlaying(), true, 'switching back plays laoqian');
    assert.equal(audio.playCalls, 2, 'switching back calls play again');

    sfxTrack.setMuted(true);
    assert.equal(sfxTrack.isBgmPlaying(), false, 'mute stops laoqian');
    assert.ok(audio.pauseCalls >= 2, 'mute pauses laoqian audio');
    assert.equal(sfxTrack.getBgmStyle(), 'laoqian', 'mute keeps requested style');

    sfxTrack.setMuted(false);
    await Promise.resolve();
    assert.equal(sfxTrack.isBgmPlaying(), true, 'unmute restarts laoqian');
    assert.equal(audio.playCalls, 3, 'unmute calls play again');

    sfxTrack.stopBgm();
    assert.equal(sfxTrack.isBgmPlaying(), false, 'stopBgm stops laoqian');
    assert.equal(sfxTrack.getBgmStyle(), 'off');

    audio.rejectNext = true;
    sfxTrack.startBgm('laoqian');
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(sfxTrack.isBgmPlaying(), false, 'rejected autoplay is caught');
    assert.equal(sfxTrack.getBgmStyle(), 'laoqian', 'requested style kept after rejection');
    sfxTrack.unlockAudio();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(sfxTrack.isBgmPlaying(), true, 'unlockAudio retries laoqian playback');
    assert.equal(sfxTrack.getBgmStyle(), 'laoqian');
  } finally {
    sfxTrack.stopBgm();
    sfxTrack.setMuted(false);
    if (prevWindowTrack === undefined) delete globalThis.window;
    else globalThis.window = prevWindowTrack;
    if (prevAudioTrack === undefined) delete globalThis.Audio;
    else globalThis.Audio = prevAudioTrack;
  }

  console.log('OK laoqian file BGM checks');
}

/* ---------- 新增：真实筹码 / 对手筹码心态 / 训练模式 ---------- */

{
  const chips = await import('../src/game/chips.js');
  const configMod = await import('../src/game/config.js');
  const engineMod = await import('../src/game/engine.js');
  const fsNew = await import('node:fs');
  const readSrcNew = (rel) =>
    fsNew.readFileSync(new URL(rel, import.meta.url), 'utf8');

  assert.equal(chips.DEFAULT_STARTING_STACK, 200, 'default starting stack is 200bb');
  assert.deepEqual(
    [...chips.STARTING_STACK_OPTIONS],
    [100, 200, 300, 500],
    'starting stack options are 100/200/300/500bb',
  );
  assert.equal(configMod.DEFAULT_STARTING_STACK, 200, 'config re-exports default stack');
  assert.ok(
    configMod.STARTING_STACK_OPTIONS.includes(300),
    'config re-exports starting stack options',
  );
  assert.equal(configMod.resolveStartingStack({}), 200);
  assert.equal(configMod.resolveStartingStack({ startingStack: 300 }), 300);
  assert.equal(configMod.resolveStartingStack({ startingStack: 0 }), 200);
  assert.equal(configMod.normalizeStartingStack('250'), 250);
  assert.equal(configMod.normalizeConfig({}).startingStack, undefined, 'legacy config keeps 4 keys');
  assert.equal(configMod.normalizeConfig({}).trainingMode, undefined, 'legacy config has no mode key');
  const extraCfg = configMod.normalizeConfig({
    startingStack: 300,
    trainingMode: 'opponent',
    trainingOpponent: 'fish',
  });
  assert.equal(extraCfg.startingStack, 300);
  assert.equal(extraCfg.trainingMode, 'opponent');
  assert.equal(extraCfg.trainingOpponent, 'fish');
  assert.deepEqual(
    [...configMod.TRAINING_MODE_IDS],
    ['real', 'preflop', 'postflop', 'opponent'],
    'four training modes exist',
  );
  assert.equal(configMod.resolveTrainingMode({}), 'real');
  assert.equal(configMod.resolveTrainingMode({ trainingMode: 'preflop' }), 'preflop');
  assert.equal(configMod.resolveTrainingMode({ trainingMode: 'nope' }), 'real');
  assert.equal(configMod.resolveTrainingOpponent({}), 'calling-station');
  assert.equal(configMod.resolveTrainingOpponent({ trainingOpponent: 'fish' }), 'fish');
  assert.equal(configMod.normalizeTrainingOpponent('nope'), 'calling-station');

  /* --- 起始筹码 / 每手筹码保留 --- */

  const h200 = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 200,
    opponentStyle: 'mix',
    tableSize: 6,
  });
  assert.equal(h200.players[h200.heroSeat].stack, 200, 'hero starts with 200bb');
  assert.equal(h200.players.find((p) => p.position === 'SB').stack, 199.5);
  assert.equal(h200.players.find((p) => p.position === 'BB').stack, 199);
  const total200 = h200.players.reduce((a, p) => a + p.stack, 0) + engineMod.totalPot(h200);
  assert.ok(Math.abs(total200 - 1200) < 1e-9, '6 players x 200bb conserved at hand start');

  const prevHand = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 200,
    opponentStyle: 'mix',
    tableSize: 6,
  });
  prevHand.players[0].stack = 155.5;
  prevHand.players[1].stack = 320;
  prevHand.players[2].stack = 0;
  const prevBtnType = prevHand.players[3].type;
  const carrySeats = chips.buildCarrySeatsFromPlayers(prevHand.players);
  assert.equal(carrySeats.length, 6);
  assert.equal(carrySeats[0].isHero, true);
  assert.equal(carrySeats[1].stack, 320);
  assert.equal(carrySeats[2].out, true, 'zero-stack opponent marked out in carry');
  const carriedHand = engineMod.createHand({
    heroSeat: 'BTN',
    stackDepth: 200,
    opponentStyle: 'mix',
    tableSize: 6,
    trainingMode: 'real',
    carrySeats,
  });
  assert.equal(carriedHand.heroSeat, 3, 'hero sits at new seat');
  assert.equal(carriedHand.players[3].isHero, true);
  assert.equal(carriedHand.players[3].stack, 155.5, 'hero stack carries to next hand');
  assert.equal(carriedHand.players[0].isHero, false);
  assert.equal(carriedHand.players[0].type, prevBtnType, 'opponent identity/type moves with seat swap');
  assert.equal(carriedHand.players[0].stack, 200, 'opponent stack carries through hero seat swap');
  assert.equal(carriedHand.players[1].stack, 320, 'other opponent stack carries over');
  assert.equal(carriedHand.players[2].out, true, 'busted opponent stays out');
  assert.equal(carriedHand.players[2].folded, true);
  assert.equal(carriedHand.players[2].hole.length, 0, 'out opponent gets no cards');
  assert.equal(carriedHand.players[4].stack, 199, 'carried stack posts new SB');
  assert.equal(carriedHand.players[5].stack, 198, 'carried stack posts new BB');
  assert.equal(carriedHand.actor, 0, 'action skips out seat');
  const carriedCards = [
    ...carriedHand.players.flatMap((p) => p.hole),
    ...carriedHand.board,
    ...carriedHand.deck,
  ];
  assert.equal(carriedCards.length, 52, 'out seat does not consume cards');
  assert.equal(new Set(carriedCards).size, 52, 'all 52 cards unique in carried hand');

  const arrHand = engineMod.createHand({
    heroSeat: 'CO',
    stackDepth: 200,
    tableSize: 6,
    stacks: [100, 0, 50, 200, 150, 80],
    types: ['pro', 'fish', null, 'loose-passive', 'calling-station', 'tight-weak'],
  });
  assert.equal(arrHand.heroSeat, 2);
  assert.equal(arrHand.players[2].isHero, true);
  assert.equal(arrHand.players[2].stack, 50, 'explicit stacks array carries hero stack');
  assert.equal(arrHand.players[0].stack, 100);
  assert.equal(arrHand.players[0].type, 'pro');
  assert.equal(arrHand.players[1].out, true, 'zero stack in array marked out');
  assert.equal(arrHand.players[1].folded, true);
  assert.equal(arrHand.players[1].hole.length, 0);
  assert.equal(arrHand.players[3].type, 'loose-passive');
  assert.equal(arrHand.players[4].stack, 149.5);
  assert.equal(arrHand.players[5].stack, 79);

  /* --- 筹码 session / 结算 --- */

  const sess0 = chips.createChipSession({ startingStack: 200, tableSize: 6 });
  assert.equal(sess0.startingStack, 200);
  assert.equal(sess0.totalBuyIn, 200);
  assert.equal(sess0.topUps, 0);
  assert.equal(sess0.handsPlayed, 0);
  assert.equal(sess0.ended, false);
  assert.equal(chips.getSessionNet(sess0), 0);
  const pWin = [
    { isHero: true, seat: 0, stack: 250 },
    { seat: 1, type: 'fish', stack: 200 },
    { seat: 2, type: 'pro', stack: 0 },
    { seat: 3, type: 'fish', stack: 200 },
    { seat: 4, type: 'pro', stack: 200 },
    { seat: 5, type: 'fish', stack: 200 },
  ];
  const s1 = chips.syncSessionFromPlayers(sess0, pWin);
  assert.equal(s1.handsPlayed, 1, 'hand count increments');
  assert.equal(s1.heroStack, 250);
  assert.equal(s1.opponentsLeft, 4, 'busted opponent removed from opponentsLeft');
  assert.equal(s1.ended, false);
  assert.equal(chips.getSessionNet(s1), 50);
  assert.equal(chips.formatSignedBb(50), '+50');
  assert.equal(chips.formatSignedBb(-12.5), '-12.5');
  assert.equal(chips.formatSignedBb(0), '0');
  const sBust = chips.syncSessionFromPlayers(
    s1,
    pWin.map((p, i) => (i === 0 ? { ...p, stack: 0 } : p)),
  );
  assert.equal(sBust.ended, true, 'hero bust ends session');
  assert.equal(sBust.endReason, 'hero-bust');
  const sLast = chips.syncSessionFromPlayers(
    s1,
    pWin.map((p, i) => (i === 0 ? p : { ...p, stack: 0 })),
  );
  assert.equal(sLast.ended, true, 'all opponents bust ends session');
  assert.equal(sLast.endReason, 'last-player');
  assert.equal(sLast.opponentsLeft, 0);
  assert.equal(sLast.heroStack, 250);

  /* --- 补码 --- */

  assert.deepEqual(chips.topUpStack(150, 200), { stack: 200, amount: 50, toppedUp: true });
  assert.deepEqual(chips.topUpStack(200, 200), { stack: 200, amount: 0, toppedUp: false });
  assert.deepEqual(chips.topUpStack(0, 200), { stack: 0, amount: 0, toppedUp: false });
  const top1 = chips.topUpSession(s1, 150);
  assert.equal(top1.toppedUp, true);
  assert.equal(top1.amount, 50);
  assert.equal(top1.session.heroStack, 200);
  assert.equal(top1.session.totalBuyIn, 250);
  assert.equal(top1.session.topUps, 1);
  assert.equal(chips.getSessionNet(top1.session, 200), -50, 'top-up keeps net loss unchanged');
  assert.equal(chips.canTopUp(top1.session, 200), false);
  assert.equal(chips.canTopUp(top1.session, 120), true);
  assert.equal(chips.canTopUp(sBust, 120), false, 'ended session cannot top up');
  const top2 = chips.topUpSession(top1.session, 120);
  assert.equal(top2.toppedUp, true);
  assert.equal(top2.amount, 80);
  assert.equal(top2.session.totalBuyIn, 330);
  assert.equal(top2.session.topUps, 2, 'top-ups are unlimited');
  const gTop = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 200,
    opponentStyle: 'mix',
    tableSize: 6,
  });
  gTop.players[0].stack = 120;
  const sessTop = chips.createChipSession({ startingStack: 200, tableSize: 6 });
  const tg = chips.topUpGameAndSession(gTop, sessTop);
  assert.equal(tg.toppedUp, true);
  assert.equal(tg.amount, 80);
  assert.notEqual(tg.game, gTop, 'top-up game is cloned');
  assert.equal(tg.game.players[0].stack, 200);
  assert.equal(gTop.players[0].stack, 120, 'original game is not mutated');
  assert.equal(tg.session.heroStack, 200);
  assert.equal(tg.session.totalBuyIn, 280);
  assert.equal(tg.session.topUps, 1);
  assert.ok(
    tg.game.log.some((l) => String(l.text || '').includes('补码 80bb')),
    'top-up logged',
  );

  /* --- 对手筹码心态 --- */

  assert.equal(chips.SHORT_STACK_THRESHOLD, 50);
  assert.equal(chips.BIG_STACK_THRESHOLD, 150);
  assert.equal(chips.getStackMentality(49.99).id, 'short');
  assert.equal(chips.getStackMentality(50).id, 'normal');
  assert.equal(chips.getStackMentality(150).id, 'normal');
  assert.equal(chips.getStackMentality(150.01).id, 'deep');
  const shortM = chips.getStackMentality(30);
  const deepM = chips.getStackMentality(300);
  assert.ok(shortM.enter < 1 && shortM.bluff < 1 && shortM.aggro < 1 && shortM.continue < 1);
  assert.ok(deepM.enter > 1 && deepM.bluff > 1 && deepM.aggro > 1 && deepM.continue > 1);

  const withRoll = (r, fn) => {
    const orig = Math.random;
    Math.random = () => r;
    try {
      return fn();
    } finally {
      Math.random = orig;
    }
  };
  const openSpot = (stack) => {
    const s = engineMod.createHand({
      heroSeat: 'BB',
      stackDepth: 100,
      opponentStyle: 'calling-station',
    });
    const p = s.players.find((x) => x.position === 'UTG');
    p.hole = ['Qs', 'Jh'];
    p.stack = stack;
    s.actor = p.seat;
    return s;
  };
  const preflopStats = (stack) => {
    const s = openSpot(stack);
    const p = s.players[s.actor];
    let folds = 0;
    let raises = 0;
    for (let i = 0; i < 500; i++) {
      const act = withRoll(i / 500, () => engineMod.decideOpponent(s, p));
      if (act.type === 'fold') folds += 1;
      else if (act.type === 'raise' || act.type === 'bet') raises += 1;
    }
    return { folds, raises };
  };
  const normalStats = preflopStats(100);
  const shortStats = preflopStats(30);
  const deepStats = preflopStats(300);
  assert.ok(shortStats.folds > normalStats.folds, 'short stack folds more often');
  assert.ok(deepStats.folds < normalStats.folds, 'deep stack folds less often');
  assert.ok(shortStats.raises <= normalStats.raises, 'short stack raises no more often');
  assert.ok(deepStats.raises > shortStats.raises, 'deep stack raises more often than short');

  const bluffSpot = (stack) => {
    const s = engineMod.createHand({
      heroSeat: 'BB',
      stackDepth: 100,
      opponentStyle: 'calling-station',
    });
    const p = s.players.find((x) => x.position === 'BTN');
    p.hole = ['3s', '4h'];
    p.stack = stack;
    s.actor = p.seat;
    s.street = 'flop';
    s.board = ['2c', '7d', 'Kh'];
    s.currentBet = 0;
    s.minRaiseTo = 1;
    for (const q of s.players) {
      q.bet = 0;
      q.hasActed = false;
    }
    return s;
  };
  const bluffStats = (stack) => {
    const s = bluffSpot(stack);
    const p = s.players[s.actor];
    let bets = 0;
    for (let i = 0; i < 500; i++) {
      const act = withRoll(i / 500, () => engineMod.decideOpponent(s, p));
      if (act.type === 'bet') bets += 1;
    }
    return { bets };
  };
  const shortBluff = bluffStats(30);
  const normalBluff = bluffStats(100);
  const deepBluff = bluffStats(300);
  assert.ok(shortBluff.bets < normalBluff.bets, 'short stack bluffs less often');
  assert.ok(normalBluff.bets <= deepBluff.bets, 'deep stack bluffs at least as often');
  assert.ok(deepBluff.bets > shortBluff.bets, 'deep stack bluffs more often than short');

  /* --- 训练模式 --- */

  const realDefault = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 200,
    opponentStyle: 'mix',
    tableSize: 6,
  });
  assert.equal(realDefault.config.trainingMode, undefined, 'legacy hand config unchanged');
  const realMode = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 200,
    opponentStyle: 'mix',
    tableSize: 6,
    trainingMode: 'real',
  });
  assert.equal(realMode.config.trainingMode, 'real');

  for (let i = 0; i < 20; i++) {
    const pre = engineMod.createHand({
      heroSeat: 'BB',
      stackDepth: 200,
      opponentStyle: 'mix',
      tableSize: 6,
      trainingMode: 'preflop',
    });
    assert.notEqual(
      pre.players[pre.heroSeat].position,
      'BB',
      'preflop mode always gives hero a preflop decision seat',
    );
    assert.equal(pre.players[pre.heroSeat].hole.length, 2, 'preflop mode deals all hands');
    assert.equal(pre.street, 'preflop');
    assert.equal(pre.phase, 'betting');
  }
  {
    let pre = engineMod.createHand({
      heroSeat: 'BB',
      stackDepth: 200,
      opponentStyle: 'mix',
      tableSize: 6,
      trainingMode: 'preflop',
    });
    let guard = 0;
    while (pre.phase === 'betting' && pre.actor !== pre.heroSeat && guard < 30) {
      pre = withRoll(0.999, () => engineMod.stepAuto(pre));
      guard += 1;
    }
    assert.equal(pre.actor, pre.heroSeat, 'preflop mode reaches hero preflop turn');
    const preLegal = engineMod.legalActions(pre);
    assert.ok(preLegal && (preLegal.canCall || preLegal.canCheck));
    pre = engineMod.heroAct(pre, preLegal.canCall ? { type: 'call' } : { type: 'check' });
    guard = 0;
    while (pre.phase === 'betting' && pre.street === 'preflop' && guard < 40) {
      pre = withRoll(0.999, () => engineMod.stepAuto(pre));
      guard += 1;
    }
    assert.equal(pre.street, 'flop', 'preflop mode can continue to the flop');
    assert.equal(pre.board.length, 3, 'flop has 3 cards');
  }

  for (let i = 0; i < 20; i++) {
    const post = engineMod.createHand({
      heroSeat: 'random',
      stackDepth: 200,
      opponentStyle: 'mix',
      tableSize: 6,
      trainingMode: 'postflop',
    });
    assert.equal(post.street, 'flop', 'postflop mode starts on flop');
    assert.equal(post.board.length, 3, 'postflop mode deals 3 board cards');
    assert.equal(post.phase, 'betting');
    assert.equal(engineMod.totalPot(post), 6, 'everyone matched BB before flop');
    assert.ok(post.players.every((p) => Math.abs(p.stack - 199) < 1e-9));
    const postCards = [
      ...post.players.flatMap((p) => p.hole),
      ...post.board,
      ...post.deck,
    ];
    assert.equal(postCards.length, 52);
    assert.equal(new Set(postCards).size, 52, 'postflop cards remain unique');
  }

  for (const type of ['calling-station', 'fish', 'loose-passive', 'tight-weak', 'pro']) {
    const oppMode = engineMod.createHand({
      heroSeat: 'UTG',
      stackDepth: 200,
      opponentStyle: 'mix',
      tableSize: 6,
      trainingMode: 'opponent',
      trainingOpponent: type,
    });
    const opps = oppMode.players.filter((p) => !p.isHero);
    assert.equal(opps.length, 5);
    assert.ok(
      opps.every((p) => p.type === type),
      `opponent mode fixes every opponent to ${type}`,
    );
    assert.equal(oppMode.config.opponentStyle, type);
    assert.equal(oppMode.config.trainingMode, 'opponent');
    assert.equal(oppMode.config.trainingOpponent, type);
  }

  /* --- UI 接线与样式 --- */

  const appSrcNew = readSrcNew('../src/App.jsx');
  for (const part of [
    '筹码 {fmtBb(liveHeroStack)} bb',
    '本轮盈亏 {formatSignedBb(sessionNet)} bb',
    '补码 +{fmtBb(topUpAmount)} bb',
    'createChipSession',
    'buildCarrySeatsFromPlayers',
    'SessionSettlementModal',
    'topUpGameAndSession',
  ]) {
    assert.ok(appSrcNew.includes(part), `app wires real chips: ${part}`);
  }
  const setupSrcNew = readSrcNew('../src/components/SetupPanel.jsx');
  for (const part of [
    '起始筹码',
    '训练模式',
    'STARTING_STACK_OPTIONS',
    'TRAINING_MODES',
    '专项对手',
    '本轮重点只作评估提示，不改发牌。',
  ]) {
    assert.ok(setupSrcNew.includes(part), `setup exposes new option: ${part}`);
  }
  const settlementSrc = readSrcNew('../src/components/SessionSettlementModal.jsx');
  for (const part of [
    '错误标签分布',
    '本轮重点',
    '本轮手数',
    '本轮盈亏',
    '重新开始一轮',
    '本轮重点只作评估提示，不改发牌。',
  ]) {
    assert.ok(settlementSrc.includes(part), `settlement modal contains: ${part}`);
  }
  const roundReportSrc = readSrcNew('../src/components/RoundReport.jsx');
  assert.ok(
    roundReportSrc.includes('本轮重点只作评估提示，不改发牌。'),
    'round focus is assessment-only',
  );
  const tableSrcNew = readSrcNew('../src/components/Table.jsx');
  assert.ok(tableSrcNew.includes('getStackMentality'), 'table shows opponent chip mentality');
  assert.ok(tableSrcNew.includes('筹码心态'), 'table popover labels chip mentality');
  const seatSrcNew = readSrcNew('../src/components/Seat.jsx');
  assert.ok(seatSrcNew.includes('已下桌'), 'seat renders busted opponent state');
  const cssSrcNew = readSrcNew('../src/styles.css');
  for (const selector of [
    '.chip-stack',
    '.chip-net',
    '.topup-btn',
    '.training-opp-box',
    '.seat.out',
    '.table-popover-mentality',
    '.round-focus-note',
    '.settlement-card',
    '.settlement-tag-row',
  ]) {
    assert.ok(cssSrcNew.includes(selector), `styles contains ${selector}`);
  }

  console.log(
    'OK real chips / opponent stack mentality / training modes checks',
  );
}

/* ---------- 新增：AI 对手 / AI 教练配置 + 单挑（Heads-up）规则 ---------- */

{
  const configMod = await import('../src/game/config.js');
  const refMod = await import('../src/game/reference.js');
  const engineMod = await import('../src/game/engine.js');
  const chipsMod = await import('../src/game/chips.js');
  const feedbackMod = await import('../src/game/feedback.js');

  assert.equal(configMod.DEFAULT_AI_ROLE, 'pro');
  assert.equal(configMod.DEFAULT_AI_SEAT, 'BTN');
  assert.equal(configMod.normalizeAiRole('fish'), 'fish');
  assert.equal(configMod.normalizeAiRole('bogus'), 'pro');

  const legacyCfg = configMod.normalizeConfig({
    tableSize: 8,
    heroSeat: 'CO',
    stackDepth: 200,
    opponentStyle: 'fish',
  });
  assert.deepEqual(Object.keys(legacyCfg).sort(), [
    'heroSeat',
    'opponentStyle',
    'stackDepth',
    'tableSize',
  ]);
  assert.equal(legacyCfg.aiOpponentEnabled, undefined);

  const offAi = configMod.resolveAiSettings({ tableSize: 8, aiHeadsUp: true });
  assert.equal(offAi.enabled, false);
  assert.equal(offAi.headsUp, false);
  assert.equal(offAi.tableSize, 8);
  assert.equal(offAi.coachEnabled, false, 'coach defaults off when AI opponent is off');

  const multiCfg = configMod.normalizeConfig({
    tableSize: 6,
    heroSeat: 'UTG',
    aiOpponentEnabled: true,
    aiRole: 'fish',
    aiSeat: 'BTN',
    aiHeadsUp: false,
  });
  assert.equal(multiCfg.aiOpponentEnabled, true);
  assert.equal(multiCfg.aiRole, 'fish');
  assert.equal(multiCfg.aiSeat, 'BTN');
  assert.equal(multiCfg.aiHeadsUp, false);
  assert.equal(multiCfg.coachEnabled, true, 'coach defaults on when AI opponent is enabled');
  const multiAi = configMod.resolveAiSettings(multiCfg);
  assert.deepEqual(
    {
      enabled: multiAi.enabled,
      role: multiAi.role,
      seat: multiAi.seat,
      headsUp: multiAi.headsUp,
      tableSize: multiAi.tableSize,
      coachEnabled: multiAi.coachEnabled,
    },
    {
      enabled: true,
      role: 'fish',
      seat: 'BTN',
      headsUp: false,
      tableSize: 6,
      coachEnabled: true,
    },
  );

  const conflictCfg = configMod.normalizeConfig({
    tableSize: 6,
    heroSeat: 'BTN',
    aiOpponentEnabled: true,
    aiSeat: 'BTN',
  });
  assert.notEqual(conflictCfg.aiSeat, 'BTN', 'AI seat avoids hero seat');
  assert.ok(refMod.getPositions(6).includes(conflictCfg.aiSeat));

  const huCfg = configMod.normalizeConfig({
    tableSize: 8,
    heroSeat: 'BTN/SB',
    aiOpponentEnabled: true,
    aiRole: 'pro',
    aiSeat: 'BB',
    aiHeadsUp: true,
  });
  assert.equal(huCfg.tableSize, 8, 'stored base table size stays 6/8');
  assert.equal(huCfg.heroSeat, 'BTN/SB');
  assert.equal(huCfg.aiHeadsUp, true);
  assert.equal(huCfg.aiSeat, 'BB');
  const huAi = configMod.resolveAiSettings(huCfg);
  assert.equal(huAi.enabled, true);
  assert.equal(huAi.headsUp, true);
  assert.equal(huAi.baseTableSize, 8);
  assert.equal(huAi.tableSize, 2);
  assert.equal(huAi.seat, 'BB');
  assert.equal(huAi.coachEnabled, true);

  const huAuto = configMod.resolveAiSettings({
    tableSize: 6,
    heroSeat: 'BB',
    aiOpponentEnabled: true,
    aiHeadsUp: true,
    aiSeat: 'UTG',
  });
  assert.equal(huAuto.tableSize, 2);
  assert.equal(huAuto.seat, 'BTN/SB', 'heads-up AI takes the complementary seat');
  assert.equal(
    configMod.resolveAiSettings({ aiOpponentEnabled: true, coachEnabled: false }).coachEnabled,
    false,
  );

  assert.deepEqual(refMod.getPositions(2), ['BTN/SB', 'BB']);
  assert.equal(refMod.normalizeTableSize(2), 2);
  const huAdj = refMod.getTableSizeAdjust(2);
  assert.equal(huAdj.tableSize, 2);
  assert.equal(huAdj.label, '单挑');
  assert.equal(huAdj.vpip, 1);
  assert.equal(huAdj.threeBet, 1);
  assert.equal(huAdj.fold, 1);
  assert.equal(huAdj.notes.length, 0);
  assert.equal(refMod.getPositionDirection('BTN/SB', 2), 'widest');
  assert.equal(refMod.getPositionDirection('BB', 2), 'defend');
  assert.equal(refMod.getPositionVpipFactor('BTN/SB', 2), 1.15);
  assert.equal(refMod.getPositionVpipFactor('BB', 2), 1);
  assert.equal(refMod.getPreflopDirection('BTN/SB', 2).openFreq, 80);
  assert.equal(refMod.getPreflopDirection('BB', 2).direction, 'defend');
  assert.equal(refMod.getPreflopDirection('UTG', 2), null);
  assert.equal(refMod.isEarlyPosition('BTN/SB', 2), false);
  const huOpp = refMod.getOpponentParams('pro', 2);
  assert.equal(huOpp.vpip, refMod.OPPONENT_DEFAULTS.pro.vpip);
  assert.equal(huOpp.raise, refMod.OPPONENT_DEFAULTS.pro.raise);
  assert.equal(huOpp.fold, refMod.OPPONENT_DEFAULTS.pro.fold);
  assert.equal(
    refMod.FEEDBACK_TEMPLATES.tableSize(2),
    '单挑（Heads-up）：无额外修正系数',
  );

  const hu = engineMod.createHand({
    heroSeat: 'BTN/SB',
    stackDepth: 100,
    tableSize: 6,
    opponentStyle: 'mix',
    aiEnabled: true,
    aiRole: 'fish',
    aiSeat: 'BB',
    aiHeadsUp: true,
  });
  assert.equal(hu.players.length, 2);
  assert.equal(hu.config.tableSize, 2);
  assert.equal(hu.config.heroSeat, 'BTN/SB');
  assert.equal(hu.config.aiEnabled, true);
  assert.equal(hu.config.aiRole, 'fish');
  assert.equal(hu.config.aiSeat, 'BB');
  assert.equal(hu.config.aiHeadsUp, true);
  assert.equal(hu.heroSeat, 0);
  assert.equal(hu.players[0].position, 'BTN/SB');
  assert.equal(hu.players[1].position, 'BB');
  assert.equal(hu.players[1].isAI, true);
  assert.equal(hu.players[1].type, 'fish');
  assert.equal(hu.players[1].aiRole, 'fish');
  assert.ok(!hu.players[0].isAI, 'hero is not marked as AI');
  assert.equal(hu.players[0].stack, 99.5, 'heads-up SB posts 0.5bb');
  assert.equal(hu.players[1].stack, 99, 'heads-up BB posts 1bb');
  assert.equal(hu.actor, 0, 'BTN/SB acts first preflop heads-up');
  assert.ok(hu.log.some((l) => String(l.text || '').includes('单挑')));

  const huHeroBB = engineMod.createHand({
    heroSeat: 'BB',
    stackDepth: 100,
    aiEnabled: true,
    aiRole: 'calling-station',
    aiHeadsUp: true,
  });
  assert.equal(huHeroBB.players.length, 2);
  assert.equal(huHeroBB.heroSeat, 1);
  assert.equal(huHeroBB.players[0].isAI, true);
  assert.equal(huHeroBB.players[0].position, 'BTN/SB');
  assert.equal(huHeroBB.players[0].type, 'calling-station');
  assert.equal(huHeroBB.players[1].position, 'BB');
  assert.equal(huHeroBB.config.aiSeat, 'BTN/SB');
  assert.equal(huHeroBB.actor, 0, 'AI on BTN/SB acts first preflop');

  const multi = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 100,
    tableSize: 6,
    opponentStyle: 'calling-station',
    aiEnabled: true,
    aiRole: 'tight-weak',
    aiSeat: 'CO',
  });
  const multiAis = multi.players.filter((p) => p.isAI);
  assert.equal(multiAis.length, 1);
  assert.equal(multiAis[0].position, 'CO');
  assert.equal(multiAis[0].type, 'tight-weak');
  assert.equal(multiAis[0].aiRole, 'tight-weak');
  assert.equal(multi.players.length, 6);
  assert.ok(multi.players[0].isHero);
  assert.ok(
    multi.players
      .filter((p) => !p.isHero && !p.isAI)
      .every((p) => p.type === 'calling-station'),
    'non-AI seats remain rule opponents',
  );
  assert.equal(multi.config.tableSize, 6);
  assert.equal(multi.config.aiHeadsUp, false);
  assert.equal(multi.config.aiSeat, 'CO');

  const conflictHand = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 100,
    tableSize: 6,
    aiEnabled: true,
    aiRole: 'pro',
    aiSeat: 'UTG',
  });
  assert.equal(conflictHand.players.filter((p) => p.isAI).length, 1);
  assert.equal(conflictHand.players[conflictHand.heroSeat].isAI, undefined);
  assert.equal(conflictHand.config.aiSeat, 'HJ', 'conflicting AI seat falls back to another seat');

  const legacyHand = createHand({ heroSeat: 'UTG', stackDepth: 100, tableSize: 6 });
  assert.ok(legacyHand.players.every((p) => !('isAI' in p)), 'legacy players have no AI fields');
  assert.ok(!('aiEnabled' in legacyHand.config), 'legacy config has no AI fields');

  const aiTurn = engineMod.createHand({
    heroSeat: 'BB',
    stackDepth: 100,
    tableSize: 6,
    opponentStyle: 'calling-station',
    aiEnabled: true,
    aiRole: 'pro',
    aiSeat: 'UTG',
  });
  assert.equal(aiTurn.actor, 0);
  assert.equal(aiTurn.players[0].isAI, true);
  assert.equal(aiTurn.players[0].position, 'UTG');
  const aiLegal = legalActions(aiTurn);
  assert.equal(aiLegal.toCall, 1);
  assert.equal(aiLegal.canCheck, false);
  assert.equal(aiLegal.canCall, true);
  assert.equal(aiLegal.isRaise, true);
  assert.equal(aiLegal.minRaiseTo, 2);
  assert.equal(aiLegal.maxRaiseTo, 100);
  assert.equal(engineMod.validateAction(aiTurn, { type: 'check' }), null);
  assert.deepEqual(engineMod.validateAction(aiTurn, { type: 'call' }), { type: 'call' });
  assert.deepEqual(engineMod.validateAction(aiTurn, 'call'), { type: 'call' });
  assert.deepEqual(engineMod.validateAction(aiTurn, { action: 'raise', amount: 3 }), {
    type: 'raise',
    amount: 3,
  });
  assert.deepEqual(engineMod.validateAction(aiTurn, { type: 'raise', amount: 999 }), {
    type: 'raise',
    amount: 100,
  });
  assert.deepEqual(engineMod.validateAction(aiTurn, { type: 'raise', amount: -5 }), {
    type: 'raise',
    amount: 2,
  });
  assert.equal(engineMod.validateAction(aiTurn, { type: 'raise', amount: 'abc' }), null);
  assert.equal(engineMod.validateAction(aiTurn, { type: 'bet', amount: 3 }), null);

  const called = engineMod.stepAutoAction(aiTurn, { type: 'call' });
  assert.notEqual(called, aiTurn);
  assert.equal(aiTurn.players[0].stack, 100, 'original state not mutated');
  assert.equal(called.players[0].stack, 99);
  assert.equal(called.actor, 1);
  assert.ok(called.log.some((l) => l.text.includes('UTG 跟注 1bb')));

  const raised = engineMod.stepAutoAction(aiTurn, { action: 'raise', amount: 3 });
  assert.equal(raised.players[0].stack, 97);
  assert.equal(raised.currentBet, 3);
  assert.equal(raised.actor, 1);

  const invalidFallback = engineMod.stepAutoAction(aiTurn, { type: 'check' });
  assert.notEqual(invalidFallback, aiTurn);
  assert.ok(
    invalidFallback.log.length > aiTurn.log.length,
    'invalid AI action falls back to rule decision',
  );
  const heroOnlyTurn = createHand({ heroSeat: 'UTG', stackDepth: 100, tableSize: 6 });
  assert.equal(
    engineMod.stepAutoAction(heroOnlyTurn, { type: 'fold' }),
    heroOnlyTurn,
    'AI action cannot move for hero',
  );

  let huFlow = engineMod.createHand({
    heroSeat: 'BTN/SB',
    stackDepth: 100,
    tableSize: 6,
    aiEnabled: true,
    aiRole: 'pro',
    aiHeadsUp: true,
  });
  assert.equal(huFlow.actor, 0);
  huFlow = heroAct(huFlow, { type: 'call' });
  assert.equal(huFlow.actor, 1);
  huFlow = engineMod.stepAutoAction(huFlow, { type: 'check' });
  assert.equal(huFlow.street, 'flop');
  assert.equal(huFlow.board.length, 3);
  assert.equal(huFlow.actor, 1, 'BB acts first postflop heads-up');
  const huPostLegal = legalActions(huFlow);
  assert.equal(huPostLegal.isRaise, false);
  assert.equal(huPostLegal.canCheck, true);
  assert.deepEqual(engineMod.validateAction(huFlow, { type: 'bet', amount: 1 }), {
    type: 'bet',
    amount: 1,
  });

  const prevRandomHU = Math.random;
  Math.random = () => 0.5;
  try {
    const huBtnOpen = engineMod.openRaiseSize('BTN/SB', 2);
    const huBbOpen = engineMod.openRaiseSize('BB', 2);
    assert.ok(huBtnOpen >= 2.5 && huBtnOpen <= 3.5);
    assert.ok(huBbOpen >= 2.5 && huBbOpen <= 3.5);
    assert.ok(huBtnOpen > huBbOpen, 'heads-up BTN/SB opens larger than BB');
  } finally {
    Math.random = prevRandomHU;
  }

  const carrySeats = chipsMod.buildCarrySeatsFromPlayers(multi.players);
  assert.equal(carrySeats.length, 6);
  assert.equal(carrySeats[2].isAI, true);
  assert.equal(carrySeats[0].isAI, undefined);
  const carriedAi = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 100,
    tableSize: 6,
    aiEnabled: true,
    aiRole: 'pro',
    aiSeat: 'BTN',
    carrySeats,
  });
  const carriedAis = carriedAi.players.filter((p) => p.isAI);
  assert.equal(carriedAis.length, 1);
  assert.equal(carriedAis[0].position, 'BTN');
  assert.equal(carriedAis[0].type, 'pro');
  assert.equal(carriedAis[0].aiRole, 'pro');
  assert.equal(carriedAi.config.aiSeat, 'BTN');

  const huSession = chipsMod.createChipSession({ startingStack: 200, tableSize: 2 });
  assert.equal(huSession.opponentsLeft, 1);
  const huSynced = chipsMod.syncSessionFromPlayers(huSession, [
    { seat: 0, isHero: true, stack: 250 },
    { seat: 1, isAI: true, type: 'pro', stack: 0, out: true },
  ]);
  assert.equal(huSynced.handsPlayed, 1);
  assert.equal(huSynced.opponentsLeft, 0);
  assert.equal(huSynced.ended, true);
  assert.equal(huSynced.endReason, chipsMod.SESSION_END_LAST_PLAYER);
  assert.equal(huSynced.seats[1].isAI, true);

  const huEnd = engineMod.stepAutoAction(huFlow, { type: 'fold' });
  assert.equal(huEnd.phase, 'hand-over');
  assert.equal(huEnd.handOverReason, 'fold');
  const huFb = feedbackMod.buildFeedback(huEnd, '');
  assert.equal(huFb.tableSize, 2);
  assert.equal(huFb.tableSizeAdjust.label, '单挑');
  assert.equal(huFb.tableSizeAdjust.text, '单挑（Heads-up）：无额外修正系数');
  assert.equal(huFb.postflopPosition.inPosition, true);
  assert.equal(huFb.mainOpponent.type, 'pro');

  const huOop = {
    ...huEnd,
    heroSeat: 1,
    players: [
      { ...huEnd.players[1], seat: 0, position: 'BTN/SB', isHero: false },
      { ...huEnd.players[0], seat: 1, position: 'BB', isHero: true },
    ],
    winners: [{ seat: 1, position: 'BB', amount: huEnd.potFinal, hand: null, reason: 'fold' }],
  };
  const huOopFb = feedbackMod.buildFeedback(huOop, '');
  assert.equal(huOopFb.postflopPosition.inPosition, false, 'heads-up BB is out of position postflop');
  assert.equal(huOopFb.postflopPosition.id, 'oop');

  console.log('OK AI opponent / coach config + heads-up rules checks');
}

/* ---------- 新增：前端 Agent 客户端（动作归一化 / 盲评载荷 / 网络兜底） ---------- */

{
  const engineMod = await import('../src/game/engine.js');
  const refMod = await import('../src/game/reference.js');
  const agentMod = await import('../src/game/agent.js');

  assert.equal(agentMod.AGENT_API_URL, '/api/agent');
  assert.equal(agentMod.AGENT_TIMEOUT_MS, 9500);

  const legalOpen = {
    canCheck: false,
    canCall: true,
    canRaise: true,
    minRaiseTo: 2,
    maxRaiseTo: 50,
    isRaise: true,
  };
  const legalPost = {
    canCheck: true,
    canCall: false,
    canRaise: true,
    minRaiseTo: 1,
    maxRaiseTo: 50,
    isRaise: false,
  };
  assert.deepEqual(agentMod.normalizeAgentAction('call', legalOpen), { type: 'call' });
  assert.deepEqual(agentMod.normalizeAgentAction(' 弃牌 ', legalOpen), { type: 'fold' });
  assert.equal(agentMod.normalizeAgentAction('check', legalOpen), null);
  assert.deepEqual(agentMod.normalizeAgentAction('check', legalPost), { type: 'check' });
  assert.deepEqual(agentMod.normalizeAgentAction({ action: 'raise', amount: 30 }, legalOpen), {
    type: 'raise',
    amount: 30,
  });
  assert.deepEqual(agentMod.normalizeAgentAction({ type: '加注', size: 12.5 }, legalOpen), {
    type: 'raise',
    amount: 12.5,
  });
  assert.deepEqual(agentMod.normalizeAgentAction({ action: 'bet', amount: 7 }, legalPost), {
    type: 'bet',
    amount: 7,
  });
  assert.deepEqual(agentMod.normalizeAgentAction({ action: 'raise', amount: 7 }, legalPost), {
    type: 'bet',
    amount: 7,
  });
  assert.deepEqual(agentMod.normalizeAgentAction({ action: { type: 'call' } }, legalOpen), {
    type: 'call',
  });
  assert.deepEqual(
    agentMod.normalizeAgentAction({ action: { action: 'raise', to: 999 } }, legalOpen),
    { type: 'raise', amount: 50 },
  );
  assert.deepEqual(agentMod.normalizeAgentAction({ action: 'raise', amount: -5 }, legalOpen), {
    type: 'raise',
    amount: 2,
  });
  assert.equal(agentMod.normalizeAgentAction({ action: 'raise', amount: 'abc' }, legalOpen), null);
  assert.equal(
    agentMod.normalizeAgentAction({ action: 'raise', amount: 10 }, { ...legalOpen, canRaise: false }),
    null,
  );
  assert.equal(agentMod.normalizeAgentAction({ action: 'raise', amount: Infinity }, legalOpen), null);
  assert.equal(agentMod.normalizeAgentAction(null, legalOpen), null);
  assert.equal(agentMod.normalizeAgentAction('call', null), null);

  const aiTurn = engineMod.createHand({
    heroSeat: 'BB',
    stackDepth: 100,
    tableSize: 6,
    opponentStyle: 'calling-station',
    aiEnabled: true,
    aiRole: 'fish',
    aiSeat: 'UTG',
  });
  const heroHole = aiTurn.players[aiTurn.heroSeat].hole.slice(0, 2);
  const req = agentMod.buildOpponentRequest(aiTurn, 'fish');
  assert.ok(req);
  assert.equal(req.mode, 'opponent');
  assert.equal(req.role, 'fish');
  assert.equal(req.roleName, refMod.OPPONENT_DEFAULTS.fish.name);
  assert.equal(req.roleProfile.vpip, refMod.OPPONENT_DEFAULTS.fish.vpip);
  assert.equal(req.roleProfile.bluff, refMod.OPPONENT_DEFAULTS.fish.bluff);
  assert.equal(req.tableSize, 6);
  assert.equal(req.stackDepth, 100);
  assert.equal(req.street, 'preflop');
  assert.equal(req.pot, 1.5);
  assert.equal(req.currentBet, 1);
  assert.equal(req.actor.position, 'UTG');
  assert.equal(req.actor.isAI, true);
  assert.deepEqual(req.actor.hole, aiTurn.players[0].hole.slice(0, 2));
  assert.equal(req.legal.toCall, 1);
  assert.equal(req.legal.canCheck, false);
  assert.equal(req.legal.canCall, true);
  assert.equal(req.legal.canRaise, true);
  assert.equal(req.legal.minRaiseTo, 2);
  assert.equal(req.legal.maxRaiseTo, 100);
  assert.equal(req.legal.isRaise, true);
  assert.ok(Array.isArray(req.actionLine) && req.actionLine.length > 0);
  assert.ok(
    req.players.every((p) => !('hole' in p) && !('type' in p) && !('aiRole' in p)),
    'opponent request hides every private hole card from players list',
  );
  const reqJson = JSON.stringify(req);
  assert.ok(reqJson.includes(req.actor.hole[0]), 'AI sees its own hole cards');
  for (const card of heroHole) {
    assert.ok(!reqJson.includes(card), `opponent request hides hero private card ${card}`);
  }

  const heroTurn = engineMod.createHand({
    heroSeat: 'UTG',
    stackDepth: 100,
    tableSize: 6,
    opponentStyle: 'calling-station',
  });
  assert.equal(agentMod.buildOpponentRequest(heroTurn), null);
  assert.equal(agentMod.buildOpponentRequest({ ...aiTurn, phase: 'hand-over' }), null);
  assert.equal(
    agentMod.buildOpponentRequest(aiTurn, 'not-a-role').role,
    'fish',
    'invalid role override falls back to AI seat role',
  );
  assert.equal(agentMod.buildOpponentRequest(aiTurn, 'pro').role, 'pro');

  const allCards = [];
  for (const r of '23456789TJQKA') {
    for (const s of 'cdhs') allCards.push(`${r}${s}`);
  }
  const holeSet = new Set(heroTurn.players.flatMap((p) => p.hole || []));
  const boardCards = allCards.filter((c) => !holeSet.has(c)).slice(0, 3);
  const coachGame = {
    ...heroTurn,
    phase: 'hand-over',
    handOverReason: 'fold',
    street: 'flop',
    board: boardCards,
    potFinal: 4,
    heroHistory: [
      {
        street: 'preflop',
        type: 'raise',
        amount: 2.5,
        toCall: 1,
        potBefore: 1.5,
        strength: 99,
        equity: 0.8,
        facingBet: true,
        facingRaise: false,
      },
    ],
  };
  const coachFb = {
    summary: '翻前加注尺度偏大',
    tag: '翻前放宽',
    ev: { estimate: -4.5 },
    direction: '更紧',
  };
  const handPayload = agentMod.buildCoachHandPayload(coachGame, coachFb);
  assert.ok(handPayload);
  assert.equal(handPayload.mode, 'coach');
  assert.equal(handPayload.context, 'hand');
  assert.equal(handPayload.quick, false);
  assert.equal(handPayload.tableSize, 6);
  assert.equal(handPayload.street, 'flop');
  assert.deepEqual(handPayload.board, boardCards);
  assert.equal(handPayload.hero.position, 'UTG');
  assert.deepEqual(handPayload.hero.hole, heroTurn.players[0].hole.slice(0, 2));
  assert.equal(handPayload.hero.stackDepth, 100);
  assert.equal(handPayload.heroActions.length, 1);
  assert.equal(handPayload.heroActions[0].type, 'raise');
  assert.equal(handPayload.heroActions[0].amount, 2.5);
  assert.equal(handPayload.heroActions[0].facingBet, true);
  assert.ok(!('strength' in handPayload.heroActions[0]));
  assert.ok(!('equity' in handPayload.heroActions[0]));
  assert.equal(handPayload.result.handOverReason, 'fold');
  assert.equal(handPayload.result.potFinal, 4);
  assert.equal(handPayload.notes.tag, '翻前放宽');
  assert.equal(handPayload.notes.evEstimate, -4.5);
  assert.equal(handPayload.notes.direction, '更紧');
  const handJson = JSON.stringify(handPayload);
  assert.ok(handJson.includes(handPayload.hero.hole[0]));
  for (const p of coachGame.players.filter((x) => !x.isHero)) {
    for (const card of p.hole || []) {
      assert.ok(!handJson.includes(card), `hand coach payload is blind to ${card}`);
    }
  }
  assert.equal(agentMod.buildCoachHandPayload(coachGame, coachFb, { quick: true }).quick, true);
  assert.equal(
    agentMod.buildCoachHandPayload(
      {
        ...coachGame,
        players: coachGame.players.map((p, i) => (i === 0 ? { ...p, hole: [] } : p)),
      },
      coachFb,
    ),
    null,
  );
  assert.equal(agentMod.buildCoachHandPayload(null, coachFb), null);

  const ts = (sec) => `2026-01-01T00:00:${String(sec).padStart(2, '0')}.000Z`;
  const mkRoundHand = (id, timestamp, overrides = {}) => ({
    id,
    timestamp,
    position: 'UTG',
    heroCards: ['2c', '3d'],
    board: ['4h', '5s', '6c'],
    actions: ['发牌：Hero 在 UTG', 'UTG(你) 加注到 2.5bb'],
    tag: `tag-${id}`,
    evEstimate: -3.5,
    potFinal: 4.5,
    handOverReason: 'fold',
    opponentCards: ['Ks', 'Qs'],
    showdown: [{ hole: ['Ks', 'Qs'] }],
    heroHistory: [{ strength: 95 }],
    ...overrides,
  });
  const roundHands = [
    mkRoundHand('h-priority', ts(0)),
    mkRoundHand('h-bad', ts(99), { heroCards: ['2c'] }),
    ...Array.from({ length: 14 }, (_, i) =>
      mkRoundHand(`h${i + 1}`, ts(i + 1), { evEstimate: -(i + 1) }),
    ),
  ];
  const roundReport = {
    roundIndex: 3,
    handCount: 16,
    focus: { title: '翻前放宽', tag: '翻前放宽', basis: 'EV 偏低' },
    goal: '收紧翻前开池范围',
    evTotal: -12.5,
    evPositivePct: 25,
    tagDistribution: [
      { label: '翻前放宽', count: 4, pct: 25 },
      { label: '无标签', count: 12, pct: 75 },
    ],
    reviewHands: [{ id: 'h-priority' }, { id: 'missing-id' }],
  };
  const roundPayload = agentMod.buildCoachRoundPayload(roundReport, roundHands);
  assert.ok(roundPayload);
  assert.equal(roundPayload.mode, 'coach');
  assert.equal(roundPayload.context, 'round');
  assert.equal(roundPayload.roundIndex, 3);
  assert.equal(roundPayload.summary.handCount, 16);
  assert.equal(roundPayload.summary.focusTitle, '翻前放宽');
  assert.equal(roundPayload.summary.focusBasis, 'EV 偏低');
  assert.equal(roundPayload.summary.goal, '收紧翻前开池范围');
  assert.equal(roundPayload.summary.evTotal, -12.5);
  assert.equal(roundPayload.summary.evPositivePct, 25);
  assert.deepEqual(roundPayload.summary.tagDistribution, [
    { label: '翻前放宽', count: 4, pct: 25 },
    { label: '无标签', count: 12, pct: 75 },
  ]);
  assert.equal(roundPayload.hands.length, 10);
  assert.deepEqual(
    roundPayload.hands.map((h) => h.tag),
    ['tag-h-priority', ...Array.from({ length: 9 }, (_, i) => `tag-h${14 - i}`)],
    'review hands first, then newest timestamps, default limit 10',
  );
  assert.deepEqual(Object.keys(roundPayload.hands[0]).sort(), [
    'actionLine',
    'board',
    'evEstimate',
    'handOverReason',
    'heroCards',
    'position',
    'potFinal',
    'tag',
  ]);
  assert.deepEqual(roundPayload.hands[0].actionLine, [
    '发牌：Hero 在 UTG',
    'UTG(你) 加注到 2.5bb',
  ]);
  const roundJson = JSON.stringify(roundPayload);
  assert.ok(!roundJson.includes('Ks') && !roundJson.includes('Qs'));
  assert.ok(!roundJson.includes('opponentCards'));
  assert.ok(!roundJson.includes('showdown'));
  assert.ok(!roundJson.includes('heroHistory'));
  const limitedRound = agentMod.buildCoachRoundPayload(roundReport, roundHands, { limit: 3 });
  assert.equal(limitedRound.hands.length, 3);
  assert.deepEqual(limitedRound.hands.map((h) => h.tag), [
    'tag-h-priority',
    'tag-h14',
    'tag-h13',
  ]);
  const cappedRound = agentMod.buildCoachRoundPayload(roundReport, roundHands, { limit: 50 });
  assert.equal(cappedRound.hands.length, 12, 'round coach payload caps at 12 hands');
  assert.equal(cappedRound.hands[1].tag, 'tag-h14');
  assert.equal(agentMod.buildCoachRoundPayload(null, roundHands), null);
  assert.equal(agentMod.buildCoachRoundPayload(roundReport, []), null);
  assert.equal(
    agentMod.buildCoachRoundPayload(roundReport, [
      mkRoundHand('bad', ts(1), { heroCards: [] }),
    ]),
    null,
  );

  const mockJsonResponse = (body, opts = {}) => ({
    ok: opts.ok ?? true,
    status: opts.status ?? 200,
    json: async () => body,
  });

  const calls = [];
  const modelRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return mockJsonResponse({
        ok: true,
        mode: 'opponent',
        action: { type: 'raise', amount: 3 },
        source: 'model',
        model: 'qwen3.8-flash',
      });
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/agent');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  const sentBody = JSON.parse(calls[0].init.body);
  assert.equal(sentBody.mode, 'opponent');
  assert.equal(sentBody.role, 'fish');
  assert.equal(modelRes.ok, true);
  assert.deepEqual(modelRes.action, { type: 'raise', amount: 3 });
  assert.equal(modelRes.source, 'model');
  assert.equal(modelRes.model, 'qwen3.8-flash');

  const fallbackRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    fetchImpl: async () =>
      mockJsonResponse({
        ok: true,
        mode: 'opponent',
        action: { type: 'call' },
        source: 'fallback',
        fallbackReason: 'parse_error',
        model: 'qwen3.8-flash',
      }),
  });
  assert.equal(fallbackRes.ok, true);
  assert.equal(fallbackRes.source, 'fallback');
  assert.equal(fallbackRes.fallbackReason, 'parse_error');
  assert.deepEqual(fallbackRes.action, { type: 'call' });

  const badModeRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    fetchImpl: async () => mockJsonResponse({ ok: true, mode: 'coach', text: 'x' }),
  });
  assert.equal(badModeRes.ok, false);
  assert.equal(badModeRes.code, 'bad_mode');

  const invalidActionRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    fetchImpl: async () =>
      mockJsonResponse({ ok: true, mode: 'opponent', action: { type: 'check' } }),
  });
  assert.equal(invalidActionRes.ok, false);
  assert.equal(invalidActionRes.code, 'invalid_action');
  assert.equal(invalidActionRes.action, null);

  const httpJsonRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    fetchImpl: async () =>
      mockJsonResponse(
        { ok: false, code: 'missing_key', error: '服务端未配置 Key' },
        { ok: false, status: 500 },
      ),
  });
  assert.equal(httpJsonRes.ok, false);
  assert.equal(httpJsonRes.code, 'missing_key');
  assert.equal(httpJsonRes.error, '服务端未配置 Key');

  const httpTextRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    fetchImpl: async () => ({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('bad json');
      },
    }),
  });
  assert.equal(httpTextRes.ok, false);
  assert.equal(httpTextRes.code, 'http_502');
  assert.ok(httpTextRes.error.includes('502'));

  const networkRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    fetchImpl: async () => {
      throw new TypeError('boom');
    },
  });
  assert.equal(networkRes.ok, false);
  assert.equal(networkRes.code, 'network_error');

  const timeoutRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    timeoutMs: 10,
    fetchImpl: (url, init) =>
      new Promise((resolve, reject) => {
        const fail = () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        };
        if (init.signal.aborted) fail();
        else init.signal.addEventListener('abort', fail, { once: true });
      }),
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.code, 'timeout');
  assert.ok(timeoutRes.error.includes('回退规则对手'));

  const abortController = new AbortController();
  abortController.abort();
  const abortedRes = await agentMod.requestOpponentAction(aiTurn, 'fish', {
    signal: abortController.signal,
    fetchImpl: (url, init) => {
      assert.equal(init.signal.aborted, true);
      const err = new Error('aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    },
  });
  assert.equal(abortedRes.ok, false);
  assert.equal(abortedRes.code, 'aborted');

  let invalidStateCalled = false;
  const invalidStateRes = await agentMod.requestOpponentAction(heroTurn, 'fish', {
    fetchImpl: async () => {
      invalidStateCalled = true;
      return mockJsonResponse({});
    },
  });
  assert.equal(invalidStateRes.ok, false);
  assert.equal(invalidStateRes.code, 'invalid_state');
  assert.equal(invalidStateCalled, false);

  assert.equal((await agentMod.requestCoachReview(null)).code, 'bad_request');
  assert.equal(
    (await agentMod.requestCoachReview({ mode: 'opponent' })).code,
    'bad_request',
  );

  const coachCalls = [];
  const coachOk = await agentMod.requestCoachReview(handPayload, {
    fetchImpl: async (url, init) => {
      coachCalls.push({ url, init });
      return mockJsonResponse({
        ok: true,
        mode: 'coach',
        text: '  • 翻前加注过宽\n• 收紧范围  ',
        model: 'qwen3.7-plus',
      });
    },
  });
  assert.equal(coachCalls.length, 1);
  assert.equal(coachCalls[0].url, '/api/agent');
  assert.equal(JSON.parse(coachCalls[0].init.body).mode, 'coach');
  assert.equal(coachOk.ok, true);
  assert.equal(coachOk.text, '• 翻前加注过宽\n• 收紧范围');
  assert.equal(coachOk.model, 'qwen3.7-plus');

  const coachEmpty = await agentMod.requestCoachReview(handPayload, {
    fetchImpl: async () => mockJsonResponse({ ok: true, mode: 'coach', text: '   ' }),
  });
  assert.equal(coachEmpty.ok, false);
  assert.equal(coachEmpty.code, 'empty_response');

  const coachBadMode = await agentMod.requestCoachReview(handPayload, {
    fetchImpl: async () =>
      mockJsonResponse({ ok: true, mode: 'opponent', action: { type: 'call' } }),
  });
  assert.equal(coachBadMode.ok, false);
  assert.equal(coachBadMode.code, 'bad_mode');

  const coachHttp = await agentMod.requestCoachReview(handPayload, {
    fetchImpl: async () =>
      mockJsonResponse(
        { ok: false, code: 'timeout', error: '超时' },
        { ok: false, status: 504 },
      ),
  });
  assert.equal(coachHttp.ok, false);
  assert.equal(coachHttp.code, 'timeout');

  console.log('OK frontend agent client checks');
}

/* ---------- 新增：Netlify Function Agent 端点（防呆 / 盲评隐私 / 超时错误） ---------- */

{
  const fnMod = await import('../netlify/functions/agent.js');
  assert.equal(typeof fnMod.default, 'function');
  const handler = fnMod.default;
  assert.equal(typeof Response, 'function', 'Node 18+ Web Response is required');

  const prevKey = process.env.DASHSCOPE_TOKEN_PLAN_KEY;
  const prevFetch = globalThis.fetch;
  const TEST_KEY = 'unit-test-secret-not-real';
  const makeReq = (body, method = 'POST') => ({
    method,
    headers: { get: () => null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const callHandler = async (body, method = 'POST') => {
    const res = await handler(makeReq(body, method));
    let parsedBody = null;
    try {
      parsedBody = await res.json();
    } catch {
      parsedBody = null;
    }
    return { status: res.status, body: parsedBody, raw: JSON.stringify(parsedBody) };
  };
  const opponentPayload = (overrides = {}) => ({
    mode: 'opponent',
    role: 'fish',
    tableSize: 6,
    stackDepth: 100,
    street: 'preflop',
    board: [],
    pot: 1.5,
    currentBet: 1,
    minRaiseTo: 2,
    actor: { position: 'CO', hole: ['As', 'Kh'], stack: 100, bet: 0, committed: 0 },
    legal: {
      toCall: 1,
      callAmount: 1,
      canCheck: false,
      canCall: true,
      canRaise: true,
      minRaiseTo: 2,
      maxRaiseTo: 100,
      isRaise: true,
    },
    players: [
      {
        position: 'UTG',
        isHero: true,
        isAI: false,
        stack: 100,
        bet: 1,
        committed: 1,
        hole: ['Qd', 'Qc'],
      },
      {
        position: 'HJ',
        isHero: false,
        isAI: false,
        stack: 100,
        bet: 0,
        committed: 0,
        hole: ['Jd', 'Jc'],
      },
      { position: 'CO', isHero: false, isAI: true, stack: 100, bet: 0, committed: 0 },
      { position: 'BTN', isHero: false, isAI: false, stack: 100, bet: 0, committed: 0 },
      { position: 'SB', isHero: false, isAI: false, stack: 100, bet: 0, committed: 0 },
      { position: 'BB', isHero: false, isAI: false, stack: 99, bet: 1, committed: 1 },
    ],
    actionLine: ['发牌：Hero 在 UTG，100bb 深度', 'UTG(你) 跟注 1bb'],
    ...overrides,
  });

  let upstreamCalls = [];
  const queueUpstream = (content, opts = {}) => {
    upstreamCalls = [];
    globalThis.fetch = async (url, init) => {
      upstreamCalls.push({ url, init });
      if (opts.throwError) throw opts.throwError;
      return {
        ok: opts.ok ?? true,
        status: opts.status ?? 200,
        json: async () => {
          if (opts.badJson) throw new Error('bad upstream json');
          if (opts.rawData) return opts.rawData;
          return { choices: [{ message: { content } }] };
        },
      };
    };
    return upstreamCalls;
  };
  const upstreamBody = (call) => JSON.parse(call.init.body);

  try {
    process.env.DASHSCOPE_TOKEN_PLAN_KEY = TEST_KEY;

    const getRes = await callHandler({}, 'GET');
    assert.equal(getRes.status, 405);
    assert.equal(getRes.body.code, 'method_not_allowed');

    const badJsonRes = await callHandler('{not-json');
    assert.equal(badJsonRes.status, 400);
    assert.equal(badJsonRes.body.code, 'bad_request');

    const arrayRes = await callHandler('[]');
    assert.equal(arrayRes.status, 400);
    assert.equal(arrayRes.body.code, 'bad_request');

    const badModeRes = await callHandler({ mode: 'unknown' });
    assert.equal(badModeRes.status, 400);
    assert.equal(badModeRes.body.code, 'bad_mode');

    const bigRes = await callHandler({ mode: 'opponent', pad: 'x'.repeat(70 * 1024) });
    assert.equal(bigRes.status, 413);
    assert.equal(bigRes.body.code, 'payload_too_large');

    delete process.env.DASHSCOPE_TOKEN_PLAN_KEY;
    const noKeyRes = await callHandler({
      mode: 'coach',
      context: 'hand',
      hero: { position: 'UTG', hole: ['As', 'Kh'] },
    });
    assert.equal(noKeyRes.status, 500);
    assert.equal(noKeyRes.body.code, 'missing_key');
    assert.ok(noKeyRes.body.error.includes('DASHSCOPE_TOKEN_PLAN_KEY'));
    assert.ok(!noKeyRes.raw.includes(TEST_KEY));

    process.env.DASHSCOPE_TOKEN_PLAN_KEY = TEST_KEY;

    const noLegalRes = await callHandler({ mode: 'opponent', actor: { hole: ['As', 'Kh'] } });
    assert.equal(noLegalRes.status, 400);
    assert.equal(noLegalRes.body.code, 'bad_request');

    const noHoleRes = await callHandler({
      mode: 'opponent',
      actor: { hole: ['As'] },
      legal: opponentPayload().legal,
    });
    assert.equal(noHoleRes.status, 400);
    assert.equal(noHoleRes.body.code, 'missing_hole');

    queueUpstream('{"action":"raise","amount":30}');
    const oppOk = await callHandler(opponentPayload());
    assert.equal(oppOk.status, 200);
    assert.equal(oppOk.body.ok, true);
    assert.equal(oppOk.body.mode, 'opponent');
    assert.equal(oppOk.body.source, 'model');
    assert.deepEqual(oppOk.body.action, { type: 'raise', amount: 30 });
    assert.equal(oppOk.body.model, 'qwen3.8-flash');
    assert.equal(upstreamCalls.length, 1);
    assert.equal(
      upstreamCalls[0].url,
      'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions',
    );
    assert.equal(upstreamCalls[0].init.method, 'POST');
    assert.equal(upstreamCalls[0].init.headers.Authorization, `Bearer ${TEST_KEY}`);
    assert.equal(upstreamCalls[0].init.headers['Content-Type'], 'application/json');
    const oppUpBody = upstreamBody(upstreamCalls[0]);
    assert.equal(oppUpBody.model, 'qwen3.8-flash');
    assert.equal(oppUpBody.enable_thinking, false);
    assert.equal(oppUpBody.messages.length, 2);
    assert.ok(oppUpBody.messages[0].content.includes('疯鱼'));
    const oppUpText = upstreamCalls[0].init.body;
    assert.ok(oppUpText.includes('As') && oppUpText.includes('Kh'), 'model sees its own hole');
    for (const hidden of ['Qd', 'Qc', 'Jd', 'Jc']) {
      assert.ok(!oppUpText.includes(hidden), `upstream opponent prompt hides ${hidden}`);
    }
    assert.ok(!oppOk.raw.includes(TEST_KEY), 'response never leaks API key');

    queueUpstream('{"action":"raise","amount":999}');
    const oppClamp = await callHandler(opponentPayload());
    assert.equal(oppClamp.status, 200);
    assert.equal(oppClamp.body.source, 'model');
    assert.deepEqual(oppClamp.body.action, { type: 'raise', amount: 100 });

    queueUpstream('<think>内部推理</think>\n```json\n{"action":"call"}\n```');
    const oppFence = await callHandler(opponentPayload());
    assert.equal(oppFence.status, 200);
    assert.equal(oppFence.body.source, 'model');
    assert.deepEqual(oppFence.body.action, { type: 'call' });

    queueUpstream('我不会输出 JSON');
    const oppParseFallback = await callHandler(opponentPayload());
    assert.equal(oppParseFallback.status, 200);
    assert.equal(oppParseFallback.body.ok, true);
    assert.equal(oppParseFallback.body.source, 'fallback');
    assert.equal(oppParseFallback.body.fallbackReason, 'parse_error');
    assert.deepEqual(oppParseFallback.body.action, { type: 'call' });

    queueUpstream('{"action":"check","amount":0}');
    const oppInvalidFallback = await callHandler(opponentPayload());
    assert.equal(oppInvalidFallback.status, 200);
    assert.equal(oppInvalidFallback.body.source, 'fallback');
    assert.equal(oppInvalidFallback.body.fallbackReason, 'invalid_action');
    assert.deepEqual(oppInvalidFallback.body.action, { type: 'call' });

    const checkLegalPayload = opponentPayload({
      legal: {
        toCall: 0,
        callAmount: 0,
        canCheck: true,
        canCall: false,
        canRaise: true,
        minRaiseTo: 1,
        maxRaiseTo: 100,
        isRaise: false,
      },
    });
    queueUpstream('oops not json');
    const oppCheckFallback = await callHandler(checkLegalPayload);
    assert.equal(oppCheckFallback.body.source, 'fallback');
    assert.equal(oppCheckFallback.body.fallbackReason, 'parse_error');
    assert.deepEqual(oppCheckFallback.body.action, { type: 'check' });

    queueUpstream('oops');
    const foldFallback = await callHandler(
      opponentPayload({ legal: { canCheck: false, canCall: false, canRaise: false } }),
    );
    assert.equal(foldFallback.status, 200);
    assert.deepEqual(foldFallback.body.action, { type: 'fold' });

    queueUpstream('{"action":"raise","amount":10}');
    const oppBet = await callHandler(checkLegalPayload);
    assert.equal(oppBet.body.source, 'model');
    assert.deepEqual(oppBet.body.action, { type: 'bet', amount: 10 });

    queueUpstream('', { ok: false, status: 429 });
    const opp429 = await callHandler(opponentPayload());
    assert.equal(opp429.status, 502);
    assert.equal(opp429.body.code, 'upstream_error');
    assert.ok(opp429.body.error.includes('429'));
    assert.ok(!opp429.raw.includes(TEST_KEY));

    queueUpstream('', { badJson: true });
    const oppBadJson = await callHandler(opponentPayload());
    assert.equal(oppBadJson.status, 502);
    assert.equal(oppBadJson.body.code, 'upstream_bad_json');

    queueUpstream('   ');
    const oppEmpty = await callHandler(opponentPayload());
    assert.equal(oppEmpty.status, 502);
    assert.equal(oppEmpty.body.code, 'empty_response');

    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    queueUpstream('', { throwError: abortErr });
    const oppTimeout = await callHandler(opponentPayload());
    assert.equal(oppTimeout.status, 504);
    assert.equal(oppTimeout.body.code, 'timeout');

    queueUpstream('', { throwError: new TypeError('network down') });
    const oppNetwork = await callHandler(opponentPayload());
    assert.equal(oppNetwork.status, 502);
    assert.equal(oppNetwork.body.code, 'upstream_error');

    const coachHandPayload = {
      mode: 'coach',
      context: 'hand',
      quick: false,
      tableSize: 6,
      street: 'flop',
      board: ['2c', '7d', '9h'],
      hero: { position: 'UTG', hole: ['As', 'Kh'], stack: 97.5, stackDepth: 100 },
      actionLine: ['发牌：Hero 在 UTG', 'UTG(你) 加注到 2.5bb'],
      heroActions: [
        {
          street: 'preflop',
          type: 'raise',
          amount: 2.5,
          toCall: 1,
          potBefore: 1.5,
          facingBet: true,
          facingRaise: false,
        },
      ],
      result: { handOverReason: 'fold', potFinal: 4, summary: '翻前加注尺度偏大' },
      notes: { tag: '翻前放宽', evEstimate: -4.5, direction: '更紧' },
      opponentHole: ['Qd', 'Qc'],
      players: [{ position: 'CO', hole: ['Qd', 'Qc'] }],
      showdown: [{ hole: ['Qd', 'Qc'] }],
    };
    queueUpstream('• 翻前加注偏松\n• 下一轮收紧范围');
    const coachOk = await callHandler(coachHandPayload);
    assert.equal(coachOk.status, 200);
    assert.equal(coachOk.body.ok, true);
    assert.equal(coachOk.body.mode, 'coach');
    assert.equal(coachOk.body.model, 'qwen3.7-plus');
    assert.equal(coachOk.body.text, '• 翻前加注偏松\n• 下一轮收紧范围');
    assert.equal(upstreamCalls.length, 1);
    const coachUpBody = upstreamBody(upstreamCalls[0]);
    assert.equal(coachUpBody.model, 'qwen3.7-plus');
    assert.ok(coachUpBody.messages[0].content.includes('盲评'));
    assert.ok(coachUpBody.messages[0].content.includes('绝对看不到任何对手私牌'));
    assert.ok(coachUpBody.messages[0].content.includes('不超过 180 字'));
    const coachUpText = upstreamCalls[0].init.body;
    assert.ok(coachUpText.includes('As') && coachUpText.includes('Kh'));
    assert.ok(!coachUpText.includes('Qd') && !coachUpText.includes('Qc'));
    assert.ok(!coachUpText.includes('opponentHole'));
    assert.ok(!coachOk.raw.includes(TEST_KEY));

    queueUpstream('翻前加注太宽，下一轮收紧开池范围。');
    const coachQuick = await callHandler({ ...coachHandPayload, quick: true });
    assert.equal(coachQuick.status, 200);
    assert.equal(coachQuick.body.text, '翻前加注太宽，下一轮收紧开池范围。');
    const quickSystem = upstreamBody(upstreamCalls[0]).messages[0].content;
    assert.ok(quickSystem.includes('不超过 40 字'));
    assert.ok(quickSystem.includes('一句中文点评'));

    const roundCoachPayload = {
      mode: 'coach',
      context: 'round',
      roundIndex: 2,
      summary: {
        roundIndex: 2,
        handCount: 12,
        focusTitle: '翻前放宽',
        focusTag: '翻前放宽',
        focusBasis: 'EV 偏低',
        goal: '收紧开池范围',
        evTotal: -12,
        evPositivePct: 25,
        tagDistribution: [{ label: '翻前放宽', count: 3, pct: 25 }],
      },
      hands: [
        {
          position: 'UTG',
          heroCards: ['As', 'Kh'],
          board: ['2c', '7d', '9h'],
          actionLine: ['UTG(你) 加注到 2.5bb'],
          tag: '翻前放宽',
          evEstimate: -4.5,
          potFinal: 4,
          handOverReason: 'fold',
          opponentHole: ['Qd', 'Qc'],
          showdown: [{ hole: ['Qd', 'Qc'] }],
        },
      ],
    };
    queueUpstream(
      '<think>思考</think>• 本轮翻前偏松\n• 下一轮先收紧 UTG 开池\n• 位置意识不错',
    );
    const coachRound = await callHandler(roundCoachPayload);
    assert.equal(coachRound.status, 200);
    assert.equal(coachRound.body.mode, 'coach');
    assert.equal(coachRound.body.model, 'qwen3.7-plus');
    assert.ok(coachRound.body.text.startsWith('• 本轮翻前偏松'));
    assert.ok(!coachRound.body.text.includes('<think>'));
    const roundUpBody = upstreamBody(upstreamCalls[0]);
    assert.equal(roundUpBody.model, 'qwen3.7-plus');
    assert.ok(roundUpBody.messages[0].content.includes('轮末盲评'));
    assert.ok(roundUpBody.messages[0].content.includes('绝对看不到任何对手私牌'));
    assert.ok(roundUpBody.messages[0].content.includes('每条用「• 」开头'));
    const roundUpText = upstreamCalls[0].init.body;
    assert.ok(roundUpText.includes('As') && roundUpText.includes('Kh'));
    assert.ok(!roundUpText.includes('Qd') && !roundUpText.includes('Qc'));
    assert.ok(!roundUpText.includes('opponentHole'));
    assert.ok(!roundUpText.includes('showdown'));

    const coachNoHole = await callHandler({
      mode: 'coach',
      context: 'hand',
      hero: { position: 'UTG', hole: [] },
    });
    assert.equal(coachNoHole.status, 400);
    assert.equal(coachNoHole.body.code, 'bad_request');

    const coachNoHands = await callHandler({
      mode: 'coach',
      context: 'round',
      summary: {},
      hands: [],
    });
    assert.equal(coachNoHands.status, 400);
    assert.equal(coachNoHands.body.code, 'bad_request');

    queueUpstream('   ');
    const coachEmpty = await callHandler(coachHandPayload);
    assert.equal(coachEmpty.status, 502);
    assert.equal(coachEmpty.body.code, 'empty_response');

    console.log('OK Netlify agent function checks');
  } finally {
    if (prevKey === undefined) delete process.env.DASHSCOPE_TOKEN_PLAN_KEY;
    else process.env.DASHSCOPE_TOKEN_PLAN_KEY = prevKey;
    if (prevFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = prevFetch;
    upstreamCalls = [];
  }
}

/* ---------- 新增：Agent 接入源码 / 配置 / 样式与隐私约束检查 ---------- */

{
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const readSrc = (rel) => fsMod.readFileSync(new URL(rel, import.meta.url), 'utf8');
  const hasAll = (label, src, parts) => {
    for (const part of parts) {
      assert.ok(src.includes(part), `${label} should contain: ${part}`);
    }
  };

  const pkg = JSON.parse(readSrc('../package.json'));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['react', 'react-dom']);
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ['@vitejs/plugin-react', 'vite']);

  const netlifyToml = readSrc('../netlify.toml');
  hasAll('netlify.toml', netlifyToml, [
    'command = "npm run build -- --base=/"',
    'publish = "dist"',
    'functions = "netlify/functions"',
    'from = "/api/*"',
    'to = "/.netlify/functions/:splat"',
    'status = 200',
    'force = true',
  ]);

  const viteSrc = readSrc('../vite.config.js');
  assert.ok(viteSrc.includes("base: '/poker-trainer/'"), 'GitHub Pages base preserved');

  const fnSrc = readSrc('../netlify/functions/agent.js');
  hasAll('agent function', fnSrc, [
    "const TOKEN_PLAN_BASE_URL = 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'",
    '/chat/completions',
    "const OPPONENT_MODEL = 'qwen3.8-flash'",
    "const COACH_MODEL = 'qwen3.7-plus'",
    'const UPSTREAM_TIMEOUT_MS = 8200',
    'const key = process.env.DASHSCOPE_TOKEN_PLAN_KEY;',
    'export default async (req)',
    'new Response(',
    'Authorization: `Bearer ${key}`',
    'AbortController',
    "source: 'fallback'",
    'parse_error',
    'invalid_action',
    "code: 'timeout'",
    'safeActionFor',
    '绝对看不到任何对手私牌',
    'enable_thinking: false',
  ]);
  assert.ok(!fnSrc.includes("from 'openai"), 'no OpenAI SDK import');
  assert.ok(!fnSrc.includes("require('openai"), 'no OpenAI SDK require');
  assert.ok(!fnSrc.includes('VITE_'), 'server function never uses Vite client env');
  assert.ok(
    !/(^|[^A-Za-z0-9_])sk-[A-Za-z0-9]{16,}/.test(fnSrc),
    'no hardcoded API key literal',
  );

  const agentSrc = readSrc('../src/game/agent.js');
  hasAll('frontend agent client', agentSrc, [
    "export const AGENT_API_URL = '/api/agent'",
    'AGENT_TIMEOUT_MS = 9500',
    'AbortController',
    'normalizeAgentAction',
    'buildOpponentRequest',
    'buildCoachHandPayload',
    'buildCoachRoundPayload',
    'requestOpponentAction',
    'requestCoachReview',
    "mode: 'opponent'",
    "mode: 'coach'",
    "context: options.context || 'hand'",
    "context: 'round'",
  ]);
  assert.ok(!agentSrc.includes('aliyuncs'), 'frontend never calls Bailian directly');
  assert.ok(!agentSrc.includes('DASHSCOPE'), 'frontend never references key env');
  assert.ok(!agentSrc.includes('Authorization'), 'frontend never sends API auth');
  assert.ok(!/https?:\/\//.test(agentSrc), 'frontend agent client uses relative /api/agent only');

  const appSrc = readSrc('../src/App.jsx');
  hasAll('App', appSrc, [
    'stepAutoAction',
    'resolveAiSettings',
    'requestOpponentAction(game, actor.type',
    'requestCoachReview',
    'buildCoachHandPayload(game, feedback, { quick: true })',
    'buildCoachRoundPayload(report, hands)',
    'stepAutoAction(g, res.action)',
    'return stepAuto(g);',
    'AI 响应超时，已回退规则对手',
    'AI 决策不可用，已回退规则对手',
    'AI 动作解析异常，已采用安全动作',
    'controller.abort()',
    'setAiThinking(true)',
    "setAgentNotice('')",
    'roundCoachCacheRef',
    'roundCoachInFlightRef',
    'bigCoachCacheRef',
    'if (!report || !coachEnabled) return;',
    'if (phase !== \'hand-over\' || !game || !feedback || !bigMistakeFlag || !coachEnabled) {',
    'if (!targetReport || !coachEnabled) {',
    'loadRoundCoach(targetReport, false)',
    'coachOneLiner={bigCoach && bigCoach.handId === game.handId ? bigCoach : null}',
    'coach={roundCoach && roundCoach.roundIndex === roundReport.roundIndex ? roundCoach : null}',
    'coachEnabled={coachEnabled}',
    'aiEnabled: ai.enabled',
    'aiRole: ai.role',
    'aiSeat: ai.seat',
    'aiHeadsUp: ai.headsUp',
    'tableSize: ai.tableSize',
    'carrySeats: buildCarrySeatsFromPlayers(game.players)',
    'chip-agent',
    '单挑',
    'aiThinking={aiThinking}',
    'agentNotice={agentNotice}',
  ]);
  assert.ok(!appSrc.includes('aliyuncs'));
  assert.ok(!appSrc.includes('DASHSCOPE'));

  const setupSrc = readSrc('../src/components/SetupPanel.jsx');
  hasAll('SetupPanel', setupSrc, [
    '🤖 AI 对手',
    'pill-agent',
    'setup-agent-section',
    'setup-coach-section',
    'agent-box',
    'AI 扮演角色',
    '对局形式',
    '多人桌',
    '单挑（只有你和 AI）',
    'AI 座位',
    'agent-seat-note',
    'AI 教练（盲评）',
    '大错（EV ≤ -3bb）一句点评',
    '盲评只看 Hero 手牌、公共牌与行动线，不给对手私牌',
    '/api/agent',
    'resolveAiSettings',
    'enableAi',
    'switchHeadsUp',
    'chooseAiSeat',
  ]);

  hasAll('AiCoachCard', readSrc('../src/components/AiCoachCard.jsx'), [
    'coach-agent-card',
    '盲评 · 不含对手私牌',
    'AI 教练暂时不可用',
    '换一条点评',
    '让 AI 教练点评',
    '只看 Hero 手牌、公共牌与行动线；方向性建议，非 solver 精确值。',
  ]);
  hasAll('RoundReport', readSrc('../src/components/RoundReport.jsx'), [
    'AiCoachCard',
    'title="AI 教练 · 本轮盲评"',
    'coachEnabled={coachEnabled}',
    'onRequest={onRequestCoach}',
    '本轮重点只作评估提示，不改发牌。',
  ]);
  hasAll('RoundReportModal', readSrc('../src/components/RoundReportModal.jsx'), [
    'coach={coach}',
    'coachEnabled={coachEnabled}',
    'onRequestCoach={onRequestCoach}',
    'bbAmount={bbAmount}',
    '我的手牌记录',
    '开始下一轮',
    '稍后再说',
  ]);
  hasAll('SessionSettlementModal', readSrc('../src/components/SessionSettlementModal.jsx'), [
    'AiCoachCard',
    'settlement-coach',
    'title="AI 教练 · 本轮盲评"',
    'report && coachEnabled',
  ]);
  hasAll('FeedbackModal', readSrc('../src/components/FeedbackModal.jsx'), [
    'coachOneLiner',
    'fb-coach-ai',
    'AI 教练 · 大错快评',
    'fb-coach-ai-badge">盲评<',
    'plainMode',
    'poker-trainer-feedback-mode',
    '看专业版',
    '大白话',
    '未写判断',
    '教练路线',
  ]);
  hasAll('ActionBar', readSrc('../src/components/ActionBar.jsx'), [
    'aiThinking',
    'agentNotice',
    'agent-thinking',
    'agent-notice',
    'AI 对手（',
    '思考中…',
    'actor.isAI',
    'game.config?.aiEnabled',
  ]);
  hasAll('Seat', readSrc('../src/components/Seat.jsx'), [
    'seat-ai-tag',
    '🤖 AI',
    'seat-type-ai',
    'AI · ',
    "player.isAI ? 'ai' : ''",
    '已下桌',
  ]);
  hasAll('Table', readSrc('../src/components/Table.jsx'), [
    'const oppName = p.isAI ? `AI ${typeName}` : typeName;',
    'BTN/SB',
    'activePlayer?.isAI ? `AI ${activeOppName}` : activeOppName',
  ]);
  assert.ok(
    readSrc('../src/storage/rounds.js').includes(
      "const POSITION_ORDER = ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN/SB', 'BTN', 'SB', 'BB'];",
    ),
    'round position order includes heads-up position',
  );

  hasAll('styles.css', readSrc('../src/styles.css'), [
    '.pill-agent',
    '.pill-agent.active',
    '.setup-agent-section',
    '.setup-coach-section',
    '.agent-box',
    '.agent-seat-note',
    '.chip-agent',
    '.agent-notice',
    '.agent-thinking',
    '.table-wrap.seats-2 .seat.slot-1',
    '.table-wrap.seats-2 .seat.slot-1 .seat-bet',
    '.table-wrap.seats-2 .result-bar',
    '.seat.ai',
    '.seat-ai-tag',
    '.seat-type-ai',
    '.coach-agent-card',
    '.coach-agent-head',
    '.coach-agent-title',
    '.coach-agent-badge',
    '.coach-agent-text',
    '.coach-agent-error',
    '.coach-agent-retry',
    '.coach-agent-note',
    '.settlement-coach',
    '.fb-coach-ai',
    '.fb-coach-ai-head',
    '.fb-coach-ai-badge',
    '.fb-coach-ai-text',
    '.fb-coach-ai-error',
  ]);

  const srcRoot = fileURLToPath(new URL('../src', import.meta.url));
  const walk = (dir) =>
    fsMod.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = pathMod.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  const srcFiles = walk(srcRoot);
  assert.ok(srcFiles.length > 10);
  for (const file of srcFiles) {
    const text = fsMod.readFileSync(file, 'utf8');
    const rel = pathMod.relative(srcRoot, file);
    assert.ok(
      !text.includes('DASHSCOPE_TOKEN_PLAN_KEY'),
      `${rel} must not reference server key env`,
    );
    assert.ok(
      !text.includes('maas.aliyuncs.com'),
      `${rel} must not call Bailian directly`,
    );
    assert.ok(
      !/(^|[^A-Za-z0-9_])sk-[A-Za-z0-9]{16,}/.test(text),
      `${rel} must not contain secret key literal`,
    );
  }

  console.log('OK agent source / config / style / privacy checks');
}
