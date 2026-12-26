import { cardLabel } from './cards.js';

export const HAND_GRADE_LEVELS = {
  GOOD: 'good',
  WARN: 'warn',
  BAD: 'bad',
};

export const HAND_GRADE_META = {
  good: { level: 'good', icon: '✓', label: '打对了' },
  warn: { level: 'warn', icon: '⚠', label: '小问题' },
  bad: { level: 'bad', icon: '✗', label: '打错了' },
};

export const HAND_GRADE_SMALL_LOSS = -1.5;
export const HAND_GRADE_BIG_LOSS = -3;

const BIG_MISTAKE_FIX = {
  翻前放宽: '该弃牌',
  跟注过多: '该少跟',
  'bluff 失控': '该少诈唬',
  深筹码乱打: '该收着点',
  局选错: '该只拿强牌打',
};

const ACTION_WORDS = {
  fold: '弃牌',
  check: '过牌',
  call: '跟注',
  bet: '下注',
  raise: '加注',
};

export function getFeedbackEvEstimate(feedback) {
  if (!feedback) return null;
  if (typeof feedback === 'number' && Number.isFinite(feedback)) return feedback;
  if (typeof feedback.estimate === 'number' && Number.isFinite(feedback.estimate)) {
    return feedback.estimate;
  }
  const ev = feedback.ev;
  if (ev && typeof ev.estimate === 'number' && Number.isFinite(ev.estimate)) return ev.estimate;
  return null;
}

export function isBigMistake(feedback) {
  const estimate = getFeedbackEvEstimate(feedback);
  return estimate != null && estimate <= HAND_GRADE_BIG_LOSS;
}

export function buildBigMistakeOneLiner(feedback) {
  const fb = feedback || {};
  const position = fb.position || '';
  const cards = Array.isArray(fb.heroCards)
    ? fb.heroCards
    : Array.isArray(fb.hole)
      ? fb.hole
      : [];
  const cardText = cards.slice(0, 2).map((c) => cardLabel(c)).join('');
  const action = ACTION_WORDS[fb.heroAction || fb.action] || '';
  const direction = fb.direction || '';
  const fix =
    BIG_MISTAKE_FIX[fb.tag] ||
    (direction === '更紧'
      ? '该收着点'
      : direction === '更宽'
        ? '该放开点'
        : '该按标准打');
  const parts = [];
  if (position) parts.push(position);
  if (action) parts.push(cardText ? `用 ${cardText} ${action}` : action);
  else if (cardText) parts.push(`拿 ${cardText}`);
  if (!parts.length) return fix;
  return `${parts.join(' ')} → ${fix}`;
}

export function buildBigMistakeBadge(feedback) {
  if (!isBigMistake(feedback)) return null;
  const fb = feedback || {};
  const estimate = getFeedbackEvEstimate(fb);
  const evText = `-${Math.abs(estimate).toFixed(1)}bb`;
  const oneLiner = buildBigMistakeOneLiner(fb);
  const text = `✗ ${evText} 差`;
  return {
    isBig: true,
    level: 'bad',
    icon: '✗',
    label: '差',
    evText,
    text,
    badgeText: text,
    oneLiner,
    hint: oneLiner,
    title: `${text} · ${oneLiner}`,
  };
}

const TAG_BETTER_HINTS = {
  翻前放宽: '早位只用强度达标的牌开池，弱牌直接弃。',
  跟注过多: '面对下注只用够强的牌跟注，弱牌直接弃。',
  'bluff 失控': '对不爱弃牌的对手少诈唬，只做价值下注。',
  深筹码乱打: '深筹码别用中等牌卷入大底池。',
  局选错: '多鱼局只用强牌主动加注，别用弱牌抢池。',
};

function buildHint(feedback, tag, level) {
  const direction = feedback.direction || '';
  if (tag) {
    const base = TAG_BETTER_HINTS[tag] || feedback.reason || feedback.directionLine || '按参考方向调整。';
    const prefix = direction && direction !== '维持当前' ? `${direction}：` : '';
    return `更好的打法：${prefix}${base}`;
  }
  if (level === 'good') return '更好的打法：维持当前，保持现在的打法。';
  if (direction === '更宽') return '更好的打法：可以稍微放开点，多打一些达标的牌。';
  if (direction === '更紧') return '更好的打法：稍微收着点，只保留达标的牌。';
  return '更好的打法：按参考方向保持即可。';
}

export function buildHandGrade(feedback) {
  const fb = feedback || {};
  const tag = fb.tag || null;
  const ev = fb.ev || null;
  const estimate =
    ev && typeof ev.estimate === 'number' && Number.isFinite(ev.estimate) ? ev.estimate : null;

  let level;
  if (tag) {
    level =
      estimate != null && estimate > HAND_GRADE_SMALL_LOSS
        ? HAND_GRADE_LEVELS.WARN
        : HAND_GRADE_LEVELS.BAD;
  } else if (estimate == null) {
    level = HAND_GRADE_LEVELS.GOOD;
  } else if (estimate > 0) {
    level = HAND_GRADE_LEVELS.GOOD;
  } else {
    level = HAND_GRADE_LEVELS.WARN;
  }

  const meta = HAND_GRADE_META[level];
  const hint = buildHint(fb, tag, level);
  const evText =
    estimate == null
      ? ''
      : `${estimate >= 0 ? '+' : '-'}${Math.abs(estimate).toFixed(1)}bb`;

  return {
    level,
    icon: meta.icon,
    label: meta.label,
    tone: level,
    line: `${meta.icon} ${meta.label}`,
    tag,
    direction: fb.direction || '',
    estimate,
    evText,
    hint,
    disclaimer: '方向性估算，非 solver 精确值',
  };
}
