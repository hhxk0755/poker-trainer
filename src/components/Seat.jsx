import { Card } from './Card.jsx';
import { OPPONENTS } from '../game/opponents.js';
import { fmtBb } from '../game/engine.js';

export function Seat({
  player,
  slot,
  isDealer,
  isActing,
  winner,
  showBet,
  onSelect,
  selected,
  selectLabel,
}) {
  const opp = player.type ? OPPONENTS[player.type] : null;
  const showCards = player.isHero || player.revealed;
  const interactive = typeof onSelect === 'function';
  const className = [
    'seat',
    `slot-${slot}`,
    player.isHero ? 'hero' : '',
    player.isAI ? 'ai' : '',
    player.out ? 'out' : '',
    player.folded ? 'folded' : '',
    player.allIn ? 'allin' : '',
    isActing ? 'acting' : '',
    winner ? 'winner' : '',
    interactive ? 'tappable' : '',
    selected ? 'selected' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect?.();
    }
  };

  return (
    <div
      className={className}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? onSelect : undefined}
      onKeyDown={interactive ? onKeyDown : undefined}
      aria-label={selectLabel}
      aria-pressed={interactive ? !!selected : undefined}
      title={selectLabel}
    >
      {isDealer && <span className="dealer-btn">D</span>}
      {player.isAI && <span className="seat-ai-tag">🤖 AI</span>}
      <div className="seat-cards">
        {player.hole.map((c, i) => (
          <Card
            key={i}
            card={c}
            hidden={!showCards}
            small={!player.isHero}
            className="deal-card"
            style={{ animationDelay: `${slot * 80 + i * 40}ms` }}
          />
        ))}
      </div>
      <div className="seat-meta">
        <span className="seat-pos">{player.position}</span>
        <span className="seat-stack">{fmtBb(player.stack)}bb</span>
      </div>
      {player.out ? (
        <div className="seat-state seat-out-state">已下桌</div>
      ) : player.folded ? (
        <div className="seat-state">已弃牌</div>
      ) : opp ? (
        <div
          className={`seat-type${player.isAI ? ' seat-type-ai' : ''}`}
          style={{ background: opp.color }}
        >
          {player.isAI ? 'AI · ' : ''}
          {opp.name}
          {player.revealed && player.handLabel ? ` · ${player.handLabel}` : ''}
        </div>
      ) : (
        <div className="seat-type hero-tag">
          你{player.revealed && player.handLabel ? ` · ${player.handLabel}` : ''}
        </div>
      )}
      {showBet && !player.out && player.allIn && !player.folded ? (
        <div className="seat-bet" key="allin">全下</div>
      ) : showBet && !player.out && player.bet > 0 && !player.folded ? (
        <div className="seat-bet" key={`bet-${player.bet}`}>下注 {fmtBb(player.bet)}bb</div>
      ) : null}
      {winner ? <div className="seat-win">+{fmtBb(winner.amount)}bb</div> : null}
    </div>
  );
}
