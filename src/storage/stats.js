import { OPPONENT_DEFAULTS, TAG_PRIORITY } from '../game/reference.js';

export const NO_TAG = '无标签';

export function aggregateHands(hands = []) {
  const total = hands.length;
  const tagMap = new Map();
  const oppMap = new Map();
  const monthMap = new Map();
  let evCount = 0;
  let evTotalRaw = 0;
  let evPositiveCount = 0;
  const evHands = [];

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

    if (typeof h.evEstimate === 'number' && Number.isFinite(h.evEstimate)) {
      evCount += 1;
      evTotalRaw += h.evEstimate;
      if (h.evEstimate > 0) evPositiveCount += 1;
      evHands.push(h);
    }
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

  const evTotal = Math.round(evTotalRaw * 10) / 10 || 0;
  const evPositivePct = evCount ? Math.round((evPositiveCount / evCount) * 100) : 0;
  const evCurve = evHands
    .slice()
    .sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))
    .slice(-20)
    .map((h) => ({
      id: h.id || null,
      timestamp: h.timestamp || '',
      evSign: h.evSign || (h.evEstimate >= 0 ? '+' : '-'),
      evEstimate: h.evEstimate,
      evResult: typeof h.evResult === 'number' ? h.evResult : null,
    }));

  return {
    total,
    byTag,
    byOpponent,
    byMonth,
    evCount,
    evTotal,
    evPositiveCount,
    evPositivePct,
    evPositiveRatio: evCount ? evPositiveCount / evCount : 0,
    evCurve,
  };
}
