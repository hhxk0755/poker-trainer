import { cardLabel, makeDeck, RANK_VAL } from './cards.js';
import { compareEval, evalBest } from './evaluator.js';
import {
  DISCLAIMER,
  EV_NOTE,
  OPPONENT_DEFAULTS,
  getOpponentParams,
  getPreflopDirection,
  normalizeTableSize,
} from './reference.js';

const EQUITY_CACHE = new Map();
const TOTAL_COMBOS = 1326;

function handClassName(a, b) {
  const va = RANK_VAL[a[0]];
  const vb = RANK_VAL[b[0]];
  const hi = va >= vb ? a[0] : b[0];
  const lo = va >= vb ? b[0] : a[0];
  if (va === vb) return `${hi}${lo}`;
  return `${hi}${lo}${a[1] === b[1] ? 's' : 'o'}`;
}

function comboScore(a, b) {
  const va = RANK_VAL[a[0]];
  const vb = RANK_VAL[b[0]];
  const hi = Math.max(va, vb);
  const lo = Math.min(va, vb);
  if (hi === lo) return 60 + hi * 2.4;
  const suited = a[1] === b[1];
  let score = hi * 3.2 + lo * 1.6;
  if (suited) score += 5;
  const gap = hi - lo;
  if (gap === 1) score += 2;
  else if (gap === 2) score += 0.8;
  else if (gap >= 4) score -= 1.5;
  if (lo >= 10) score += 2;
  return score;
}

let RANKED_COMBOS = null;

function allRankedCombos() {
  if (RANKED_COMBOS) return RANKED_COMBOS;
  const deck = makeDeck();
  const combos = [];
  for (let i = 0; i < deck.length; i++) {
    for (let j = i + 1; j < deck.length; j++) {
      const a = deck[i];
      const b = deck[j];
      combos.push({
        cards: [a, b],
        className: handClassName(a, b),
        score: comboScore(a, b),
      });
    }
  }
  combos.sort(
    (x, y) => y.score - x.score || x.className.localeCompare(y.className),
  );
  RANKED_COMBOS = combos;
  return combos;
}

export function rangeCombosForVpip(vpip) {
  const pct = Math.max(0, Math.min(100, Number(vpip) || 0));
  const combos = allRankedCombos();
  const count = Math.max(1, Math.min(combos.length, Math.round((pct / 100) * combos.length)));
  return combos.slice(0, count);
}

export function buildOpponentRange(type = 'calling-station', tableSize = 6) {
  const rawType = typeof type === 'object' && type ? type.type : type;
  const size = normalizeTableSize(tableSize);
  const params =
    getOpponentParams(rawType, size) ||
    OPPONENT_DEFAULTS[rawType] ||
    OPPONENT_DEFAULTS['calling-station'];
  const vpip = params.vpip;
  const ranked = rangeCombosForVpip(vpip);
  const topHands = [];
  for (const combo of ranked) {
    if (!topHands.includes(combo.className)) topHands.push(combo.className);
    if (topHands.length >= 10) break;
  }
  return {
    type: params.id || rawType,
    name: params.name,
    vpip,
    rangePct: vpip,
    comboCount: ranked.length,
    totalCombos: TOTAL_COMBOS,
    topHands,
    combos: ranked.map((combo) => combo.cards.slice()),
    note: `${params.name} VPIP ${vpip}% → 他翻前会玩约 ${vpip}% 的牌（估算，方向性参考）`,
    disclaimer: DISCLAIMER,
    evNote: EV_NOTE,
  };
}

function resolveRange(range) {
  if (!range) return null;
  if (typeof range === 'string') return buildOpponentRange(range);
  if (Array.isArray(range)) return { combos: range, name: '对手范围', type: null, vpip: null };
  if (Array.isArray(range.combos)) return range;
  if (range.vpip != null) {
    const ranked = rangeCombosForVpip(range.vpip);
    return {
      ...range,
      combos: ranked.map((combo) => combo.cards.slice()),
      comboCount: ranked.length,
      name: range.name || '对手范围',
    };
  }
  return null;
}

function clampIndex(n, idx) {
  if (!Number.isFinite(idx)) return 0;
  return Math.min(n - 1, Math.max(0, idx));
}

export function estimateEquity(hole, options = {}) {
  const { board = [], range = null, iterations = 2000, rng = Math.random } = options;
  const hero = Array.isArray(hole) ? hole.slice(0, 2) : [];
  if (hero.length < 2) {
    return {
      equity: 0,
      equityPct: 0,
      wins: 0,
      ties: 0,
      losses: 0,
      iterations: 0,
      note: EV_NOTE,
      disclaimer: DISCLAIMER,
      error: '需要 2 张起手牌',
    };
  }
  const boardCards = Array.isArray(board) ? board.slice(0, 5) : [];
  const iters = Math.max(1, Math.round(Number(iterations) || 2000));
  const rangeObj = resolveRange(range);

  const cacheable = rng === Math.random;
  const rangeKey = rangeObj
    ? `${rangeObj.type || rangeObj.vpip || 'custom'}:${rangeObj.combos.length}`
    : 'random';
  const cacheKey = cacheable
    ? `${hero.slice().sort().join('')}|${boardCards.slice().sort().join('')}|${rangeKey}|${iters}`
    : null;
  if (cacheable && EQUITY_CACHE.has(cacheKey)) return EQUITY_CACHE.get(cacheKey);

  const dead = new Set([...hero, ...boardCards]);
  const avail = makeDeck().filter((card) => !dead.has(card));
  let rangePool = null;
  if (rangeObj) {
    rangePool = rangeObj.combos.filter(
      (combo) =>
        Array.isArray(combo) &&
        combo.length === 2 &&
        combo[0] !== combo[1] &&
        !dead.has(combo[0]) &&
        !dead.has(combo[1]),
    );
    if (!rangePool.length) rangePool = null;
  }

  const boardNeed = 5 - boardCards.length;
  let wins = 0;
  let ties = 0;
  let losses = 0;

  for (let i = 0; i < iters; i++) {
    let opp;
    if (rangePool) {
      const idx = clampIndex(rangePool.length, Math.floor(rng() * rangePool.length));
      const combo = rangePool[idx];
      opp = [combo[0], combo[1]];
    } else {
      const i1 = clampIndex(avail.length, Math.floor(rng() * avail.length));
      let i2 = clampIndex(avail.length - 1, Math.floor(rng() * (avail.length - 1)));
      if (i2 >= i1) i2 += 1;
      i2 = clampIndex(avail.length, i2);
      opp = [avail[i1], avail[i2]];
    }

    const fullBoard = boardCards.slice();
    if (boardNeed > 0) {
      const remaining = avail.filter((card) => card !== opp[0] && card !== opp[1]);
      for (let k = 0; k < boardNeed; k++) {
        const pick = clampIndex(remaining.length, Math.floor(rng() * remaining.length));
        fullBoard.push(remaining[pick]);
        remaining.splice(pick, 1);
      }
    }

    const heroEval = evalBest([...hero, ...fullBoard]);
    const oppEval = evalBest([...opp, ...fullBoard]);
    const cmp = compareEval(heroEval, oppEval);
    if (cmp > 0) wins += 1;
    else if (cmp < 0) losses += 1;
    else ties += 1;
  }

  const equityRaw = ((wins + ties * 0.5) / iters) * 100;
  const result = {
    equity: Math.round(equityRaw * 10) / 10,
    equityPct: Math.round(equityRaw),
    wins,
    ties,
    losses,
    iterations: iters,
    rangeType: rangeObj ? rangeObj.type || null : null,
    rangeName: rangeObj ? rangeObj.name || '对手范围' : '随机手牌',
    rangeVpip: rangeObj ? (rangeObj.vpip ?? null) : null,
    note: EV_NOTE,
    disclaimer: DISCLAIMER,
  };
  if (cacheable) {
    if (EQUITY_CACHE.size > 60) EQUITY_CACHE.clear();
    EQUITY_CACHE.set(cacheKey, result);
  }
  return result;
}

function comb(n, k) {
  if (k < 0 || k > n) return 0;
  let res = 1;
  for (let i = 1; i <= k; i++) res = (res * (n - k + i)) / i;
  return res;
}

export function estimateHitProbability(hole) {
  const cards = Array.isArray(hole) ? hole.slice(0, 2) : [];
  if (cards.length < 2) return null;
  const r1 = RANK_VAL[cards[0]?.[0]];
  const r2 = RANK_VAL[cards[1]?.[0]];
  if (!r1 || !r2) return null;
  const pair = r1 === r2;
  const suited = cards[0][1] === cards[1][1];
  const total = comb(50, 3);

  let probability;
  let label;
  let detail;
  if (pair) {
    const miss = comb(48, 3);
    probability = (1 - miss / total) * 100;
    label = '翻牌中暗三/四条';
    detail = '口袋对子：剩余 2 张同点数牌在翻牌 3 张中至少出现 1 张';
  } else {
    const miss = comb(44, 3);
    probability = (1 - miss / total) * 100;
    label = '翻牌至少中一对';
    detail = '非对子：6 张配对补牌在翻牌 3 张中至少出现 1 张';
  }
  let flushDrawPct = null;
  if (suited) {
    const hitSuit = comb(11, 2) * comb(39, 1) + comb(11, 3);
    flushDrawPct = Math.round((hitSuit / total) * 1000) / 10;
  }
  const pct = Math.round(probability);
  return {
    kind: pair ? 'pair' : 'unpaired',
    suited,
    label,
    probability: Math.round(probability * 10) / 10,
    pct,
    line: `中牌概率：${label}约 ${pct}%`,
    detail,
    flushDrawPct,
    flushLine: suited ? `翻牌同花听牌/成花约 ${Math.round(flushDrawPct)}%` : null,
    note: EV_NOTE,
  };
}

function extractHandInput(input) {
  const game = input || {};
  const isGame =
    Array.isArray(game.players) &&
    game.heroSeat != null &&
    game.players[game.heroSeat] &&
    typeof game.players[game.heroSeat] === 'object';
  if (isGame) {
    const hero = game.players[game.heroSeat];
    const opps = game.players.filter((p) => p && !p.isHero);
    let oppType = null;
    if (opps.length) {
      const main = opps.reduce(
        (a, b) => ((Number(b.committed) || 0) > (Number(a.committed) || 0) ? b : a),
        opps[0],
      );
      oppType = main.type || null;
    }
    return {
      hole: Array.isArray(hero.hole) ? hero.hole.slice(0, 2) : [],
      board: Array.isArray(game.board) ? game.board.slice(0, 5) : [],
      oppType,
      tableSize: normalizeTableSize(game.config?.tableSize),
    };
  }
  return {
    hole: Array.isArray(game.heroCards) ? game.heroCards.slice(0, 2) : [],
    board: Array.isArray(game.board) ? game.board.slice(0, 5) : [],
    oppType: game.opponentType || null,
    tableSize: normalizeTableSize(game.tableSize),
  };
}

export function buildHandDataSupport(input, options = {}) {
  const { iterations = 2000, rng = Math.random } = options;
  const { hole, board, oppType, tableSize } = extractHandInput(input);
  if (hole.length < 2) return null;
  const range = buildOpponentRange(oppType || 'calling-station', tableSize);
  const randomEquity = estimateEquity(hole, { board: [], iterations, rng });
  const rangeEquity = estimateEquity(hole, { board: [], range, iterations, rng });
  const hit = estimateHitProbability(hole);

  const randomPct = Math.round(randomEquity.equity);
  const rangePct = Math.round(rangeEquity.equity);
  let relation;
  if (rangePct >= 60) relation = '明显领先';
  else if (rangePct >= 52) relation = '略领先';
  else if (rangePct >= 48) relation = '接近五五开';
  else if (rangePct >= 38) relation = '略落后';
  else relation = '明显落后';

  return {
    hole,
    board,
    opponentType: range.type,
    opponentName: range.name,
    vpip: range.vpip,
    tableSize,
    iterations,
    range,
    randomEquity,
    rangeEquity,
    hit,
    relation,
    randomLine: `翻前胜率 vs 随机手牌约 ${randomPct}%（蒙特卡洛 ${iterations} 次）`,
    rangeLine: `${range.name} VPIP ${range.vpip}% → 他翻前会玩约 ${range.vpip}% 的牌（估算，方向性参考）`,
    vsRangeLine: `你的牌 vs 他的范围（前 ${range.vpip}% 起手牌）：约 ${rangePct}%，${relation}`,
    hitLine: hit ? hit.line : '',
    flushLine: hit?.flushLine || '',
    note: EV_NOTE,
    disclaimer: DISCLAIMER,
    solverNote: DISCLAIMER,
  };
}

function extractReferenceInput(input) {
  const src = input || {};
  const isGame =
    Array.isArray(src.players) &&
    src.heroSeat != null &&
    src.players[src.heroSeat] &&
    typeof src.players[src.heroSeat] === 'object';
  if (isGame) {
    const hero = src.players[src.heroSeat];
    return {
      hole: Array.isArray(hero.hole) ? hero.hole.slice(0, 2) : [],
      position: hero.position || null,
      tableSize: normalizeTableSize(src.config?.tableSize),
    };
  }
  const hole = Array.isArray(src.hole)
    ? src.hole.slice(0, 2)
    : Array.isArray(src.heroCards)
      ? src.heroCards.slice(0, 2)
      : [];
  return {
    hole,
    position: src.position || null,
    tableSize: normalizeTableSize(src.tableSize),
  };
}

export function buildHandReference(input, options = {}) {
  const { iterations = 2000, rng } = options;
  const { hole, position, tableSize } = extractReferenceInput(input);
  const holeText = hole.map((card) => cardLabel(card)).join('');
  const dir = position ? getPreflopDirection(position, tableSize) : null;

  if (hole.length < 2 || !dir) {
    return {
      available: false,
      hole,
      holeText,
      position,
      tableSize,
      equity: null,
      equityPct: null,
      threshold: dir ? dir.openThreshold : null,
      openThreshold: dir ? dir.openThreshold : null,
      openFreq: dir ? dir.openFreq : null,
      above: null,
      relation: null,
      verdict: '',
      conclusion: '',
      line: '',
      error: hole.length < 2 ? '需要 2 张起手牌' : '当前桌型暂无该位置的开池参考',
      note: EV_NOTE,
      disclaimer: DISCLAIMER,
    };
  }

  const equityOptions = { iterations };
  if (typeof rng === 'function') equityOptions.rng = rng;
  const equityResult = estimateEquity(hole, equityOptions);
  const threshold = dir.openThreshold;
  const equityPct = Math.round(equityResult.equity);
  const above = equityPct >= threshold;
  const verdict = above ? '该打' : '该弃';
  const relationText = above ? '高于' : '低于';
  const conclusion = `${relationText} ${position} 开池门槛 → ${verdict}`;
  const line = `${position} · ${holeText} · 翻前胜率约 ${equityPct}% · ${conclusion}`;

  return {
    available: true,
    hole,
    holeText,
    position,
    tableSize,
    equity: equityResult.equity,
    equityPct,
    threshold,
    openThreshold: threshold,
    openFreq: dir.openFreq,
    sizing: dir.sizing,
    direction: dir.direction,
    positionNote: dir.note || '',
    above,
    relation: above ? 'above' : 'below',
    verdict,
    conclusion,
    line,
    iterations: equityResult.iterations,
    equityNote: `蒙特卡洛 ${equityResult.iterations} 次`,
    note: EV_NOTE,
    disclaimer: DISCLAIMER,
    error: null,
  };
}

export const buildPreflopHandReference = buildHandReference;
