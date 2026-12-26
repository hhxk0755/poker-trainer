import { EARLY_POSITIONS, TAG_PRIORITY, getPositions, normalizeTableSize } from './reference.js';

export const PRACTICE_TARGET_STREAK = 10;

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

export function getPracticePlan(focusTag, tableSize = 6) {
  const size = normalizeTableSize(tableSize);
  const def = PLAN_DEFS[focusTag] || null;
  const fallbackPositions = getPositions(size);
  const positions = def?.positions?.[size]?.length
    ? def.positions[size].slice()
    : fallbackPositions.slice();
  return {
    focus: focusTag || null,
    tableSize: size,
    positions,
    configPatch: { ...(def?.configPatch || {}) },
    label: def?.label || '通用场景',
    hint: def?.hint || '按当前重点发牌练习',
    target: PRACTICE_TARGET_STREAK,
  };
}

export function pickPracticeSeat(focusTag, tableSize = 6, rng = Math.random) {
  const plan = getPracticePlan(focusTag, tableSize);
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
  if (tag === practice.focus) {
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
  if (practice.done) {
    return `目标达成：连续 ${target} 手未再犯「${practice.focus}」`;
  }
  return `目标练习：${practice.focus} · 连续 ${practice.streak || 0}/${target} 手未再犯`;
}

export function createPracticeState(focusTag, target = PRACTICE_TARGET_STREAK) {
  return {
    focus: focusTag,
    target: Number(target) > 0 ? Number(target) : PRACTICE_TARGET_STREAK,
    streak: 0,
    attempts: 0,
    misses: 0,
    best: 0,
    done: false,
    doneAt: null,
  };
}

export const EARLY_FOCUS_POSITIONS = EARLY_POSITIONS;
