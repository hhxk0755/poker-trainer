import { PRACTICE_TARGET_STREAK } from '../game/practice.js';

export function PracticeBar({ practice, plan, onExit, onNextFocus }) {
  if (!practice) return null;
  const target = practice.target || PRACTICE_TARGET_STREAK;
  const streak = Math.min(practice.done ? target : practice.streak || 0, target);
  const pct = target > 0 ? Math.min(100, Math.round((streak / target) * 100)) : 0;
  const done = !!practice.done;
  const focusText = practice.focus || practice.label || plan?.label || '综合场景';

  return (
    <div
      className={`practice-bar${done ? ' done' : ''}`}
      role="status"
      aria-label="目标练习"
      title={plan?.hint || ''}
    >
      <div className="practice-main">
        <span className="practice-title">{done ? '✓ 目标达成' : '🎯 目标练习'}</span>
        <span className="practice-focus">{focusText}</span>
        <span className="practice-count">
          {done ? `连续 ${target} 手未再犯` : `连续 ${streak}/${target} 手未再犯`}
        </span>
        <div className="practice-actions">
          {done && (
            <button type="button" className="practice-btn primary" onClick={onNextFocus}>
              换下一个重点
            </button>
          )}
          <button type="button" className="practice-btn" onClick={onExit}>
            退出
          </button>
        </div>
      </div>
      <div className="practice-track" aria-hidden="true">
        <div className="practice-fill" style={{ width: `${done ? 100 : pct}%` }} />
      </div>
      {plan?.hint && <div className="practice-hint">场景：{plan.label} · {plan.hint}</div>}
    </div>
  );
}
