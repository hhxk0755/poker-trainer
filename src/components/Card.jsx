import { SUIT_SYMBOL, isRed } from '../game/cards.js';

export function Card({ card, hidden = false, small = false, className = '', style }) {
  if (hidden || !card) {
    const cls = ['card', 'card-back', small ? 'small' : '', className].filter(Boolean).join(' ');
    return (
      <div className={cls} style={style} aria-hidden="true">
        <span className="card-back-pattern" />
      </div>
    );
  }
  const rank = card[0] === 'T' ? '10' : card[0];
  const suit = SUIT_SYMBOL[card[1]];
  const cls = ['card', isRed(card) ? 'red' : 'black', small ? 'small' : '', className].filter(Boolean).join(' ');
  return (
    <div className={cls} style={style} aria-label={card}>
      <span className="card-rank">{rank}</span>
      <span className="card-suit">{suit}</span>
    </div>
  );
}
