import { useEffect, useMemo, useState } from 'react';
import { getAllHands, setHandCorrected } from '../storage/db.js';
import { aggregateHands } from '../storage/stats.js';
import { getMistakeHands } from '../storage/mistakes.js';
import { handsToCSV, handsToJSON, downloadText } from '../storage/export.js';
import { EV_NOTE } from '../game/reference.js';
import { MistakeBook } from './MistakeBook.jsx';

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

export function StatsPanel({ onBack }) {
  const [hands, setHands] = useState([]);
  const [status, setStatus] = useState('loading');
  const [tab, setTab] = useState('stats');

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
      </div>

      {status === 'loading' && <div className="stats-state">正在读取本地存档…</div>}
      {status === 'error' && (
        <div className="stats-state">无法读取本地 IndexedDB（可能处于隐私模式）。数据不会上传到服务器。</div>
      )}

      {status === 'ready' && tab === 'stats' && (
        <>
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
              还没有存档手牌。完成一手并提交「先写判断」后，手牌会自动保存在本机 IndexedDB。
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
                          {fmtEv(stats.evTotal)}bb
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
                              title={`${h.timestamp ? h.timestamp.slice(5, 16).replace('T', ' ') : `第 ${i + 1} 手`} · 决策 EV ${fmtEv(est)}bb${h.evResult != null ? ` · 实际 ${fmtSignedNum(h.evResult)}` : ''}`}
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
        <MistakeBook hands={hands} onToggleCorrected={onToggleCorrected} />
      )}
    </div>
  );
}
