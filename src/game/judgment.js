import { cardLabel } from './cards.js';
import { summarizeResult } from './feedback.js';
import {
  OPPONENT_DEFAULTS,
  getOpponentParams,
  normalizeTableSize,
} from './reference.js';

export const JUDGMENT_TERMS = ['开池', '3-bet', '持续下注', '价值下注', '诈唬', '弃牌率', '范围'];

const STREET_CN = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌' };

function mainOpponentInfo(game) {
  const oppPlayers = game.players.filter((p) => !p.isHero);
  if (!oppPlayers.length) return { type: null, name: '未知' };
  const mainOpp = oppPlayers.reduce(
    (a, b) => ((b.committed || 0) > (a.committed || 0) ? b : a),
    oppPlayers[0],
  );
  const tableSize = normalizeTableSize(game.config?.tableSize);
  const params =
    getOpponentParams(mainOpp.type, tableSize) || OPPONENT_DEFAULTS[mainOpp.type] || null;
  return { type: mainOpp.type || null, name: params ? params.name : '未知' };
}

export function formatActionLine(log = []) {
  const parts = [];
  for (const entry of log) {
    if (!entry) continue;
    if (entry.kind === 'action') {
      const text = String(entry.text || '');
      parts.push(text.replace(/^[^(（]*[(（]你[)）]\s*/, '你'));
    } else if (entry.kind === 'street') {
      const text = String(entry.text || '');
      const m = text.match(/^【(.+?)】(.*)$/);
      if (m) {
        const cards = m[2].split(/\s+/).filter(Boolean).join('');
        parts.push(`${m[1]} ${cards}`);
      } else {
        parts.push(text);
      }
    }
  }
  return parts.join(' → ');
}

export function buildHandReview(game) {
  const hero = game.players[game.heroSeat];
  const opp = mainOpponentInfo(game);
  const hole = (hero.hole || []).slice();
  const board = (game.board || []).slice();
  return {
    hole,
    holeText: hole.map(cardLabel).join(''),
    position: hero.position,
    stackDepth: game.config?.stackDepth,
    opponentType: opp.type,
    opponentName: opp.name,
    board,
    boardText: board.map(cardLabel).join(' '),
    actionLine: formatActionLine(game.log || []) || '（本手无行动记录）',
    result: summarizeResult(game),
  };
}

function withCursor(text) {
  const idx = text.indexOf('……');
  return { text, cursor: idx >= 0 ? idx : text.length };
}

export function buildQuickTemplates(game) {
  const hero = game.players[game.heroSeat];
  const review = buildHandReview(game);
  const pos = hero.position;
  const hand = review.holeText;
  const opp = review.opponentName;
  const hh = game.heroHistory || [];
  const out = [];
  const seen = new Set();
  const add = (id, label, text) => {
    if (out.length >= 3 || seen.has(id)) return;
    seen.add(id);
    out.push({ id, label, ...withCursor(text) });
  };

  const preActs = hh.filter((x) => x.street === 'preflop');
  const firstPre = preActs.find((x) => x.type !== 'check') || preActs[0];
  if (firstPre) {
    if (firstPre.type === 'raise') {
      if (firstPre.facingRaise) {
        add('preflop-3bet', '翻前加注', `我在 ${pos} 用 ${hand} 面对加注 3-bet，是因为……`);
      } else {
        add('preflop-open', '翻前加注', `我在 ${pos} 用 ${hand} 加注开池，是因为……`);
      }
    } else if (firstPre.type === 'call') {
      add('preflop-call', '翻前跟注', `我在 ${pos} 用 ${hand} 跟注，是因为……`);
    } else if (firstPre.type === 'fold') {
      add('preflop-fold', '翻前弃牌', `我在 ${pos} 用 ${hand} 弃牌，是因为……`);
    } else if (firstPre.type === 'check') {
      add('preflop-check', '翻前过牌', `我在 ${pos} 用 ${hand} 过牌，是因为……`);
    }
  }

  const postActs = hh.filter((x) => x.street !== 'preflop');
  const usedPostTypes = new Set();
  for (let i = postActs.length - 1; i >= 0; i--) {
    if (out.length >= 3) break;
    const act = postActs[i];
    if (usedPostTypes.has(act.type)) continue;
    usedPostTypes.add(act.type);
    const streetCn = STREET_CN[act.street] || act.street || '翻后';
    if (act.type === 'bet') {
      add(`post-bet-${act.street}`, '翻后下注', `${streetCn} 我下注，是因为……`);
    } else if (act.type === 'raise') {
      add(`post-raise-${act.street}`, '翻后加注', `${streetCn} 我加注，是因为……`);
    } else if (act.type === 'call') {
      add(`post-call-${act.street}`, '翻后跟注', `${streetCn} 我跟注，是因为……`);
    } else if (act.type === 'check') {
      add(`post-check-${act.street}`, '翻后过牌', `${streetCn} 我过牌，是因为……`);
    } else if (act.type === 'fold') {
      const what = act.facingRaise ? '加注' : '下注';
      add(`post-fold-${act.street}`, '翻后弃牌', `面对${opp}的${what}我弃牌，因为……`);
    }
  }

  if (out.length < 3) add('opponent', '对手类型', `对手是${opp}，这手我的判断是……`);
  if (out.length < 3) add('overall', '整体思路', '这手我的整体思路是……');
  if (out.length < 3) add('position', '位置思路', `我在 ${pos} 位置，这手我的思路是……`);
  return out;
}

function templateText(tpl) {
  if (typeof tpl === 'string') return tpl;
  return tpl && typeof tpl.text === 'string' ? tpl.text : '';
}

function templateStem(tpl) {
  const text = templateText(tpl);
  const idx = text.indexOf('……');
  return (idx >= 0 ? text.slice(0, idx) : text).trim();
}

export function isTemplateInserted(text, tpl) {
  const stem = templateStem(tpl);
  if (!stem) return false;
  return String(text || '').includes(stem);
}

export function appendTemplate(text, tpl) {
  const src = String(text || '');
  const block = templateText(tpl);
  if (!block) return { text: src, cursor: src.length };
  if (isTemplateInserted(src, tpl)) return { text: src, cursor: src.length };
  if (!src.trim()) return { text: block, cursor: block.length };
  const sep = src.endsWith('\n\n') ? '' : src.endsWith('\n') ? '\n' : '\n\n';
  const next = src + sep + block;
  return { text: next, cursor: next.length };
}

const END_BLOCK = /[\s，。、；：,.;:!?！？…（(「“"'/]$/;
const START_BLOCK = /^[\s，。、；：,.;:!?！？…）)」”"'/]/;

export function insertTerm(text, start, end, term) {
  const src = String(text || '');
  const s = Math.max(0, Math.min(src.length, Number.isFinite(start) ? start : src.length));
  const e = Math.max(s, Math.min(src.length, Number.isFinite(end) ? end : s));
  const before = src.slice(0, s);
  const after = src.slice(e);
  const sepBefore = before && !END_BLOCK.test(before) ? ' ' : '';
  const sepAfter = after && !START_BLOCK.test(after) ? ' ' : '';
  const next = before + sepBefore + term + sepAfter + after;
  return {
    text: next,
    cursor: before.length + sepBefore.length + term.length + sepAfter.length,
  };
}
