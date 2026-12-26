import { RoundReport } from './RoundReport.jsx';

export function RoundReportModal({
  report,
  bbAmount,
  onStartNext,
  onOpenStats,
  onClose,
  onStartPractice,
  coach,
  coachEnabled,
  onRequestCoach,
}) {
  return (
    <div className="modal-backdrop">
      <div
        className="modal-card round-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="轮次综合评估"
      >
        <RoundReport
          report={report}
          bbAmount={bbAmount}
          onStartPractice={onStartPractice}
          coach={coach}
          coachEnabled={coachEnabled}
          onRequestCoach={onRequestCoach}
        />
        <div className="fb-actions">
          <button className="btn btn-ghost" onClick={onOpenStats}>
            📒 我的手牌记录
          </button>
          <button className="btn btn-primary" onClick={onStartNext}>
            开始下一轮
          </button>
        </div>
        <button className="link-btn" onClick={onClose}>
          稍后再说
        </button>
      </div>
    </div>
  );
}
