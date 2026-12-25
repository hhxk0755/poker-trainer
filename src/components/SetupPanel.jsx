import { OPPONENTS, OPPONENT_IDS } from '../game/opponents.js';
import { getPositions, TABLE_SIZE_ADJUST_TEXT } from '../game/reference.js';

const POSITION_HINTS = {
  UTG: '早位 · 最紧',
  'UTG+1': '早位 · 很紧',
  MP: '中前位 · 紧',
  HJ: '早位/中位 · 偏紧',
  CO: '后位 · 宽',
  BTN: '按钮位 · 最宽',
  SB: '小盲 · 宽',
  BB: '大盲 · 防守',
};

export function SetupPanel({ config, onChange, onStart, onOpenStats }) {
  const tableSize = config.tableSize === 8 ? 8 : 6;
  const positions = getPositions(tableSize);
  const set = (patch) => onChange({ ...config, ...patch });
  const setTableSize = (size) => {
    const nextPositions = getPositions(size);
    const heroSeat =
      config.heroSeat !== 'random' && !nextPositions.includes(config.heroSeat)
        ? 'random'
        : config.heroSeat;
    onChange({ ...config, tableSize: size, heroSeat });
  };
  const styleInfo = config.opponentStyle === 'mix' ? null : OPPONENTS[config.opponentStyle];

  return (
    <div className="setup">
      <div className="setup-head">
        <h1>扑克训练器</h1>
        <p>{tableSize}-max 方向训练 · 每手自动评估，复盘时判断可选</p>
      </div>

      <section className="setup-section">
        <div className="setup-label">桌型</div>
        <div className="pill-row">
          {[6, 8].map((size) => (
            <button
              key={size}
              className={`pill ${tableSize === size ? 'active' : ''}`}
              onClick={() => setTableSize(size)}
            >
              {size}-max
            </button>
          ))}
        </div>
        <div className="setup-note">
          {tableSize === 8
            ? `8 人桌：前位更多、开池更紧；${TABLE_SIZE_ADJUST_TEXT}`
            : '6 人桌：UTG / HJ / CO / BTN / SB / BB'}
        </div>
      </section>

      <section className="setup-section">
        <div className="setup-label">你的位置</div>
        <div className="pill-row">
          <button
            className={`pill ${config.heroSeat === 'random' ? 'active' : ''}`}
            onClick={() => set({ heroSeat: 'random' })}
          >
            随机
          </button>
          {positions.map((s) => (
            <button
              key={s}
              className={`pill ${config.heroSeat === s ? 'active' : ''}`}
              onClick={() => set({ heroSeat: s })}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="setup-note">
          {config.heroSeat === 'random'
            ? '每手随机落座'
            : config.heroSeat === 'UTG+1' || config.heroSeat === 'MP'
              ? `8-max 专属位置 · ${POSITION_HINTS[config.heroSeat]}`
              : POSITION_HINTS[config.heroSeat]}
        </div>
      </section>

      <section className="setup-section">
        <div className="setup-label">筹码深度</div>
        <div className="pill-row">
          {[50, 100, 200].map((d) => (
            <button
              key={d}
              className={`pill ${config.stackDepth === d ? 'active' : ''}`}
              onClick={() => set({ stackDepth: d })}
            >
              {d}bb
            </button>
          ))}
        </div>
        <div className="setup-note">
          {config.stackDepth === 50 ? '短筹码 · 方向更紧' : config.stackDepth === 100 ? '标准深度' : '深筹码 · 更谨慎'}
        </div>
      </section>

      <section className="setup-section">
        <div className="setup-label">对手风格</div>
        <div className="pill-row">
          <button
            className={`pill ${config.opponentStyle === 'mix' ? 'active' : ''}`}
            onClick={() => set({ opponentStyle: 'mix' })}
          >
            随机混合
          </button>
          {OPPONENT_IDS.map((id) => (
            <button
              key={id}
              className={`pill ${config.opponentStyle === id ? 'active' : ''}`}
              onClick={() => set({ opponentStyle: id })}
            >
              {OPPONENTS[id].name}
            </button>
          ))}
        </div>
        <div className="setup-note">
          {styleInfo
            ? `VPIP ${styleInfo.vpip}% · 弃牌 ${styleInfo.fold}% · 加注 ${styleInfo.raise}% · CBet ${styleInfo.cbet}%`
            : `其余 ${positions.length - 1} 个座位随机分配 5 类对手，每手重新混合`}
        </div>
      </section>

      <div className="setup-foot">
        <button className="btn btn-primary btn-block btn-xl" onClick={onStart}>
          发牌 · 开始一手
        </button>
        <button className="btn btn-ghost btn-block" onClick={onOpenStats}>
          查看统计 · 导出
        </button>
      </div>
    </div>
  );
}
