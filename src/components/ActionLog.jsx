export function ActionLog({ log }) {
  const items = log.slice(-4);
  const offset = log.length - items.length;
  return (
    <div className="log" aria-live="polite">
      {items.map((e, i) => (
        <div key={offset + i} className={`log-line ${e.kind}`}>
          {e.text}
        </div>
      ))}
    </div>
  );
}
