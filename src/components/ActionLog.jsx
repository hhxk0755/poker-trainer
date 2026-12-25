import { useEffect, useRef } from 'react';

export function ActionLog({ log }) {
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log]);

  return (
    <div className="log" ref={scrollRef} aria-live="polite">
      <div className="log-list">
        {log.map((e, i) => (
          <div key={i} className={`log-line ${e.kind}`}>
            {e.text}
          </div>
        ))}
      </div>
    </div>
  );
}
