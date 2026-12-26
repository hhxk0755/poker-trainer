import { useEffect, useMemo, useState } from 'react';
import { getAllHands, setHandCorrected } from '../storage/db.js';
import { aggregateHands } from '../storage/stats.js';
import { getMistakeHands } from '../storage/mistakes.js';
import { ROUND_SIZE, getRoundState, buildRoundReport } from '../storage/rounds.js';
import { handsToCSV, handsToJSON, downloadText } from '../storage/export.js';
import { EV_NOTE } from '../game/reference.js';
import { MistakeBook } from './MistakeBook.jsx';
import { RoundReport } from './RoundReport.jsx';
import { CounterCards } from './CounterCards.jsx';
import { withMoneyConversion } from '../game/money.js';

function fmtEv(value) {
  const v = Math.round(value * 10) / 10;
  const sign = v >= 0 ? '+' : '-';
  return `${sign}${Math.abs(v).toFixed(1)}`;
}

function fmtSignedNum(value) {
  const v = Math.round(value * 100) / 100;
  return `${v > 0 ? '+' : ''}${v}bb`;
}

function StatBars({ rows, emptyHint }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="stat-bars">
      {rows.map((row) => (
        <div key={row.label || row.key} className="stat-row">
          <div className="stat-row-head">
            <span className="stat-row-label">{row.label}</span>
            <span className="stat-row-value">
              {row.count} 手 · {row.pct}%
            </span>
          </div>
          <div className="stat-track">
            <div className="stat-fill" style={{ width: `${Math.round((row.count / max) * 100)}%` }} />
          </div>
        </div>
      ))}
      {!rows.length && <div className="stats-empty-line">{emptyHint}</div>}
    </div>
  );
}

export function StatsPanel({ onBack, onStartPractice, bbAmount }) {
  const [hands, setHands] = useState([]);
  const [status, setStatus] = useState('loading');
  const [tab, setTab] = useState('stats');
  const [selectedRoundIndex, setSelectedRoundIndex] = useState(null);

  useEffect(() => {
    let alive = true;
    getAllHands()
      .then((list) => {
        if (!alive) return;
        setHands(list);
        setStatus('ready');
      })
      .catch(() => {
        if (alive) setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, []);

  const stats = useMemo(() => aggregateHands(hands), [hands]);
  const mistakeCount = useMemo(() => getMistakeHands(hands).length, [hands]);
  const roundState = useMemo(() => getRoundState(hands), [hands]);
  const completedRounds = roundState.completedRounds;
  const latestCompletedIndex = completedRounds.length
    ? completedRounds[completedRounds.length - 1].index
    : null;
  const activeRoundIndex =
    selectedRoundIndex != null && completedRounds.some((r) => r.index === selectedRoundIndex)
      ? selectedRoundIndex
      : latestCompletedIndex;
  const activeRoundReport = useMemo(() => {
    if (activeRoundIndex == null) return null;
    const round = completedRounds.find((r) => r.index === activeRoundIndex);
    if (!round) return null;
    const prev = roundState.rounds.find((r) => r.index === activeRoundIndex - 1);
    return buildRoundReport(activeRoundIndex, round.hands, prev && prev.hands.length ? prev.hands : null);
  }, [activeRoundIndex, completedRounds, roundState]);
  const evMaxAbs = Math.max(0.5, ...stats.evCurve.map((h) => Math.abs(h.evEstimate)));
  const dateTag = new Date().toISOString().slice(0, 10);

  const onToggleCorrected = async (id, corrected) => {
    setHands((prev) => prev.map((h) => (h.id === id ? { ...h, corrected } : h)));
    try {
      await setHandCorrected(id, corrected);
    } catch (err) {
      console.warn('更新已纠正标记失败', err);
      setHands((prev) => prev.map((h) => (h.id === id ? { ...h, corrected: !corrected } : h)));
    }
  };

  const onExportJSON = () => {
    downloadText(`poker-hands-${dateTag}.json`, handsToJSON(hands), 'application/json;charset=utf-8');
  };
  const onExportCSV = () => {
    downloadText(`poker-hands-${dateTag}.csv`, handsToCSV(hands), 'text/csv;charset=utf-8');
  };

  return (
    <div className="stats">
      <div className="stats-head">
        <button className="topbar-btn" onClick={onBack}>
          ← 返回
        </button>
        <h1>训练统计</h1>
      </div>

      <div className="stats-tabs" role="tablist" aria-label="统计与错题本">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stats'}
          className={`stats-tab ${tab === 'stats' ? 'active' : ''}`}
          onClick={() => setTab('stats')}
        >
          统计
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'mistakes'}
          className={`stats-tab ${tab === 'mistakes' ? 'active' : ''}`}
          onClick={() => setTab('mistakes')}
        >
          错题本{mistakeCount > 0 ? ` · ${mistakeCount}` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'rounds'}
          className={`stats-tab ${tab === 'rounds' ? 'active' : ''}`}
          onClick={() => setTab('rounds')}
        >
          轮次{completedRounds.length > 0 ? ` · ${completedRounds.length}` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cards'}
          className={`stats-tab ${tab === 'cards' ? 'active' : ''}`}
          onClick={() => setTab('cards')}
        >
          对策卡
        </button>
      </div>

      {tab !== 'cards' && status === 'loading' && (
        <div className="stats-state">正在读取本地存档…</div>
      )}
      {tab !== 'cards' && status === 'error' && (
        <div className="stats-state">无法读取本地 IndexedDB（可能处于隐私模式）。数据不会上传到服务器。</div>
      )}

      {tab === 'cards' && <CounterCards />}

      {status === 'ready' && tab === 'stats' && (
        <>
          <section className="stats-card stats-records-entry">
            <div className="stats-records-head">
              <div>
                <div className="stats-records-title">📒 我的手牌记录</div>
                <div className="stats-records-sub">
                  已存档 {stats.total} 手 · 错题 {mistakeCount} 手 · 完成 {completedRounds.length} 轮
                </div>
              </div>
              <div className="stats-records-links">
                <button
                  type="button"
                  className="stats-records-link"
                  onClick={() => setTab('mistakes')}
                >
                  错题本{mistakeCount > 0 ? ` · ${mistakeCount}` : ''} →
                </button>
                <button
                  type="button"
                  className="stats-records-link"
                  onClick={() => setTab('rounds')}
                >
                  轮次评估{completedRounds.length > 0 ? ` · ${completedRounds.length}` : ''} →
                </button>
              </div>
            </div>
          </section>
          <section className="stats-card stats-summary">
            <div>
              <div className="stats-total">{stats.total}</div>
              <div className="stats-total-label">已存档手牌</div>
            </div>
            <div className="stats-export">
              <button className="btn btn-ghost" disabled={!hands.length} onClick={onExportJSON}>
                导出 JSON
              </button>
              <button className="btn btn-ghost" disabled={!hands.length} onClick={onExportCSV}>
                导出 CSV
              </button>
            </div>
          </section>

          {!stats.total && (
            <div className="stats-state">
              还没有存档手牌。每手结束后会自动评估并保存在本机 IndexedDB。
            </div>
          )}

          {stats.total > 0 && (
            <>
              <section className="stats-card">
                <div className="stats-label">EV 仪表盘</div>
                {stats.evCount > 0 ? (
                  <>
                    <div className="ev-tiles">
                      <div className="ev-tile">
                        <div className={`ev-tile-value ${stats.evTotal >= 0 ? 'pos' : 'neg'}`}>
                          {withMoneyConversion(`${fmtEv(stats.evTotal)}bb`, stats.evTotal, bbAmount)}
                        </div>
                        <div className="ev-tile-label">累计决策 EV 合计</div>
                      </div>
                      <div className="ev-tile">
                        <div className={`ev-tile-value ${stats.evPositivePct >= 50 ? 'pos' : 'neg'}`}>
                          {stats.evPositivePct}%
                        </div>
                        <div className="ev-tile-label">
                          EV 为正的占比（{stats.evPositiveCount}/{stats.evCount} 手）
                        </div>
                      </div>
                    </div>
                    <div className="ev-curve-wrap">
                      <div className="ev-curve-head">
                        <span>最近 20 手 EV 曲线</span>
                        <span>左旧 → 右新</span>
                      </div>
                      <div className="ev-curve">
                        {stats.evCurve.map((h, i) => {
                          const est = h.evEstimate;
                          const pos = est >= 0;
                          const hPct = Math.max(8, Math.round((Math.abs(est) / evMaxAbs) * 46));
                          return (
                            <div
                              key={`${h.id || 'ev'}-${i}`}
                              className={`ev-curve-col ${pos ? 'pos' : 'neg'}`}
                              title={`${h.timestamp ? h.timestamp.slice(5, 16).replace('T', ' ') : `第 ${i + 1} 手`} · 决策 EV ${withMoneyConversion(`${fmtEv(est)}bb`, est, bbAmount)}${h.evResult != null ? ` · 实际 ${withMoneyConversion(fmtSignedNum(h.evResult), h.evResult, bbAmount)}` : ''}`}
                            >
                              <div
                                className={`ev-curve-bar ${pos ? 'pos' : 'neg'}`}
                                style={{ height: `${hPct}%` }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="ev-dash-note">{EV_NOTE}</div>
                  </>
                ) : (
                  <div className="stats-empty-line">暂无 EV 数据（仅新存档会记录决策 EV）</div>
                )}
              </section>

              <section className="stats-card">
                <div className="stats-label">按错误标签</div>
                <StatBars rows={stats.byTag} emptyHint="暂无数据" />
              </section>

              <section className="stats-card">
                <div className="stats-label">按对手类型（主要对手）</div>
                <StatBars rows={stats.byOpponent} emptyHint="暂无数据" />
              </section>

              <section className="stats-card">
                <div className="stats-label">按月份</div>
                <div className="stats-months">
                  {stats.byMonth.map((m) => (
                    <div key={m.month} className="stats-month-row">
                      <div className="stats-month-head">
                        <span className="stat-row-label">{m.month}</span>
                        <span className="stat-row-value">{m.total} 手</span>
                      </div>
                      <div className="stats-month-tags">
                        {Object.entries(m.tags)
                          .sort((a, b) => b[1] - a[1])
                          .map(([label, count]) => (
                            <span key={label} className="stats-tag-chip">
                              {label} ×{count}
                            </span>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          <div className="stats-note">所有数据只保存在本机 IndexedDB，不会上传到任何服务器。</div>
        </>
      )}

      {status === 'ready' && tab === 'mistakes' && (
        <MistakeBook
          hands={hands}
          bbAmount={bbAmount}
          onToggleCorrected={onToggleCorrected}
          onStartPractice={onStartPractice}
        />
      )}

      {status === 'ready' && tab === 'rounds' && (
        <>
          <section className="stats-card">
            <div className="stats-label">当前进度</div>
            <div className="round-current-line">
              <span>第 {roundState.currentRound} 轮</span>
              <span>
                本轮 {roundState.currentCount}/{ROUND_SIZE} 手
              </span>
            </div>
            <div className="stat-track">
              <div
                className="stat-fill"
                style={{
                  width: `${Math.min(100, Math.round((roundState.currentCount / ROUND_SIZE) * 100))}%`,
                }}
              />
            </div>
            <div className="mb-hint">
              每 {ROUND_SIZE} 手自动生成评估，也可在牌桌顶栏点「提前评估」。
            </div>
          </section>

          {completedRounds.length > 0 ? (
            <>
              {completedRounds.length > 1 && (
                <div className="round-picker">
                  {completedRounds
                    .slice()
                    .reverse()
                    .map((r) => (
                      <button
                        key={r.index}
                        type="button"
                        className={`pill ${activeRoundIndex === r.index ? 'active' : ''}`}
                        onClick={() => setSelectedRoundIndex(r.index)}
                      >
                        第 {r.index} 轮 · {r.count} 手
                      </button>
                    ))}
                </div>
              )}
              {activeRoundReport && (
                <section className="stats-card round-report-card">
                  <RoundReport
                    report={activeRoundReport}
                    bbAmount={bbAmount}
                    onStartPractice={onStartPractice}
                  />
                </section>
              )}
            </>
          ) : (
            <section className="stats-card">
              <div className="stats-label">轮次评估</div>
              <div className="stats-empty-line">
                还没有完成的轮次。打满 {ROUND_SIZE} 手或点「提前评估」后会在这里生成综合评估。
              </div>
            </section>
          )}

          <div className="stats-note">所有数据只保存在本机 IndexedDB，不会上传到任何服务器。</div>
        </>
      )}
    </div>
  );
}
