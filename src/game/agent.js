import { OPPONENT_DEFAULTS } from './reference.js';
import { legalActions, totalPot } from './engine.js';

export const AGENT_API_URL = '/api/agent';
export const AGENT_TIMEOUT_MS = 9500;

const ACTION_ALIASES = {
  fold: 'fold',
  '弃牌': 'fold',
  check: 'check',
  '过牌': 'check',
  call: 'call',
  '跟注': 'call',
  bet: 'bet',
  '下注': 'bet',
  raise: 'raise',
  '加注': 'raise',
};

function normalizeActionType(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return ACTION_ALIASES[key] || ACTION_ALIASES[raw.trim()] || null;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function normalizeAgentAction(rawAction, legal) {
  if (!rawAction || !legal) return null;
  let candidate = rawAction;
  if (
    candidate &&
    typeof candidate === 'object' &&
    candidate.action &&
    typeof candidate.action === 'object'
  ) {
    candidate = candidate.action;
  }
  let type = null;
  let rawAmount;
  if (typeof candidate === 'string') {
    type = normalizeActionType(candidate);
  } else if (candidate && typeof candidate === 'object') {
    type =
      normalizeActionType(candidate.type) ||
      normalizeActionType(candidate.action) ||
      normalizeActionType(candidate.decision);
    rawAmount =
      candidate.amount ?? candidate.size ?? candidate.to ?? candidate.raiseTo ?? candidate.total;
  }
  if (!type) return null;
  if (type === 'fold') return { type: 'fold' };
  if (type === 'check') return legal.canCheck ? { type: 'check' } : null;
  if (type === 'call') return legal.canCall ? { type: 'call' } : null;
  if (!legal.canRaise) return null;
  const min = Number(legal.minRaiseTo);
  const max = Number(legal.maxRaiseTo);
  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || !Number.isFinite(min) || !Number.isFinite(max) || max < min) {
    return null;
  }
  const clamped = round2(Math.max(min, Math.min(max, amount)));
  return { type: legal.isRaise ? 'raise' : 'bet', amount: clamped };
}

function actorPlayer(game) {
  if (!game || game.phase !== 'betting' || game.actor == null) return null;
  const actor = game.players?.[game.actor];
  if (!actor || actor.isHero) return null;
  return actor;
}

export function buildOpponentRequest(game, roleOverride) {
  const actor = actorPlayer(game);
  if (!actor) return null;
  const legal = legalActions(game);
  if (!legal) return null;
  const roleId = OPPONENT_DEFAULTS[roleOverride]
    ? roleOverride
    : OPPONENT_DEFAULTS[actor.type]
      ? actor.type
      : 'pro';
  const baseRole = OPPONENT_DEFAULTS[roleId];
  const hole = Array.isArray(actor.hole) ? actor.hole.slice(0, 2) : [];
  return {
    mode: 'opponent',
    role: roleId,
    roleName: baseRole.name,
    roleProfile: {
      vpip: baseRole.vpip,
      call: baseRole.call,
      raise: baseRole.raise,
      cbet: baseRole.cbet,
      fold: baseRole.fold,
      bluff: baseRole.bluff,
    },
    tableSize: game.players.length,
    stackDepth: Number(game.config?.stackDepth) || 100,
    street: game.street,
    board: Array.isArray(game.board) ? game.board.slice(0, 5) : [],
    pot: totalPot(game),
    currentBet: Number(game.currentBet) || 0,
    minRaiseTo: Number(game.minRaiseTo) || 0,
    actor: {
      position: actor.position,
      hole,
      stack: actor.stack,
      bet: actor.bet,
      committed: actor.committed,
      isAI: true,
    },
    legal: {
      toCall: legal.toCall,
      callAmount: legal.callAmount,
      canCheck: legal.canCheck,
      canCall: legal.canCall,
      canRaise: legal.canRaise,
      minRaiseTo: legal.minRaiseTo,
      maxRaiseTo: legal.maxRaiseTo,
      isRaise: legal.isRaise,
    },
    players: (game.players || []).map((p) => ({
      position: p.position,
      isHero: !!p.isHero,
      isAI: !!p.isAI,
      stack: p.stack,
      bet: p.bet,
      committed: p.committed,
      folded: !!p.folded,
      allIn: !!p.allIn,
      out: !!p.out,
    })),
    actionLine: (game.log || [])
      .map((entry) => entry?.text)
      .filter(Boolean)
      .slice(-30),
  };
}

export function buildCoachHandPayload(game, feedback, options = {}) {
  if (!game || game.heroSeat == null) return null;
  const hero = game.players?.[game.heroSeat];
  if (!hero) return null;
  const hole = Array.isArray(hero.hole) ? hero.hole.slice(0, 2) : [];
  if (hole.length < 2) return null;
  const heroHistory = Array.isArray(game.heroHistory) ? game.heroHistory : [];
  return {
    mode: 'coach',
    context: options.context || 'hand',
    quick: !!options.quick,
    tableSize: game.players.length,
    street: game.street,
    board: Array.isArray(game.board) ? game.board.slice(0, 5) : [],
    hero: {
      position: hero.position,
      hole,
      stack: hero.stack,
      stackDepth: Number(game.config?.stackDepth) || 100,
    },
    actionLine: (game.log || [])
      .map((entry) => entry?.text)
      .filter(Boolean),
    heroActions: heroHistory.map((item) => ({
      street: item.street,
      type: item.type,
      amount: item.amount,
      toCall: item.toCall,
      potBefore: item.potBefore,
      facingBet: !!item.facingBet,
      facingRaise: !!item.facingRaise,
    })),
    result: {
      handOverReason: game.handOverReason || null,
      potFinal: Number.isFinite(Number(game.potFinal)) ? Number(game.potFinal) : null,
      summary: feedback?.summary || '',
    },
    notes: {
      tag: feedback?.tag || null,
      evEstimate: feedback?.ev?.estimate ?? null,
      direction: feedback?.direction || null,
    },
  };
}

function sanitizeCoachHand(hand) {
  if (!hand || typeof hand !== 'object') return null;
  const heroCards = Array.isArray(hand.heroCards)
    ? hand.heroCards.slice(0, 2)
    : Array.isArray(hand.cards)
      ? hand.cards.slice(0, 2)
      : [];
  if (heroCards.length < 2) return null;
  return {
    position: hand.position || '',
    heroCards,
    board: Array.isArray(hand.board) ? hand.board.slice(0, 5) : [],
    actionLine: Array.isArray(hand.actions)
      ? hand.actions.slice(-18)
      : Array.isArray(hand.actionLine)
        ? hand.actionLine.slice(-18)
        : [],
    tag: hand.tag || null,
    evEstimate: Number.isFinite(Number(hand.evEstimate)) ? Number(hand.evEstimate) : null,
    potFinal: Number.isFinite(Number(hand.potFinal)) ? Number(hand.potFinal) : null,
    handOverReason: hand.handOverReason || null,
  };
}

export function buildCoachRoundPayload(report, hands = [], options = {}) {
  if (!report || typeof report !== 'object') return null;
  const allHands = (Array.isArray(hands) ? hands : []).filter((h) => {
    const cards = Array.isArray(h?.heroCards) ? h.heroCards : [];
    return cards.length >= 2;
  });
  if (!allHands.length) return null;
  const reviewIds = new Set(
    (Array.isArray(report.reviewHands) ? report.reviewHands : [])
      .map((item) => item?.id)
      .filter(Boolean),
  );
  const limit = Number.isFinite(Number(options.limit)) && Number(options.limit) > 0
    ? Math.min(12, Math.floor(Number(options.limit)))
    : 10;
  const ordered = allHands
    .map((hand, index) => ({ hand, index }))
    .sort((a, b) => {
      const pa = reviewIds.has(a.hand.id) ? 0 : 1;
      const pb = reviewIds.has(b.hand.id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const ta = String(a.hand.timestamp || '');
      const tb = String(b.hand.timestamp || '');
      if (ta !== tb) return tb.localeCompare(ta);
      return a.index - b.index;
    })
    .slice(0, limit)
    .map((x) => sanitizeCoachHand(x.hand))
    .filter(Boolean);
  if (!ordered.length) return null;
  const focus = report.focus && typeof report.focus === 'object' ? report.focus : {};
  return {
    mode: 'coach',
    context: 'round',
    roundIndex: report.roundIndex ?? null,
    summary: {
      roundIndex: report.roundIndex ?? null,
      handCount: report.handCount ?? allHands.length,
      focusTitle: focus.title || '',
      focusTag: focus.tag || null,
      focusBasis: focus.basis || '',
      goal: report.goal || '',
      evTotal: Number.isFinite(Number(report.evTotal)) ? Number(report.evTotal) : null,
      evPositivePct: Number.isFinite(Number(report.evPositivePct))
        ? Number(report.evPositivePct)
        : null,
      tagDistribution: (Array.isArray(report.tagDistribution) ? report.tagDistribution : []).map(
        (row) => ({
          label: row?.label || '',
          count: Number(row?.count) || 0,
          pct: Number.isFinite(Number(row?.pct)) ? Number(row.pct) : null,
        }),
      ),
    },
    hands: ordered,
  };
}

async function postAgent(payload, options = {}) {
  const fetchImpl =
    options.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!fetchImpl) {
    return { ok: false, code: 'no_fetch', error: '当前环境不支持网络请求' };
  }
  const timeoutMs =
    Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
      ? Number(options.timeoutMs)
      : AGENT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const outerSignal = options.signal;
  let onOuterAbort = null;
  if (outerSignal) {
    if (outerSignal.aborted) controller.abort();
    else {
      onOuterAbort = () => controller.abort();
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }
  try {
    const resp = await fetchImpl(AGENT_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await resp.json();
    } catch {
      data = null;
    }
    if (!resp.ok) {
      return {
        ok: false,
        code: data?.code || `http_${resp.status}`,
        error: data?.error || `AI 服务返回错误（HTTP ${resp.status}）`,
      };
    }
    if (!data || data.ok !== true) {
      return {
        ok: false,
        code: data?.code || 'agent_error',
        error: data?.error || 'AI 服务返回异常',
      };
    }
    return { ok: true, data };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      const abortedByOuter = !!outerSignal?.aborted;
      return {
        ok: false,
        code: abortedByOuter ? 'aborted' : 'timeout',
        error: abortedByOuter ? '请求已取消' : 'AI 响应超时，已回退规则对手',
      };
    }
    return { ok: false, code: 'network_error', error: '无法连接 AI 服务，已回退规则对手' };
  } finally {
    clearTimeout(timer);
    if (outerSignal && onOuterAbort) {
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }
}

export async function requestOpponentAction(game, roleOverride, options = {}) {
  const payload = buildOpponentRequest(game, roleOverride);
  if (!payload) {
    return { ok: false, action: null, code: 'invalid_state', error: '当前不是对手行动局面' };
  }
  const res = await postAgent(payload, options);
  if (!res.ok) return { ok: false, action: null, code: res.code, error: res.error };
  if (res.data.mode !== 'opponent') {
    return { ok: false, action: null, code: 'bad_mode', error: 'AI 服务返回模式不匹配' };
  }
  const action = normalizeAgentAction(res.data.action, payload.legal);
  if (!action) {
    return {
      ok: false,
      action: null,
      code: 'invalid_action',
      error: 'AI 返回了不合法的动作，已回退规则对手',
    };
  }
  return {
    ok: true,
    action,
    source: res.data.source === 'fallback' ? 'fallback' : 'model',
    fallbackReason: res.data.fallbackReason || null,
    model: res.data.model || null,
  };
}

export async function requestCoachReview(payload, options = {}) {
  if (!payload || payload.mode !== 'coach') {
    return { ok: false, code: 'bad_request', error: '缺少教练盲评数据' };
  }
  const res = await postAgent(payload, options);
  if (!res.ok) return { ok: false, code: res.code, error: res.error };
  if (res.data.mode !== 'coach') {
    return { ok: false, code: 'bad_mode', error: 'AI 教练返回模式不匹配' };
  }
  const text = typeof res.data.text === 'string' ? res.data.text.trim() : '';
  if (!text) {
    return { ok: false, code: 'empty_response', error: 'AI 教练返回了空点评' };
  }
  return {
    ok: true,
    text,
    model: res.data.model || null,
  };
}
