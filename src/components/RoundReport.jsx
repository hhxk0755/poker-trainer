import { useEffect, useState } from 'react';
import { Card } from './Card.jsx';
import { ReviewLayers } from './ReviewLayers.jsx';
import { AiCoachCard } from './AiCoachCard.jsx';
import { EV_NOTE } from '../game/reference.js';
import { PRACTICE_FOCUS_TAGS, PRACTICE_TARGET_STREAK } from '../game/practice.js';
import { withMoneyConversion } from '../game/money.js';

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

export function RoundReport({
  report,
  onStartPractice,
  bbAmount,
  coach,
  coachEnabled,
  onRequestCoach,
}) {
  const { focus, reviewHands, goal, comparison } = report;
  const recommendedTag = focus.tag || null;
  const [selectedTag, setSelectedTag] = useState(recommendedTag || '');

  useEffect(() => {
    setSelectedTag(focus.tag || '');
  }, [focus.tag, report.roundIndex]);

  const evTotalText = withMoneyConversion(fmtEvBb(report.evTotal), report.evTotal, bbAmount);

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
          <b className={report.evTotal >= 0 ? 'pos' : 'neg'}>{evTotalText}</b>
          {' · '}EV 为正 {report.evPositivePct}%（{report.evCount} 手）
        </div>
      </div>

      <AiCoachCard
        coach={coach}
        coachEnabled={coachEnabled}
        onRequest={onRequestCoach}
        title="AI 教练 · 本轮盲评"
      />

      <section className="round-card round-focus">
        <div className="fb-label">本轮重点 · 只改 1 个</div>
        <div className="round-focus-title">{focus.title}</div>
        <div className="round-focus-basis">{focus.basis}</div>
        <div className="round-focus-note">本轮重点只作评估提示，不改发牌。</div>
        {onStartPractice && (
          <>
            <div className="round-practice-picker">
              <div className="round-practice-picker-label">
                选一个想练的重点
                {recommendedTag
                  ? `（默认：本轮重点「${recommendedTag}」）`
                  : '（本轮无系统推荐，可自选）'}
              </div>
              <div
                className="round-practice-tags"
                role="group"
                aria-label="选择目标练习重点"
              >
                {PRACTICE_FOCUS_TAGS.map((tag) => {
                  const active = selectedTag === tag;
                  const isRecommended = tag === recommendedTag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      className={`round-practice-tag${active ? ' active' : ''}${
                        isRecommended ? ' recommended' : ''
                      }`}
                      aria-pressed={active}
                      onClick={() => setSelectedTag(tag)}
                    >
                      {tag}
                      {isRecommended && (
                        <span className="round-practice-rec">本轮重点</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            {selectedTag ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary round-practice-btn"
                  onClick={() => onStartPractice(selectedTag)}
                >
                  🎯 开始目标练习：{selectedTag}
                </button>
                <div className="round-practice-hint">
                  {selectedTag === recommendedTag
                    ? `只练这一个错：连续 ${PRACTICE_TARGET_STREAK} 手不再犯「${selectedTag}」即达成，可随时退出。`
                    : `已改选「${selectedTag}」：连续 ${PRACTICE_TARGET_STREAK} 手不再犯「${selectedTag}」即达成，可随时退出。`}
                </div>
              </>
            ) : (
              <div className="round-practice-hint">
                本轮无错误重点，保持当前打法即可。在上方选一个标签也可以开始目标练习。
              </div>
            )}
          </>
        )}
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
                <ReviewLayers layers={item.review} bbAmount={bbAmount} compact />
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
                {withMoneyConversion(fmtEvBb(comparison.curEvTotal), comparison.curEvTotal, bbAmount)}
              </div>
              <div className="ev-tile-label">
                本轮决策 EV（上轮{' '}
                {withMoneyConversion(fmtEvBb(comparison.prevEvTotal), comparison.prevEvTotal, bbAmount)}{' '}
                · {withMoneyConversion(fmtDeltaBb(comparison.evDelta), comparison.evDelta, bbAmount)}）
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
