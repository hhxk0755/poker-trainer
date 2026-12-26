import {
  EV_NOTE,
  EXPLOIT_DIRECTIONS,
  EXPLOIT_TEXT,
  OPPONENT_DEFAULTS,
  POSITION_DIR_TEXT,
  POSTFLOP_DIRECTIONS,
  POSTFLOP_POSITION_DIRECTIONS,
  getOpponentParams,
  getPositionDirection,
  getPreflopDirection,
  normalizeTableSize,
} from './reference.js';
import { handStrength, preflopStrength } from './evaluator.js';

export const COACH_ROUTE_TITLE = '教练参考路线（方向性建议，非 solver 精确值）';

export const COACH_STREETS = ['preflop', 'flop', 'turn', 'river'];
const STREET_CN = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌' };
const STREET_INDEX = { preflop: 1, flop: 2, turn: 3, river: 4 };
const STREET_BOARD_LEN = { preflop: 0, flop: 3, turn: 4, river: 5 };
const ACTION_CN = { fold: '弃牌', check: '过牌', call: '跟注', bet: '下注', raise: '加注' };

const round1 = (n) => Math.round(n * 10) / 10;

function fmtAmount(n) {
  const v = round1(Number(n) || 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/0$/, '');
}

function heroInPosition(heroSeat, oppSeat, n) {
  const order = [];
  let seat = (n - 2 + n) % n;
  for (let i = 0; i < n; i++) {
    order.push(seat);
    seat = (seat + 1) % n;
  }
  return order.indexOf(heroSeat) > order.indexOf(oppSeat);
}

function normalizeCoachInput(input) {
  const game = input || {};
  const isGame =
    Array.isArray(game.players) &&
    game.heroSeat != null &&
    game.players[game.heroSeat] &&
    typeof game.players[game.heroSeat] === 'object';
  const hero = isGame ? game.players[game.heroSeat] : null;
  const position = hero?.position || game.position || 'BTN';
  const tableSize = normalizeTableSize(isGame ? game.config?.tableSize : game.tableSize);
  const stackDepth = Number(isGame ? game.config?.stackDepth : game.stackDepth) || 100;
  const hole =
    hero && Array.isArray(hero.hole) && hero.hole.length >= 2
      ? hero.hole.slice(0, 2)
      : Array.isArray(game.heroCards)
        ? game.heroCards.slice(0, 2)
        : [];
  const board = Array.isArray(game.board) ? game.board.slice(0, 5) : [];
  const heroHistory = (Array.isArray(game.heroHistory) ? game.heroHistory : []).filter(Boolean);

  let oppType = game.opponentType || null;
  let inPosition = ['CO', 'BTN'].includes(position);
  if (isGame) {
    const opps = game.players.filter((p) => p && !p.isHero);
    if (opps.length) {
      const main = opps.reduce(
        (a, b) => ((Number(b.committed) || 0) > (Number(a.committed) || 0) ? b : a),
        opps[0],
      );
      if (main.type) oppType = main.type;
      inPosition = heroInPosition(game.heroSeat, main.seat, game.players.length);
    }
  }

  const oppParams =
    getOpponentParams(oppType, tableSize) ||
    OPPONENT_DEFAULTS[oppType] ||
    OPPONENT_DEFAULTS['calling-station'];
  const preDir = getPreflopDirection(position, tableSize) || {
    direction: 'standard',
    openFreq: 20,
    openThreshold: 50,
    sizing: '2.5bb',
    note: '按标准位置参考方向',
  };
  const exploitKey = EXPLOIT_DIRECTIONS[oppType] || 'value-wider-no-bluff';
  const exploitText = EXPLOIT_TEXT[exploitKey] || '按标准基线';

  return {
    position,
    tableSize,
    stackDepth,
    hole,
    board,
    heroHistory,
    oppType,
    oppName: oppParams.name || '对手',
    vpip: oppParams.vpip,
    foldPct: oppParams.fold,
    exploitKey,
    exploitText,
    preDir,
    posDirText: POSITION_DIR_TEXT[getPositionDirection(position, tableSize)] || '标准',
    inPosition,
  };
}

function streetActions(heroHistory, street) {
  return (heroHistory || []).filter((a) => a && a.street === street);
}

function describeAction(act) {
  if (!act) return '未行动';
  const verb = ACTION_CN[act.type] || act.type || '行动';
  let text = verb;
  if (
    (act.type === 'bet' || act.type === 'raise' || act.type === 'call') &&
    Number(act.amount) > 0
  ) {
    text += ` ${fmtAmount(act.amount)}bb`;
  }
  if (act.type === 'raise' && act.facingRaise) text = `面对加注 ${text}`;
  else if ((act.type === 'call' || act.type === 'fold') && act.facingBet) {
    text = `面对下注 ${text}`;
  }
  return text;
}

function describeStreetActions(acts) {
  if (!acts.length) return '未行动';
  return acts.map(describeAction).join(' → ');
}

function buildComparison(coach, acts, dealt) {
  if (!dealt) {
    return {
      dealt: false,
      status: 'undealt',
      statusLabel: '未发到',
      heroActual: null,
      heroActualText: '—',
      heroActionText: '未行动',
      divergenceText: null,
      sizingNote: null,
      agrees: null,
    };
  }
  const primary = acts[0] || null;
  if (!primary) {
    return {
      dealt: true,
      status: 'no-action',
      statusLabel: '本手未行动',
      heroActual: null,
      heroActualText: '未行动',
      heroActionText: '未行动',
      divergenceText: null,
      sizingNote: null,
      agrees: null,
    };
  }
  const heroType = primary.type;
  const heroVerb = ACTION_CN[heroType] || heroType;
  const coachVerb = ACTION_CN[coach.action] || coach.action;

  if (heroType === coach.action) {
    let sizingNote = null;
    if (
      (heroType === 'bet' || heroType === 'raise') &&
      coach.amount != null &&
      Number(primary.amount) > 0
    ) {
      const diff = Math.abs(Number(primary.amount) - coach.amount);
      if (diff >= 0.75) {
        sizingNote = `尺度提示：你 ${fmtAmount(primary.amount)}bb，教练参考约 ${fmtAmount(coach.amount)}bb`;
      }
    }
    return {
      dealt: true,
      status: 'agree',
      statusLabel: '✓ 一致',
      heroActual: primary,
      heroActualText: describeStreetActions(acts),
      heroActionText: describeAction(primary),
      divergenceText: null,
      sizingNote,
      agrees: true,
    };
  }

  return {
    dealt: true,
    status: 'diverge',
    statusLabel: '⚠ 分歧点',
    heroActual: primary,
    heroActualText: describeStreetActions(acts),
    heroActionText: describeAction(primary),
    divergenceText: `⚠ 分歧点：你${heroVerb}，教练${coachVerb}`,
    sizingNote: null,
    agrees: false,
  };
}

function buildPreflopStep(ctx) {
  const acts = streetActions(ctx.heroHistory, 'preflop');
  const primary = acts[0] || null;
  const strength = ctx.hole.length >= 2 ? preflopStrength(ctx.hole) : 50;
  const facingRaise = !!(primary && primary.facingRaise);

  let threshold = Number(ctx.preDir.openThreshold) || 50;
  if (ctx.exploitKey === 'more-bluff-steal' && ['CO', 'BTN', 'SB'].includes(ctx.position)) {
    threshold -= 5;
  } else if (ctx.exploitKey === 'tighter-more-3bet') {
    threshold += 4;
  } else if (ctx.exploitKey === 'value-wider-no-bluff' || ctx.exploitKey === 'thin-value-no-bluff') {
    threshold += 2;
  }
  if (ctx.stackDepth >= 200) threshold += 2;
  threshold = Math.max(20, Math.min(80, threshold));

  let action;
  let amount = null;
  let sizing = '—';
  if (facingRaise) {
    const prevBet = Number(primary?.prevBet) || Number(primary?.toCall) + 1 || 3;
    const toCall = Number(primary?.toCall) || Math.max(0, prevBet - 1);
    if (strength >= threshold + 12) {
      action = 'raise';
      amount = round1(prevBet * 3);
      sizing = `约 ${fmtAmount(amount)}bb（3× 开池）`;
    } else if (strength >= threshold) {
      action = 'call';
      amount = toCall;
      sizing = `跟注 ${fmtAmount(toCall)}bb`;
    } else {
      action = 'fold';
    }
  } else if (strength >= threshold) {
    action = 'raise';
    amount = Number.parseFloat(String(ctx.preDir.sizing || '2.5bb')) || 2.5;
    sizing = `${fmtAmount(amount)}bb`;
  } else if (ctx.position === 'BB') {
    action = 'check';
  } else {
    action = 'fold';
  }

  const actionLabel = ACTION_CN[action];
  let strengthLine;
  if (facingRaise) {
    if (strength >= threshold + 12) {
      strengthLine = `牌力约 ${strength}，高于 3-bet 门槛 ${threshold + 12}`;
    } else if (strength >= threshold) {
      strengthLine = `牌力约 ${strength}，达到继续防守门槛 ${threshold}，但不够 3-bet`;
    } else {
      strengthLine = `牌力约 ${strength}，低于继续防守门槛 ${threshold}`;
    }
  } else if (strength >= threshold) {
    strengthLine = `牌力约 ${strength}，达到 ${ctx.position} 参考开池门槛 ${threshold}`;
  } else {
    strengthLine = `牌力约 ${strength}，低于 ${ctx.position} 参考开池门槛 ${threshold}`;
  }
  const facingText = facingRaise
    ? `；面对加注（开池约 ${fmtAmount(Number(primary?.prevBet) || 3)}bb）`
    : '';
  const bbCheckText = action === 'check' ? '；大盲已投入盲注，可免费过牌看翻牌' : '';
  const why = `${ctx.position}（${ctx.posDirText}位置）：${ctx.preDir.note}；${strengthLine}${facingText}${bbCheckText}；对${ctx.oppName}（VPIP ${ctx.vpip}%）：${ctx.exploitText}。`;

  const comparison = buildComparison({ action, amount }, acts, true);
  const text = `${actionLabel}${sizing !== '—' && sizing ? ` ${sizing}` : ''}`;
  return {
    street: 'preflop',
    streetIndex: STREET_INDEX.preflop,
    streetText: STREET_CN.preflop,
    dealt: true,
    action,
    actionLabel,
    sizing,
    amount,
    text,
    why,
    ...comparison,
  };
}

function boardForStreet(board, street) {
  const need = STREET_BOARD_LEN[street];
  return board.length >= need ? board.slice(0, need) : null;
}

function buildPostflopStep(ctx, street) {
  const boardSoFar = boardForStreet(ctx.board, street);
  const acts = streetActions(ctx.heroHistory, street);
  const dealt = !!boardSoFar;
  const positionText = ctx.inPosition
    ? POSTFLOP_POSITION_DIRECTIONS.ip.text
    : POSTFLOP_POSITION_DIRECTIONS.oop.text;

  if (!dealt) {
    const comparison = buildComparison({ action: null, amount: null }, acts, false);
    return {
      street,
      streetIndex: STREET_INDEX[street],
      streetText: STREET_CN[street],
      dealt: false,
      action: null,
      actionLabel: '未发到',
      sizing: '—',
      amount: null,
      text: `本手未发到${STREET_CN[street]}（提前结束）`,
      why: `翻后参考：${positionText}；对${ctx.oppName}（VPIP ${ctx.vpip}%）：${ctx.exploitText}。`,
      ...comparison,
    };
  }

  const primary = acts[0] || null;
  const strength = ctx.hole.length >= 2 ? handStrength(ctx.hole, boardSoFar) : 50;
  const facingBet = !!(primary && primary.facingBet);
  const toCall = Number(primary?.toCall) || 0;
  const potBefore = Number(primary?.potBefore) || 0;
  const pot = potBefore > 0 ? potBefore : 2;

  let callThr = 46;
  let raiseThr = 62;
  let valueThr = 62;
  let thinThr = 48;
  const ex = ctx.exploitKey;
  if (ex === 'more-bluff-steal') {
    callThr = 52;
    raiseThr = 68;
    valueThr = 64;
    thinThr = 50;
  } else if (ex === 'tighter-more-3bet') {
    callThr = 50;
    raiseThr = 68;
    valueThr = 65;
    thinThr = 52;
  } else if (ex === 'value-wider-no-bluff' || ex === 'thin-value-no-bluff') {
    callThr = 46;
    raiseThr = 60;
    valueThr = 60;
    thinThr = 46;
  }

  let action;
  let amount = null;
  let sizing = '—';
  let why;

  if (facingBet) {
    if (strength >= raiseThr) {
      action = 'raise';
      const base = toCall > 0 ? toCall : pot;
      amount = round1(Math.max(base * 3, pot * 0.9));
      sizing = `约 ${fmtAmount(amount)}bb（2.5～3.5× 下注）`;
      why = `牌力约 ${strength}，高于加注门槛 ${raiseThr}；${POSTFLOP_DIRECTIONS.value.text}；${positionText}；对${ctx.oppName}：${ctx.exploitText}。`;
    } else if (strength >= callThr) {
      action = 'call';
      amount = toCall || null;
      sizing = toCall > 0 ? `跟注 ${fmtAmount(toCall)}bb` : '跟注';
      why = `牌力约 ${strength}，达到继续门槛 ${callThr} 但不到加注门槛 ${raiseThr}；${POSTFLOP_DIRECTIONS.facingBet.text}；对${ctx.oppName}：${ctx.exploitText}。`;
    } else {
      action = 'fold';
      why = `牌力约 ${strength}，低于继续门槛 ${callThr}；${POSTFLOP_DIRECTIONS.facingBet.text}；对${ctx.oppName}：${ctx.exploitText}。`;
    }
  } else if (strength >= valueThr) {
    action = 'bet';
    amount = round1(Math.max(0.5, pot * 0.75));
    sizing = `约 ${fmtAmount(amount)}bb（2/3 池～满池）`;
    why = `牌力约 ${strength}，达到价值下注门槛 ${valueThr}；${POSTFLOP_DIRECTIONS.value.text}；对${ctx.oppName}：${ctx.exploitText}。`;
  } else if (strength >= thinThr) {
    if (ctx.inPosition && ex !== 'tighter-more-3bet') {
      action = 'bet';
      amount = round1(Math.max(0.5, pot * 0.4));
      sizing = `约 ${fmtAmount(amount)}bb（1/3～1/2 池）`;
      why = `牌力约 ${strength}，达到小尺度持续下注/薄价值门槛 ${thinThr}；${POSTFLOP_DIRECTIONS.cbet.text}；${positionText}；对${ctx.oppName}：${ctx.exploitText}。`;
    } else {
      action = 'check';
      why = `牌力约 ${strength}，不够强且不想把底池做大；${POSTFLOP_DIRECTIONS.check.text}；${positionText}；对${ctx.oppName}：${ctx.exploitText}。`;
    }
  } else if (ex === 'more-bluff-steal' && ctx.inPosition) {
    action = 'bet';
    amount = round1(Math.max(0.5, pot / 3));
    sizing = `约 ${fmtAmount(amount)}bb（1/3 池）`;
    why = `牌力约 ${strength}，但对手${ctx.oppName}弃牌率约 ${ctx.foldPct}% 且你有位置；${POSTFLOP_DIRECTIONS.bluff.text}；对${ctx.oppName}：${ctx.exploitText}。`;
  } else {
    action = 'check';
    why = `牌力约 ${strength}，不到继续下注门槛；${POSTFLOP_DIRECTIONS.check.text}；对${ctx.oppName}：${ctx.exploitText}。`;
  }

  const actionLabel = ACTION_CN[action];
  const comparison = buildComparison({ action, amount }, acts, true);
  const text = `${actionLabel}${sizing !== '—' && sizing ? ` ${sizing}` : ''}`;
  return {
    street,
    streetIndex: STREET_INDEX[street],
    streetText: STREET_CN[street],
    dealt: true,
    action,
    actionLabel,
    sizing,
    amount,
    text,
    why,
    ...comparison,
  };
}

export function buildCoachRoute(input) {
  const ctx = normalizeCoachInput(input);
  const steps = [
    buildPreflopStep(ctx),
    buildPostflopStep(ctx, 'flop'),
    buildPostflopStep(ctx, 'turn'),
    buildPostflopStep(ctx, 'river'),
  ];
  const divergences = steps.filter((step) => step.status === 'diverge');
  const agrees = steps.filter((step) => step.status === 'agree');

  return {
    title: COACH_ROUTE_TITLE,
    disclaimer: COACH_ROUTE_TITLE,
    note: EV_NOTE,
    position: ctx.position,
    tableSize: ctx.tableSize,
    stackDepth: ctx.stackDepth,
    hole: ctx.hole.slice(),
    opponentType: ctx.oppType,
    opponentName: ctx.oppName,
    vpip: ctx.vpip,
    exploitKey: ctx.exploitKey,
    exploitText: ctx.exploitText,
    inPosition: ctx.inPosition,
    steps,
    route: steps,
    divergences,
    divergenceCount: divergences.length,
    agreeCount: agrees.length,
    summary: divergences.length ? `共 ${divergences.length} 处分歧点` : '与教练参考路线一致',
  };
}
