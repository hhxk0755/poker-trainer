import { useEffect, useMemo, useState } from 'react';
import { OPPONENT_DEFAULTS } from '../game/reference.js';
import {
  PRACTICE_DEPTHS,
  buildPracticeSource,
  buildPracticeTarget,
  classifyStartingHand,
} from '../game/practice.js';

export function PracticeEntry({
  source,
  title = '针对训练',
  note = '只发对应场景的牌 · 连续 10 手不重复同类错误即达成',
  onStartPractice,
  className = '',
}) {
  const info = useMemo(() => buildPracticeSource(source || {}), [source]);
  const handInfo = useMemo(() => classifyStartingHand(info.heroCards), [info.heroCards]);
  const depthKey = PRACTICE_DEPTHS.includes(info.stackDepth) ? info.stackDepth : 100;
  const [depth, setDepth] = useState(depthKey);

  useEffect(() => {
    setDepth(depthKey);
  }, [depthKey]);

  const position = info.position || null;
  const handKey = handInfo?.key || null;
  const opponentType = info.opponentType || null;
  const oppName = opponentType
    ? OPPONENT_DEFAULTS[opponentType]?.name || opponentType
    : null;
  const canHand = Boolean(position || handKey);
  const canOpp = Boolean(opponentType);
  const canBoth = canHand && canOpp;

  const handDesc = [position, handKey].filter(Boolean).join(' · ') || '按位置 / 牌型';
  const oppDesc = oppName ? `对${oppName}` : '按对手类型';
  const bothDesc =
    [position, handKey, oppName ? `对${oppName}` : null].filter(Boolean).join(' · ') ||
    '牌型 + 对手';

  const start = (mode) => {
    if (!onStartPractice) return;
    onStartPractice(buildPracticeTarget(info, mode, { stackDepth: depth }));
  };

  return (
    <section className={`practice-entry${className ? ` ${className}` : ''}`}>
      <div className="practice-entry-head">
        <div className="practice-entry-title">{title}</div>
        {note && <div className="practice-entry-note">{note}</div>}
      </div>

      <div className="practice-depth-row">
        <span className="practice-depth-label">深度</span>
        {PRACTICE_DEPTHS.map((d) => (
          <button
            key={d}
            type="button"
            className={`practice-depth-btn${depth === d ? ' active' : ''}`}
            aria-pressed={depth === d}
            onClick={() => setDepth(d)}
          >
            {d}bb
          </button>
        ))}
      </div>

      <div className="practice-entry-options">
        <button
          type="button"
          className="practice-entry-option"
          disabled={!canHand || !onStartPractice}
          onClick={() => start('hand')}
        >
          <span className="practice-entry-option-title">针对这类牌练</span>
          <span className="practice-entry-option-desc">{handDesc}</span>
        </button>
        <button
          type="button"
          className="practice-entry-option"
          disabled={!canOpp || !onStartPractice}
          onClick={() => start('opponent')}
        >
          <span className="practice-entry-option-title">针对这个对手练</span>
          <span className="practice-entry-option-desc">{oppDesc}</span>
        </button>
        <button
          type="button"
          className="practice-entry-option both"
          disabled={!canBoth || !onStartPractice}
          onClick={() => start('both')}
        >
          <span className="practice-entry-option-title">两个一起练</span>
          <span className="practice-entry-option-desc">{bothDesc}</span>
        </button>
      </div>
    </section>
  );
}
