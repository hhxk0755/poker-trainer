import { OPPONENT_DEFAULTS, TAG_PRIORITY } from '../game/reference.js';

export const NO_TAG = '无标签';

export function aggregateHands(hands = []) {
  const total = hands.length;
  const tagMap = new Map();
  const oppMap = new Map();
  const monthMap = new Map();

  for (const h of hands) {
    const tag = h.tag || NO_TAG;
    tagMap.set(tag, (tagMap.get(tag) || 0) + 1);

    const oppKey = h.opponentType || 'unknown';
    oppMap.set(oppKey, (oppMap.get(oppKey) || 0) + 1);

    const month = h.month || (h.timestamp ? String(h.timestamp).slice(0, 7) : '未知');
    if (!monthMap.has(month)) monthMap.set(month, { month, total: 0, tags: {} });
    const m = monthMap.get(month);
    m.total += 1;
    m.tags[tag] = (m.tags[tag] || 0) + 1;
  }

  const pct = (count) => (total ? Math.round((count / total) * 100) : 0);

  const extraTags = [...tagMap.keys()].filter((k) => !TAG_PRIORITY.includes(k) && k !== NO_TAG);
  const tagLabels = [...new Set([...TAG_PRIORITY, NO_TAG, ...extraTags])];
  const byTag = tagLabels.map((label) => {
    const count = tagMap.get(label) || 0;
    return { label, count, pct: pct(count) };
  });

  const oppBase = Object.keys(OPPONENT_DEFAULTS);
  const extraOpps = [...oppMap.keys()].filter((k) => !oppBase.includes(k));
  const byOpponent = [...new Set([...oppBase, ...extraOpps])].map((key) => {
    const count = oppMap.get(key) || 0;
    return {
      key,
      label: OPPONENT_DEFAULTS[key]?.name || (key === 'unknown' ? '未知' : key),
      count,
      pct: pct(count),
    };
  });

  const byMonth = [...monthMap.values()].sort((a, b) => b.month.localeCompare(a.month));

  return { total, byTag, byOpponent, byMonth };
}
