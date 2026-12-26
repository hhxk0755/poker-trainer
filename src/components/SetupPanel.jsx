import { useEffect, useState } from 'react';
import { OPPONENTS, OPPONENT_IDS } from '../game/opponents.js';
import { getPositions, TABLE_SIZE_ADJUST_TEXT } from '../game/reference.js';
import { BB_AMOUNT_PRESETS, formatMoneyNote, normalizeBbAmount } from '../game/money.js';
import {
  STARTING_STACK_OPTIONS,
  TRAINING_MODES,
  resolveStartingStack,
  resolveTrainingMode,
  resolveTrainingOpponent,
} from '../game/config.js';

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

export function SetupPanel({
  config,
  onChange,
  onStart,
  onOpenStats,
  bbAmount,
  onChangeBbAmount,
}) {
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
  const startingStack = resolveStartingStack(config);
  const trainingMode = resolveTrainingMode(config);
  const trainingOpponent = resolveTrainingOpponent(config);
  const trainingModeInfo =
    TRAINING_MODES.find((m) => m.id === trainingMode) || TRAINING_MODES[0];
  const [moneyText, setMoneyText] = useState(bbAmount == null ? '' : String(bbAmount));

  useEffect(() => {
    setMoneyText((cur) =>
      normalizeBbAmount(cur) === normalizeBbAmount(bbAmount)
        ? cur
        : bbAmount == null
          ? ''
          : String(bbAmount),
    );
  }, [bbAmount]);

  const changeMoney = (raw) => {
    setMoneyText(raw);
    onChangeBbAmount?.(raw);
  };

  return (
    <div className="setup">
      <div className="setup-head">
        <div className="setup-head-row">
          <h1>扑克训练器</h1>
          <button
            type="button"
            className="setup-records-top"
            onClick={onOpenStats}
            title="打开我的手牌记录（统计 / 错题本 / 轮次 / 导出）"
          >
            📒 我的手牌记录
          </button>
        </div>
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
        <div className="setup-label">起始筹码</div>
        <div className="pill-row">
          {STARTING_STACK_OPTIONS.map((d) => (
            <button
              key={d}
              type="button"
              className={`pill ${startingStack === d ? 'active' : ''}`}
              onClick={() => set({ startingStack: d })}
            >
              {d}bb
            </button>
          ))}
        </div>
        <div className="setup-note">
          本轮带入 {startingStack}bb：每手结束筹码保留，输光或对手全部下桌本轮结束；随时可补码回起始深度。
        </div>
      </section>

      <section className="setup-section setup-training-section">
        <div className="setup-label">训练模式</div>
        <div className="pill-row training-mode-row">
          {TRAINING_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`pill ${trainingMode === m.id ? 'active' : ''}`}
              onClick={() => set({ trainingMode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
        {trainingMode === 'opponent' && (
          <div className="training-opp-box">
            <div className="setup-sublabel">专项对手</div>
            <div className="pill-row">
              {OPPONENT_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`pill training-opp-pill ${
                    trainingOpponent === id ? 'active' : ''
                  }`}
                  onClick={() => set({ trainingOpponent: id })}
                >
                  {OPPONENTS[id].name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="setup-note">
          {trainingModeInfo.note}
          {trainingMode === 'opponent'
            ? ` · 当前专项对手：${OPPONENTS[trainingOpponent]?.name || '跟注站'}`
            : ''}
        </div>
        <div className="setup-note setup-note-soft">
          本轮重点只作评估提示，不改发牌。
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
          {trainingMode === 'opponent'
            ? `对手专项已启用：整桌对手固定为「${OPPONENTS[trainingOpponent]?.name || '跟注站'}」，下方风格选择在本模式暂不生效。`
            : styleInfo
              ? `VPIP ${styleInfo.vpip}% · 弃牌 ${styleInfo.fold}% · 加注 ${styleInfo.raise}% · CBet ${styleInfo.cbet}%`
              : `其余 ${positions.length - 1} 个座位随机分配 5 类对手，每手重新混合`}
        </div>
      </section>

      <section className="setup-section">
        <div className="setup-label">大盲金额（可选）</div>
        <div className="pill-row">
          <button
            type="button"
            className={`pill ${bbAmount == null ? 'active' : ''}`}
            onClick={() => changeMoney('')}
          >
            不换算
          </button>
          {BB_AMOUNT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`pill ${normalizeBbAmount(bbAmount) === preset ? 'active' : ''}`}
              onClick={() => changeMoney(String(preset))}
            >
              {preset} 元
            </button>
          ))}
        </div>
        <div className="bb-input-row">
          <input
            className="bb-input"
            type="text"
            inputMode="decimal"
            value={moneyText}
            onChange={(e) => changeMoney(e.target.value)}
            placeholder="自定义，如 20"
            aria-label="大盲金额（元）"
          />
          <span className="bb-input-unit">元 / 大盲</span>
        </div>
        <div className="setup-note">
          {bbAmount != null
            ? `EV 会附带金额换算，例如 -8.2bb${formatMoneyNote(-8.2, bbAmount)}`
            : '不设置时只显示 bb；设置后只保存在本机 localStorage，用于把 bb 换算成金额。'}
        </div>
      </section>

      <div className="setup-foot">
        <button className="btn btn-primary btn-block btn-xl" onClick={onStart}>
          发牌 · 开始一手
        </button>
        <button className="btn btn-ghost btn-block setup-records-btn" onClick={onOpenStats}>
          📒 我的手牌记录 · 统计 / 错题本 / 导出
        </button>
      </div>
    </div>
  );
}
