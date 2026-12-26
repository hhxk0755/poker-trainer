import { useEffect, useMemo, useState } from 'react';
import { Card } from './Card.jsx';
import { Seat } from './Seat.jsx';
import { fmtBb, totalPot } from '../game/engine.js';
import { summarizeResult } from '../game/feedback.js';
import { getCounterCard } from '../game/reference.js';
import { OPPONENTS } from '../game/opponents.js';
import { buildHandReference } from '../game/equity.js';
import { formatMoneyNote, withMoneyConversion } from '../game/money.js';
import { getStackMentality } from '../game/chips.js';

export function Table({ game, bubble, grade, bigMistake, onOpenReview, bbAmount }) {
  const pot = totalPot(game);
  const n = game.players.length;
  const slots = Array.from({ length: n }, (_, i) => i);
  const winnerBySeat = {};
  for (const w of game.winners) winnerBySeat[w.seat] = w;
  const showBet = game.phase === 'betting';
  const [popover, setPopover] = useState(null);

  useEffect(() => {
    setPopover(null);
  }, [game.handId]);

  useEffect(() => {
    if (!popover) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPopover(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [popover]);

  const activeSeat = popover ? popover.seat : null;
  const activePlayer = activeSeat != null ? game.players[activeSeat] || null : null;
  const activeIsHero = !!activePlayer?.isHero;
  const activeCounter =
    activePlayer && !activeIsHero ? getCounterCard(activePlayer.type) : null;
  const activeOppName =
    (activePlayer && (OPPONENTS[activePlayer.type]?.name || activeCounter?.name)) || '对手';
  const activeOppLabel = activePlayer?.isAI ? `AI ${activeOppName}` : activeOppName;
  const activeMentality =
    activePlayer && !activeIsHero ? getStackMentality(activePlayer.stack) : null;

  const handRef = useMemo(() => {
    if (!activePlayer || !activePlayer.isHero) return null;
    return buildHandReference(game, { iterations: 2000 });
  }, [activeSeat, game.handId, game.config?.tableSize]);

  const toggleSeat = (seatIdx) => {
    setPopover((cur) => (cur && cur.seat === seatIdx ? null : { seat: seatIdx }));
  };

  const gradeEvText = grade?.evText
    ? withMoneyConversion(grade.evText, grade.estimate, bbAmount)
    : '';
  const bigMistakeMoney = bigMistake ? formatMoneyNote(bigMistake.estimate, bbAmount) : '';

  return (
    <div className={`table-wrap seats-${n}`}>
      <div className="felt" />
      {game.phase === 'hand-over' && (
        <div className="result-bar" role="status">
          {summarizeResult(game)}
        </div>
      )}
      {game.phase === 'hand-over' && grade && !bigMistake && (
        <div
          className={`hand-grade hand-grade-${grade.level}`}
          role="status"
          aria-label={`本手评分：${grade.label}`}
        >
          <div className="hand-grade-head">
            <span className="hand-grade-badge">
              {grade.icon} {grade.label}
            </span>
            {gradeEvText && <span className="hand-grade-ev">{gradeEvText}</span>}
          </div>
          {grade.rightLine ? (
            <div className="hand-grade-right">{grade.rightLine}</div>
          ) : (
            <div className="hand-grade-hint">{grade.hint}</div>
          )}
        </div>
      )}
      {game.phase === 'hand-over' && bigMistake && (
        <button
          type="button"
          className="big-mistake-badge"
          onClick={onOpenReview}
          title={`${bigMistake.text}${bigMistakeMoney}${bigMistake.oneLiner ? ` · ${bigMistake.oneLiner}` : ''} · 点击查看这手复盘`}
          aria-label={`大错 ${bigMistake.evText}${bigMistakeMoney}：${bigMistake.oneLiner}。点击查看这手复盘`}
        >
          <span className="big-mistake-head">
            <span className="big-mistake-main">
              {bigMistake.text}
              {bigMistakeMoney && <span className="big-mistake-money">{bigMistakeMoney}</span>}
            </span>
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
        const typeName = p.type ? OPPONENTS[p.type]?.name || p.type : '对手';
        const oppName = p.isAI ? `AI ${typeName}` : typeName;
        return (
          <Seat
            key={`${game.handId}-${seatIdx}`}
            player={p}
            slot={slot}
            isDealer={p.position === 'BTN' || p.position === 'BTN/SB'}
            isActing={game.phase === 'betting' && game.actor === seatIdx}
            winner={winnerBySeat[seatIdx]}
            showBet={showBet}
            onSelect={() => toggleSeat(seatIdx)}
            selected={activeSeat === seatIdx}
            selectLabel={p.isHero ? '查看我的手牌参考强度' : `查看${oppName}对策卡摘要`}
          />
        );
      })}
      {bubble && (
        <div className={`action-bubble slot-${(bubble.seat - game.heroSeat + n) % n}`}>
          {bubble.text}
        </div>
      )}
      {activePlayer && (
        <div className="table-popover-layer">
          <section
            className={`table-popover ${activeIsHero ? 'hero' : 'opp'}`}
            role="dialog"
            aria-label={activeIsHero ? '手牌参考强度' : `${activeOppLabel}对策卡摘要`}
          >
            <div className="table-popover-head">
              <div className="table-popover-heading">
                <div className="table-popover-kicker">
                  {activePlayer.position} · {activeIsHero ? '你的手牌' : activeOppLabel}
                  {!activeIsHero && activeCounter ? ` · ${activeCounter.roleLabel}` : ''}
                </div>
                <div className="table-popover-title">
                  {activeIsHero ? '手牌参考强度' : '对手对策卡摘要'}
                </div>
              </div>
              <button
                type="button"
                className="table-popover-close"
                onClick={() => setPopover(null)}
                aria-label="关闭"
              >
                ×
              </button>
            </div>

            {activeIsHero ? (
              handRef?.available ? (
                <>
                  <div
                    className={`table-popover-line ${handRef.above ? 'is-above' : 'is-below'}`}
                  >
                    {handRef.line}
                  </div>
                  <div className="table-popover-meta">
                    <span>开池门槛 {handRef.threshold}%</span>
                    <span>参考开池频率 {handRef.openFreq}%</span>
                    <span>参考尺度 {handRef.sizing}</span>
                  </div>
                  <div className="table-popover-note">
                    仅手牌强度 / 门槛参考（非教练路线） · {handRef.note}
                  </div>
                </>
              ) : (
                <div className="table-popover-empty">
                  {handRef?.error || '当前暂无手牌参考'}
                </div>
              )
            ) : activeCounter ? (
              <>
                {activeMentality && (
                  <div className={`table-popover-mentality ${activeMentality.id}`}>
                    <span className="table-popover-mentality-title">
                      筹码心态：{activeMentality.title}
                    </span>
                    <span className="table-popover-mentality-note">
                      {activeMentality.note}
                    </span>
                  </div>
                )}
                <div
                  className="table-popover-mantra"
                  style={{ borderLeftColor: activeCounter.color }}
                >
                  {activeCounter.mantra}
                </div>
                <ul className="table-popover-points">
                  {activeCounter.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                <div className="table-popover-note">
                  补充参考（非本手记录） · {activeCounter.disclaimer}
                </div>
              </>
            ) : (
              <div className="table-popover-empty">该对手暂无对策卡。</div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
