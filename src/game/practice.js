import {
  EARLY_POSITIONS,
  OPPONENT_DEFAULTS,
  TAG_PRIORITY,
  getPositions,
  normalizeTableSize,
} from './reference.js';
import { RANKS, RANK_VAL } from './cards.js';
import { preflopStrength } from './evaluator.js';

export const PRACTICE_TARGET_STREAK = 10;

export const PRACTICE_DEPTHS = [50, 100, 200];

export const PRACTICE_OPPONENT_TYPES = [
  'calling-station',
  'fish',
  'loose-passive',
  'tight-weak',
  'pro',
];

export const PRACTICE_FOCUS_TAGS = [
  '翻前放宽',
  '跟注过多',
  'bluff 失控',
  '深筹码乱打',
  '局选错',
];

const PLAN_DEFS = {
  翻前放宽: {
    positions: { 6: ['UTG', 'HJ'], 8: ['UTG', 'UTG+1', 'MP'] },
    configPatch: { opponentStyle: 'mix' },
    label: '早位开池',
    hint: '多发早位牌局：只用强度达标的牌开池，弱牌直接弃',
  },
  跟注过多: {
    positions: {
      6: ['CO', 'BTN', 'SB', 'BB'],
      8: ['CO', 'BTN', 'SB', 'BB'],
    },
    configPatch: { opponentStyle: 'fish' },
    label: '多面对下注',
    hint: '多发后位/盲注对凶对手的牌局：面对下注只用达标牌跟注',
  },
  'bluff 失控': {
    positions: {
      6: ['CO', 'BTN', 'SB'],
      8: ['CO', 'BTN', 'SB'],
    },
    configPatch: { opponentStyle: 'calling-station' },
    label: '低弃牌率对手',
    hint: '多发后位对跟注站的牌局：少诈唬，只做价值下注',
  },
  深筹码乱打: {
    positions: {
      6: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
      8: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
    },
    configPatch: { stackDepth: 200 },
    label: '200bb 深筹码',
    hint: '固定 200bb 深度：中等牌别卷入 60bb 以上大底池',
  },
  局选错: {
    positions: {
      6: ['CO', 'BTN', 'SB'],
      8: ['CO', 'BTN', 'SB'],
    },
    configPatch: { opponentStyle: 'loose-passive' },
    label: '多鱼局',
    hint: '多发多鱼局后位牌局：只用强牌主动加注，别用弱牌抢池',
  },
};

const HAND_CATEGORY_TOKENS = [
  'pair',
  'suited',
  'offsuit',
  'broadway',
  'connector',
  'gapper',
  'ace',
  'strong',
  'medium',
  'weak',
];

const HAND_CATEGORY_ALIASES = {
  pair: 'pair',
  对子: 'pair',
  口袋对: 'pair',
  口袋对子: 'pair',
  suited: 'suited',
  同花: 'suited',
  offsuit: 'offsuit',
  非同花: 'offsuit',
  杂色: 'offsuit',
  broadway: 'broadway',
  高张: 'broadway',
  百老汇: 'broadway',
  connector: 'connector',
  连张: 'connector',
  gapper: 'gapper',
  隔张: 'gapper',
  ace: 'ace',
  a高: 'ace',
  带a: 'ace',
  strong: 'strong',
  强牌: 'strong',
  medium: 'medium',
  中等牌: 'medium',
  weak: 'weak',
  弱牌: 'weak',
};

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);

function rankChar(value) {
  return RANKS[value - 2] || '';
}

function normalizeHandKey(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const matched = s.match(/^(10|[2-9tjqka])(10|[2-9tjqka])([so])?$/i);
  if (!matched) return null;
  const toRank = (x) => (x === '10' ? 'T' : x.toUpperCase());
  let a = toRank(matched[1]);
  let b = toRank(matched[2]);
  if (RANK_VAL[a] == null || RANK_VAL[b] == null) return null;
  if (RANK_VAL[a] < RANK_VAL[b]) [a, b] = [b, a];
  const suffix = matched[3] ? matched[3].toLowerCase() : '';
  if (a === b && suffix) return null;
  if (a === b) return `${a}${b}`;
  return `${a}${b}${suffix}`;
}

export function classifyStartingHand(hole) {
  if (!Array.isArray(hole) || hole.length < 2) return null;
  const cards = hole.slice(0, 2);
  if (!cards.every((c) => typeof c === 'string' && c.length >= 2 && RANK_VAL[c[0]] != null)) {
    return null;
  }
  const v1 = RANK_VAL[cards[0][0]];
  const v2 = RANK_VAL[cards[1][0]];
  const hi = Math.max(v1, v2);
  const lo = Math.min(v1, v2);
  const pair = hi === lo;
  const suited = cards[0][1] === cards[1][1];
  const gap = hi - lo;
  const key = pair
    ? `${rankChar(hi)}${rankChar(hi)}`
    : `${rankChar(hi)}${rankChar(lo)}${suited ? 's' : 'o'}`;
  const strength = preflopStrength(cards);
  const tags = [];
  if (pair) tags.push('pair');
  else if (suited) tags.push('suited');
  else tags.push('offsuit');
  if (!pair && hi >= 10 && lo >= 10) tags.push('broadway');
  if (!pair && gap === 1) tags.push('connector');
  if (!pair && gap === 2) tags.push('gapper');
  if (hi === 14) tags.push('ace');
  if (strength >= 60) tags.push('strong');
  else if (strength >= 42) tags.push('medium');
  else tags.push('weak');
  return {
    key,
    label: key,
    pair,
    suited: pair ? false : suited,
    offsuit: pair ? false : !suited,
    highRank: rankChar(hi),
    lowRank: rankChar(lo),
    gap,
    strength,
    tags,
  };
}

export function normalizeHandTypeFilter(filter) {
  if (filter == null || filter === '' || filter === 'all' || filter === 'any') return null;
  const rawList = Array.isArray(filter) ? filter : [filter];
  const out = [];
  for (const item of rawList) {
    if (item == null) continue;
    if (typeof item === 'object') {
      const nested = item.key || item.label || item.handType || item.tag || item.category;
      if (nested != null) {
        const list = normalizeHandTypeFilter(nested);
        if (list) out.push(...list);
      }
      continue;
    }
    const text = String(item).trim();
    if (!text) continue;
    const alias = HAND_CATEGORY_ALIASES[text] || HAND_CATEGORY_ALIASES[text.toLowerCase()];
    if (alias) {
      out.push(alias);
      continue;
    }
    const key = normalizeHandKey(text);
    out.push(key || text);
  }
  return out.length ? [...new Set(out)] : null;
}

export function matchesHandType(hole, filter) {
  const list = normalizeHandTypeFilter(filter);
  if (!list) return true;
  const info = classifyStartingHand(hole);
  if (!info) return false;
  return list.some((token) => {
    if (HAND_CATEGORY_TOKENS.includes(token)) return info.tags.includes(token);
    const key = normalizeHandKey(token) || token;
    if (key.length === 2) {
      if (key[0] === key[1]) return info.key === key;
      return info.key.slice(0, 2) === key;
    }
    return info.key.toLowerCase() === key.toLowerCase();
  });
}

export function normalizePracticeDepth(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizeOpponentType(value) {
  if (!value || value === 'mix' || value === 'random') return null;
  return hasOwn(OPPONENT_DEFAULTS, value) ? value : null;
}

export function normalizePracticeDimensions(options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  let positions = null;
  if (hasOwn(o, 'positions') || hasOwn(o, 'position')) {
    const raw = hasOwn(o, 'positions') ? o.positions : o.position;
    if (raw == null || raw === '') {
      positions = null;
    } else {
      const arr = Array.isArray(raw) ? raw : [raw];
      positions = arr
        .filter((p) => typeof p === 'string' && p.trim())
        .map((p) => p.trim());
    }
  }
  let handTypes = null;
  for (const key of ['handTypes', 'handType', 'handClass', 'handFilter']) {
    if (hasOwn(o, key)) {
      handTypes = normalizeHandTypeFilter(o[key]);
      break;
    }
  }
  let opponentType = null;
  if (hasOwn(o, 'opponentType') || hasOwn(o, 'opponentStyle')) {
    const raw = hasOwn(o, 'opponentType') ? o.opponentType : o.opponentStyle;
    opponentType = normalizeOpponentType(raw);
  }
  let stackDepth = null;
  if (hasOwn(o, 'stackDepth') || hasOwn(o, 'depth')) {
    const raw = hasOwn(o, 'stackDepth') ? o.stackDepth : o.depth;
    stackDepth = normalizePracticeDepth(raw);
  }
  return { positions, handTypes, opponentType, stackDepth };
}

export function buildPracticeSource(input = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const cards = Array.isArray(src.heroCards)
    ? src.heroCards.slice(0, 2)
    : Array.isArray(src.hole)
      ? src.hole.slice(0, 2)
      : Array.isArray(src.hand)
        ? src.hand.slice(0, 2)
        : [];
  const stackDepth = normalizePracticeDepth(src.stackDepth ?? src.depth);
  const opponentType = normalizeOpponentType(
    src.opponentType ?? src.opponentStyle ?? src.mainOpponent?.type ?? src.opponent?.type,
  );
  return {
    position: src.position || src.heroPosition || null,
    heroCards: cards,
    stackDepth,
    opponentType,
    tag: src.tag ?? null,
  };
}

export function buildPracticeTarget(source, mode = 'both', options = {}) {
  const info = buildPracticeSource(source);
  const opts = options && typeof options === 'object' ? options : {};
  const normalizedMode =
    mode === 'hand' || mode === 'type' || mode === 'hand-type' || mode === '这类牌'
      ? 'hand'
      : mode === 'opponent' || mode === 'opp' || mode === '对手'
        ? 'opponent'
        : 'both';
  const useHand = normalizedMode === 'hand' || normalizedMode === 'both';
  const useOpp = normalizedMode === 'opponent' || normalizedMode === 'both';
  const handInfo = classifyStartingHand(info.heroCards);
  const position = info.position || null;
  const handKey = useHand && handInfo ? handInfo.key : null;
  const opponentType = useOpp ? info.opponentType : null;
  const optDepth = normalizePracticeDepth(
    opts.stackDepth !== undefined ? opts.stackDepth : opts.depth,
  );
  const depth =
    optDepth != null
      ? optDepth
      : PRACTICE_DEPTHS.includes(info.stackDepth)
        ? info.stackDepth
        : 100;
  const oppName = opponentType ? OPPONENT_DEFAULTS[opponentType]?.name || opponentType : null;
  const posText = useHand && position ? position : null;
  const parts = [];
  if (posText) parts.push(posText);
  if (handKey) parts.push(handKey);
  if (useOpp && oppName) parts.push(`对${oppName}`);
  if (!parts.length) parts.push(normalizedMode === 'opponent' ? '指定对手' : '同类场景');
  const label = `${parts.join(' · ')} · ${depth}bb`;
  const hint = `只发 ${label} 场景的牌：连续 ${PRACTICE_TARGET_STREAK} 手不重复同类错误即达成`;
  return {
    mode: normalizedMode,
    focus: hasOwn(opts, 'focus') ? opts.focus ?? null : info.tag || null,
    positions: useHand && position ? [position] : null,
    handType: handKey,
    handTypes: handKey ? [handKey] : null,
    handLabel: handKey,
    opponentType: useOpp ? opponentType || null : null,
    stackDepth: depth,
    label,
    hint,
  };
}

export function getPracticePlan(focusTag, tableSize = 6, options = {}) {
  let focus = focusTag;
  let sizeInput = tableSize;
  let opts = options && typeof options === 'object' ? options : {};
  if (focus && typeof focus === 'object' && !Array.isArray(focus)) {
    const obj = focus;
    focus = obj.focus ?? obj.focusTag ?? null;
    opts = obj;
    if (obj.tableSize !== undefined) sizeInput = obj.tableSize;
  }
  const size = normalizeTableSize(sizeInput);
  const def = PLAN_DEFS[focus] || null;
  const allSeats = getPositions(size);
  const dims = normalizePracticeDimensions(opts);
  const hasPosOpt = hasOwn(opts, 'positions') || hasOwn(opts, 'position');
  const hasOppOpt = hasOwn(opts, 'opponentType') || hasOwn(opts, 'opponentStyle');
  const hasDepthOpt = hasOwn(opts, 'stackDepth') || hasOwn(opts, 'depth');
  const hasHandOpt = ['handTypes', 'handType', 'handClass', 'handFilter'].some((key) =>
    hasOwn(opts, key),
  );

  const defPositions =
    def?.positions?.[size]?.length ? def.positions[size].slice() : allSeats.slice();
  let positions = defPositions;
  if (hasPosOpt) {
    if (Array.isArray(dims.positions) && dims.positions.length) {
      const valid = dims.positions.filter((p) => allSeats.includes(p));
      positions = valid.length ? [...new Set(valid)] : allSeats.slice();
    } else {
      positions = allSeats.slice();
    }
  }

  const configPatch = { ...(def?.configPatch || {}) };
  if (hasOppOpt) {
    if (dims.opponentType) configPatch.opponentStyle = dims.opponentType;
    else delete configPatch.opponentStyle;
  }
  if (hasDepthOpt) {
    if (dims.stackDepth != null) configPatch.stackDepth = dims.stackDepth;
    else delete configPatch.stackDepth;
  }

  const handTypes = hasHandOpt ? dims.handTypes : null;
  const opponentType = hasOppOpt
    ? dims.opponentType
    : normalizeOpponentType(configPatch.opponentStyle);
  const stackDepth = hasDepthOpt
    ? dims.stackDepth
    : normalizePracticeDepth(configPatch.stackDepth);
  const hasCustom = hasPosOpt || hasOppOpt || hasDepthOpt || hasHandOpt;

  let label = def?.label || '通用场景';
  let hint = def?.hint || '按当前重点发牌练习';
  if (hasCustom) {
    const restrictedPositions = positions.length < allSeats.length;
    const parts = [];
    if (restrictedPositions) parts.push(positions.join('/'));
    if (handTypes && handTypes.length) parts.push(handTypes.join('/'));
    if (opponentType) {
      parts.push(`对${OPPONENT_DEFAULTS[opponentType]?.name || opponentType}`);
    } else if (hasOppOpt) {
      parts.push('任意对手');
    }
    if (stackDepth) parts.push(`${stackDepth}bb`);
    if (parts.length) label = parts.join(' · ');

    const desc = [];
    if (restrictedPositions) desc.push(`位置 ${positions.join('/')}`);
    if (handTypes && handTypes.length) desc.push(`牌型 ${handTypes.join('/')}`);
    if (opponentType) {
      desc.push(`对手 ${OPPONENT_DEFAULTS[opponentType]?.name || opponentType}`);
    }
    if (stackDepth) desc.push(`${stackDepth}bb`);
    hint = `只发指定场景的牌（${desc.join('、') || '综合场景'}），连续 ${PRACTICE_TARGET_STREAK} 手不重复同类错误即达成`;
  }

  return {
    focus: focus || null,
    tableSize: size,
    positions,
    configPatch,
    label,
    hint,
    target: PRACTICE_TARGET_STREAK,
    handTypes,
    handType: handTypes && handTypes.length ? handTypes[0] : null,
    opponentType,
    stackDepth,
    dimensions: hasCustom ? { positions, handTypes, opponentType, stackDepth } : null,
  };
}

export function pickPracticeSeat(focusTag, tableSize = 6, rng = Math.random, options = undefined) {
  const plan = getPracticePlan(focusTag, tableSize, options || {});
  const list = plan.positions.length ? plan.positions : getPositions(tableSize);
  const idx = Math.min(list.length - 1, Math.max(0, Math.floor(rng() * list.length)));
  return list[idx];
}

export function updatePracticeProgress(practice, tag, targetStreak = PRACTICE_TARGET_STREAK) {
  if (!practice) return null;
  const target = Number(practice.target) > 0 ? Number(practice.target) : targetStreak;
  const attempts = (Number(practice.attempts) || 0) + 1;
  if (practice.done) {
    return { ...practice, attempts };
  }
  const prevStreak = Number(practice.streak) || 0;
  const prevBest = Number(practice.best) || 0;
  const focus = practice.focus ?? null;
  const missed = focus == null ? tag != null && tag !== '' : tag === focus;
  if (missed) {
    return {
      ...practice,
      target,
      attempts,
      streak: 0,
      best: Math.max(prevBest, prevStreak),
      misses: (Number(practice.misses) || 0) + 1,
      done: false,
      doneAt: null,
    };
  }
  const streak = prevStreak + 1;
  const best = Math.max(prevBest, streak);
  const done = streak >= target;
  return {
    ...practice,
    target,
    attempts,
    streak,
    best,
    misses: Number(practice.misses) || 0,
    done,
    doneAt: done ? practice.doneAt || new Date().toISOString() : null,
  };
}

export function nextFocusTag(currentTag) {
  const order = [...TAG_PRIORITY];
  for (const tag of PRACTICE_FOCUS_TAGS) {
    if (!order.includes(tag)) order.push(tag);
  }
  const idx = order.indexOf(currentTag);
  const nextIdx = idx >= 0 ? (idx + 1) % order.length : 0;
  return order[nextIdx];
}

export function describePractice(practice) {
  if (!practice) return '';
  const target = practice.target || PRACTICE_TARGET_STREAK;
  const focusName = practice.focus || practice.label || '同类错误';
  if (practice.done) {
    return `目标达成：连续 ${target} 手未再犯「${focusName}」`;
  }
  return `目标练习：${focusName} · 连续 ${practice.streak || 0}/${target} 手未再犯`;
}

export function createPracticeState(focusTag, target = PRACTICE_TARGET_STREAK, dimensions = null) {
  let focus = focusTag;
  let dimsInput = dimensions;
  if (focusTag && typeof focusTag === 'object' && !Array.isArray(focusTag)) {
    const spec = focusTag;
    focus = spec.focus ?? null;
    dimsInput = spec;
  }
  let dims = null;
  if (dimsInput && typeof dimsInput === 'object') {
    const normalized = normalizePracticeDimensions(dimsInput);
    dims = {
      ...normalized,
      label: dimsInput.label || null,
      hint: dimsInput.hint || null,
    };
  }
  return {
    focus: focus ?? null,
    target: Number(target) > 0 ? Number(target) : PRACTICE_TARGET_STREAK,
    streak: 0,
    attempts: 0,
    misses: 0,
    best: 0,
    done: false,
    doneAt: null,
    dimensions: dims,
    label: dims?.label || null,
  };
}

export const EARLY_FOCUS_POSITIONS = EARLY_POSITIONS;
