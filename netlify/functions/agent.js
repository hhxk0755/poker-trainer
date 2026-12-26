const TOKEN_PLAN_BASE_URL = 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1';
const TOKEN_PLAN_URL = `${TOKEN_PLAN_BASE_URL}/chat/completions`;
const OPPONENT_MODEL = 'qwen3.8-flash';
const COACH_MODEL = 'qwen3.7-plus';
const UPSTREAM_TIMEOUT_MS = 8200;
const MAX_BODY_BYTES = 64 * 1024;

const OPPONENT_ROLES = {
  'calling-station': {
    name: '跟注站',
    style: '跟注意愿极高、几乎不弃牌；很少主动加注，中等牌力也会跟到底。',
    advice: '价值下注可以更薄，但不要用空气牌诈唬；面对大额加注要尊重。',
  },
  fish: {
    name: '疯鱼',
    style: '入池极宽、加注和诈唬都很凶，行动很多但范围偏弱。',
    advice: '用强牌加注隔离、用中等以上牌力跟注抓诈唬，不要用弱牌硬碰。',
  },
  'loose-passive': {
    name: '松被动',
    style: '入池很多但以跟注为主、很少主动加注，被动挨打型。',
    advice: '可以更主动地下注拿薄价值，少慢打，但中等牌力注意控制底池。',
  },
  'tight-weak': {
    name: '紧弱',
    style: '入池很窄、面对压力容易弃牌，但一旦加注通常牌力真实。',
    advice: '可以多偷池、多持续下注施压；被加注时要尊重并收紧。',
  },
  pro: {
    name: '职业玩家',
    style: '范围平衡、防守纪律强，会针对偏离反制。',
    advice: '按标准尺度和混合频率行动，避免超额诈唬与明显偏离。',
  },
};

const jsonResponse = (body, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });

const errorResponse = (status, code, error) => jsonResponse({ ok: false, code, error }, status);

function getApiKey() {
  const key = process.env.DASHSCOPE_TOKEN_PLAN_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

function normalizeRole(value) {
  return typeof value === 'string' && OPPONENT_ROLES[value] ? value : 'pro';
}

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampAmount(value, lo, hi) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return null;
  return Math.round(Math.max(lo, Math.min(hi, n)) * 100) / 100;
}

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

function readLegal(legal) {
  if (!legal || typeof legal !== 'object') return null;
  const minRaiseTo = Number(legal.minRaiseTo);
  const maxRaiseTo = Number(legal.maxRaiseTo);
  return {
    canCheck: !!legal.canCheck,
    canCall: !!legal.canCall,
    canRaise: !!legal.canRaise,
    isRaise: !!legal.isRaise,
    toCall: Math.max(0, toNumber(legal.toCall, 0)),
    callAmount: Math.max(0, toNumber(legal.callAmount, 0)),
    minRaiseTo: Number.isFinite(minRaiseTo) ? Math.round(minRaiseTo * 100) / 100 : NaN,
    maxRaiseTo: Number.isFinite(maxRaiseTo) ? Math.round(maxRaiseTo * 100) / 100 : NaN,
  };
}

function safeActionFor(legal) {
  if (legal.canCheck) return { type: 'check' };
  if (legal.canCall) return { type: 'call' };
  return { type: 'fold' };
}

function normalizeOpponentAction(rawAction, legal) {
  let candidate = rawAction;
  if (
    candidate &&
    typeof candidate === 'object' &&
    candidate.action &&
    typeof candidate.action === 'object'
  ) {
    candidate = candidate.action;
  }
  let rawType = null;
  let rawAmount;
  if (typeof candidate === 'string') {
    rawType = normalizeActionType(candidate);
  } else if (candidate && typeof candidate === 'object') {
    rawType =
      normalizeActionType(candidate.type) ||
      normalizeActionType(candidate.action) ||
      normalizeActionType(candidate.decision);
    rawAmount =
      candidate.amount ?? candidate.size ?? candidate.to ?? candidate.raiseTo ?? candidate.total;
  }
  if (!rawType) return null;

  if (rawType === 'fold') return { type: 'fold' };
  if (rawType === 'check') return legal.canCheck ? { type: 'check' } : null;
  if (rawType === 'call') return legal.canCall ? { type: 'call' } : null;

  if (!legal.canRaise) return null;
  const amount = clampAmount(rawAmount, legal.minRaiseTo, legal.maxRaiseTo);
  if (amount === null) return null;
  return { type: legal.isRaise ? 'raise' : 'bet', amount };
}

function stripThink(content) {
  return String(content || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*?<\/think>/i, '')
    .trim();
}

function extractContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return stripThink(content);
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (typeof part === 'string' ? part : part?.text || part?.content || ''))
      .join('');
    return stripThink(text);
  }
  return '';
}

function parseActionJson(content) {
  const text = stripThink(content)
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  if (!text) return null;
  const tryParse = (literal) => {
    try {
      return JSON.parse(literal);
    } catch {
      return null;
    }
  };
  let parsed = tryParse(text);
  if (parsed !== null) return parsed;
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) {
    parsed = tryParse(text.slice(first, last + 1));
    if (parsed !== null) return parsed;
  }
  return null;
}

function buildOpponentMessages(payload) {
  const roleId = normalizeRole(payload.role);
  const role = OPPONENT_ROLES[roleId];
  const legal = readLegal(payload.legal);
  const actor = payload.actor && typeof payload.actor === 'object' ? payload.actor : {};
  const actorHole = Array.isArray(actor.hole) ? actor.hole.slice(0, 2) : [];
  const players = Array.isArray(payload.players)
    ? payload.players.slice(0, 8).map((p) => ({
        position: String(p?.position || ''),
        isHero: !!p?.isHero,
        isAI: !!p?.isAI,
        stack: toNumber(p?.stack, 0),
        bet: toNumber(p?.bet, 0),
        committed: toNumber(p?.committed, 0),
        folded: !!p?.folded,
        allIn: !!p?.allIn,
        out: !!p?.out,
      }))
    : [];
  const actionLine = Array.isArray(payload.actionLine)
    ? payload.actionLine.slice(-28).map((line) => String(line || '').slice(0, 160))
    : [];
  const gameData = {
    street: String(payload.street || 'preflop'),
    tableSize: toNumber(payload.tableSize, 6),
    stackDepth: toNumber(payload.stackDepth, 100),
    board: Array.isArray(payload.board) ? payload.board.slice(0, 5) : [],
    pot: toNumber(payload.pot, 0),
    currentBet: toNumber(payload.currentBet, 0),
    minRaiseTo: toNumber(payload.minRaiseTo, 0),
    actor: {
      position: String(actor.position || ''),
      hole: actorHole,
      stack: toNumber(actor.stack, 0),
      bet: toNumber(actor.bet, 0),
      committed: toNumber(actor.committed, 0),
    },
    players,
    actionLine,
    legal,
  };
  const system = [
    `你正在德州扑克训练器中扮演一个 AI 对手，角色是「${role.name}」（${roleId}）。`,
    `角色打法：${role.style}`,
    `行动倾向：${role.advice}`,
    '你只能看到公共信息、行动线和你自己的两张手牌，看不到其他玩家的私牌。',
    '请像一个有明确角色风格的真人牌手一样做出当前这一手决策，不要解释过程。',
    '只输出一个 JSON 对象，不要 markdown、不要代码块、不要额外文字。',
    '格式必须是：{"action":"fold|check|call|bet|raise","amount":数字}。amount 是加注/下注后的总投入（raise-to，单位 bb），仅 bet/raise 需要；fold/check/call 不要带 amount。',
    '动作必须合法：只有 legal.canCheck 为 true 才能 check，只有 legal.canCall 为 true 才能 call，只有 legal.canRaise 为 true 才能 bet/raise；legal.isRaise 为 true 时用 raise，否则用 bet；金额必须在 legal.minRaiseTo 和 legal.maxRaiseTo 之间。',
    '如果不想加注就选择 check/call/fold，禁止输出不存在的动作或超范围金额。',
  ].join('\n');
  return [
    { role: 'system', content: system },
    { role: 'user', content: `当前牌局数据（JSON）：\n${JSON.stringify(gameData)}` },
  ];
}

function sanitizeHand(hand) {
  if (!hand || typeof hand !== 'object') return null;
  const heroCards = Array.isArray(hand.heroCards)
    ? hand.heroCards.slice(0, 2)
    : Array.isArray(hand.cards)
      ? hand.cards.slice(0, 2)
      : [];
  return {
    position: String(hand.position || ''),
    heroCards,
    board: Array.isArray(hand.board) ? hand.board.slice(0, 5) : [],
    actionLine: Array.isArray(hand.actionLine)
      ? hand.actionLine.slice(-18).map((line) => String(line || '').slice(0, 160))
      : [],
    tag: hand.tag ? String(hand.tag).slice(0, 40) : null,
    evEstimate: Number.isFinite(Number(hand.evEstimate)) ? Number(hand.evEstimate) : null,
    potFinal: Number.isFinite(Number(hand.potFinal)) ? Number(hand.potFinal) : null,
    handOverReason: hand.handOverReason ? String(hand.handOverReason).slice(0, 30) : null,
  };
}

function buildCoachMessages(payload) {
  const context = payload.context === 'round' || Array.isArray(payload.hands) ? 'round' : 'hand';
  const blindRules =
    '这是盲评：你只能看到 Hero 的手牌、公共牌和行动线，绝对看不到任何对手私牌。不要猜测或编造对手具体底牌，只能基于行动线、位置、公共牌和结果给出方向性点评。不要声称是 solver 精确解，不要输出 markdown 标题或代码块。';
  if (context === 'round') {
    const hands = (Array.isArray(payload.hands) ? payload.hands : [])
      .map(sanitizeHand)
      .filter(Boolean)
      .slice(0, 12);
    if (!hands.length) return null;
    const summary = payload.summary && typeof payload.summary === 'object' ? payload.summary : {};
    const safeSummary = {
      roundIndex: summary.roundIndex ?? payload.roundIndex ?? null,
      handCount: summary.handCount ?? hands.length,
      focusTitle: String(summary.focusTitle || '').slice(0, 80),
      focusBasis: String(summary.focusBasis || '').slice(0, 260),
      goal: String(summary.goal || '').slice(0, 160),
      evTotal: Number.isFinite(Number(summary.evTotal)) ? Number(summary.evTotal) : null,
      evPositivePct: Number.isFinite(Number(summary.evPositivePct))
        ? Number(summary.evPositivePct)
        : null,
      tagDistribution: Array.isArray(summary.tagDistribution)
        ? summary.tagDistribution.slice(0, 8).map((x) => ({
            label: String(x?.label || '').slice(0, 40),
            count: Number.isFinite(Number(x?.count)) ? Number(x.count) : 0,
            pct: Number.isFinite(Number(x?.pct)) ? Number(x.pct) : null,
          }))
        : [],
    };
    const system = [
      '你是德州扑克训练器的 AI 教练，负责做轮末盲评总结。',
      blindRules,
      '请用中文输出 3-4 条短要点：先用 1 条点出本轮最值得改的 1 个问题（结合位置/行动线/错误标签），再用 1-2 条给出下一轮可以直接执行的调整，最后最多 1 条肯定做得对的地方。',
      '总字数控制在 220 字以内；每条用「• 」开头；不要重复统计数字；不要逐手长篇复盘；不要提对手私牌。',
    ].join('\n');
    const user = `本轮总结数据（JSON，仅含公共信息与 Hero 手牌）：\n${JSON.stringify({
      summary: safeSummary,
      hands,
    })}`;
    return [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];
  }

  const hero =
    payload.hero && typeof payload.hero === 'object'
      ? {
          position: String(payload.hero.position || '').slice(0, 20),
          hole: Array.isArray(payload.hero.hole) ? payload.hero.hole.slice(0, 2) : [],
          stack: toNumber(payload.hero.stack, 0),
          stackDepth: toNumber(payload.hero.stackDepth, 100),
        }
      : { position: '', hole: [], stack: 0, stackDepth: 100 };
  if (hero.hole.length < 2) return null;
  const quick = !!payload.quick;
  const result = payload.result && typeof payload.result === 'object' ? payload.result : {};
  const notes = payload.notes && typeof payload.notes === 'object' ? payload.notes : {};
  const safeData = {
    hero,
    board: Array.isArray(payload.board) ? payload.board.slice(0, 5) : [],
    street: String(payload.street || ''),
    tableSize: toNumber(payload.tableSize, 6),
    actionLine: Array.isArray(payload.actionLine)
      ? payload.actionLine.slice(-24).map((line) => String(line || '').slice(0, 160))
      : [],
    heroActions: Array.isArray(payload.heroActions)
      ? payload.heroActions.slice(-10).map((a) => ({
          street: String(a?.street || ''),
          type: String(a?.type || ''),
          amount: toNumber(a?.amount, 0),
          toCall: toNumber(a?.toCall, 0),
          potBefore: toNumber(a?.potBefore, 0),
          facingBet: !!a?.facingBet,
          facingRaise: !!a?.facingRaise,
        }))
      : [],
    result: {
      handOverReason: result.handOverReason ? String(result.handOverReason).slice(0, 30) : null,
      potFinal: Number.isFinite(Number(result.potFinal)) ? Number(result.potFinal) : null,
      summary: String(result.summary || '').slice(0, 220),
    },
    notes: {
      tag: notes.tag ? String(notes.tag).slice(0, 40) : null,
      evEstimate: Number.isFinite(Number(notes.evEstimate)) ? Number(notes.evEstimate) : null,
      direction: notes.direction ? String(notes.direction).slice(0, 20) : null,
    },
  };
  const system = [
    '你是德州扑克训练器的 AI 教练，负责对这手牌做简短盲评。',
    blindRules,
    quick
      ? '这手是明显大错，请只输出一句中文点评，不超过 40 字：点出最关键的一处问题或最值得记住的调整，不要分点、不要 JSON、不要 markdown。'
      : '请用中文输出 3-4 条短要点，总字数不超过 180 字：先点出关键决策点，再给一条可执行调整。每条用「• 」开头，不要 markdown 标题。',
  ].join('\n');
  const user = `单手牌数据（JSON，仅含 Hero 手牌与公共信息，无对手私牌）：\n${JSON.stringify(safeData)}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

async function callTokenPlan({ model, messages }) {
  const key = getApiKey();
  if (!key) {
    return { ok: false, status: 500, code: 'missing_key', error: '服务端未配置 DASHSCOPE_TOKEN_PLAN_KEY' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const resp = await fetch(TOKEN_PLAN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        enable_thinking: false,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      return {
        ok: false,
        status: 502,
        code: 'upstream_error',
        error: `AI 服务暂时不可用（HTTP ${resp.status}）`,
      };
    }
    let data;
    try {
      data = await resp.json();
    } catch {
      return { ok: false, status: 502, code: 'upstream_bad_json', error: 'AI 服务返回了无法解析的内容' };
    }
    const content = extractContent(data);
    if (!content) {
      return { ok: false, status: 502, code: 'empty_response', error: 'AI 服务返回了空内容' };
    }
    return { ok: true, content };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { ok: false, status: 504, code: 'timeout', error: 'AI 响应超时，请稍后重试' };
    }
    return { ok: false, status: 502, code: 'upstream_error', error: '无法连接 AI 服务，请稍后重试' };
  } finally {
    clearTimeout(timer);
  }
}

async function handleOpponent(payload) {
  const legal = readLegal(payload.legal);
  if (!legal) return errorResponse(400, 'bad_request', '缺少合法的动作范围 legal');
  const actor = payload.actor && typeof payload.actor === 'object' ? payload.actor : null;
  const hole = actor && Array.isArray(actor.hole) ? actor.hole.filter((c) => typeof c === 'string') : [];
  if (hole.length < 2) return errorResponse(400, 'missing_hole', '缺少 AI 手牌信息');
  const messages = buildOpponentMessages(payload);
  const upstream = await callTokenPlan({ model: OPPONENT_MODEL, messages });
  if (!upstream.ok) return errorResponse(upstream.status, upstream.code, upstream.error);

  const parsed = parseActionJson(upstream.content);
  let action = parsed ? normalizeOpponentAction(parsed, legal) : null;
  if (!action) {
    const fallback = safeActionFor(legal);
    return jsonResponse({
      ok: true,
      mode: 'opponent',
      action: fallback,
      source: 'fallback',
      fallbackReason: parsed ? 'invalid_action' : 'parse_error',
      model: OPPONENT_MODEL,
    });
  }
  return jsonResponse({
    ok: true,
    mode: 'opponent',
    action,
    source: 'model',
    model: OPPONENT_MODEL,
  });
}

async function handleCoach(payload) {
  const messages = buildCoachMessages(payload);
  if (!messages) {
    return errorResponse(400, 'bad_request', '缺少盲评所需的手牌或行动线数据');
  }
  const upstream = await callTokenPlan({ model: COACH_MODEL, messages });
  if (!upstream.ok) return errorResponse(upstream.status, upstream.code, upstream.error);
  const text = stripThink(upstream.content).slice(0, 4000).trim();
  if (!text) return errorResponse(502, 'empty_response', 'AI 教练返回了空内容');
  return jsonResponse({
    ok: true,
    mode: 'coach',
    text,
    model: COACH_MODEL,
  });
}

export default async (req) => {
  try {
    if (req.method !== 'POST') {
      return errorResponse(405, 'method_not_allowed', '只接受 POST 请求');
    }
    const declaredLength = Number(req.headers?.get?.('content-length') || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return errorResponse(413, 'payload_too_large', '请求体过大');
    }
    let rawText;
    try {
      rawText = await req.text();
    } catch {
      return errorResponse(400, 'bad_request', '无法读取请求体');
    }
    if (rawText.length > MAX_BODY_BYTES) {
      return errorResponse(413, 'payload_too_large', '请求体过大');
    }
    let payload;
    try {
      payload = JSON.parse(rawText);
    } catch {
      return errorResponse(400, 'bad_request', '请求体不是合法 JSON');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return errorResponse(400, 'bad_request', '请求体格式错误');
    }
    const key = getApiKey();
    if (!key) {
      return errorResponse(500, 'missing_key', '服务端未配置 DASHSCOPE_TOKEN_PLAN_KEY');
    }
    if (payload.mode === 'opponent') return await handleOpponent(payload);
    if (payload.mode === 'coach') return await handleCoach(payload);
    return errorResponse(400, 'bad_mode', '不支持的 mode，只支持 opponent 或 coach');
  } catch (err) {
    console.error('agent function error', err?.message || 'unknown');
    return errorResponse(500, 'internal_error', 'AI 服务发生内部错误，请稍后重试');
  }
};
