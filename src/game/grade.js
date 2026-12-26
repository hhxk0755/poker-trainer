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
