import { DISCLAIMER, EV_NOTE, OPPONENT_DEFAULTS, TAG_PRIORITY } from '../game/reference.js';
import { buildReviewLayers } from '../game/review.js';
import { aggregateHands, NO_TAG } from './stats.js';
import { isMistakeHand, mistakeLoss } from './mistakes.js';

export const ROUND_SIZE = 50;

const STREET_CN = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌' };
const ACTION_CN = { fold: '弃牌', check: '过牌', call: '跟注', bet: '下注', raise: '加注' };
const POSITION_ORDER = ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN/SB', 'BTN', 'SB', 'BB'];

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

function byTimeAsc(a, b) {
  return String(a?.timestamp || '').localeCompare(String(b?.timestamp || ''));
}

function fmtSignedEv(value) {
  const v = round1(Number.isFinite(value) ? value : 0);
  return `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1)}bb`;
}

function formatLoss(loss) {
  const v = round1(Math.abs(Number.isFinite(loss) ? loss : 0));
  return v > 0 ? `-${v.toFixed(1)}bb` : '0.0bb';
}

/* ---------- 轮次状态（roundIndex 存在手牌记录上，旧记录无该字段则忽略） ---------- */

export function isRoundHand(hand) {
  return !!hand && Number.isInteger(hand.roundIndex) && hand.roundIndex >= 1;
}

export function getRoundHands(hands = [], roundIndex) {
  return (hands || []).filter((h) => h.roundIndex === roundIndex).sort(byTimeAsc);
}

export function getRounds(hands = []) {
  const map = new Map();
  for (const h of hands || []) {
    if (!isRoundHand(h)) continue;
    if (!map.has(h.roundIndex)) map.set(h.roundIndex, []);
    map.get(h.roundIndex).push(h);
  }
  return [...map.entries()]
    .map(([index, list]) => {
      const sorted = list.slice().sort(byTimeAsc);
      const count = sorted.length;
      const closed = count >= ROUND_SIZE || sorted.some((h) => !!h.roundClosed);
      return { index, hands: sorted, count, closed };
    })
    .sort((a, b) => a.index - b.index);
}

export function getRoundState(hands = []) {
  const rounds = getRounds(hands);
  const last = rounds.length ? rounds[rounds.length - 1] : null;
  let currentRound = 1;
  let currentCount = 0;
  if (last) {
    if (last.closed) {
      currentRound = last.index + 1;
      currentCount = 0;
    } else {
      currentRound = last.index;
      currentCount = last.count;
    }
  }
  const completedRounds = rounds.filter((r) => r.closed);
  return {
    roundSize: ROUND_SIZE,
    currentRound,
    currentCount,
    rounds,
    completedRounds,
    lastCompletedRound: completedRounds.length ? completedRounds[completedRounds.length - 1] : null,
  };
}

export function pickRoundCloseTarget(hands = [], roundIndex) {
  const list = getRoundHands(hands, roundIndex);
  return list.length ? list[list.length - 1] : null;
}

/* ---------- 本轮重点 ---------- */

function countBy(list, getKey) {
  const map = new Map();
  for (const item of list) {
    const key = getKey(item);
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

function opponentName(type) {
  if (!type) return '';
  return OPPONENT_DEFAULTS[type]?.name || type;
}

function summarizePositions(list) {
  const map = countBy(list, (h) => h.position || null);
  const entries = [...map.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    const ia = POSITION_ORDER.indexOf(a[0]);
    const ib = POSITION_ORDER.indexOf(b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return {
    positions: entries.slice(0, 3).map(([pos]) => pos),
    positionShare: entries.length ? entries[0][1] / list.length : 0,
  };
}

function summarizeOpponent(list) {
  const map = countBy(list, (h) => h.opponentType || null);
  const entries = [...map.entries()].sort((a, b) => b[1] - a[1]);
  if (!entries.length) return { opponent: '', opponentShare: 0 };
  return { opponent: opponentName(entries[0][0]), opponentShare: entries[0][1] / list.length };
}

function summarizeTag(hands, tag) {
  const list = (hands || []).filter((h) => (h.tag || null) === tag);
  let lossRaw = 0;
  for (const h of list) lossRaw += mistakeLoss(h);
  const posInfo = summarizePositions(list);
  const oppInfo = summarizeOpponent(list);
  return {
    tag,
    list,
    count: list.length,
    loss: round1(lossRaw),
    positions: posInfo.positions,
    positionShare: posInfo.positionShare,
    opponent: oppInfo.opponent,
    opponentShare: oppInfo.opponentShare,
    positionsText: posInfo.positions.length ? posInfo.positions.join('/') : '未知位置',
  };
}

// 重点不只看出现次数：代价（EV 损失）为主，叠加次数与位置/对手集中度
function focusScore(m) {
  const base = m.loss + m.count * 0.5;
  return base * (1 + 0.15 * m.positionShare + 0.1 * m.opponentShare);
}

function buildFocusBasis(tag, m) {
  const { count, positionsText, loss, opponent } = m;
  const lossText = formatLoss(loss);
  const oppSuffix = opponent ? `（对手多为${opponent}）` : '';
  switch (tag) {
    case '翻前放宽':
      return `本轮在 ${positionsText} 用弱牌开池 ${count} 次，累计损失 ${lossText}${oppSuffix}`;
    case '跟注过多':
      return `本轮在 ${positionsText} 面对下注跟注偏多 ${count} 次，累计损失 ${lossText}${oppSuffix}`;
    case 'bluff 失控':
      return `本轮在 ${positionsText} 对${opponent || '低弃牌率对手'}用弱牌主动下注/加注 ${count} 次，累计损失 ${lossText}`;
    case '深筹码乱打':
      return `本轮在 200bb 深度卷入大底池 ${count} 次，累计损失 ${lossText}${oppSuffix}`;
    case '局选错':
      return `本轮在多鱼局用弱牌主动加注 ${count} 次（${positionsText}），累计损失 ${lossText}`;
    default:
      return `本轮触发「${tag}」${count} 次（${positionsText}），累计损失 ${lossText}${oppSuffix}`;
  }
}

function buildGoal(tag, m) {
  switch (tag) {
    case '翻前放宽':
      return `下一轮：${m.positionsText} 只用强度达标的牌开池`;
    case '跟注过多':
      return '下一轮：面对下注只用强度达标的牌跟注，弱牌直接弃牌';
    case 'bluff 失控':
      return `下一轮：对${m.opponent || '低弃牌率对手'}不做纯诈唬，只做价值下注`;
    case '深筹码乱打':
      return '下一轮：200bb 深度避免用中等牌卷入 60bb 以上大底池';
    case '局选错':
      return '下一轮：多鱼局只用强牌主动加注，不用弱牌抢池';
    default:
      return '下一轮：保持当前范围与尺度，避免新增错误标签';
  }
}

function pickFocus(hands = []) {
  const extraTags = [
    ...new Set((hands || []).map((h) => h.tag).filter((t) => t && !TAG_PRIORITY.includes(t))),
  ];
  const candidates = [];
  for (const tag of [...TAG_PRIORITY, ...extraTags]) {
    const m = summarizeTag(hands, tag);
    if (!m.count) continue;
    m.score = focusScore(m);
    candidates.push(m);
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-9) return b.score - a.score;
    const ra = TAG_PRIORITY.indexOf(a.tag);
    const rb = TAG_PRIORITY.indexOf(b.tag);
    return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
  });
  return candidates[0];
}

function buildFocus(hands, agg) {
  const best = pickFocus(hands);
  if (!best) {
    return {
      tag: null,
      title: '维持当前',
      count: 0,
      loss: 0,
      score: 0,
      positions: [],
      positionsText: '',
      opponent: '',
      basis: `本轮 ${hands.length} 手未触发错误标签，决策 EV 合计 ${fmtSignedEv(agg?.evTotal)}`,
      goal: buildGoal(null, null),
      clean: true,
    };
  }
  return {
    tag: best.tag,
    title: best.tag,
    count: best.count,
    loss: best.loss,
    score: round2(best.score),
    positions: best.positions,
    positionsText: best.positionsText,
    opponent: best.opponent,
    basis: buildFocusBasis(best.tag, best),
    goal: buildGoal(best.tag, best),
    clean: false,
  };
}

/* ---------- 3 手最值得复盘 ---------- */

export function summarizeHeroHistory(heroHistory = []) {
  return (heroHistory || [])
    .map((act) => {
      if (!act) return '';
      const parts = [
        STREET_CN[act.street] || act.street || '',
        ACTION_CN[act.type] || act.type || '',
      ];
      if (
        typeof act.amount === 'number' &&
        act.amount > 0 &&
        (act.type === 'bet' || act.type === 'raise' || act.type === 'call')
      ) {
        parts.push(`${round2(act.amount)}bb`);
      }
      return parts.filter(Boolean).join(' ');
    })
    .filter(Boolean)
    .join(' → ');
}

const DIRECTION_DEFAULT = {
  更紧: '这手应该是【更紧】的方向',
  更宽: '这手应该是【更宽】的方向',
  维持当前: '维持当前方向',
};

export function pickReviewHands(hands = [], limit = 3) {
  return (hands || [])
    .filter(isMistakeHand)
    .map((h) => {
      const loss = mistakeLoss(h);
      const wonButWrong = typeof h.evResult === 'number' && h.evResult > 0;
      return { hand: h, loss, wonButWrong };
    })
    .sort((a, b) => {
      if (b.loss !== a.loss) return b.loss - a.loss;
      if (a.wonButWrong !== b.wonButWrong) return a.wonButWrong ? -1 : 1;
      return byTimeAsc(a.hand, b.hand);
    })
    .slice(0, limit)
    .map(({ hand: h, loss, wonButWrong }) => {
      const review = buildReviewLayers(h);
      return {
        id: h.id || null,
        timestamp: h.timestamp || '',
        cards: Array.isArray(h.heroCards) ? h.heroCards.slice() : [],
        position: h.position || '',
        opponentType: h.opponentType || null,
        opponentName: opponentName(h.opponentType) || '未知对手',
        tag: h.tag || null,
        whatDone: summarizeHeroHistory(h.heroHistory) || '无行动线记录',
        shouldDo: h.directionLine || DIRECTION_DEFAULT[h.direction] || '—',
        reason: h.reason || '—',
        evEstimate: typeof h.evEstimate === 'number' && Number.isFinite(h.evEstimate) ? h.evEstimate : null,
        evResult: typeof h.evResult === 'number' && Number.isFinite(h.evResult) ? h.evResult : null,
        evSign: h.evSign || null,
        loss,
        wonButWrong,
        review,
        layers: review ? review.layers : [],
      };
    });
}

/* ---------- 与上一轮对比 ---------- */

function tagCounts(hands) {
  const map = new Map();
  for (const h of hands || []) {
    const tag = h.tag || NO_TAG;
    map.set(tag, (map.get(tag) || 0) + 1);
  }
  return map;
}

function tagStats(hands, tag) {
  let count = 0;
  let lossRaw = 0;
  for (const h of hands || []) {
    if ((h.tag || null) === tag) {
      count += 1;
      lossRaw += mistakeLoss(h);
    }
  }
  return { count, loss: round1(lossRaw) };
}

function buildComparison(currentHands, prevHands, currentFocus, curAgg) {
  if (!prevHands || !prevHands.length) return null;
  const prevAgg = aggregateHands(prevHands);
  const prevFocus = buildFocus(prevHands, prevAgg);
  const curFocus = currentFocus || buildFocus(currentHands, curAgg);

  const extraTags = [
    ...new Set(
      [...currentHands, ...prevHands]
        .map((h) => h.tag)
        .filter((t) => t && !TAG_PRIORITY.includes(t)),
    ),
  ];
  const curCounts = tagCounts(currentHands);
  const prevCounts = tagCounts(prevHands);
  const tags = [...TAG_PRIORITY, NO_TAG, ...extraTags]
    .map((label) => {
      const current = curCounts.get(label) || 0;
      const previous = prevCounts.get(label) || 0;
      return { label, current, previous, delta: current - previous };
    })
    .filter((row) => row.current > 0 || row.previous > 0);

  let focusCompare;
  if (prevFocus.tag) {
    const before = tagStats(prevHands, prevFocus.tag);
    const now = tagStats(currentHands, prevFocus.tag);
    let status = 'same';
    if (now.count === 0) status = 'improved';
    else if (now.loss < before.loss - 1e-9) status = 'improved';
    else if (now.loss > before.loss + 1e-9) status = 'worse';
    else if (now.count < before.count) status = 'improved';
    else if (now.count > before.count) status = 'worse';
    const statusText = status === 'improved' ? '改善' : status === 'worse' ? '变差' : '持平';
    focusCompare = {
      prevTag: prevFocus.tag,
      curTag: curFocus.tag,
      status,
      statusText,
      prevCount: before.count,
      prevLoss: before.loss,
      curCount: now.count,
      curLoss: now.loss,
      lossDelta: round1(now.loss - before.loss),
      countDelta: now.count - before.count,
      text: `上一轮重点「${prevFocus.tag}」：${before.count} 次 / ${formatLoss(before.loss)} → 本轮 ${now.count} 次 / ${formatLoss(now.loss)}`,
      focusChanged: curFocus.tag !== prevFocus.tag,
    };
  } else {
    const status = curFocus.tag ? 'worse' : 'same';
    const statusText = curFocus.tag ? '需关注' : '保持';
    focusCompare = {
      prevTag: null,
      curTag: curFocus.tag,
      status,
      statusText,
      prevCount: 0,
      prevLoss: 0,
      curCount: curFocus.tag ? curFocus.count : 0,
      curLoss: curFocus.tag ? curFocus.loss : 0,
      lossDelta: curFocus.tag ? curFocus.loss : 0,
      countDelta: curFocus.tag ? curFocus.count : 0,
      text: curFocus.tag
        ? `上一轮无重点问题，本轮出现「${curFocus.tag}」`
        : '上一轮无重点问题，本轮继续保持',
      focusChanged: !!curFocus.tag,
    };
  }

  return {
    prevHandCount: prevHands.length,
    curHandCount: currentHands.length,
    curEvTotal: curAgg.evTotal,
    prevEvTotal: prevAgg.evTotal,
    evDelta: round1(curAgg.evTotal - prevAgg.evTotal),
    curEvPositivePct: curAgg.evPositivePct,
    prevEvPositivePct: prevAgg.evPositivePct,
    curEvCount: curAgg.evCount,
    prevEvCount: prevAgg.evCount,
    tags,
    prevFocus: {
      tag: prevFocus.tag,
      title: prevFocus.title,
      basis: prevFocus.basis,
      count: prevFocus.count,
      loss: prevFocus.loss,
    },
    curFocus: {
      tag: curFocus.tag,
      title: curFocus.title,
      basis: curFocus.basis,
      count: curFocus.count,
      loss: curFocus.loss,
    },
    focusCompare,
  };
}

/* ---------- 轮次综合报告 ---------- */

export function buildRoundReport(roundIndex, currentHands = [], prevHands = null) {
  const hands = (currentHands || []).slice().sort(byTimeAsc);
  const agg = aggregateHands(hands);
  const focus = buildFocus(hands, agg);
  const reviewHands = pickReviewHands(hands, 3);
  const comparison = buildComparison(hands, prevHands, focus, agg);

  return {
    roundIndex,
    handCount: hands.length,
    disclaimer: DISCLAIMER,
    evNote: EV_NOTE,
    focus,
    reviewHands,
    goal: focus.goal,
    comparison,
    evTotal: agg.evTotal,
    evCount: agg.evCount,
    evPositiveCount: agg.evPositiveCount,
    evPositivePct: agg.evPositivePct,
    tagDistribution: agg.byTag.map((row) => ({ ...row })),
  };
}
