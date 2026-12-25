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
