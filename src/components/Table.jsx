import { Card } from './Card.jsx';
import { Seat } from './Seat.jsx';
import { fmtBb, totalPot } from '../game/engine.js';
import { summarizeResult } from '../game/feedback.js';

export function Table({ game, bubble, grade, bigMistake, onOpenReview }) {
  const pot = totalPot(game);
  const n = game.players.length;
  const slots = Array.from({ length: n }, (_, i) => i);
  const winnerBySeat = {};
  for (const w of game.winners) winnerBySeat[w.seat] = w;
  const showBet = game.phase === 'betting';

  return (
    <div className={`table-wrap seats-${n}`}>
      <div className="felt" />
      {game.phase === 'hand-over' && (
        <div className="result-bar" role="status">
          {summarizeResult(game)}
        </div>
      )}
      {game.phase === 'hand-over' && grade && (
        <div
          className={`hand-grade hand-grade-${grade.level}`}
          role="status"
          aria-label={`本手评分：${grade.label}`}
        >
          <div className="hand-grade-head">
            <span className="hand-grade-badge">
              {grade.icon} {grade.label}
            </span>
            {grade.evText && <span className="hand-grade-ev">{grade.evText}</span>}
          </div>
          <div className="hand-grade-hint">{grade.hint}</div>
        </div>
      )}
      {game.phase === 'hand-over' && bigMistake && (
        <button
          type="button"
          className="big-mistake-badge"
          onClick={onOpenReview}
          title={`${bigMistake.text}${bigMistake.oneLiner ? ` · ${bigMistake.oneLiner}` : ''} · 点击查看这手复盘`}
          aria-label={`大错 ${bigMistake.evText}：${bigMistake.oneLiner}。点击查看这手复盘`}
        >
          <span className="big-mistake-head">
            <span className="big-mistake-main">{bigMistake.text}</span>
            <span className="big-mistake-cta">复盘 →</span>
          </span>
          {bigMistake.oneLiner && <span className="big-mistake-line">{bigMistake.oneLiner}</span>}
        </button>
      )}
      <div className="board-area">
        <div className="pot-label">
          底池 <b>{fmtBb(pot)}</b> bb
        </div>
        <div className="board">
          {[0, 1, 2, 3, 4].map((i) =>
            game.board[i] ? (
              <Card
                key={i}
                card={game.board[i]}
                className="board-card"
                style={{ animationDelay: i < 3 ? `${i * 60}ms` : '0ms' }}
              />
            ) : (
              <div key={i} className="card-empty" />
            ),
          )}
        </div>
      </div>
      {slots.map((slot) => {
        const seatIdx = (game.heroSeat + slot) % n;
        const p = game.players[seatIdx];
        return (
          <Seat
            key={`${game.handId}-${seatIdx}`}
            player={p}
            slot={slot}
            isDealer={p.position === 'BTN'}
            isActing={game.phase === 'betting' && game.actor === seatIdx}
            winner={winnerBySeat[seatIdx]}
            showBet={showBet}
          />
        );
      })}
      {bubble && <div className={`action-bubble slot-${(bubble.seat - game.heroSeat + n) % n}`}>{bubble.text}</div>}
    </div>
  );
}
