const TIGHTER = '更紧';
const WIDER = '更宽';

/* ---------- 五类对手的大白话口诀 ---------- */

export const PLAIN_OPPONENT_TIPS = {
  'calling-station': {
    name: '跟注站',
    trait: '几乎不弃牌',
    mantra: '跟注站几乎不弃牌——只拿好牌打，别诈唬。',
    tighter: '只拿好牌打，没好牌就弃，别指望他吓跑。',
    wider: '好牌就多下注拿钱，可以多打一点。',
    keep: '好牌就下注拿钱，其他别乱来。',
  },
  fish: {
    name: '疯鱼',
    trait: '他很疯，爱下注加注',
    mantra: '疯鱼很疯——少诈唬，让他打，你只跟强牌。',
    tighter: '少诈唬，让他打，你只跟强牌。',
    wider: '有强牌就多打，让他自己送钱。',
    keep: '少诈唬，让他打，你只跟强牌。',
  },
  'loose-passive': {
    name: '松被动',
    trait: '他爱跟但不凶',
    mantra: '松被动爱跟不凶——你主动下注压他，小赢也收。',
    tighter: '别乱跟，没好牌就弃；有牌就主动下注压他。',
    wider: '主动下注压他，中等牌也能多收一点。',
    keep: '主动下注压他，别光跟着他走。',
  },
  'tight-weak': {
    name: '紧弱',
    trait: '他容易弃牌',
    mantra: '紧弱容易弃牌——多偷他的盲注，多下注。',
    tighter: '他加注多半有牌，没好牌就弃。',
    wider: '多偷他的盲注，多下注。',
    keep: '多偷他的盲注，多下注。',
  },
  pro: {
    name: '职业玩家',
    trait: '他很平衡，会针对你',
    mantra: '职业玩家很平衡——按标准打法，别乱来。',
    tighter: '按标准打法收着点，别用弱牌硬上。',
    wider: '按标准打法，机会好可以稍微多打。',
    keep: '按标准打法，别乱来。',
  },
};

/* ---------- 5 个错误标签的白话解释 ---------- */

export const PLAIN_TAG_EXPLANATIONS = {
  '翻前放宽': '还没轮到你就用很弱的牌开打（该更挑牌）。',
  '跟注过多': '该弃不够强，一直跟（该更舍得弃）。',
  'bluff 失控': '拿烂牌硬装好牌吓人（该少诈唬，尤其对不弃牌的人）。',
  '深筹码乱打': '钱多的时候乱玩大底池（该更谨慎）。',
  '局选错': '在一堆鱼里还按对强手那样打（该换打法）。',
};

function getTip(type) {
  return PLAIN_OPPONENT_TIPS[type] || PLAIN_OPPONENT_TIPS['calling-station'];
}

function fmtAmount(value) {
  const n = Math.round(Math.abs(Number(value)) * 10) / 10;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function buildPlainFeedback(feedback) {
  const fb = feedback || {};
  const oppType = fb.mainOpponent?.type || 'calling-station';
  const tip = getTip(oppType);
  const oppName = fb.mainOpponent?.name || tip.name;
  const direction = fb.direction;
  const tag = fb.tag || null;
  const ev = fb.ev || null;

  const isTighter = direction === TIGHTER;
  const isWider = direction === WIDER;
  const advice = isTighter ? tip.tighter : isWider ? tip.wider : tip.keep;

  let headline;
  if (isTighter) {
    headline = `对手是${oppName}（${tip.trait}），这手你该收着点：${advice}`;
  } else if (isWider) {
    headline = `对手是${oppName}（${tip.trait}），这手你可以放开点：${advice}`;
  } else {
    headline = `对手是${oppName}（${tip.trait}），这手方向没问题，保持现在的打法。`;
  }

  const bullets = [];

  if (tag === '跟注过多') {
    const match = typeof fb.reason === 'string' ? fb.reason.match(/跟注了\s*(\d+)\s*次/) : null;
    const callPart = match ? `（跟了 ${match[1]} 次）` : '';
    bullets.push(
      `这手你跟注太多${callPart}——${oppName}会一直等到最后，弱牌不该跟；说白了就是${PLAIN_TAG_EXPLANATIONS[tag]}`,
    );
  } else if (tag) {
    const plainTag = PLAIN_TAG_EXPLANATIONS[tag] || `这手有个小毛病：${tag}。`;
    bullets.push(`这手的问题：${plainTag}`);
  } else {
    bullets.push('这手没有明显的大错，整体方向没问题。');
  }

  if (isTighter) {
    bullets.push(`下次记住：这手该收着点，少打少跟——对${oppName}，${advice}`);
  } else if (isWider) {
    bullets.push(`下次记住：这手可以放开点，多打多下注——对${oppName}，${advice}`);
  } else {
    bullets.push(`下次记住：这手打得没问题，保持就好——对${oppName}，${advice}`);
  }

  bullets.push(`对手口诀：${tip.mantra}`);

  if (ev) {
    const est = Number(ev.estimate);
    if (!Number.isNaN(est)) {
      const neutral = ev.directionText === '接近 0（中性）' || Math.abs(est) <= 0.2;
      if (neutral) {
        bullets.push('这手大概不赚不亏，影响不大。');
      } else if (est < 0) {
        bullets.push(`你这手是亏的打法（约亏 ${fmtAmount(est)} 个底池）。`);
      } else {
        bullets.push(`这手长期是赚的（约赚 ${fmtAmount(est)} 个底池）。`);
      }
    }
  }

  return { headline, bullets };
}
