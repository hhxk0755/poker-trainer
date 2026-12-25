import { useEffect, useMemo, useState } from 'react';
import { getAllHands } from '../storage/db.js';
import { aggregateHands } from '../storage/stats.js';
import { handsToCSV, handsToJSON, downloadText } from '../storage/export.js';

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
  const dateTag = new Date().toISOString().slice(0, 10);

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

      {status === 'loading' && <div className="stats-state">正在读取本地存档…</div>}
      {status === 'error' && (
        <div className="stats-state">无法读取本地 IndexedDB（可能处于隐私模式）。数据不会上传到服务器。</div>
      )}

      {status === 'ready' && (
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
    </div>
  );
}
