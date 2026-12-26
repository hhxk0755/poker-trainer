import { useEffect, useRef, useState } from 'react';

export function ActionLog({ log = [] }) {
  const [open, setOpen] = useState(false);
  const scrollRef = useRef(null);
  const last = log.length ? log[log.length - 1] : null;

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, open]);

  return (
    <div className={`log ${open ? 'expanded' : 'collapsed'}`} aria-live="polite">
      <button
        type="button"
        className="log-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="log-toggle-main">
          <span className="log-toggle-caret">{open ? '▾' : '▸'}</span>
          <span className="log-toggle-title">行动日志</span>
          <span className="log-toggle-count">{log.length} 条</span>
          <span className="log-toggle-action">{open ? '收起' : '点开查看'}</span>
        </span>
        {!open && last && (
          <span className={`log-preview ${last.kind || ''}`}>{last.text}</span>
        )}
      </button>
      {open && (
        <div className="log-scroll" ref={scrollRef}>
          <div className="log-list">
            {log.map((e, i) => (
              <div key={i} className={`log-line ${e.kind}`}>
                {e.text}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
