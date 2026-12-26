import { useMemo } from 'react';
import { buildCoachRoute } from '../game/coach.js';
import { buildHandDataSupport } from '../game/equity.js';
import { EV_NOTE } from '../game/reference.js';
import { PracticeEntry } from './PracticeEntry.jsx';

export function CoachRouteModal({ game, onClose, feedback, onStartPractice }) {
  const route = useMemo(() => (game ? buildCoachRoute(game) : null), [game]);
  const data = useMemo(
    () => (game ? buildHandDataSupport(game, { iterations: 2000 }) : null),
    [game],
  );
  const practiceSource = useMemo(
    () =>
      route
        ? {
            position: route.position,
            heroCards: route.hole,
            stackDepth: route.stackDepth,
            opponentType: route.opponentType,
            tag: feedback?.tag ?? null,
          }
        : null,
    [route, feedback],
  );

  if (!route) return null;

  return (
    <div className="modal-backdrop">
      <div
        className="modal-card coach-card"
        role="dialog"
        aria-modal="true"
        aria-label="教练参考路线"
      >
        <div className="coach-top-note">{route.title}</div>

        <div className="coach-head">
          <div className="coach-title">教练这手会怎么打</div>
          <div className="coach-meta">
            {route.position} · {route.opponentName}（VPIP {route.vpip}%）· {route.stackDepth}bb ·{' '}
            {route.inPosition ? '有位置 IP' : '无位置 OOP'}
          </div>
        </div>

        <div className={`coach-summary ${route.divergenceCount ? 'has-divergence' : 'agree'}`}>
          {route.divergenceCount ? `⚠ ${route.summary}` : `✓ ${route.summary}`}
        </div>

        <div className="coach-steps">
          {route.steps.map((step) => (
            <section key={step.street} className={`coach-step ${step.status}`}>
              <div className="coach-step-head">
                <span className="coach-street">
                  {step.streetIndex}. {step.streetText}
                </span>
                <span className={`coach-status ${step.status}`}>{step.statusLabel}</span>
              </div>

              {step.dealt ? (
                <>
                  <div className="coach-line">
                    <span className="coach-label">教练</span>
                    <span className="coach-action">{step.text}</span>
                  </div>
                  <div className="coach-line">
                    <span className="coach-label">你</span>
                    <span className="coach-actual">{step.heroActualText}</span>
                  </div>
                  {step.why && <div className="coach-why">{step.why}</div>}
                  {step.sizingNote && <div className="coach-sizing-note">{step.sizingNote}</div>}
                  {step.divergenceText && (
                    <div className="coach-divergence">{step.divergenceText}</div>
                  )}
                </>
              ) : (
                <>
                  <div className="coach-line">
                    <span className="coach-label">教练</span>
                    <span className="coach-action">{step.text}</span>
                  </div>
                  {step.why && <div className="coach-why">{step.why}</div>}
                </>
              )}
            </section>
          ))}
        </div>

        {data && (
          <section className="coach-data">
            <div className="fb-label">教练决策点 · 数据支撑（手牌胜率 / 对手范围）</div>
            <div className="coach-data-row">{data.randomLine}</div>
            <div className="coach-data-row">{data.rangeLine}</div>
            <div className="coach-data-row">{data.vsRangeLine}</div>
            <div className="coach-data-row">{data.hitLine}</div>
            {data.flushLine && <div className="coach-data-row coach-data-sub">{data.flushLine}</div>}
            <div className="coach-data-note">
              {data.note} · 对手范围为按 VPIP 估算（方向性参考） · {data.disclaimer}
            </div>
          </section>
        )}

        <div className="coach-foot-note">{EV_NOTE}</div>

        <PracticeEntry
          source={practiceSource}
          title="针对训练"
          onStartPractice={onStartPractice}
        />

        <button type="button" className="btn btn-primary btn-block" onClick={onClose}>
          关闭
        </button>
      </div>
    </div>
  );
}
