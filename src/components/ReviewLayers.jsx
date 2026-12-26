import { DISCLAIMER } from '../game/reference.js';
import { withMoneyConversion } from '../game/money.js';

function fmtEv(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const v = Math.round(value * 10) / 10;
  return `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1)}bb`;
}

function fmtResult(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const v = Math.round(value * 100) / 100;
  const sign = v > 0 ? '+' : v < 0 ? '-' : '';
  return `${sign}${String(Math.abs(v))}bb`;
}

function LayerShell({ index, title, origin, originLabel, children }) {
  return (
    <section className={`rv-layer rv-layer-${index}`}>
      <div className="rv-layer-head">
        <span className="rv-layer-num">{index}</span>
        <span className="rv-layer-title">{title}</span>
        <span className={`rv-origin ${origin || 'derived'}`}>{originLabel}</span>
      </div>
      <div className="rv-layer-body">{children}</div>
    </section>
  );
}

export function ReviewLayers({ layers, bbAmount, compact = false }) {
  if (!layers) return null;
  const { scene, decision, evCause, counter, baseline, fix, recorded } = layers;
  const evEstimate = recorded?.evEstimate;
  const evResult = recorded?.evResult;

  return (
    <div className={`rv-layers ${compact ? 'compact' : ''}`}>
      {!compact && (
        <div className="rv-legend">
          <span className="rv-origin record">手牌记录</span>
          <span>原始存档</span>
          <span className="rv-origin supplement">补充参考（非本手记录）</span>
          <span>复盘补充，不是记录内容</span>
        </div>
      )}

      <LayerShell index={1} title="场景还原" origin={scene.origin} originLabel={scene.originLabel}>
        {scene.rows.map((row) => (
          <div key={row.label} className="rv-row">
            <span className="rv-label">{row.label}</span>
            <span className="rv-value">{row.value}</span>
          </div>
        ))}
        <div className="rv-row">
          <span className="rv-label">行动线</span>
          <span className="rv-value rv-action-line">{scene.actionLine}</span>
        </div>
        {scene.actionLineSource &&
          scene.actionLineSource !== '手牌记录' &&
          scene.actionLineSource !== '未记录' && (
            <div className="rv-sub">行动线来源：{scene.actionLineSource}</div>
          )}
      </LayerShell>

      <LayerShell index={2} title="主决策点" origin={decision.origin} originLabel={decision.originLabel}>
        {decision.available ? (
          <>
            <div className="rv-decision-line">
              第 {decision.streetIndex} 街（{decision.streetText}），动作：<b>{decision.actionText}</b>
            </div>
            <div className="rv-field">
              <div className="rv-label">本手负 EV 主要来源（只找一个）</div>
              <div className="rv-value rv-strong">{decision.evSource}</div>
            </div>
          </>
        ) : (
          <div className="rv-sub">{decision.text}</div>
        )}
      </LayerShell>

      <LayerShell index={3} title="EV 归因" origin={evCause.origin} originLabel={evCause.originLabel}>
        <div className="rv-cause-row">
          <span className="rv-label">主因选一</span>
          {evCause.options.map((opt) => (
            <span key={opt.id} className={`rv-cause-chip ${opt.selected ? 'selected' : ''}`}>
              {opt.label}
            </span>
          ))}
        </div>
        <div className="rv-value">{evCause.explanation}</div>
        {(evEstimate != null || evResult != null) && (
          <div className="rv-ev-line">
            {evEstimate != null && (
              <span>
                决策 EV{' '}
                <b className={evEstimate >= 0 ? 'pos' : 'neg'}>
                  {withMoneyConversion(fmtEv(evEstimate), evEstimate, bbAmount)}
                </b>
              </span>
            )}
            {evResult != null && (
              <span>
                实际结果 {withMoneyConversion(fmtResult(evResult), evResult, bbAmount)}
              </span>
            )}
          </div>
        )}
        {evCause.recordDirectionLine && (
          <div className="rv-sub">记录方向：{evCause.recordDirectionLine}</div>
        )}
        {evCause.recordReason && <div className="rv-sub">记录理由：{evCause.recordReason}</div>}
        <div className="rv-freq-note">
          {evCause.note} · {evCause.disclaimer}
        </div>
      </LayerShell>

      <LayerShell index={4} title="对手角色对策" origin={counter.origin} originLabel={counter.originLabel}>
        <div className="rv-counter-head">
          <span className="rv-chip">{counter.name}</span>
          <span className={`rv-role ${counter.role}`}>{counter.roleLabel}</span>
        </div>
        <div className="rv-field">
          <div className="rv-label">一句话口诀</div>
          <div className="rv-counter-mantra">{counter.mantra}</div>
        </div>
        <div className="rv-field">
          <div className="rv-label">核心特征</div>
          <div className="rv-value">{counter.coreFeature}</div>
        </div>
        <div className="rv-field">
          <div className="rv-label">翻前怎么打</div>
          <div className="rv-value">{counter.preflop}</div>
        </div>
        <div className="rv-field">
          <div className="rv-label">翻后怎么打</div>
          <div className="rv-value">{counter.postflop}</div>
        </div>
        <div className="rv-field">
          <div className="rv-label">深筹码/大底池</div>
          <div className="rv-value">{counter.deepStack}</div>
        </div>
        <div className="rv-freq-note">{counter.disclaimer || DISCLAIMER}</div>
      </LayerShell>

      <LayerShell index={5} title="基线 vs 剥削" origin={baseline.origin} originLabel={baseline.originLabel}>
        <div className="rv-field">
          <div className="rv-label">GTO 基线方向</div>
          <div className="rv-value">{baseline.gtoDirection}</div>
        </div>
        <div className="rv-field">
          <div className="rv-label">
            {baseline.exploitLabel} · {baseline.opponentClassText}
          </div>
          <div className="rv-value">
            <span className={`rv-exploit-badge ${baseline.opponentClass}`}>
              {baseline.exploitBadge}
            </span>
            {baseline.exploitDirection}
          </div>
        </div>
        <div className="rv-sub">{baseline.exploitNote}</div>
        <div className="rv-freq-note">{baseline.disclaimer}</div>
      </LayerShell>

      <LayerShell index={6} title="可执行修正" origin={fix.origin} originLabel={fix.originLabel}>
        <div className="rv-field">
          <div className="rv-label">下次规则</div>
          <div className="rv-value rv-strong">{fix.nextRule}</div>
        </div>
        <div className="rv-field">
          <div className="rv-label">错误标签（单选）</div>
          <div className="rv-value rv-tag-line">
            <span className={`rv-tag-chip ${fix.tag ? 'has' : ''}`}>{fix.tagText}</span>
            <span className="rv-cause-hint">每手最多 1 个</span>
          </div>
        </div>
        {fix.tagRule && <div className="rv-sub">判定规则：{fix.tagRule}</div>}
        <div className="rv-field">
          <div className="rv-label">一句话总结</div>
          <div className="rv-summary">{fix.summary}</div>
        </div>
      </LayerShell>
    </div>
  );
}
