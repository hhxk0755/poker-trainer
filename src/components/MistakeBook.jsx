import { useMemo, useState } from 'react';
import { Card } from './Card.jsx';
import { ReviewLayers } from './ReviewLayers.jsx';
import { PracticeEntry } from './PracticeEntry.jsx';
import { OPPONENT_DEFAULTS } from '../game/reference.js';
import { buildReviewLayers } from '../game/review.js';
import { PRACTICE_DEPTHS, buildPracticeTarget } from '../game/practice.js';
import { NO_TAG } from '../storage/stats.js';
import { withMoneyConversion } from '../game/money.js';
import {
  MISTAKE_SORT_OPTIONS,
  getMistakeHands,
  isCorrected,
  sortMistakes,
  summarizeMistakes,
  summarizeMistakesByTag,
} from '../storage/mistakes.js';

function fmtEvBb(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const v = Math.round(value * 10) / 10;
  const sign = v >= 0 ? '+' : '-';
  return `${sign}${Math.abs(v).toFixed(1)}bb`;
}

function fmtLossBb(value) {
  const loss = Number.isFinite(value) ? Math.max(0, value) : 0;
  return loss > 0 ? `-${loss.toFixed(1)}bb` : '0.0bb';
}

function fmtTime(timestamp) {
  if (!timestamp) return '—';
  const text = String(timestamp);
  return text.length >= 16 ? text.slice(0, 16).replace('T', ' ') : text;
}

function opponentLabel(type) {
  if (!type) return '未知';
  return OPPONENT_DEFAULTS[type]?.name || type;
}

function MistakeRow({ hand, onOpen, onToggleCorrected, selected, onPractice, bbAmount }) {
  const cards = Array.isArray(hand.heroCards) ? hand.heroCards : [];
  const corrected = isCorrected(hand);
  const tag = hand.tag || NO_TAG;
  const evText = withMoneyConversion(fmtEvBb(hand.evEstimate), hand.evEstimate, bbAmount);

  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen();
    }
  };

  return (
    <div
      className={`mb-row ${corrected ? 'corrected' : ''} ${selected ? 'selected' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      aria-label={`${cards.join(' ')} ${hand.position || ''} ${tag} ${evText}`}
    >
      <div className="mb-row-main">
        <div className="mb-cards">
          {cards.length ? (
            cards.map((card, i) => <Card key={`${card}-${i}`} card={card} small />)
          ) : (
            <span className="mb-card-none">—</span>
          )}
        </div>
        <div className="mb-row-info">
          <div className="mb-row-top">
            <span className="mb-pos">{hand.position || '—'}</span>
            <span className="mb-opp">{opponentLabel(hand.opponentType)}</span>
            <span className={`mb-tag ${hand.tag ? 'has-tag' : ''}`}>{tag}</span>
          </div>
          <div className="mb-row-sub">
            <span className="mb-ev neg">{evText}</span>
            <span className="mb-time">{fmtTime(hand.timestamp)}</span>
          </div>
        </div>
      </div>
      <div className="mb-row-actions">
        {onPractice && (
          <button
            type="button"
            className="mb-practice-btn"
            title="按这手的位置 / 牌型 / 对手 / 深度针对练习"
            onClick={(e) => {
              e.stopPropagation();
              onPractice(hand);
            }}
          >
            针对这手练
          </button>
        )}
        <button
          type="button"
          className={`mb-correct-btn ${corrected ? 'done' : ''}`}
          aria-pressed={corrected}
          title={corrected ? '点击取消已纠正' : '标记为已纠正'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCorrected(hand.id, !corrected);
          }}
        >
          {corrected ? '已纠正 ✓' : '已纠正'}
        </button>
      </div>
    </div>
  );
}

function MistakeReviewCard({ hand, onClose, onToggleCorrected, onStartPractice, bbAmount }) {
  const corrected = isCorrected(hand);
  const cards = Array.isArray(hand.heroCards) ? hand.heroCards : [];
  const layers = buildReviewLayers(hand);

  return (
    <div className="modal-backdrop">
      <div className="modal-card mistake-card" role="dialog" aria-modal="true" aria-label="错题复盘">
        <div className="modal-kicker">错题复盘 · 六层复盘框架</div>

        <div className="mb-review-head">
          <div className="mb-cards">
            {cards.length ? (
              cards.map((card, i) => <Card key={`${card}-${i}`} card={card} small />)
            ) : (
              <span className="mb-card-none">—</span>
            )}
          </div>
          <div className="mb-review-meta">
            <div className="mb-review-line">
              <span className="mb-pos">{hand.position || '—'}</span>
              <span className="mb-opp">{opponentLabel(hand.opponentType)}</span>
              <span className="mb-time">{fmtTime(hand.timestamp)}</span>
            </div>
            <span className={`mb-tag ${hand.tag ? 'has-tag' : ''}`}>{hand.tag || NO_TAG}</span>
          </div>
        </div>

        <ReviewLayers layers={layers} bbAmount={bbAmount} />

        {hand.userJudgment && (
          <div className="fb-block fb-plain">
            <div className="fb-label">原始记录 · 你的判断</div>
            <div className="fb-judgment">“{hand.userJudgment}”</div>
          </div>
        )}

        <PracticeEntry
          source={hand}
          title="针对这手练"
          note="选牌型 / 对手 / 两个一起 · 只发对应场景的牌"
          onStartPractice={onStartPractice}
        />

        <div className="fb-actions">
          <button className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button
            className={`btn ${corrected ? 'btn-ghost' : 'btn-primary'}`}
            aria-pressed={corrected}
            onClick={() => onToggleCorrected(hand.id, !corrected)}
          >
            {corrected ? '已纠正 ✓' : '已纠正'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function MistakeBook({ hands = [], onToggleCorrected, onStartPractice, bbAmount }) {
  const [sort, setSort] = useState('loss');
  const [onlyUncorrected, setOnlyUncorrected] = useState(false);
  const [expandedTag, setExpandedTag] = useState(null);
  const [showCorrected, setShowCorrected] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  const startForHand = (hand) => {
    if (!onStartPractice || !hand) return;
    const depth = PRACTICE_DEPTHS.includes(hand.stackDepth) ? hand.stackDepth : 100;
    onStartPractice(buildPracticeTarget(hand, 'both', { stackDepth: depth }));
  };

  const allMistakes = useMemo(() => getMistakeHands(hands), [hands]);
  const scoped = useMemo(() => getMistakeHands(hands, { onlyUncorrected }), [hands, onlyUncorrected]);
  const summary = useMemo(() => summarizeMistakes(scoped), [scoped]);
  const groups = useMemo(
    () =>
      summarizeMistakesByTag(scoped).map((group) => ({
        ...group,
        hands: sortMistakes(group.hands, sort),
      })),
    [scoped, sort],
  );
  const sorted = useMemo(() => sortMistakes(scoped, sort), [scoped, sort]);
  const activeHands = useMemo(() => sorted.filter((h) => !isCorrected(h)), [sorted]);
  const correctedHands = useMemo(() => sorted.filter((h) => isCorrected(h)), [sorted]);
  const selected = useMemo(
    () => (selectedId ? hands.find((h) => h.id === selectedId) || null : null),
    [hands, selectedId],
  );
  const sortLabel = MISTAKE_SORT_OPTIONS.find((o) => o.id === sort)?.label || '损失最大';

  if (!allMistakes.length) {
    return (
      <section className="stats-card mb-empty">
        <div className="stats-label">负 EV 错题本</div>
        <div className="stats-empty-line">还没有负 EV 手牌</div>
        <div className="mb-hint">触发错误标签或决策 EV 估算为负的手牌会自动收进这里。</div>
      </section>
    );
  }

  return (
    <div className="mistake-book">
      <section className="stats-card stats-summary">
        <div>
          <div className="stats-total">{summary.count}</div>
          <div className="stats-total-label">{onlyUncorrected ? '未纠正负 EV 手牌' : '负 EV 手牌'}</div>
        </div>
        <div className="mb-summary-right">
          <div className={`mb-loss ${summary.loss > 0 ? 'neg' : 'zero'}`}>
            {summary.loss > 0
              ? withMoneyConversion(fmtLossBb(summary.loss), -Math.abs(summary.loss), bbAmount)
              : fmtLossBb(summary.loss)}
          </div>
          <div className="stats-total-label">累计损失 · 已纠正 {summary.correctedCount} 手</div>
        </div>
      </section>

      <div className="mb-toolbar">
        <div className="mb-sort-group" role="group" aria-label="错题排序">
          {MISTAKE_SORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`mb-sort-btn ${sort === opt.id ? 'active' : ''}`}
              aria-pressed={sort === opt.id}
              onClick={() => setSort(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`mb-filter-btn ${onlyUncorrected ? 'active' : ''}`}
          aria-pressed={onlyUncorrected}
          onClick={() => setOnlyUncorrected((v) => !v)}
        >
          {onlyUncorrected ? '✓ 只看未纠正' : '只看未纠正'}
        </button>
      </div>

      <section className="stats-card">
        <div className="mb-card-head">
          <span className="stats-label">按错误标签汇总</span>
          <span className="mb-hint">点击标签展开手牌</span>
        </div>
        {groups.length ? (
          <div className="mb-tag-groups">
            {groups.map((group) => {
              const open = expandedTag === group.tag;
              return (
                <div key={group.tag} className={`mb-tag-group ${open ? 'open' : ''}`}>
                  <button
                    type="button"
                    className="mb-tag-head"
                    aria-expanded={open}
                    onClick={() => setExpandedTag(open ? null : group.tag)}
                  >
                    <span className="mb-tag-title">
                      <span className={`mb-tag-name ${group.tag !== NO_TAG ? 'has-tag' : ''}`}>
                        {group.label}
                      </span>
                      <span className="mb-tag-meta">
                        {group.count} 手 · 累计损失{' '}
                        {group.loss > 0
                          ? withMoneyConversion(fmtLossBb(group.loss), -Math.abs(group.loss), bbAmount)
                          : fmtLossBb(group.loss)}
                      </span>
                    </span>
                    <span className="mb-caret">{open ? '▾' : '▸'}</span>
                  </button>
                  {group.correctedCount > 0 && (
                    <div className="mb-tag-sub">其中已纠正 {group.correctedCount} 手（灰显）</div>
                  )}
                  {open && (
                    <div className="mb-tag-hands">
                      {group.hands.map((hand) => (
                        <MistakeRow
                          key={hand.id}
                          hand={hand}
                          bbAmount={bbAmount}
                          selected={selectedId === hand.id}
                          onOpen={() => setSelectedId(hand.id)}
                          onToggleCorrected={onToggleCorrected}
                          onPractice={onStartPractice ? startForHand : undefined}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="stats-empty-line">没有未纠正的负 EV 手牌</div>
        )}
      </section>

      <section className="stats-card">
        <div className="mb-card-head">
          <span className="stats-label">错题列表</span>
          <span className="mb-hint">当前：{sortLabel}</span>
        </div>
        {activeHands.length ? (
          <div className="mb-list">
            {activeHands.map((hand) => (
              <MistakeRow
                key={hand.id}
                hand={hand}
                bbAmount={bbAmount}
                selected={selectedId === hand.id}
                onOpen={() => setSelectedId(hand.id)}
                onToggleCorrected={onToggleCorrected}
                onPractice={onStartPractice ? startForHand : undefined}
              />
            ))}
          </div>
        ) : (
          <div className="stats-empty-line">
            {onlyUncorrected ? '没有未纠正的负 EV 手牌' : '负 EV 手牌已全部标记为已纠正'}
          </div>
        )}
        {!onlyUncorrected && correctedHands.length > 0 && (
          <div className="mb-corrected">
            <button
              type="button"
              className="mb-corrected-toggle"
              aria-expanded={showCorrected}
              onClick={() => setShowCorrected((v) => !v)}
            >
              <span>
                {showCorrected ? '▾' : '▸'} 已纠正（{correctedHands.length}）
              </span>
              <span className="mb-hint">{showCorrected ? '点击收起' : '已折叠 · 点击展开'}</span>
            </button>
            {showCorrected && (
              <div className="mb-list">
                {correctedHands.map((hand) => (
                  <MistakeRow
                    key={hand.id}
                    hand={hand}
                    bbAmount={bbAmount}
                    selected={selectedId === hand.id}
                    onOpen={() => setSelectedId(hand.id)}
                    onToggleCorrected={onToggleCorrected}
                    onPractice={onStartPractice ? startForHand : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {selected && (
        <MistakeReviewCard
          hand={selected}
          bbAmount={bbAmount}
          onClose={() => setSelectedId(null)}
          onToggleCorrected={onToggleCorrected}
          onStartPractice={onStartPractice}
        />
      )}
    </div>
  );
}
