import {
  DISCLAIMER,
  EV_NOTE,
  DIRECTIONS,
  POSTFLOP_DIRECTIONS,
  POSTFLOP_POSITION_DIRECTIONS,
  EXPLOIT_DIRECTIONS,
  DEPTH_DIRECTIONS,
  DEPTH_FREQ_ADJ,
  EXPLOIT_FREQ_ADJ,
  TAG_RULES,
  TAG_PRIORITY,
  getTagDefinition,
  FEEDBACK_TEMPLATES,
  BET_SIZING,
  POSITION_DIR_TEXT,
  TABLE_SIZE_ADJUST_TEXT,
  OPPONENT_DEFAULTS,
  getPreflopDirection,
  getPositionDirection,
  getOpponentParams,
  getTableSizeAdjust,
  getCounterCard,
  normalizeTableSize,
  isEarlyPosition,
} from './reference.js';
import { fmtBb } from './engine.js';
import { buildBigMistakeBadge, buildHandGrade } from './grade.js';
import { classifyStartingHand } from './practice.js';

const STREET_CN = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌' };

export function summarizeResult(game) {
  if (game.handOverReason === 'fold') {
    const w = game.winners[0];
    if (w.seat === game.heroSeat) return `其他人都弃牌，你赢得底池 ${fmtBb(w.amount)}bb`;
    const hero = game.players[game.heroSeat];
    return `${hero.folded ? '你已弃牌' : '对手弃牌'}，${w.position} 赢得底池 ${fmtBb(w.amount)}bb`;
  }
  const parts = game.winners.map(
    (w) => `${w.position}${w.seat === game.heroSeat ? '(你)' : ''} 以「${w.hand}」赢得 ${fmtBb(w.amount)}bb`,
  );
  return `摊牌：${parts.join('；')}`;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

const EV_NEGATIVE_SEVERITY = {
  '翻前放宽': 1,
  '跟注过多': 1,
  'bluff 失控': 1.1,
  '深筹码乱打': 1.25,
  '局选错': 1.05,
};

const EV_TAG_REASONS = {
  '翻前放宽': '早位用低于开池门槛的牌开池，长期容易被后位压制，属于负 EV 决策。',
  '跟注过多': '面对下注跟注偏多且包含弱牌，长期会持续失血，属于负 EV 决策。',
  'bluff 失控': '对弃牌率低的对手诈唬，长期难以盈利，属于负 EV 决策。',
  '深筹码乱打': '200bb 深度卷入大底池，波动与损失被放大，属于负 EV 决策。',
  '局选错': '多鱼局用弱牌主动加注，方向偏离，属于负 EV 决策。',
};

function buildEvEvaluation({ hh, tag, direction, potFinal, heroNet }) {
  if (!hh || !hh.length) return null;

  const result = round2(heroNet);
  const resultText = `${result > 0 ? '+' : ''}${fmtBb(result)}bb`;

  let estimate;
  let directionText;
  let reason;

  if (tag && EV_NEGATIVE_SEVERITY[tag]) {
    const severity = EV_NEGATIVE_SEVERITY[tag];
    const raw = (1.0 + Math.max(0, potFinal) / 10) * severity;
    estimate = -Math.round(Math.min(8, raw) * 10) / 10;
    directionText = '负 EV';
    reason =
      EV_TAG_REASONS[tag] || `这手触发了「${tag}」错误标签，按方向性模型属于负 EV 决策。`;
  } else if (tag) {
    estimate = -1.0;
    directionText = '负 EV';
    reason = `这手触发了「${tag}」错误标签，按方向性模型属于负 EV 决策。`;
  } else if (direction === DIRECTIONS.WIDER || direction === DIRECTIONS.TIGHTER) {
    estimate = direction === DIRECTIONS.WIDER ? 0.2 : -0.2;
    directionText = '接近 0（中性）';
    reason =
      direction === DIRECTIONS.WIDER
        ? '这手参考方向偏宽，说明当前略偏紧、漏掉了一些小机会，但未触发错误标签，影响有限。'
        : '这手参考方向偏紧，说明当前略偏松，但未触发错误标签，影响有限。';
  } else {
    const raw = 0.3 + Math.max(0, potFinal) / 20;
    estimate = Math.round(Math.min(1.0, Math.max(0.3, raw)) * 10) / 10;
    directionText = '正 EV';
    reason = '打法方向与参考基本一致，没有触发错误标签，长期略偏正 EV。';
  }

  const sign = estimate >= 0 ? '+' : '-';
  const estimateText = `${sign}${Math.abs(estimate).toFixed(1)}bb`;
  const compareLine = `决策 EV vs 实际结果：${estimateText} vs ${resultText}`;

  return {
    sign,
    estimate,
    directionText,
    reason,
    note: EV_NOTE,
    result,
    resultText,
    compareLine,
    compare: compareLine,
  };
}

function analyzeSizing(hh) {
  const aggr = hh.filter((x) => x.type === 'bet' || x.type === 'raise');
  if (!aggr.length) return null;
  const act = aggr[aggr.length - 1];
  const streetCn = STREET_CN[act.street] || act.street;
  const what = act.type === 'bet' ? '下注' : '加注';
  const rec = BET_SIZING.recommended;
  let advice = '';
  let verdict = '合理';
  let ratioText = '';

  if (act.street === 'preflop' && !act.facingRaise) {
    advice = rec.open.text;
    if (act.amount < rec.open.minBb) verdict = '偏小';
    else if (act.amount > rec.open.maxBb) verdict = '偏大';
  } else if (act.street === 'preflop' && act.facingRaise) {
    advice = rec.threeBet.text;
    const prev = act.prevBet || 0;
    if (prev > 0) {
      const mult = act.amount / prev;
      ratioText = `${round1(mult)}× 开池`;
      if (mult < rec.threeBet.minMult) verdict = '偏小';
      else if (mult > rec.threeBet.maxMult) verdict = '偏大';
    } else {
      verdict = '可对照参考尺度';
    }
  } else {
    const basePot = act.potBefore > 0 ? act.potBefore : 1;
    const extra = act.type === 'raise' ? Math.max(0, act.amount - (act.prevBet || 0)) : act.amount;
    const ratio = extra / basePot;
    const isValue = act.strength >= 62;
    const ref = isValue ? rec.value : act.strength < 40 ? rec.bluff : rec.cbet;
    ratioText = `${Math.round(ratio * 100)}% 池`;
    advice = ref.text;
    if (ratio < ref.minFrac) verdict = '偏小';
    else if (ratio > ref.maxFrac) verdict = '偏大';
  }

  const line = FEEDBACK_TEMPLATES.sizing({
    streetCn,
    what,
    amount: fmtBb(act.amount),
    ratioText,
    advice,
    verdict,
  });
  return {
    street: act.street,
    type: act.type,
    label: `${streetCn}${what}`,
    amount: act.amount,
    ratioText,
    advice,
    verdict,
    line,
  };
}

function pickPostflopDir(hh, exploitDir) {
  const post = hh.filter((x) => x.street !== 'preflop');
  if (!post.length) return null;
  const postAggr = post.filter((x) => x.type === 'bet' || x.type === 'raise');
  const lastAggr = postAggr[postAggr.length - 1];
  if (lastAggr) {
    if (lastAggr.strength >= 62) return POSTFLOP_DIRECTIONS.value;
    if (exploitDir === 'more-bluff-steal') return POSTFLOP_DIRECTIONS.bluff;
    if (lastAggr.strength < 40) return POSTFLOP_DIRECTIONS.bluff;
    return POSTFLOP_DIRECTIONS.cbet;
  }
  if (post.some((x) => x.type === 'call' && x.facingBet)) return POSTFLOP_DIRECTIONS.facingBet;
  if (post.some((x) => x.type === 'fold')) return POSTFLOP_DIRECTIONS.facingBet;
  if (post.some((x) => x.type === 'check')) return POSTFLOP_DIRECTIONS.check;
  return null;
}

function heroInPosition(heroSeat, oppSeat, n) {
  if (n <= 0 || oppSeat == null) return false;
  if (n === 2) return heroSeat === 0;
  const order = (idx) => (idx - (n - 2) + n) % n;
  return order(heroSeat) > order(oppSeat);
}

export function buildFeedback(game, judgment = '') {
  const judgmentText = typeof judgment === 'string' ? judgment : '';
  const hero = game.players[game.heroSeat];
  const pos = hero.position;
  const stackDepth = game.config.stackDepth;
  const tableSize = normalizeTableSize(game.config.tableSize);
  const tableAdj = getTableSizeAdjust(tableSize);
  const activeOppPlayers = game.players.filter((p) => !p.isHero && !p.out);
  const oppPlayers = activeOppPlayers.length
    ? activeOppPlayers
    : game.players.filter((p) => !p.isHero);
  const mainOpp = oppPlayers.reduce((a, b) => (b.committed > a.committed ? b : a), oppPlayers[0]);
  const oppParams =
    getOpponentParams(mainOpp.type, tableSize) || OPPONENT_DEFAULTS['calling-station'];
  const oppName = oppParams.name;
  const counterCard = getCounterCard(mainOpp.type) || getCounterCard('calling-station');

  const hh = game.heroHistory || [];
  const firstPre = hh.find((x) => x.street === 'preflop') || null;
  const key = hh.find((x) => x.type !== 'check') || hh[0] || null;

  const preDirInfo = getPreflopDirection(pos, tableSize) || {
    direction: 'standard',
    openFreq: 20,
    openThreshold: 50,
    sizing: '2.5bb',
    note: '',
  };
  const posDir = getPositionDirection(pos, tableSize);
  const posDirText = POSITION_DIR_TEXT[posDir] || '标准';
  const depthDir = DEPTH_DIRECTIONS[String(stackDepth)] || 'standard';
  const exploitDir = EXPLOIT_DIRECTIONS[mainOpp.type] || 'value-wider-no-bluff';
  const openThr = preDirInfo.openThreshold;
  const stationLike = mainOpp.type === 'calling-station' || mainOpp.type === 'loose-passive';
  const isPro = mainOpp.type === 'pro';
  const isEarly = isEarlyPosition(pos, tableSize);

  const rules = TAG_RULES;
  const callsFacing = hh.filter((x) => x.type === 'call' && x.facingBet);
  const weakCalls = callsFacing.filter(
    (x) =>
      x.strength <
      (x.street === 'preflop'
        ? rules.callTooMuch.weakCallStrength.preflop
        : rules.callTooMuch.weakCallStrength.postflop),
  );
  const aggr = hh.filter((x) => x.type === 'raise' || x.type === 'bet');
  const bluffActs = aggr.filter(
    (x) =>
      x.strength <
      (x.street === 'preflop'
        ? rules.bluffOutOfControl.strength.preflop
        : rules.bluffOutOfControl.strength.postflop),
  );
  const weakAggr = aggr.filter((x) =>
    x.street === 'preflop' ? x.strength < openThr : x.strength < rules.wrongTable.weakAggrPostflop,
  );
  const preOpened = !!(firstPre && firstPre.type === 'raise' && !firstPre.facingRaise);

  const preflopLoose = isEarly && preOpened && firstPre.strength < openThr;
  const callThreshold = rules.callTooMuch.thresholds[mainOpp.type] ?? rules.callTooMuch.defaultThreshold;
  const callTooMuch =
    callsFacing.length >= callThreshold &&
    (weakCalls.length > 0 || callsFacing.length > callThreshold);
  const bluffOut =
    bluffActs.length > 0 && rules.bluffOutOfControl.targetTypes.includes(mainOpp.type);
  const deepStackSpew =
    stackDepth === rules.deepStackSpew.stackDepth &&
    game.potFinal >= rules.deepStackSpew.minPot &&
    hero.committed >= rules.deepStackSpew.minHeroCommitted;
  const fishyCount = oppPlayers.filter((p) => rules.wrongTable.fishyTypes.includes(p.type)).length;
  const wrongTable = fishyCount >= rules.wrongTable.minFishyOpponents && weakAggr.length > 0;

  const tagFlags = {
    [rules.preflopLoose.label]: preflopLoose,
    [rules.callTooMuch.label]: callTooMuch,
    [rules.bluffOutOfControl.label]: bluffOut,
    [rules.deepStackSpew.label]: deepStackSpew,
    [rules.wrongTable.label]: wrongTable,
  };
  const tag = TAG_PRIORITY.find((label) => tagFlags[label]) || null;
  const tagDef = tag ? getTagDefinition(tag) : null;

  let direction = DIRECTIONS.KEEP;
  let reason = '';

  if (preflopLoose) {
    direction = DIRECTIONS.TIGHTER;
    if (isPro) {
      reason = FEEDBACK_TEMPLATES.reasons.proPreflopLoose({
        pos,
        strength: firstPre.strength,
        threshold: openThr,
      });
    } else {
      reason = FEEDBACK_TEMPLATES.reasons.earlyLooseOpen({
        pos,
        strength: firstPre.strength,
        threshold: openThr,
      });
    }
  } else if (bluffActs.length > 0 && stationLike) {
    direction = DIRECTIONS.TIGHTER;
    const act = bluffActs[bluffActs.length - 1];
    const what = act.type === 'bet' ? '下注' : '加注';
    reason = FEEDBACK_TEMPLATES.reasons.bluffVsStation({
      oppName,
      fold: oppParams.fold,
      streetCn: STREET_CN[act.street] || act.street,
      what,
    });
  } else if (weakCalls.length > 0 || callsFacing.length >= 2) {
    direction = DIRECTIONS.TIGHTER;
    reason = FEEDBACK_TEMPLATES.reasons.tooManyCalls({
      calls: callsFacing.length,
      weakCalls: weakCalls.length,
      oppName,
      vpip: oppParams.vpip,
    });
  } else if (preOpened && firstPre.strength < openThr && posDir !== 'tight') {
    if (exploitDir === 'more-bluff-steal') {
      direction = DIRECTIONS.WIDER;
      reason = FEEDBACK_TEMPLATES.reasons.stealVsTightWeak({
        folded: oppParams.fold,
        pos,
      });
    } else if (isPro) {
      direction = DIRECTIONS.TIGHTER;
      reason = FEEDBACK_TEMPLATES.reasons.proPreflopLoose({
        pos,
        strength: firstPre.strength,
        threshold: openThr,
      });
    } else if (stationLike) {
      direction = DIRECTIONS.TIGHTER;
      reason = FEEDBACK_TEMPLATES.reasons.openVsStation({
        oppName,
        folded: oppParams.fold,
      });
    } else {
      direction = DIRECTIONS.TIGHTER;
      reason = FEEDBACK_TEMPLATES.reasons.openLooseGeneric({
        oppName,
        vpip: oppParams.vpip,
        raisePct: oppParams.raise,
        strength: firstPre.strength,
        pos,
      });
    }
  } else if (firstPre && firstPre.type === 'fold') {
    if (!firstPre.facingRaise) {
      if (posDir === 'tight') {
        if (firstPre.strength >= openThr + 4) {
          direction = DIRECTIONS.WIDER;
          reason = FEEDBACK_TEMPLATES.reasons.foldEarlyCouldWiden({
            pos,
            strength: firstPre.strength,
            threshold: openThr,
          });
        } else {
          direction = DIRECTIONS.KEEP;
          reason = FEEDBACK_TEMPLATES.reasons.foldEarlyOk({ pos, strength: firstPre.strength });
        }
      } else {
        direction = DIRECTIONS.WIDER;
        reason = FEEDBACK_TEMPLATES.reasons.foldLateCouldWiden({
          pos,
          posDirText,
          oppName,
          folded: oppParams.fold,
        });
      }
    } else {
      const cheapDefend = pos === 'BB' && firstPre.toCall <= 2.5;
      if (firstPre.strength >= 56 || (cheapDefend && firstPre.strength >= 44)) {
        if (isPro) {
          direction = DIRECTIONS.KEEP;
          reason = FEEDBACK_TEMPLATES.reasons.proFoldKeep({ pos });
        } else {
        direction = DIRECTIONS.WIDER;
        reason = FEEDBACK_TEMPLATES.reasons.foldFacingCouldContinue({
          strength: firstPre.strength,
          oppName,
          pos,
        });
        }
      } else {
        direction = DIRECTIONS.KEEP;
        reason = FEEDBACK_TEMPLATES.reasons.foldFacingOk({
          oppName,
          strength: firstPre.strength,
        });
      }
    }
  } else if (firstPre && firstPre.type === 'call' && !firstPre.facingRaise) {
    if (firstPre.strength < openThr) {
      direction = DIRECTIONS.TIGHTER;
      reason = FEEDBACK_TEMPLATES.reasons.limpTooLoose({
        strength: firstPre.strength,
        pos,
        threshold: openThr,
      });
    } else {
      direction = DIRECTIONS.KEEP;
      reason = FEEDBACK_TEMPLATES.reasons.limpFine({ strength: firstPre.strength, pos });
    }
  } else if (firstPre && firstPre.type === 'call' && firstPre.facingRaise && firstPre.strength < 46) {
    direction = DIRECTIONS.TIGHTER;
    reason = FEEDBACK_TEMPLATES.reasons.callVsRaiseLoose({
      oppName,
      strength: firstPre.strength,
    });
  } else {
    const aggrActs = aggr.filter((x) => x.street !== 'preflop');
    const lastAggr = aggrActs.length ? aggrActs[aggrActs.length - 1] : null;
    const firstPostFold = hh.find((x) => x.street !== 'preflop' && x.type === 'fold');
    if (lastAggr) {
      if (isPro) {
        if (lastAggr.strength >= 62) {
          direction = DIRECTIONS.KEEP;
          reason = FEEDBACK_TEMPLATES.reasons.proPostflopValue({
            strength: lastAggr.strength,
          });
        } else if (lastAggr.strength < 40) {
          direction = DIRECTIONS.TIGHTER;
          reason = FEEDBACK_TEMPLATES.reasons.proPostflopSmallBluff({
            strength: lastAggr.strength,
          });
        } else {
          direction = DIRECTIONS.KEEP;
          reason = FEEDBACK_TEMPLATES.reasons.proPostflopKeep({ pos, posDirText });
        }
      } else if (lastAggr.strength >= 62 && stationLike) {
        direction = DIRECTIONS.WIDER;
        reason = FEEDBACK_TEMPLATES.reasons.postflopValueStation({
          oppName,
          callPct: oppParams.call,
        });
      } else if (lastAggr.strength >= 62) {
        direction = DIRECTIONS.KEEP;
        reason = FEEDBACK_TEMPLATES.reasons.postflopValueGeneric({
          strength: lastAggr.strength,
          oppName,
          folded: oppParams.fold,
        });
      } else if (exploitDir === 'more-bluff-steal') {
        direction = DIRECTIONS.WIDER;
        reason = FEEDBACK_TEMPLATES.reasons.postflopBluffTightWeak({ folded: oppParams.fold });
      } else if (mainOpp.type === 'fish') {
        direction = DIRECTIONS.TIGHTER;
        reason = FEEDBACK_TEMPLATES.reasons.postflopVsFish({ raisePct: oppParams.raise });
      } else {
        direction = DIRECTIONS.KEEP;
        reason = FEEDBACK_TEMPLATES.reasons.postflopKeep({
          oppName,
          vpip: oppParams.vpip,
          folded: oppParams.fold,
          pos,
          posDirText,
        });
      }
    } else if (firstPostFold) {
      if (firstPostFold.strength >= 50) {
        direction = DIRECTIONS.WIDER;
        reason = FEEDBACK_TEMPLATES.reasons.postflopFoldContinue({
          strength: firstPostFold.strength,
          oppName,
          folded: oppParams.fold,
        });
      } else {
        direction = DIRECTIONS.KEEP;
        reason = FEEDBACK_TEMPLATES.reasons.postflopFoldOk({ strength: firstPostFold.strength });
      }
    } else {
      direction = DIRECTIONS.KEEP;
      if (isPro) {
        reason = FEEDBACK_TEMPLATES.reasons.proPostflopKeep({ pos, posDirText });
      } else {
        reason = FEEDBACK_TEMPLATES.reasons.fallbackKeep({
          oppName,
          vpip: oppParams.vpip,
          folded: oppParams.fold,
          pos,
          posDirText,
        });
      }
    }
  }

  let freq = preDirInfo.openFreq;
  freq += DEPTH_FREQ_ADJ[depthDir] ?? 0;
  if (exploitDir === 'more-bluff-steal' && ['CO', 'BTN', 'SB'].includes(pos)) {
    freq += EXPLOIT_FREQ_ADJ['more-bluff-steal'];
  } else if (exploitDir === 'value-wider-no-bluff' || exploitDir === 'thin-value-no-bluff') {
    freq += EXPLOIT_FREQ_ADJ[exploitDir];
  } else if (exploitDir === 'tighter-more-3bet') {
    freq += EXPLOIT_FREQ_ADJ['tighter-more-3bet'];
  }
  freq = Math.max(8, Math.min(62, Math.round(freq)));

  const freqLabel = key && key.street !== 'preflop' ? '继续' : preOpened ? '开池' : '入池';
  const directionLine = FEEDBACK_TEMPLATES.direction(direction);
  const freqLine = FEEDBACK_TEMPLATES.frequency(freqLabel, freq);
  const tagLine = FEEDBACK_TEMPLATES.tag(tag);
  const tableSizeText = FEEDBACK_TEMPLATES.tableSize(tableSize, TABLE_SIZE_ADJUST_TEXT);

  const sizing = analyzeSizing(hh);
  const postflopDir = pickPostflopDir(hh, exploitDir);
  const n = game.players.length;
  const inPosition = heroInPosition(game.heroSeat, mainOpp.seat, n);
  const postflopPosition = {
    id: inPosition ? 'ip' : 'oop',
    inPosition,
    ...(inPosition ? POSTFLOP_POSITION_DIRECTIONS.ip : POSTFLOP_POSITION_DIRECTIONS.oop),
  };

  const heroWon = (game.winners || [])
    .filter((w) => w.seat === game.heroSeat)
    .reduce((a, w) => a + (Number(w.amount) || 0), 0);
  const heroNet = heroWon - (Number(hero.committed) || 0);
  const ev = buildEvEvaluation({
    hh,
    tag,
    direction,
    potFinal: Number(game.potFinal) || 0,
    heroNet,
  });
  const heroCards = hero.hole ? hero.hole.slice(0, 2) : [];
  const heroAction = (() => {
    if (tag === 'bluff 失控') {
      const lastAggr = [...hh].reverse().find((x) => x.type === 'bet' || x.type === 'raise');
      if (lastAggr) return lastAggr.type;
    }
    if (tag === '跟注过多') {
      const lastCall = [...hh].reverse().find((x) => x.type === 'call');
      if (lastCall) return lastCall.type;
    }
    if (tag === '翻前放宽' || tag === '局选错') {
      const preAggr = hh.find(
        (x) => x.street === 'preflop' && (x.type === 'raise' || x.type === 'bet'),
      );
      if (preAggr) return preAggr.type;
    }
    if (key) return key.type;
    return hh[0]?.type || null;
  })();
  const grade = buildHandGrade({
    position: pos,
    heroCards,
    heroAction,
    tag,
    direction,
    directionLine,
    reason,
    ev,
  });
  const bigMistake = buildBigMistakeBadge({
    ...grade,
    position: pos,
    heroCards,
    heroAction,
    tag,
    direction,
    reason,
  });

  return {
    direction,
    directionLine,
    reason,
    position: pos,
    heroCards,
    stackDepth,
    heroAction,
    opponentType: mainOpp.type,
    handType: classifyStartingHand(heroCards)?.key || null,
    bigMistake,
    freq,
    freqLabel,
    freqLine,
    disclaimer: DISCLAIMER,
    tag,
    tagLine,
    ev,
    grade,
    tagInfo: tagDef
      ? { id: tagDef.id, label: tagDef.label, priority: tagDef.priority, rule: tagDef.rule }
      : null,
    mainOpponent: {
      type: mainOpp.type,
      name: oppName,
      vpip: oppParams.vpip,
      call: oppParams.call,
      raise: oppParams.raise,
      fold: oppParams.fold,
      bluff: oppParams.bluff,
      cbet: oppParams.cbet,
      counterCard,
    },
    counterCard,
    positionDir: posDir,
    positionDirInfo: preDirInfo,
    depthDir,
    exploitDir,
    postflopDir,
    postflopPosition,
    sizing,
    tableSize,
    tableSizeAdjust: {
      ...tableAdj,
      text: tableSizeText,
    },
    judgment: judgmentText,
    summary: summarizeResult(game),
  };
}

export function buildGameFeedback(game) {
  return buildFeedback(game, '');
}
