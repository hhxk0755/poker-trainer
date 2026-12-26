export const DISCLAIMER = '方向性建议，精确频率需 solver 验证';

export const EV_NOTE = '方向性估算，非 solver 精确值';

export const DIRECTIONS = {
  TIGHTER: '更紧',
  WIDER: '更宽',
  KEEP: '维持当前',
};

export const POSITIONS_BY_TABLE = {
  6: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  8: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
};

const HEADS_UP_POSITIONS = ['BTN/SB', 'BB'];

export function normalizeTableSize(tableSize) {
  const n = Number(tableSize);
  if (n === 2) return 2;
  return n === 8 ? 8 : 6;
}

export function getPositions(tableSize) {
  const t = normalizeTableSize(tableSize);
  if (t === 2) return HEADS_UP_POSITIONS;
  return POSITIONS_BY_TABLE[t];
}

/* ---------- 五类对手默认参数 ---------- */

export const OPPONENT_DEFAULTS = {
  'calling-station': {
    id: 'calling-station',
    name: '跟注站',
    vpip: 45,
    call: 60,
    raise: 8,
    cbet: 40,
    fold: 20,
    bluff: 5,
    color: '#f59e0b',
  },
  fish: {
    id: 'fish',
    name: '疯鱼',
    vpip: 70,
    call: 35,
    raise: 40,
    cbet: 65,
    fold: 10,
    bluff: 45,
    color: '#ef4444',
  },
  'loose-passive': {
    id: 'loose-passive',
    name: '松被动',
    vpip: 55,
    call: 50,
    raise: 12,
    cbet: 35,
    fold: 15,
    bluff: 10,
    color: '#38bdf8',
  },
  'tight-weak': {
    id: 'tight-weak',
    name: '紧弱',
    vpip: 18,
    call: 20,
    raise: 8,
    cbet: 25,
    fold: 45,
    bluff: 5,
    color: '#a78bfa',
  },
  pro: {
    id: 'pro',
    name: '职业玩家',
    vpip: 24,
    call: 28,
    raise: 22,
    cbet: 62,
    fold: 38,
    bluff: 28,
    color: '#22c55e',
  },
};

/* ---------- 8-max 桌型修正系数 ---------- */

export const TABLE_SIZE_ADJUST = {
  6: { tableSize: 6, label: '6-max', vpip: 1, threeBet: 1, fold: 1, notes: [] },
  8: {
    tableSize: 8,
    label: '8-max',
    vpip: 0.85,
    threeBet: 1.1,
    fold: 1.05,
    notes: [
      'VPIP×0.85：8 人桌对手入池范围整体收紧 15%',
      '3bet×1.1：8-max 前位开池更强，3-bet 更偏价值',
      'Fold×1.05：面对下注弃牌率小幅上调 5%',
    ],
  },
};

export const TABLE_SIZE_ADJUST_TEXT = '8-max 修正：VPIP×0.85、3bet×1.1（更偏价值）、Fold×1.05';

export function getTableSizeAdjust(tableSize) {
  const t = normalizeTableSize(tableSize);
  if (t === 2) {
    return { tableSize: 2, label: '单挑', vpip: 1, threeBet: 1, fold: 1, notes: [] };
  }
  return TABLE_SIZE_ADJUST[t];
}

export function getOpponentParams(type, tableSize = 6) {
  const base = OPPONENT_DEFAULTS[type];
  if (!base) return null;
  const adj = getTableSizeAdjust(tableSize);
  const pct = (n) => Math.max(0, Math.min(100, Math.round(n)));
  return {
    ...base,
    vpip: pct(base.vpip * adj.vpip),
    raise: pct(base.raise * adj.threeBet),
    fold: pct(base.fold * adj.fold),
  };
}

/* ---------- 位置方向（翻前/翻后通用） ---------- */

export const POSITION_DIRECTIONS = {
  6: { UTG: 'tight', HJ: 'tight', CO: 'wide', BTN: 'widest', SB: 'wide', BB: 'defend' },
  8: {
    UTG: 'tight',
    'UTG+1': 'tight',
    MP: 'tight',
    HJ: 'standard',
    CO: 'wide',
    BTN: 'widest',
    SB: 'wide',
    BB: 'defend',
  },
};

export const POSITION_DIR_TEXT = {
  tight: '紧',
  standard: '标准',
  wide: '宽',
  widest: '最宽',
  defend: '防守',
};

export const EARLY_POSITIONS = {
  6: ['UTG', 'HJ'],
  8: ['UTG', 'UTG+1', 'MP'],
};

const HEADS_UP_POSITION_DIRECTIONS = { 'BTN/SB': 'widest', BB: 'defend' };
const HEADS_UP_POSITION_VPIP_FACTORS = { 'BTN/SB': 1.15, BB: 1.0 };
const HEADS_UP_PREFLOP_DIRECTIONS = {
  'BTN/SB': {
    direction: 'widest',
    openFreq: 80,
    openThreshold: 24,
    sizing: '2.5bb',
    note: '单挑按钮/小盲位：几乎全范围开池，翻后拥有位置',
  },
  BB: {
    direction: 'defend',
    openFreq: 60,
    openThreshold: 28,
    sizing: '3bb',
    note: '单挑大盲：防守范围很宽，可用强牌 3-bet',
  },
};

export function getPositionDirection(pos, tableSize = 6) {
  const t = normalizeTableSize(tableSize);
  if (t === 2) return HEADS_UP_POSITION_DIRECTIONS[pos] || 'standard';
  return POSITION_DIRECTIONS[t][pos] || POSITION_DIRECTIONS[6][pos] || 'standard';
}

export function isEarlyPosition(pos, tableSize = 6) {
  const t = normalizeTableSize(tableSize);
  if (t === 2) return false;
  return EARLY_POSITIONS[t].includes(pos);
}

/* ---------- 对手位置系数（早位紧、后位宽） ---------- */

export const POSITION_VPIP_FACTORS = {
  6: { UTG: 0.8, HJ: 0.8, CO: 1.15, BTN: 1.15, SB: 1.15, BB: 1.0 },
  8: {
    UTG: 0.8,
    'UTG+1': 0.8,
    MP: 0.8,
    HJ: 0.8,
    CO: 1.15,
    BTN: 1.15,
    SB: 1.15,
    BB: 1.0,
  },
};

export const POSITION_FACTOR_TEXT = '位置系数：早位收紧（×0.8）、后位放宽（×1.15）';

export function getPositionVpipFactor(pos, tableSize = 6) {
  const t = normalizeTableSize(tableSize);
  if (t === 2) return HEADS_UP_POSITION_VPIP_FACTORS[pos] ?? 1;
  return POSITION_VPIP_FACTORS[t][pos] ?? 1;
}

/* ---------- 翻前方向（位置 → 方向 / 开池频率 / 开池门槛 / 尺度） ---------- */

export const PREFLOP_DIRECTIONS = {
  6: {
    UTG: { direction: 'tight', openFreq: 15, openThreshold: 54, sizing: '2.5bb', note: '早位只开强牌，避免被后位压制' },
    HJ: { direction: 'tight', openFreq: 18, openThreshold: 50, sizing: '2.5bb', note: '早位开池偏紧' },
    CO: { direction: 'wide', openFreq: 26, openThreshold: 42, sizing: '2.5bb', note: '后位开始放宽，争取位置' },
    BTN: { direction: 'widest', openFreq: 42, openThreshold: 33, sizing: '2.5bb', note: '按钮位最宽，位置优势最大' },
    SB: { direction: 'wide', openFreq: 36, openThreshold: 36, sizing: '3bb', note: '小盲以加注开池为主' },
    BB: { direction: 'defend', openFreq: 45, openThreshold: 34, sizing: '3bb', note: '大盲防守范围宽' },
  },
  8: {
    UTG: { direction: 'tight', openFreq: 12, openThreshold: 58, sizing: '2.5bb', note: '8-max 早位更紧' },
    'UTG+1': { direction: 'tight', openFreq: 13, openThreshold: 56, sizing: '2.5bb', note: '8-max 早位更紧' },
    MP: { direction: 'tight', openFreq: 15, openThreshold: 53, sizing: '2.5bb', note: '8-max 中前位偏紧' },
    HJ: { direction: 'standard', openFreq: 18, openThreshold: 49, sizing: '2.5bb', note: '8-max 中位标准' },
    CO: { direction: 'wide', openFreq: 24, openThreshold: 40, sizing: '2.5bb', note: '后位放宽' },
    BTN: { direction: 'widest', openFreq: 38, openThreshold: 32, sizing: '2.5bb', note: '按钮位最宽' },
    SB: { direction: 'wide', openFreq: 32, openThreshold: 35, sizing: '3bb', note: '小盲以加注开池为主' },
    BB: { direction: 'defend', openFreq: 40, openThreshold: 33, sizing: '3bb', note: '大盲防守范围宽' },
  },
};

export function getPreflopDirection(pos, tableSize = 6) {
  const t = normalizeTableSize(tableSize);
  if (t === 2) return HEADS_UP_PREFLOP_DIRECTIONS[pos] || null;
  return PREFLOP_DIRECTIONS[t][pos] || PREFLOP_DIRECTIONS[6][pos] || null;
}

export const OPEN_BASE_FREQ = { UTG: 15, HJ: 18, CO: 26, BTN: 42, SB: 36, BB: 45 };

/* ---------- 翻后方向 ---------- */

export const POSTFLOP_DIRECTIONS = {
  value: {
    id: 'value',
    label: '价值下注',
    direction: '更宽',
    text: '有强牌时主动下注/加注拿价值；对跟注站/松被动可加宽价值范围',
    sizing: '2/3 池～满池',
  },
  bluff: {
    id: 'bluff',
    label: '诈唬',
    direction: '更紧',
    text: '对跟注站/松被动不要诈唬；对紧弱可在有利位置用较小尺度施压',
    sizing: '1/3 池～1/2 池',
  },
  cbet: {
    id: 'cbet',
    label: '持续下注',
    direction: '维持当前',
    text: '有位置可小尺度持续下注；多人底池/无位置更谨慎',
    sizing: '1/3 池～1/2 池',
  },
  facingBet: {
    id: 'facing-bet',
    label: '面对下注',
    direction: '更紧',
    text: '按牌力与赔率继续，弱牌不要跟注过多',
    sizing: null,
  },
  check: {
    id: 'check',
    label: '过牌',
    direction: '维持当前',
    text: '中等牌力或无位置可过牌控制底池',
    sizing: null,
  },
  fold: {
    id: 'fold',
    label: '弃牌',
    direction: '更紧',
    text: '面对压力弃掉弱牌，保持范围强度',
    sizing: null,
  },
};

export const POSTFLOP_POSITION_DIRECTIONS = {
  ip: { direction: '更宽', text: '有位置（IP）可以更宽地持续下注与价值下注' },
  oop: { direction: '更紧', text: '无位置（OOP）应更紧地继续，多用过牌' },
};

/* ---------- 下注尺度 ---------- */

export const BET_SIZING = {
  preflopOpen: [
    { label: '2.5bb', amount: 2.5 },
    { label: '3bb', amount: 3 },
    { label: '4bb', amount: 4 },
  ],
  preflopVsRaise: [
    { label: '2.5×', mult: 2.5 },
    { label: '3×', mult: 3 },
    { label: '4×', mult: 4 },
  ],
  postflop: [
    { label: '1/3 池', frac: 1 / 3 },
    { label: '1/2 池', frac: 0.5 },
    { label: '满池', frac: 1 },
  ],
  recommended: {
    open: { minBb: 2.5, maxBb: 4, text: '翻前开池 2.5～4bb' },
    threeBet: { minMult: 2.5, maxMult: 4, text: '翻前 3-bet 为开池的 2.5～4 倍' },
    value: { minFrac: 0.6, maxFrac: 1.1, text: '价值下注 2/3 池～满池' },
    bluff: { minFrac: 0.3, maxFrac: 0.55, text: '诈唬下注 1/3～1/2 池' },
    cbet: { minFrac: 0.3, maxFrac: 0.6, text: '持续下注 1/3～1/2 池' },
  },
};

/* ---------- 对手剥削 / 深度方向 ---------- */

export const EXPLOIT_DIRECTIONS = {
  'calling-station': 'value-wider-no-bluff',
  fish: 'tighter-more-3bet',
  'loose-passive': 'thin-value-no-bluff',
  'tight-weak': 'more-bluff-steal',
  pro: 'standard-balance',
};

export const EXPLOIT_TEXT = {
  'value-wider-no-bluff': '用更宽的价值范围、不要诈唬',
  'tighter-more-3bet': '更紧、更多 3-bet',
  'thin-value-no-bluff': '薄价值、不要诈唬',
  'more-bluff-steal': '更多诈唬偷池',
  'standard-balance': '按 GTO 基线、别偏离',
};

export const EXPLOIT_FREQ_ADJ = {
  'value-wider-no-bluff': 4,
  'thin-value-no-bluff': 4,
  'tighter-more-3bet': -5,
  'more-bluff-steal': 8,
  'standard-balance': 0,
};

/* ---------- 对手对策卡（5 类对手） ---------- */

export const COUNTER_CARD_ROLES = {
  weak: '弱对手（4 类鱼）',
  strong: '强对手（pro）',
};

export const OPPONENT_COUNTER_CARDS = {
  'calling-station': {
    id: 'calling-station',
    name: '跟注站',
    role: 'weak',
    roleLabel: COUNTER_CARD_ROLES.weak,
    color: '#f59e0b',
    coreFeature: '跟注意愿极高、几乎不弃牌，中等牌力也能跟到底。',
    preflop: '收紧开池，以价值加注为主；少用弱牌偷池，别把他拖进多人底池。',
    postflop: '价值变薄、诈唬砍半：强牌加大价值注，弱牌直接放弃，不做纯诈唬。',
    deepStack: '大底池只给强牌：200bb 深度用中等牌力过牌/跟注控制底池，不主动滚大。',
    mantra: '价值变薄、诈唬砍半、大池只给强牌',
    points: [
      '价值变薄：中等偏强也能下注收价值',
      '诈唬砍半：弃牌率极低，空气牌不开火',
      '大底池只给强牌：深筹码别用中等牌滚大',
      '少慢打：让他用弱牌跟注付钱',
    ],
    disclaimer: DISCLAIMER,
  },
  fish: {
    id: 'fish',
    name: '疯鱼',
    role: 'weak',
    roleLabel: COUNTER_CARD_ROLES.weak,
    color: '#ef4444',
    coreFeature: '入池极宽、加注与诈唬都很凶，行动多但范围偏弱。',
    preflop: '收紧入池、少用中等牌缠斗；用强牌加注隔离，别用弱牌跟他的加注。',
    postflop: '少诈唬、让他打：用中等以上牌力过牌-跟注抓他的下注，只跟强牌进大底池。',
    deepStack: '深筹码更克制：不与他用中等牌打大底池，等强牌再反击。',
    mantra: '少诈唬、让他打、你只跟强牌',
    points: [
      '少诈唬：他不怕诈唬，纯诈唬无效',
      '让他打：中等以上牌力多过牌诱导他开火',
      '只跟强牌进大底池：抓诈唬要有摊牌价值',
      '用强牌加注隔离，别用弱牌硬碰',
    ],
    disclaimer: DISCLAIMER,
  },
  'loose-passive': {
    id: 'loose-passive',
    name: '松被动',
    role: 'weak',
    roleLabel: COUNTER_CARD_ROLES.weak,
    color: '#38bdf8',
    coreFeature: '入池多但以跟注为主、很少主动加注，被动挨打型。',
    preflop: '主动加注施压、收紧被动跟注；有位置多开池偷盲，少用弱牌跟注入池。',
    postflop: '主动下注施压、薄价值、少慢打：他很少反击，持续下注与中等牌价值下注都能收钱。',
    deepStack: '深筹码也别慢打：价值牌主动建池，但中等牌力控制底池、避免被反超。',
    mantra: '主动下注施压、薄价值、少慢打',
    points: [
      '主动下注施压：他很少加注反击',
      '薄价值：中等牌也可以下注拿价值',
      '少慢打：强牌尽早下注建池',
      '减少被动跟注：能用加注就别只跟',
    ],
    disclaimer: DISCLAIMER,
  },
  'tight-weak': {
    id: 'tight-weak',
    name: '紧弱',
    role: 'weak',
    roleLabel: COUNTER_CARD_ROLES.weak,
    color: '#a78bfa',
    coreFeature: '入池很窄、面对压力容易弃牌，但一旦加注往往牌力真实。',
    preflop: '多偷盲：后位用宽范围开池偷盲；面对他的加注要尊重，弱牌直接弃。',
    postflop: '多 c-bet：用较小尺度持续下注施压；被加注就尊重并收紧，别硬撑。',
    deepStack: '深筹码先控池：偷池仍有效，但大底池面对他的反击只留强牌。',
    mantra: '多偷盲、多 c-bet、被加注尊重',
    points: [
      '多偷盲：弃牌率高，后位宽范围开池',
      '多 c-bet：小尺度持续下注施压',
      '被加注尊重：他加注通常牌力真实',
      '少跟他的下注：多用主动加注',
    ],
    disclaimer: DISCLAIMER,
  },
  pro: {
    id: 'pro',
    name: '职业玩家',
    role: 'strong',
    roleLabel: COUNTER_CARD_ROLES.strong,
    color: '#22c55e',
    coreFeature: '范围平衡、防守纪律强，会针对你的偏离反制。',
    preflop: '按 GTO 基线开池与防守；不盲目放宽，不用弱牌做超额 3-bet。',
    postflop: '按 GTO 基线打、别偏离：维持标准尺度与混合频率，少做超额诈唬，他防守很平衡。',
    deepStack: '深筹码保持基线：不主动用中等牌打大底池，大底池只带强牌与坚果优势。',
    mantra: '按 GTO 基线打、别偏离、他防守很平衡',
    points: [
      '按 GTO 基线打：标准范围、标准尺度',
      '别偏离：他防守很平衡，少做超额诈唬',
      '混合打法是常态：不追求每手极端',
      '深筹码大底池只用强牌与坚果优势',
    ],
    disclaimer: DISCLAIMER,
  },
};

export const COUNTER_CARD_IDS = Object.keys(OPPONENT_COUNTER_CARDS);

export const COUNTER_CARD_LIST = COUNTER_CARD_IDS.map((id) => OPPONENT_COUNTER_CARDS[id]);

export function getCounterCard(type) {
  return OPPONENT_COUNTER_CARDS[type] || null;
}

export const DEPTH_DIRECTIONS = { 50: 'tighter', 100: 'standard', 200: 'cautious' };

export const DEPTH_TEXT = { tighter: '更紧', standard: '标准', cautious: '谨慎' };

export const DEPTH_FREQ_ADJ = { tighter: -4, standard: 0, cautious: -2 };

export const DEPTH_NOTE = {
  tighter: '短筹码：开池与跟注范围收紧',
  standard: '标准深度：按参考方向执行',
  cautious: '深筹码：更谨慎，避免进入大底池',
};

/* ---------- 错误标签（5 个，每手最多 1 个） ---------- */

export const TAG_RULES = {
  preflopLoose: {
    id: 'preflop-loose',
    label: '翻前放宽',
    priority: 1,
    rule: '在早位用低于该位置开池门槛的牌开池加注（6-max 早位：UTG/HJ；8-max 早位：UTG/UTG+1/MP）',
  },
  callTooMuch: {
    id: 'call-too-much',
    label: '跟注过多',
    priority: 2,
    rule: '面对下注的跟注次数达到该对手类型阈值，且包含明显偏弱的跟注',
    thresholds: { 'calling-station': 2, fish: 2, 'loose-passive': 2, 'tight-weak': 1 },
    defaultThreshold: 2,
    weakCallStrength: { preflop: 42, postflop: 46 },
  },
  bluffOutOfControl: {
    id: 'bluff-out-of-control',
    label: 'bluff 失控',
    priority: 3,
    rule: '对跟注站/松被动用弱牌主动下注或加注（翻前牌力 < 34，翻后牌力 < 40）',
    targetTypes: ['calling-station', 'loose-passive'],
    strength: { preflop: 34, postflop: 40 },
  },
  deepStackSpew: {
    id: 'deep-stack-spew',
    label: '深筹码乱打',
    priority: 4,
    rule: '200bb 深度进入 ≥60bb 底池且 Hero 本手投入 ≥20bb',
    stackDepth: 200,
    minPot: 60,
    minHeroCommitted: 20,
  },
  wrongTable: {
    id: 'wrong-table',
    label: '局选错',
    priority: 5,
    rule: '多鱼局（≥2 个鱼型对手）用只该对强对手打的弱牌主动加注（翻前低于开池门槛 / 翻后 < 44）',
    minFishyOpponents: 2,
    fishyTypes: ['calling-station', 'fish', 'loose-passive'],
    weakAggrPostflop: 44,
  },
};

export const TAG_DEFINITIONS = Object.values(TAG_RULES).sort((a, b) => a.priority - b.priority);

export const TAG_PRIORITY = TAG_DEFINITIONS.map((t) => t.label);

export function getTagDefinition(label) {
  return TAG_DEFINITIONS.find((t) => t.label === label) || null;
}

/* ---------- 反馈文案模板 ---------- */

export const FEEDBACK_TEMPLATES = {
  direction: (direction) => `你这手应该是【${direction}】的方向`,
  frequency: (label, freq) => `参考方向：${label}范围约 ${freq}%（${DISCLAIMER}）`,
  tag: (tag) => (tag ? `本手错误标签：${tag}` : '本手无标签'),
  noTag: '本手无标签',
  sizing: ({ streetCn, what, amount, ratioText, advice, verdict }) =>
    `${streetCn}${what} ${amount}bb${ratioText ? `（约 ${ratioText}）` : ''}；参考尺度：${advice}，${verdict}。`,
  tableSize: (tableSize, text) =>
    tableSize === 2
      ? '单挑（Heads-up）：无额外修正系数'
      : tableSize === 8
        ? `${text}（${DISCLAIMER}）`
        : '6-max 桌型：无额外修正系数',
  reasons: {
    earlyLooseOpen: ({ pos, strength, threshold }) =>
      `因为你在 ${pos} 属于早位，参考方向要求开池范围更紧；这手牌强度约 ${strength}，低于 ${pos} 的开池门槛 ${threshold}，属于放宽开池。`,
    bluffVsStation: ({ oppName, fold, streetCn, what }) =>
      `因为对手是${oppName}，他弃牌率只有 ${fold}%，诈唬无效；你在${streetCn}用偏弱的牌${what}，方向应该收紧、只做价值。`,
    tooManyCalls: ({ calls, weakCalls, oppName, vpip }) =>
      `因为你面对下注跟注了 ${calls} 次${weakCalls ? `，其中 ${weakCalls} 次牌力明显不足` : ''}；对${oppName}（VPIP ${vpip}%）跟注范围应该更紧。`,
    stealVsTightWeak: ({ folded, pos }) =>
      `因为对手是紧弱，弃牌率有 ${folded}%，在 ${pos} 用较宽范围加注偷池是对的方向，可以继续更宽。`,
    openVsStation: ({ oppName, folded }) =>
      `因为对手是${oppName}，弃牌率只有 ${folded}%，诈唬偷池无效；应该用更紧的范围开池、只用强牌做价值。`,
    openLooseGeneric: ({ oppName, vpip, raisePct, strength, pos }) =>
      `因为对手是${oppName}（VPIP ${vpip}%、加注率 ${raisePct}%），这手牌强度约 ${strength}，在 ${pos} 开池偏松，方向应更紧。`,
    foldEarlyCouldWiden: ({ pos, strength, threshold }) =>
      `你在 ${pos} 弃掉了强度约 ${strength} 的牌，高于 ${pos} 的开池门槛 ${threshold}；虽然是早位，这手牌也偏紧了，可以更宽。`,
    foldEarlyOk: ({ pos, strength }) =>
      `你在 ${pos} 弃掉强度约 ${strength} 的牌，符合早位更紧的方向。`,
    foldLateCouldWiden: ({ pos, posDirText, oppName, folded }) =>
      `因为你在 ${pos}（${posDirText}位置），而对手${oppName}弃牌率 ${folded}%，这类牌可以更宽地入池。`,
    foldFacingCouldContinue: ({ strength, oppName, pos }) =>
      `这手牌强度约 ${strength}，面对${oppName}的加注仍有足够牌力，${pos} 的防守/继续范围可以更宽。`,
    foldFacingOk: ({ oppName, strength }) =>
      `面对${oppName}的加注，弃掉强度约 ${strength} 的牌符合更紧的方向。`,
    limpTooLoose: ({ strength, pos, threshold }) =>
      `用强度约 ${strength} 的牌在 ${pos} 跟注入池偏松（低于 ${pos} 开池门槛 ${threshold}）；方向应该更紧。`,
    limpFine: ({ strength, pos }) =>
      `这手牌强度约 ${strength}，足以在 ${pos} 主动加注入池而不是被动跟注；方向本身没问题。`,
    callVsRaiseLoose: ({ oppName, strength }) =>
      `面对${oppName}的加注，用强度约 ${strength} 的牌跟注偏松；应该更紧地选择继续范围。`,
    postflopValueStation: ({ oppName, callPct }) =>
      `因为对手是${oppName}，跟注意愿高（call ${callPct}%），用强牌做价值下注是对的方向，价值范围可以更宽。`,
    postflopValueGeneric: ({ strength, oppName, folded }) =>
      `用强度约 ${strength} 的牌主动下注/加注是清晰的价值方向；对手是${oppName}（弃牌率 ${folded}%）。`,
    postflopBluffTightWeak: ({ folded }) =>
      `因为对手是紧弱，弃牌率有 ${folded}%，持续下注/诈唬偷池是有效方向，可以更宽地施压。`,
    postflopVsFish: ({ raisePct }) =>
      `因为对手是疯鱼，加注率高达 ${raisePct}%，应该用更紧的范围与其缠斗、用强牌反击。`,
    postflopKeep: ({ oppName, vpip, folded, pos, posDirText }) =>
      `对手是${oppName}（VPIP ${vpip}%、弃牌率 ${folded}%），本手翻后处理与 ${pos} 的参考方向「${posDirText}」一致。`,
    postflopFoldContinue: ({ strength, oppName, folded }) =>
      `面对下注，强度约 ${strength} 的牌通常足够继续；对${oppName}（弃牌率 ${folded}%）防守范围可以更宽。`,
    postflopFoldOk: ({ strength }) =>
      `面对下注，用强度约 ${strength} 的牌弃牌符合更紧的方向。`,
    fallbackKeep: ({ oppName, vpip, folded, pos, posDirText }) =>
      `对手是${oppName}（VPIP ${vpip}%、弃牌率 ${folded}%），${pos} 位置参考方向为「${posDirText}」，本手打法方向基本一致。`,

    /* ---------- 职业玩家（pro）专属 ---------- */
    proPostflopValue: ({ strength }) =>
      `这手牌强度约 ${strength}，对职业玩家做价值下注没问题，但别指望他像鱼一样用弱牌跟到底——按 GTO 基线、保持标准尺度即可。`,
    proPostflopSmallBluff: ({ strength }) =>
      `职业玩家的防守很平衡，用强度约 ${strength} 的牌主动下注/加注是超额的诈唬（过度诈唬），他会反加剥削你；对职业玩家按 GTO 基线收紧诈唬、别偏离。`,
    proPostflopKeep: ({ pos, posDirText }) =>
      `对手是职业玩家，本手翻后处理与 ${pos} 的参考方向「${posDirText}」基本一致；对职业玩家按 GTO 基线打、别偏离，混合打法是常态。`,
    proPreflopLoose: ({ pos, strength, threshold }) =>
      `对手是职业玩家，用强度约 ${strength} 的牌在 ${pos} 开池低于门槛 ${threshold}，是在偏离 GTO 基线；对职业玩家需要更紧。`,
    proFoldKeep: ({ pos }) =>
      `对手是职业玩家，在 ${pos} 弃掉这手牌符合 GTO 的紧度，保持即可。`,
  },
};

export {
  PLAIN_OPPONENT_TIPS,
  PLAIN_TAG_EXPLANATIONS,
  buildPlainFeedback,
} from './plain.js';
