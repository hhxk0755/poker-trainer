import { getPositions } from './reference.js';
import { OPPONENT_IDS } from './opponents.js';

export const CONFIG_KEY = 'poker-trainer-config';

export const DEFAULT_CONFIG = Object.freeze({
  heroSeat: 'random',
  stackDepth: 100,
  opponentStyle: 'mix',
  tableSize: 6,
});

const STACK_DEPTHS = [50, 100, 200];
const TABLE_SIZES = [6, 8];
const OPPONENT_STYLES = ['mix', ...OPPONENT_IDS];

export function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const tableSize = TABLE_SIZES.includes(Number(src.tableSize))
    ? Number(src.tableSize)
    : DEFAULT_CONFIG.tableSize;
  const stackDepth = STACK_DEPTHS.includes(Number(src.stackDepth))
    ? Number(src.stackDepth)
    : DEFAULT_CONFIG.stackDepth;
  const opponentStyle = OPPONENT_STYLES.includes(src.opponentStyle)
    ? src.opponentStyle
    : DEFAULT_CONFIG.opponentStyle;
  const seats = getPositions(tableSize);
  const heroSeat =
    src.heroSeat === 'random' || seats.includes(src.heroSeat)
      ? src.heroSeat
      : DEFAULT_CONFIG.heroSeat;
  return { heroSeat, stackDepth, opponentStyle, tableSize };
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
