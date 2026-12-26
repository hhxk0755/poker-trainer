import { withMoneyConversion } from '../game/money.js';
import { AiCoachCard } from './AiCoachCard.jsx';

function fmtNet(value) {
  const v = Math.round((Number(value) || 0) * 100) / 100;
  if (v > 0) return `+${v}bb`;
  if (v < 0) return `-${Math.abs(v)}bb`;
  return '0bb';
}

export function SessionSettlementModal({
  settlement,
  bbAmount,
  onRestart,
  onOpenStats,
  coach,
  coachEnabled,
  onRequestCoach,
}) {
  if (!settlement) return null;
  const {
    reason,
    handsPlayed,
    net,
    startingStack,
    heroStack,
    topUps,
    report,
  } = settlement;
  const isBust = reason === 'hero-bust';
  const title = isBust ? '筹码输光 · 本轮结束' : '对手全部下桌 · 本轮结束';
  const subtitle = isBust
    ? `你带入的 ${startingStack}bb 已输光，本轮按现金局规矩结算。`
    : '桌上的对手都已输光下桌，只剩你一个，本轮结算。';
  const netText = withMoneyConversion(fmtNet(net), net, bbAmount);
  const tagRows = (report?.tagDistribution || []).filter(
    (row) => row.count > 0 && row.label !== '无标签',
  );
  const focus = report?.focus || null;

  return (
    <div className="modal-backdrop">
      <div
        className="modal-card settlement-card"
        role="dialog"
        aria-modal="true"
        aria-label="本轮结算"
      >
        <div className="settlement-kicker">本轮结算 · CASH SESSION</div>
        <div className="settlement-title">{title}</div>
        <div className="settlement-sub">{subtitle}</div>

        <div className="settlement-grid">
          <div className="settlement-stat">
            <div className="settlement-stat-label">本轮手数</div>
            <div className="settlement-stat-value">{handsPlayed} 手</div>
          </div>
          <div className="settlement-stat">
            <div className="settlement-stat-label">本轮盈亏</div>
            <div
              className={`settlement-stat-value ${
                net > 0 ? 'pos' : net < 0 ? 'neg' : ''
              }`}
            >
              {netText}
            </div>
          </div>
        </div>
        <div className="settlement-meta">
          起始 {startingStack}bb · 期末 {heroStack}bb · 补码 {topUps || 0} 次
        </div>

        <section className="settlement-section">
          <div className="settlement-section-head">
            <span className="fb-label">错误标签分布</span>
            <span className="settlement-hint">
              {report?.handCount != null ? `已存档 ${report.handCount} 手` : ''}
            </span>
          </div>
          {tagRows.length ? (
            <div className="settlement-tags">
              {tagRows.map((row) => (
                <div key={row.label} className="settlement-tag-row">
                  <span className="settlement-tag-name">{row.label}</span>
                  <span className="settlement-tag-bar" aria-hidden="true">
                    <span
                      className="settlement-tag-fill"
                      style={{ width: `${Math.max(4, row.pct)}%` }}
                    />
                  </span>
                  <span className="settlement-tag-num">
                    {row.count} 次 · {row.pct}%
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="settlement-empty">本轮没有触发错误标签，保持得很好。</div>
          )}
        </section>

        <section className="settlement-section settlement-focus">
          <div className="fb-label">本轮重点</div>
          <div className="settlement-focus-title">
            {focus?.title || '维持当前'}
          </div>
          <div className="settlement-focus-basis">
            {focus?.basis || '本轮无系统重点。'}
          </div>
          <div className="settlement-focus-goal">
            {focus?.goal || report?.goal || '下一轮：保持当前范围与尺度。'}
          </div>
          <div className="round-focus-note">
            本轮重点只作评估提示，不改发牌。
          </div>
        </section>

        {report && coachEnabled && (
          <section className="settlement-section settlement-coach">
            <AiCoachCard
              coach={coach}
              coachEnabled={coachEnabled}
              onRequest={onRequestCoach}
              title="AI 教练 · 本轮盲评"
            />
          </section>
        )}

        <div className="fb-actions">
          <button type="button" className="btn btn-ghost" onClick={onOpenStats}>
            📒 我的手牌记录
          </button>
          <button type="button" className="btn btn-primary" onClick={onRestart}>
            重新开始一轮
          </button>
        </div>
      </div>
    </div>
  );
}
