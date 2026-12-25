import { SUIT_SYMBOL, isRed } from '../game/cards.js';

export function Card({ card, hidden = false, small = false }) {
  if (hidden || !card) {
    return (
      <div className={`card card-back ${small ? 'small' : ''}`} aria-hidden="true">
        <span className="card-back-pattern" />
      </div>
    );
  }
  const rank = card[0] === 'T' ? '10' : card[0];
  const suit = SUIT_SYMBOL[card[1]];
  return (
    <div className={`card ${isRed(card) ? 'red' : 'black'} ${small ? 'small' : ''}`} aria-label={card}>
      <span className="card-rank">{rank}</span>
      <span className="card-suit">{suit}</span>
    </div>
  );
}
