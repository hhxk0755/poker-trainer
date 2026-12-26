export function AiCoachCard({
  coach,
  coachEnabled,
  onRequest,
  title = 'AI 教练 · 盲评',
}) {
  if (!coachEnabled) return null;
  const status = coach?.status || 'idle';

  return (
    <section className="coach-agent-card" aria-live="polite">
      <div className="coach-agent-head">
        <span className="coach-agent-title">🤖 {title}</span>
        <span className="coach-agent-badge">盲评 · 不含对手私牌</span>
      </div>
      {status === 'loading' && (
        <div className="coach-agent-loading">
          <span className="thinking-dot" />
          <span>教练正在看你的手牌与行动线…</span>
        </div>
      )}
      {status === 'ok' && <div className="coach-agent-text">{coach.text}</div>}
      {status === 'error' && (
        <div className="coach-agent-error">{coach?.error || 'AI 教练暂时不可用'}</div>
      )}
      {status === 'idle' && (
        <div className="coach-agent-loading">教练准备中…</div>
      )}
      {onRequest && status !== 'loading' && (
        <button
          type="button"
          className="coach-agent-retry"
          onClick={onRequest}
        >
          {status === 'ok' ? '换一条点评' : '让 AI 教练点评'}
        </button>
      )}
      <div className="coach-agent-note">
        只看 Hero 手牌、公共牌与行动线；方向性建议，非 solver 精确值。
      </div>
    </section>
  );
}
