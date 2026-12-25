import { useMemo, useState } from 'react';
import { Card } from './Card.jsx';
import { EV_NOTE, OPPONENT_DEFAULTS, getTagDefinition } from '../game/reference.js';
import { NO_TAG } from '../storage/stats.js';
import {
  MISTAKE_SORT_OPTIONS,
  getMistakeHands,
  isCorrected,
  sortMistakes,
  summarizeMistakes,
  summarizeMistakesByTag,
} from '../storage/mistakes.js';

const STREET_CN = { preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌' };
const ACTION_CN = { fold: '弃牌', check: '过牌', call: '跟注', bet: '下注', raise: '加注' };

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

function fmtResultBb(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const v = Math.round(value * 100) / 100;
  const sign = v > 0 ? '+' : v < 0 ? '-' : '';
  return `${sign}${String(Math.abs(v))}bb`;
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

function historySummary(heroHistory) {
  return (heroHistory || [])
    .map((act) => {
      const parts = [STREET_CN[act.street] || act.street || '', ACTION_CN[act.type] || act.type || ''];
      if (
        typeof act.amount === 'number' &&
        act.amount > 0 &&
        (act.type === 'bet' || act.type === 'raise' || act.type === 'call')
      ) {
        parts.push(`${Math.round(act.amount * 100) / 100}bb`);
      }
      return parts.filter(Boolean).join(' ');
    })
    .filter(Boolean);
}

function actionLines(hand) {
  const actions = Array.isArray(hand.actions) ? hand.actions.filter(Boolean) : [];
  if (actions.length) return { source: '行动线', lines: actions };
  const history = historySummary(hand.heroHistory);
  if (history.length) return { source: 'Hero 行动摘要', lines: history };
  return { source: '', lines: [] };
}

function MistakeRow({ hand, onOpen, onToggleCorrected, selected }) {
  const cards = Array.isArray(hand.heroCards) ? hand.heroCards : [];
  const corrected = isCorrected(hand);
  const tag = hand.tag || NO_TAG;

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
      aria-label={`${cards.join(' ')} ${hand.position || ''} ${tag} ${fmtEvBb(hand.evEstimate)}`}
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
            <span className="mb-ev neg">{fmtEvBb(hand.evEstimate)}</span>
            <span className="mb-time">{fmtTime(hand.timestamp)}</span>
          </div>
        </div>
      </div>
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
  );
}

function MistakeReviewCard({ hand, onClose, onToggleCorrected }) {
  const corrected = isCorrected(hand);
  const cards = Array.isArray(hand.heroCards) ? hand.heroCards : [];
  const { source, lines } = actionLines(hand);
  const rule = hand.tagInfo?.rule || getTagDefinition(hand.tag)?.rule || '';
  const evText = fmtEvBb(hand.evEstimate);
  const resultText = fmtResultBb(hand.evResult);

  return (
    <div className="modal-backdrop">
      <div className="modal-card mistake-card" role="dialog" aria-modal="true" aria-label="错题复盘">
        <div className="modal-kicker">错题复盘 · 负 EV</div>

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

        <div className="fb-block fb-plain">
          <div className="fb-label">
            当时做了什么
            {source && <span className="mb-source">{source}</span>}
          </div>
          {lines.length ? (
            <ol className="mb-action-list">
              {lines.map((line, i) => (
                <li key={`${i}-${line}`}>{line}</li>
              ))}
            </ol>
          ) : (
            <div className="fb-text mb-muted">无行动线记录</div>
          )}
        </div>

        <div className="fb-block fb-direction">
          <div className="fb-label">该怎么做</div>
          <div className="fb-direction-line">{hand.directionLine || '—'}</div>
          {hand.reason && <div className="fb-text mb-reason">{hand.reason}</div>}
        </div>

        <div className="fb-block fb-ev fb-ev-neg">
          <div className="fb-ev-head">
            <span className="fb-label">EV 估算</span>
            <span className="fb-ev-badge neg">负 EV</span>
          </div>
          <div className="fb-ev-main">
            <span className="fb-ev-estimate neg">{evText}</span>
            <span className="fb-ev-result">实际结果 {resultText}</span>
          </div>
          <div className="fb-ev-compare">
            决策 EV vs 实际结果：{evText} vs {resultText}
          </div>
          <div className="fb-ev-note">{EV_NOTE}</div>
        </div>

        <div className={`fb-tag ${hand.tag ? 'has-tag' : 'no-tag'}`}>
          <div>
            <span className="fb-label">错误标签</span>
            {rule && <div className="fb-tag-rule">{rule}</div>}
          </div>
          <span className="fb-tag-value">{hand.tag || NO_TAG}</span>
        </div>

        {hand.userJudgment && (
          <div className="fb-block fb-plain">
            <div className="fb-label">你的判断</div>
            <div className="fb-judgment">“{hand.userJudgment}”</div>
          </div>
        )}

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

export function MistakeBook({ hands = [], onToggleCorrected }) {
  const [sort, setSort] = useState('loss');
  const [onlyUncorrected, setOnlyUncorrected] = useState(false);
  const [expandedTag, setExpandedTag] = useState(null);
  const [showCorrected, setShowCorrected] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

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
          <div className={`mb-loss ${summary.loss > 0 ? 'neg' : 'zero'}`}>{fmtLossBb(summary.loss)}</div>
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
                        {group.count} 手 · 累计损失 {fmtLossBb(group.loss)}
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
                          selected={selectedId === hand.id}
                          onOpen={() => setSelectedId(hand.id)}
                          onToggleCorrected={onToggleCorrected}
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
                selected={selectedId === hand.id}
                onOpen={() => setSelectedId(hand.id)}
                onToggleCorrected={onToggleCorrected}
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
                    selected={selectedId === hand.id}
                    onOpen={() => setSelectedId(hand.id)}
                    onToggleCorrected={onToggleCorrected}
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
          onClose={() => setSelectedId(null)}
          onToggleCorrected={onToggleCorrected}
        />
      )}
    </div>
  );
}
