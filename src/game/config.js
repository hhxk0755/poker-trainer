import { getPositions } from './reference.js';
import { OPPONENT_IDS } from './opponents.js';
import {
  DEFAULT_STARTING_STACK,
  STARTING_STACK_OPTIONS,
  normalizeStartingStack,
} from './chips.js';

export { DEFAULT_STARTING_STACK, STARTING_STACK_OPTIONS, normalizeStartingStack };

export const CONFIG_KEY = 'poker-trainer-config';

export const DEFAULT_CONFIG = Object.freeze({
  heroSeat: 'random',
  stackDepth: 100,
  opponentStyle: 'mix',
  tableSize: 6,
});

export const DEFAULT_TRAINING_MODE = 'real';
export const DEFAULT_TRAINING_OPPONENT = 'calling-station';

export const TRAINING_MODES = Object.freeze([
  Object.freeze({
    id: 'real',
    label: '真实局',
    note: '随机（位置/牌型/对手/深度都随机），筹码逐手连续',
  }),
  Object.freeze({
    id: 'preflop',
    label: '翻前专项',
    note: '所有牌都打，每次都发到翻前做决定的场景；打下去能看到翻牌',
  }),
  Object.freeze({
    id: 'postflop',
    label: '翻后专项',
    note: '只发能走到翻牌的牌，翻前全部跟注，直接练翻后决策',
  }),
  Object.freeze({
    id: 'opponent',
    label: '对手专项',
    note: '指定一种对手类型，整轮专门跟他打',
  }),
]);

export const TRAINING_MODE_IDS = Object.freeze(TRAINING_MODES.map((m) => m.id));

const STACK_DEPTHS = [50, 100, 200];
const TABLE_SIZES = [6, 8];
const OPPONENT_STYLES = ['mix', ...OPPONENT_IDS];
const AI_KEYS = ['aiOpponentEnabled', 'aiRole', 'aiSeat', 'aiHeadsUp', 'coachEnabled'];
const HU_SEATS = ['BTN/SB', 'BB'];

export const DEFAULT_AI_ROLE = 'pro';
export const DEFAULT_AI_SEAT = 'BTN';

export function normalizeTrainingMode(value) {
  return TRAINING_MODE_IDS.includes(value) ? value : DEFAULT_TRAINING_MODE;
}

export function normalizeTrainingOpponent(value) {
  return OPPONENT_IDS.includes(value) ? value : DEFAULT_TRAINING_OPPONENT;
}

export function normalizeAiRole(value) {
  return OPPONENT_IDS.includes(value) ? value : DEFAULT_AI_ROLE;
}

function headsUpAiSeat(heroSeat) {
  if (heroSeat === HU_SEATS[0]) return HU_SEATS[1];
  if (heroSeat === HU_SEATS[1]) return HU_SEATS[0];
  return 'random';
}

function normalizeAiSeatValue(rawSeat, seats, heroSeat, headsUpActive) {
  if (headsUpActive) return headsUpAiSeat(heroSeat);
  const conflictFree = (seat) => seat === 'random' || heroSeat === 'random' || seat !== heroSeat;
  if (seats.includes(rawSeat) && conflictFree(rawSeat)) return rawSeat;
  if (seats.includes(DEFAULT_AI_SEAT) && conflictFree(DEFAULT_AI_SEAT)) {
    return DEFAULT_AI_SEAT;
  }
  return seats.find(conflictFree) || 'random';
}

export function resolveAiSettings(config) {
  const src = config && typeof config === 'object' ? config : {};
  const baseTableSize = TABLE_SIZES.includes(Number(src.tableSize))
    ? Number(src.tableSize)
    : DEFAULT_CONFIG.tableSize;
  const enabled = src.aiOpponentEnabled === true;
  const headsUpRequested = src.aiHeadsUp === true;
  const headsUp = enabled && headsUpRequested;
  const tableSize = headsUp ? 2 : baseTableSize;
  const seats = getPositions(tableSize);
  const heroSeat =
    src.heroSeat === 'random' || seats.includes(src.heroSeat) ? src.heroSeat : 'random';
  const role = normalizeAiRole(src.aiRole);
  const seat = normalizeAiSeatValue(src.aiSeat, seats, heroSeat, headsUp);
  const coachEnabled =
    src.coachEnabled === undefined ? enabled : src.coachEnabled === true;
  return {
    enabled,
    role,
    seat,
    headsUp,
    baseTableSize,
    tableSize,
    heroSeat,
    coachEnabled,
  };
}

export function resolveStartingStack(config) {
  if (!config || typeof config !== 'object') return DEFAULT_STARTING_STACK;
  if (config.startingStack === undefined) return DEFAULT_STARTING_STACK;
  return normalizeStartingStack(config.startingStack);
}

export function resolveTrainingMode(config) {
  if (!config || typeof config !== 'object') return DEFAULT_TRAINING_MODE;
  return normalizeTrainingMode(config.trainingMode);
}

export function resolveTrainingOpponent(config) {
  if (!config || typeof config !== 'object') return DEFAULT_TRAINING_OPPONENT;
  return normalizeTrainingOpponent(config.trainingOpponent);
}

export function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const baseTableSize = TABLE_SIZES.includes(Number(src.tableSize))
    ? Number(src.tableSize)
    : DEFAULT_CONFIG.tableSize;
  const stackDepth = STACK_DEPTHS.includes(Number(src.stackDepth))
    ? Number(src.stackDepth)
    : DEFAULT_CONFIG.stackDepth;
  const opponentStyle = OPPONENT_STYLES.includes(src.opponentStyle)
    ? src.opponentStyle
    : DEFAULT_CONFIG.opponentStyle;
  const hasAiFields = AI_KEYS.some((key) => src[key] !== undefined);
  const aiEnabled = src.aiOpponentEnabled === true;
  const aiHeadsUp = src.aiHeadsUp === true;
  const effectiveTableSize = aiEnabled && aiHeadsUp ? 2 : baseTableSize;
  const seats = getPositions(effectiveTableSize);
  const heroSeat =
    src.heroSeat === 'random' || seats.includes(src.heroSeat)
      ? src.heroSeat
      : DEFAULT_CONFIG.heroSeat;
  const normalized = { heroSeat, stackDepth, opponentStyle, tableSize: baseTableSize };
  if (src.startingStack !== undefined) {
    normalized.startingStack = normalizeStartingStack(src.startingStack);
  }
  if (src.trainingMode !== undefined) {
    normalized.trainingMode = normalizeTrainingMode(src.trainingMode);
  }
  if (src.trainingOpponent !== undefined) {
    normalized.trainingOpponent = normalizeTrainingOpponent(src.trainingOpponent);
  }
  if (hasAiFields) {
    normalized.aiOpponentEnabled = aiEnabled;
    normalized.aiRole = normalizeAiRole(src.aiRole);
    normalized.aiSeat = normalizeAiSeatValue(
      src.aiSeat,
      seats,
      heroSeat,
      aiEnabled && aiHeadsUp,
    );
    normalized.aiHeadsUp = aiHeadsUp;
    normalized.coachEnabled = src.coachEnabled === undefined ? aiEnabled : src.coachEnabled === true;
  }
  return normalized;
}

export function loadConfig() {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_CONFIG };
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(config) {
  const normalized = normalizeConfig(config);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(normalized));
    }
  } catch {
    /* ignore */
  }
  return normalized;
}
