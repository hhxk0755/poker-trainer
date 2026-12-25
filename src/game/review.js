import {
  DISCLAIMER,
  EV_NOTE,
  OPPONENT_DEFAULTS,
  OPPONENT_COUNTER_CARDS,
  EXPLOIT_DIRECTIONS,
  EXPLOIT_TEXT,
  POSITION_DIR_TEXT,
  BET_SIZING,
  getTagDefinition,
  getPreflopDirection,
  getPositionDirection,
  normalizeTableSize,
} from './reference.js';

const STREET_CN = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌' };
const STREET_INDEX = { preflop: 1, flop: 2, turn: 3, river: 4 };
const ACTION_CN = { fold: '弃牌', check: '过牌', call: '跟注', bet: '下注', raise: '加注' };

const ORIGIN = {
  record: { origin: 'record', originLabel: '手牌记录' },
  derived: { origin: 'derived', originLabel: '记录推导' },
  supplement: { origin: 'supplement', originLabel: '补充参考（非本手记录）' },
  action: { origin: 'derived', originLabel: '行动建议（记录推导）' },
};

export const EV_CAUSES = ['范围', '尺度', '频率'];

export const REVIEW_LAYER_DEFS = [
  { id: 'scene', index: 1, title: '场景还原' },
  { id: 'decision', index: 2, title: '主决策点' },
  { id: 'evCause', index: 3, title: 'EV 归因' },
  { id: 'counter', index: 4, title: '对手角色对策' },
  { id: 'baseline', index: 5, title: '基线 vs 剥削' },
  { id: 'fix', index: 6, title: '可执行修正' },
];

const TAG_CAUSE = {
  翻前放宽: '范围',
  跟注过多: '范围',
  'bluff 失控': '频率',
  深筹码乱打: '尺度',
  局选错: '范围',
};

const round1 = (n) => Math.round(n * 10) / 10;

function fmtAmount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(n * 100) / 100);
}

function actionText(act) {
  if (!act) return '未记录';
  const type = act.type || '';
  const cn = ACTION_CN[type] || type || '行动';
  let text = cn;
  if ((type === 'bet' || type === 'raise' || type === 'call') && Number(act.amount) > 0) {
    text += ` ${fmtAmount(act.amount)}bb`;
  }
  if (type === 'raise' && act.facingRaise) return `面对加注 ${text}`;
  if ((type === 'call' || type === 'fold') && act.facingBet) return `面对下注 ${text}`;
  return text;
}

function heroHistoryLine(heroHistory) {
  return (heroHistory || [])
    .filter(Boolean)
    .map((act) => {
      const parts = [STREET_CN[act.street] || act.street || '', ACTION_CN[act.type] || act.type || ''];
      if (
        Number(act.amount) > 0 &&
        (act.type === 'bet' || act.type === 'raise' || act.type === 'call')
      ) {
        parts.push(`${fmtAmount(act.amount)}bb`);
      }
      return parts.filter(Boolean).join(' ');
    })
    .filter(Boolean)
    .join(' → ');
}

function recordedActionLine(hand) {
  const actions = Array.isArray(hand.actions) ? hand.actions.filter(Boolean) : [];
  if (actions.length) {
    return { text: actions.join(' → '), source: 'actions', sourceLabel: '手牌记录' };
  }
  const heroLine = heroHistoryLine(hand.heroHistory);
  if (heroLine) {
    return { text: heroLine, source: 'heroHistory', sourceLabel: 'Hero 行动摘要（记录推导）' };
  }
  return { text: '未记录', source: 'none', sourceLabel: '未记录' };
}

/* ---------- 1. 场景还原 ---------- */

function buildScene(hand, opponentName) {
  const tableSize = normalizeTableSize(hand.tableSize);
  const rawDepth = hand.stackDepth;
  const stackDepth =
    rawDepth != null && Number.isFinite(Number(rawDepth)) && Number(rawDepth) > 0
      ? Number(rawDepth)
      : null;
  const rawPot = hand.potFinal;
  const potFinal =
    rawPot != null && Number.isFinite(Number(rawPot)) && Number(rawPot) >= 0 ? Number(rawPot) : null;
  let spr = null;
  let sprText = '未记录';
  if (stackDepth != null && potFinal != null && potFinal > 0) {
    spr = round1(stackDepth / potFinal);
    sprText = `约 ${spr}（推算：起始 ${stackDepth}bb ÷ 最终底池 ${fmtAmount(potFinal)}bb，非记录值）`;
  } else if (stackDepth != null) {
    sprText = '未记录（缺少最终底池）';
  }
  const line = recordedActionLine(hand);
  const pos = hand.position || '未记录';
  const depthText = stackDepth != null ? `${stackDepth}bb` : '未记录';
  const potText = potFinal != null ? `${fmtAmount(potFinal)}bb` : '未记录';

  return {
    ...ORIGIN.record,
    tableSize,
    tableSizeText: `${tableSize}-max`,
    position: pos,
    stackDepth,
    stackDepthText: depthText,
    potFinal,
    potFinalText: potText,
    spr,
    sprText,
    opponentType: hand.opponentType || null,
    opponentName: opponentName || '未记录',
    actionLine: line.text,
    actionLineSource: line.sourceLabel,
    rows: [
      { label: '桌型', value: `${tableSize}-max` },
      { label: '位置', value: pos },
      { label: '筹码深度', value: depthText },
      { label: '最终底池', value: potText },
      { label: 'SPR', value: sprText },
      { label: '对手类型', value: opponentName || '未记录' },
    ],
  };
}

/* ---------- 2. 主决策点 ---------- */

function pickKeyAction(hand) {
  const hh = Array.isArray(hand.heroHistory) ? hand.heroHistory.filter(Boolean) : [];
  if (!hh.length) return null;
  const tag = hand.tag || null;
  const indexed = hh.map((act, index) => ({ act, index }));
  const aggr = indexed.filter((x) => x.act.type === 'bet' || x.act.type === 'raise');
  const weakAggr = aggr.filter((x) => {
    const strength = Number(x.act.strength);
    const threshold = x.act.street === 'preflop' ? 34 : 40;
    return Number.isFinite(strength) && strength < threshold;
  });
  const calls = indexed.filter((x) => x.act.type === 'call' && x.act.facingBet);
  const weakCalls = calls.filter((x) => {
    const strength = Number(x.act.strength);
    const threshold = x.act.street === 'preflop' ? 42 : 46;
    return Number.isFinite(strength) && strength < threshold;
  });

  let picked = null;
  if (tag === '翻前放宽' || tag === '局选错') {
    picked =
      aggr.find((x) => x.act.street === 'preflop') ||
      indexed.find((x) => x.act.type !== 'check') ||
      indexed[0];
  } else if (tag === 'bluff 失控') {
    picked = weakAggr.length
      ? weakAggr[weakAggr.length - 1]
      : aggr.length
        ? aggr[aggr.length - 1]
        : indexed[indexed.length - 1];
  } else if (tag === '跟注过多') {
    picked = weakCalls.length
      ? weakCalls[weakCalls.length - 1]
      : calls.length
        ? calls[calls.length - 1]
        : indexed[indexed.length - 1];
  } else if (tag === '深筹码乱打') {
    picked = aggr.length
      ? aggr.reduce(
          (best, cur) => ((Number(cur.act.amount) || 0) >= (Number(best.act.amount) || 0) ? cur : best),
          aggr[0],
        )
      : indexed[indexed.length - 1];
  } else {
    const meaningful = indexed.filter((x) => x.act.type !== 'check');
    const pool = meaningful.length ? meaningful : indexed;
    picked = pool.reduce((best, cur) => {
      const bs = Number(best.act.strength);
      const cs = Number(cur.act.strength);
      const bv = Number.isFinite(bs) ? bs : 999;
      const cv = Number.isFinite(cs) ? cs : 999;
      return cv <= bv ? cur : best;
    }, pool[0]);
  }

  if (!picked) return null;
  return { act: picked.act, index: picked.index, street: picked.act.street || 'preflop' };
}

function tagNegativeSource(tag, ctx) {
  switch (tag) {
    case '翻前放宽':
      return `翻前开池范围过宽（${ctx.pos || '早位'} 属于早位，牌力低于该位置开池门槛）`;
    case '跟注过多':
      return '面对下注继续范围过宽（跟注偏多且包含弱牌）';
    case 'bluff 失控':
      return `对低弃牌率对手（${ctx.opponentName || '低弃牌率对手'}）诈唬频率过高`;
    case '深筹码乱打':
      return '200bb 深度下注/底池控制失控，卷入大底池';
    case '局选错':
      return '多鱼局用弱牌主动加注（范围与对手类型错配）';
    default:
      return '';
  }
}

function buildDecision(hand, ctx, evCause) {
  const key = pickKeyAction(hand);
  const tag = hand.tag || null;
  const evSource =
    tagNegativeSource(tag, ctx) ||
    `决策 EV 估算为负，主因在「${evCause.cause}」：${evCause.explanation}`;

  if (!key) {
    return {
      ...ORIGIN.derived,
      available: false,
      street: null,
      streetIndex: null,
      streetText: '未记录',
      actionType: null,
      actionText: '未记录',
      actionLine: '未记录',
      evSource,
      text: `主决策点未记录；负 EV 主要来源（只找一个）：${evSource}`,
    };
  }
  const street = key.street;
  const streetText = STREET_CN[street] || street;
  const streetIndex = STREET_INDEX[street] || 1;
  const actText = actionText(key.act);
  return {
    ...ORIGIN.derived,
    available: true,
    street,
    streetIndex,
    streetText,
    actionType: key.act.type || null,
    actionText: actText,
    actionLine: `${streetText} ${actText}`,
    evSource,
    text: `第 ${streetIndex} 街（${streetText}），动作：${actText}。本手负 EV 主要来源（只找一个）：${evSource}`,
  };
}

/* ---------- 3. EV 归因 ---------- */

function sizingVerdictFromHistory(hh) {
  const aggr = (hh || []).filter((x) => x && (x.type === 'bet' || x.type === 'raise'));
  if (!aggr.length) return null;
  const act = aggr[aggr.length - 1];
  const rec = BET_SIZING.recommended;
  if (act.street === 'preflop' && !act.facingRaise) {
    if (Number(act.amount) < rec.open.minBb) {
      return {
        verdict: '偏小',
        detail: `翻前开池 ${fmtAmount(act.amount)}bb，低于参考 ${rec.open.text}`,
      };
    }
    if (Number(act.amount) > rec.open.maxBb) {
      return {
        verdict: '偏大',
        detail: `翻前开池 ${fmtAmount(act.amount)}bb，高于参考 ${rec.open.text}`,
      };
    }
    return null;
  }
  if (act.street === 'preflop' && act.facingRaise) {
    const prev = Number(act.prevBet) || 0;
    if (prev > 0) {
      const mult = Number(act.amount) / prev;
      if (mult < rec.threeBet.minMult) {
        return {
          verdict: '偏小',
          detail: `翻前 3-bet 为开池的 ${round1(mult)} 倍，低于参考 ${rec.threeBet.text}`,
        };
      }
      if (mult > rec.threeBet.maxMult) {
        return {
          verdict: '偏大',
          detail: `翻前 3-bet 为开池的 ${round1(mult)} 倍，高于参考 ${rec.threeBet.text}`,
        };
      }
    }
    return null;
  }
  const basePot = Number(act.potBefore) > 0 ? Number(act.potBefore) : 1;
  const extra =
    act.type === 'raise'
      ? Math.max(0, Number(act.amount) - (Number(act.prevBet) || 0))
      : Number(act.amount);
  const ratio = extra / basePot;
  const isValue = Number(act.strength) >= 62;
  const ref = isValue ? rec.value : Number(act.strength) < 40 ? rec.bluff : rec.cbet;
  if (ratio < ref.minFrac) {
    return {
      verdict: '偏小',
      detail: `翻后下注约 ${Math.round(ratio * 100)}% 池，低于参考 ${ref.text}`,
    };
  }
  if (ratio > ref.maxFrac) {
    return {
      verdict: '偏大',
      detail: `翻后下注约 ${Math.round(ratio * 100)}% 池，高于参考 ${ref.text}`,
    };
  }
  return null;
}

function tagCauseExplanation(tag, ctx) {
  switch (tag) {
    case '翻前放宽':
      return `开池范围过宽：${ctx.pos || '当前'} 属于早位，牌力低于该位置开池门槛，长期容易被后位压制。`;
    case '跟注过多':
      return '继续范围过宽：面对下注跟注偏多且包含弱牌，应按牌力与赔率收紧继续范围。';
    case 'bluff 失控':
      return `诈唬频率过高：${ctx.opponentName || '低弃牌率对手'}弃牌率低，仍用弱牌主动下注/加注，应把诈唬砍半甚至归零。`;
    case '深筹码乱打':
      return '下注尺度与底池控制失控：200bb 深度把底池滚到 60bb 以上，中等牌力不该承担这么大底池。';
    case '局选错':
      return '主动加注范围过宽且对象错配：多鱼局应只用强牌主动加注。';
    default:
      return '';
  }
}

function buildEvCause(hand, ctx) {
  const tag = hand.tag || null;
  const hh = Array.isArray(hand.heroHistory) ? hand.heroHistory.filter(Boolean) : [];
  let cause = '范围';
  let explanation = '';
  if (tag && TAG_CAUSE[tag]) {
    cause = TAG_CAUSE[tag];
    explanation = tagCauseExplanation(tag, ctx);
  } else {
    const sizing = sizingVerdictFromHistory(hh);
    if (sizing) {
      cause = '尺度';
      explanation = `下注尺度${sizing.verdict}：${sizing.detail}，应回到参考尺度区间。`;
    } else {
      const callsFacing = hh.filter((x) => x.type === 'call' && x.facingBet).length;
      const aggrs = hh.filter((x) => x.type === 'bet' || x.type === 'raise').length;
      if (callsFacing >= 2 || aggrs >= 2) {
        cause = '频率';
        explanation = '行动频率偏高：同一手牌多次跟注或多次主动下注，整体频率需要收紧。';
      } else {
        cause = '范围';
        explanation = '范围选择偏差：用牌强度与位置/对手不匹配，应优先收紧入池与继续范围。';
      }
    }
  }
  return {
    ...ORIGIN.derived,
    cause,
    causes: EV_CAUSES.slice(),
    options: EV_CAUSES.map((label) => ({ id: label, label, selected: label === cause })),
    explanation,
    note: EV_NOTE,
    disclaimer: DISCLAIMER,
    recordDirection: hand.direction || null,
    recordDirectionLine: hand.directionLine || '',
    recordReason: hand.reason || '',
  };
}

/* ---------- 4. 对手角色对策 ---------- */

function buildCounter(hand, ctx, card) {
  const type = hand.opponentType || null;
  if (!card) {
    return {
      ...ORIGIN.supplement,
      available: false,
      type,
      opponentType: type,
      name: ctx.opponentName,
      role: type ? (type === 'pro' ? 'strong' : 'weak') : 'unknown',
      roleLabel: type === 'pro' ? '对强对手（pro）' : '未记录对手类型',
      classText: type === 'pro' ? '对强对手' : '未知',
      coreFeature: '未记录对手类型，无法匹配对策卡。',
      preflop: '—',
      postflop: '—',
      deepStack: '—',
      mantra: '—',
      points: [],
      disclaimer: DISCLAIMER,
    };
  }
  return {
    ...ORIGIN.supplement,
    available: true,
    type: card.id,
    opponentType: card.id,
    name: card.name,
    role: card.role,
    roleLabel: card.role === 'strong' ? '对强对手（pro）' : '对弱对手（4 类鱼）',
    classText: card.role === 'strong' ? '对强对手' : '对弱对手',
    coreFeature: card.coreFeature,
    preflop: card.preflop,
    postflop: card.postflop,
    deepStack: card.deepStack,
    mantra: card.mantra,
    points: card.points.slice(),
    color: card.color,
    disclaimer: card.disclaimer || DISCLAIMER,
  };
}

/* ---------- 5. 基线 vs 剥削 ---------- */

function buildBaseline(hand, ctx) {
  const pos = hand.position || null;
  const preDir = pos ? getPreflopDirection(pos, ctx.tableSize) : null;
  const posDir = pos ? getPositionDirection(pos, ctx.tableSize) : 'standard';
  const posDirText = POSITION_DIR_TEXT[posDir] || '标准';
  const tag = hand.tag || null;
  const openFreq = preDir ? preDir.openFreq : null;
  const openThreshold = preDir ? preDir.openThreshold : null;
  const dir = hand.direction || null;
  const posText = pos ? `${pos}（${posDirText}位置）` : '当前记录未保存位置';

  let gtoDirection = '';
  if (tag === '翻前放宽' && openFreq != null) {
    const firstStrength = hand.heroHistory?.[0]?.strength;
    gtoDirection = `更紧：${posText}翻前开池参考约 ${openFreq}%（${DISCLAIMER}），本手牌力约 ${firstStrength ?? '未记录'}，低于开池门槛 ${openThreshold}。`;
  } else if (tag === '跟注过多') {
    gtoDirection = '面对下注更紧：只用强度达标的牌继续，弱牌直接弃牌，不因对手宽而放宽跟注。';
  } else if (tag === 'bluff 失控') {
    gtoDirection = `不做纯诈唬：对低弃牌率对手以价值下注为主，诈唬频率方向性收紧（${DISCLAIMER}）。`;
  } else if (tag === '深筹码乱打') {
    gtoDirection = `控制底池：200bb 深度避免用中等牌卷入 60bb 以上大底池，下注尺度方向性收紧（${DISCLAIMER}）。`;
  } else if (tag === '局选错') {
    gtoDirection = `按位置与牌力决策：多鱼局也不应用弱牌主动加注，主动加注频率方向性收紧（${DISCLAIMER}）。`;
  } else if (openFreq != null) {
    const dirText = dir || '维持当前';
    gtoDirection = `${posText}翻前开池参考约 ${openFreq}%（${DISCLAIMER}）；GTO 基线方向：${dirText === '维持当前' ? '维持标准范围与尺度' : dirText}。`;
  } else {
    const dirText = dir || '维持当前';
    gtoDirection = `GTO 基线方向：${dirText === '维持当前' ? '维持标准范围与尺度' : dirText}（${DISCLAIMER}）。`;
  }

  const type = hand.opponentType || null;
  const card = type ? OPPONENT_COUNTER_CARDS[type] || null : null;
  const isStrong = type === 'pro';
  const exploitKey = EXPLOIT_DIRECTIONS[type] || 'value-wider-no-bluff';
  const exploitText = EXPLOIT_TEXT[exploitKey] || '';
  const exploitBadge = '剥削偏离，非 GTO 基线';
  let opponentClass = 'unknown';
  let opponentClassText = '对手类型未记录';
  let exploitLabel = '剥削方向';
  let exploitDirection = '';
  let exploitNote = '';

  if (isStrong) {
    opponentClass = 'strong';
    opponentClassText = '对强对手（pro）';
    exploitLabel = '对强对手的剥削方向（pro）';
    exploitDirection = '按 GTO 基线打、别偏离：他防守很平衡，不做鱼型剥削。';
    exploitNote = `对强对手：以 GTO 基线为主；「${exploitBadge}」仅在有明确证据时使用，本手不主动偏离。`;
  } else if (type) {
    opponentClass = 'weak';
    opponentClassText = '对弱对手（4 类鱼）';
    exploitLabel = `对弱对手的剥削方向（${ctx.opponentName}）`;
    exploitDirection = `${exploitText}${card?.mantra ? `；口诀：${card.mantra}` : ''}`;
    exploitNote = `对弱对手：优先执行剥削方向；该方向为「${exploitBadge}」。`;
  } else {
    exploitDirection = '对手类型未记录，暂按 GTO 基线执行，不做针对性剥削偏离。';
    exploitNote = `未记录对手类型；「${exploitBadge}」暂不适用，先回到基线。`;
  }

  return {
    ...ORIGIN.supplement,
    gtoDirection,
    opponentClass,
    opponentClassText,
    exploitLabel,
    exploitDirection,
    exploitBadge,
    exploitNote,
    disclaimer: DISCLAIMER,
  };
}

/* ---------- 6. 可执行修正 ---------- */

function nextRuleForTag(tag, ctx, hand) {
  switch (tag) {
    case '翻前放宽':
      return `${ctx.pos || '当前'} 只用强度达标的牌开池（早位收紧）`;
    case '跟注过多':
      return '面对下注只用强度达标的牌跟注，弱牌直接弃牌';
    case 'bluff 失控':
      return `对${ctx.opponentName || '低弃牌率对手'}不做纯诈唬，只做价值下注`;
    case '深筹码乱打':
      return '200bb 深度避免用中等牌卷入 60bb 以上大底池';
    case '局选错':
      return '多鱼局只用强牌主动加注，不用弱牌抢池';
    default:
      if (hand.direction === '更宽') return '在强度达标时更宽地入池，别漏掉正 EV 机会';
      if (hand.direction === '更紧') return '稍微收紧当前范围，只保留强度达标的牌';
      return '保持当前范围与尺度，避免新增错误标签';
  }
}

function buildFix(hand, ctx, evCause) {
  const tag = hand.tag || null;
  const nextRule = nextRuleForTag(tag, ctx, hand);
  const tagDef = tag ? getTagDefinition(tag) : null;
  const tagRule = hand.tagInfo?.rule || tagDef?.rule || '';
  const key = pickKeyAction(hand);
  let summary;
  if (key) {
    const street = key.street || 'preflop';
    const streetText = STREET_CN[street] || street;
    const streetIndex = STREET_INDEX[street] || 1;
    summary = `第 ${streetIndex} 街（${streetText}）${actionText(key.act)} 是本手主要负 EV 来源（${evCause.cause}层面）；下次规则：${nextRule}。`;
  } else {
    summary = `记录方向：${hand.directionLine || hand.direction || '未记录'}；下次规则：${nextRule}。`;
  }
  return {
    ...ORIGIN.action,
    nextRule,
    tag,
    tagText: tag || '无标签',
    tagRule,
    tagSingle: true,
    tagNote: '错误标签（单选，每手最多 1 个）',
    summary,
    oneLine: summary,
  };
}

/* ---------- 六层复盘汇总 ---------- */

export function buildReviewLayers(hand) {
  if (!hand) return null;
  const tableSize = normalizeTableSize(hand.tableSize);
  const type = hand.opponentType || null;
  const card = type ? OPPONENT_COUNTER_CARDS[type] || null : null;
  const opponentName =
    card?.name || (type ? OPPONENT_DEFAULTS[type]?.name : null) || '未记录';
  const ctx = { pos: hand.position || null, opponentName, tableSize, card };

  const scene = buildScene(hand, opponentName);
  const evCause = buildEvCause(hand, ctx);
  const decision = buildDecision(hand, ctx, evCause);
  const counter = buildCounter(hand, ctx, card);
  const baseline = buildBaseline(hand, ctx);
  const fix = buildFix(hand, ctx, evCause);

  const recorded = {
    position: hand.position || null,
    tableSize,
    stackDepth: hand.stackDepth ?? null,
    potFinal: hand.potFinal ?? null,
    opponentType: type,
    opponentName: opponentName !== '未记录' ? opponentName : null,
    heroCards: Array.isArray(hand.heroCards) ? hand.heroCards.slice() : [],
    tag: hand.tag || null,
    evSign: hand.evSign || null,
    evEstimate:
      typeof hand.evEstimate === 'number' && Number.isFinite(hand.evEstimate) ? hand.evEstimate : null,
    evResult:
      typeof hand.evResult === 'number' && Number.isFinite(hand.evResult) ? hand.evResult : null,
    userJudgment: hand.userJudgment || '',
  };

  return {
    handId: hand.id || null,
    recorded,
    disclaimer: DISCLAIMER,
    evNote: EV_NOTE,
    scene,
    decision,
    evCause,
    counter,
    baseline,
    fix,
    layers: [
      { ...REVIEW_LAYER_DEFS[0], ...scene, data: scene },
      { ...REVIEW_LAYER_DEFS[1], ...decision, data: decision },
      { ...REVIEW_LAYER_DEFS[2], ...evCause, data: evCause },
      { ...REVIEW_LAYER_DEFS[3], ...counter, data: counter },
      { ...REVIEW_LAYER_DEFS[4], ...baseline, data: baseline },
      { ...REVIEW_LAYER_DEFS[5], ...fix, data: fix },
    ],
  };
}

export const buildSixLayerReview = buildReviewLayers;
