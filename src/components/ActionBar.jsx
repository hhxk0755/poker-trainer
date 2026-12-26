import { useEffect, useState } from 'react';
import { fmtBb, totalPot } from '../game/engine.js';
import { OPPONENTS } from '../game/opponents.js';

export function ActionBar({
  game,
  legal,
  heroTurn,
  onAction,
  onNext,
  onReopen,
  onCoach,
  practice,
  aiThinking,
  agentNotice,
}) {
  const presets = legal?.presets || [];
  const presetsKey = presets.map((p) => p.amount).join('|');
  const [sel, setSel] = useState(1);

  useEffect(() => {
    setSel(presets.length > 1 ? 1 : 0);
  }, [presetsKey, game.handId, game.street, game.actor, presets.length]);

  const pot = totalPot(game);
  const hero = game.players[game.heroSeat];

  if (game.phase === 'hand-over') {
    const practiceTarget = practice?.target || 10;
    const focusText = practice ? practice.focus || practice.label || '综合场景' : '综合场景';
    return (
      <div className="action-bar">
        <div className="action-hint">
          <span>本手已结束</span>
          <span>底池 {fmtBb(game.potFinal)}bb</span>
        </div>
        {agentNotice && <div className="agent-notice">{agentNotice}</div>}
        {practice && (
          <div className={`action-practice${practice.done ? ' done' : ''}`}>
            {practice.done
              ? `✓ 目标达成：连续 ${practiceTarget} 手未再犯「${focusText}」`
              : `🎯 目标练习：${focusText} · 连续 ${practice.streak || 0}/${practiceTarget} 手未再犯`}
          </div>
        )}
        {onCoach && (
          <button type="button" className="btn btn-coach" onClick={onCoach}>
            教练这手会怎么打
          </button>
        )}
        <div className="action-buttons">
          <button className="btn btn-ghost" onClick={onReopen}>
            复盘这一手
          </button>
          <button className="btn btn-primary" onClick={onNext}>
            下一手
          </button>
        </div>
      </div>
    );
  }

  if (!heroTurn || !legal) {
    const actor = game.players[game.actor];
    const aiTurn = !!aiThinking && !!actor && !!actor.isAI && !!game.config?.aiEnabled;
    const aiRoleName = aiTurn ? actor.type && OPPONENTS[actor.type]?.name : null;
    let status = aiTurn
      ? `🤖 AI 对手（${actor.position}${aiRoleName ? ` · ${aiRoleName}` : ''}）思考中…`
      : `${actor?.position || ''} 行动中…`;
    if (hero.folded) status = '你已弃牌，等待本手结束…';
    else if (hero.allIn) status = '你已全下，等待发牌…';
    return (
      <div className="action-bar">
        <div className={`action-hint${aiTurn ? ' agent-thinking' : ''}`}>
          <span className="thinking-dot" />
          <span>{status}</span>
          <span>底池 {fmtBb(pot)}bb</span>
        </div>
        {agentNotice && <div className="agent-notice">{agentNotice}</div>}
      </div>
    );
  }

  const selIdx = Math.min(sel, Math.max(0, presets.length - 1));
  const chosen = presets[selIdx];
  const raiseLabel = legal.isRaise ? '加注到' : '下注';

  return (
    <div className="action-bar">
      {agentNotice && <div className="agent-notice">{agentNotice}</div>}
      <div className="turn-banner" role="status" aria-live="polite">
        <span className="turn-tag">轮到你</span>
        <span className="turn-banner-pot">底池 {fmtBb(pot)}bb</span>
        {legal.toCall > 0 ? (
          <span className="need-call">需跟 {fmtBb(legal.callAmount)}bb</span>
        ) : (
          <span className="turn-banner-note">无人下注 · 可过牌</span>
        )}
      </div>
      {legal.canRaise && presets.length > 0 && (
        <div className="sizing-row">
          {presets.map((p, i) => (
            <button
              key={`${p.label}-${p.amount}`}
              className={`sizing-btn ${i === selIdx ? 'active' : ''}`}
              onClick={() => setSel(i)}
            >
              <span className="sizing-label">{p.label}</span>
              <span className="sizing-amt">{fmtBb(p.amount)}bb</span>
            </button>
          ))}
        </div>
      )}
      <div className="action-buttons">
        <button className="btn btn-fold" onClick={() => onAction({ type: 'fold' })}>
          弃牌
        </button>
        {legal.canCheck ? (
          <button className="btn btn-call" onClick={() => onAction({ type: 'check' })}>
            过牌
          </button>
        ) : (
          <button className="btn btn-call" onClick={() => onAction({ type: 'call' })}>
            跟注 {fmtBb(legal.callAmount)}
          </button>
        )}
        {legal.canRaise && chosen && (
          <button
            className="btn btn-raise"
            onClick={() => onAction({ type: legal.isRaise ? 'raise' : 'bet', amount: chosen.amount })}
          >
            {raiseLabel} {fmtBb(chosen.amount)}
          </button>
        )}
      </div>
    </div>
  );
}
