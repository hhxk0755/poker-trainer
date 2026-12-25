import { useState } from 'react';
import { COUNTER_CARD_LIST, DISCLAIMER } from '../game/reference.js';

export function CounterCards() {
  const [activeId, setActiveId] = useState(COUNTER_CARD_LIST[0]?.id || null);
  const active = COUNTER_CARD_LIST.find((card) => card.id === activeId) || COUNTER_CARD_LIST[0];

  if (!active) return null;

  return (
    <div className="counter-cards">
      <section className="stats-card cc-intro">
        <div>
          <div className="stats-label">对手对策卡</div>
          <div className="cc-sub">按对手类型翻看打法要点 · 补充参考（非手牌记录）</div>
        </div>
        <span className="cc-legend">弱对手（4 类鱼）/ 强对手（pro）</span>
      </section>

      <div className="cc-picker" role="tablist" aria-label="对手类型">
        {COUNTER_CARD_LIST.map((card) => (
          <button
            key={card.id}
            type="button"
            role="tab"
            aria-selected={card.id === active.id}
            className={`pill cc-pill ${card.id === active.id ? 'active' : ''}`}
            onClick={() => setActiveId(card.id)}
          >
            <span className="cc-dot" style={{ background: card.color }} />
            {card.name}
          </button>
        ))}
      </div>

      <section className="stats-card cc-card" style={{ '--cc-accent': active.color }}>
        <div className="cc-card-head">
          <div>
            <div className="cc-name">{active.name}</div>
            <div className="cc-role-line">
              <span className={`cc-role-badge ${active.role}`}>{active.roleLabel}</span>
              <span className="cc-role-note">
                {active.role === 'strong' ? '按 GTO 基线打' : '剥削偏离，非 GTO 基线'}
              </span>
            </div>
          </div>
        </div>

        <div className="cc-mantra">{active.mantra}</div>

        <div className="cc-section">
          <div className="cc-label">核心特征</div>
          <div className="cc-text">{active.coreFeature}</div>
        </div>

        <div className="cc-section">
          <div className="cc-label">要点</div>
          <ul className="cc-points">
            {active.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>

        <div className="cc-section">
          <div className="cc-label">翻前怎么打</div>
          <div className="cc-text">{active.preflop}</div>
        </div>

        <div className="cc-section">
          <div className="cc-label">翻后怎么打</div>
          <div className="cc-text">{active.postflop}</div>
        </div>

        <div className="cc-section">
          <div className="cc-label">深筹码 / 大底池时怎么打</div>
          <div className="cc-text">{active.deepStack}</div>
        </div>

        <div className="cc-note">{active.disclaimer || DISCLAIMER}</div>
      </section>

      <section className="stats-card">
        <div className="stats-label">全部 5 张卡速览</div>
        <div className="cc-all-list">
          {COUNTER_CARD_LIST.map((card) => (
            <button
              key={card.id}
              type="button"
              className={`cc-mini ${card.id === active.id ? 'active' : ''}`}
              onClick={() => setActiveId(card.id)}
            >
              <span className="cc-mini-name">
                <span className="cc-dot" style={{ background: card.color }} />
                {card.name}
                <span className={`cc-mini-role ${card.role}`}>
                  {card.role === 'strong' ? '强' : '弱'}
                </span>
              </span>
              <span className="cc-mini-mantra">{card.mantra}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="stats-note">对策卡为复盘补充参考，不是手牌记录内容。</div>
    </div>
  );
}
