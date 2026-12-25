import { Card } from './Card.jsx';
import { EV_NOTE } from '../game/reference.js';

function fmtEvBb(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const v = Math.round(value * 10) / 10;
  return `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1)}bb`;
}

function fmtResultBb(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const v = Math.round(value * 100) / 100;
  const sign = v > 0 ? '+' : v < 0 ? '-' : '';
  return `${sign}${String(Math.abs(v))}bb`;
}

function fmtDeltaBb(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const v = Math.round(value * 10) / 10;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}bb`;
}

function fmtDeltaCount(n) {
  if (!n) return '±0';
  return n > 0 ? `+${n}` : `${n}`;
}

function tagDeltaTone(label, delta) {
  if (!delta) return '';
  const isNoTag = label === '无标签';
  const up = delta > 0;
  return (isNoTag ? !up : up) ? 'up' : 'down';
}

export function RoundReport({ report }) {
  const { focus, reviewHands, goal, comparison } = report;

  return (
    <div className="round-report">
      <div className="round-disclaimer">{report.disclaimer}</div>

      <div className="round-head">
        <div className="round-head-title">
          <span>第 {report.roundIndex} 轮综合评估</span>
          <span className="round-head-badge">{report.handCount} 手</span>
        </div>
        <div className="round-head-sub">
          决策 EV 合计{' '}
          <b className={report.evTotal >= 0 ? 'pos' : 'neg'}>{fmtEvBb(report.evTotal)}</b>
          {' · '}EV 为正 {report.evPositivePct}%（{report.evCount} 手）
        </div>
      </div>

      <section className="round-card round-focus">
        <div className="fb-label">本轮重点 · 只改 1 个</div>
        <div className="round-focus-title">{focus.title}</div>
        <div className="round-focus-basis">{focus.basis}</div>
      </section>

      <section className="round-card">
        <div className="round-card-head">
          <span className="fb-label">3 手最值得复盘</span>
          <span className="round-hint">按 EV 损失排序 · 赢牌也可能打错</span>
        </div>
        {reviewHands.length ? (
          <div className="round-review-list">
            {reviewHands.map((item) => (
              <article
                key={item.id || `${item.timestamp}-${item.position}`}
                className="round-review"
              >
                <div className="round-review-head">
                  <div className="round-review-cards">
                    {item.cards.length ? (
                      item.cards.map((card, i) => <Card key={`${card}-${i}`} card={card} small />)
                    ) : (
                      <span className="mb-card-none">—</span>
                    )}
                  </div>
                  <div className="round-review-meta">
                    <span className="mb-pos">{item.position || '—'}</span>
                    <span className="mb-opp">{item.opponentName}</span>
                    {item.tag && <span className="mb-tag has-tag">{item.tag}</span>}
                    {item.wonButWrong && <span className="round-won-wrong">赢了但打错</span>}
                  </div>
                </div>
                <div className="round-review-line">
                  <span className="round-review-label">做了什么</span>
                  <span className="round-review-text">{item.whatDone}</span>
                </div>
                <div className="round-review-line">
                  <span className="round-review-label">该怎么做</span>
                  <span className="round-review-text round-should">{item.shouldDo}</span>
                </div>
                <div className="round-review-line">
                  <span className="round-review-label">理由</span>
                  <span className="round-review-text">{item.reason}</span>
                </div>
                <div className="round-review-line">
                  <span className="round-review-label">EV 估算</span>
                  <span className="round-review-ev-inline">
                    <b className={item.loss > 0 ? 'neg' : 'pos'}>{fmtEvBb(item.evEstimate)}</b>
                    <span>
                      实际结果 {fmtResultBb(item.evResult)}
                      {item.wonButWrong ? ' · 赢了但打错' : ''}
                    </span>
                  </span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="stats-empty-line">本轮没有需要复盘的负 EV 手牌。</div>
        )}
        {reviewHands.length > 0 && <div className="round-ev-note">{report.evNote || EV_NOTE}</div>}
      </section>

      <section className="round-card round-goal">
        <div className="fb-label">下一轮改正目标</div>
        <div className="round-goal-text">{goal}</div>
      </section>

      {comparison && (
        <section className="round-card round-compare">
          <div className="round-card-head">
            <span className="fb-label">与上一轮对比</span>
            <span className="round-hint">上一轮 {comparison.prevHandCount} 手</span>
          </div>

          <div className="ev-tiles round-compare-tiles">
            <div className="ev-tile">
              <div className={`ev-tile-value ${comparison.curEvTotal >= 0 ? 'pos' : 'neg'}`}>
                {fmtEvBb(comparison.curEvTotal)}
              </div>
              <div className="ev-tile-label">
                本轮决策 EV（上轮 {fmtEvBb(comparison.prevEvTotal)} · {fmtDeltaBb(comparison.evDelta)}）
              </div>
            </div>
            <div className="ev-tile">
              <div className={`ev-tile-value ${comparison.curEvPositivePct >= 50 ? 'pos' : 'neg'}`}>
                {comparison.curEvPositivePct}%
              </div>
              <div className="ev-tile-label">
                本轮 EV 为正占比（上轮 {comparison.prevEvPositivePct}%）
              </div>
            </div>
          </div>

          <div className={`round-focus-compare ${comparison.focusCompare.status}`}>
            <span className={`round-status-badge ${comparison.focusCompare.status}`}>
              {comparison.focusCompare.statusText}
            </span>
            <span className="round-focus-compare-text">{comparison.focusCompare.text}</span>
            {comparison.focusCompare.focusChanged && comparison.focusCompare.curTag && (
              <span className="round-focus-compare-sub">
                本轮新重点：{comparison.focusCompare.curTag}
              </span>
            )}
          </div>

          <div className="round-tag-compare">
            {comparison.tags.map((row) => (
              <div key={row.label} className="round-tag-row">
                <span className={`round-tag-name ${row.label !== '无标签' ? 'has-tag' : ''}`}>
                  {row.label}
                </span>
                <span className="round-tag-nums">
                  本轮 {row.current} · 上轮 {row.previous}
                </span>
                <span className={`round-tag-delta ${tagDeltaTone(row.label, row.delta)}`}>
                  {fmtDeltaCount(row.delta)}
                </span>
              </div>
            ))}
            {!comparison.tags.length && <div className="stats-empty-line">两轮都没有错误标签</div>}
          </div>
        </section>
      )}

      <div className="round-foot-note">{EV_NOTE}</div>
    </div>
  );
}
