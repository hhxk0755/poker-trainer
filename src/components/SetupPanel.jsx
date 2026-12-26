import { useEffect, useState } from 'react';
import { OPPONENTS, OPPONENT_IDS } from '../game/opponents.js';
import { getPositions, TABLE_SIZE_ADJUST_TEXT } from '../game/reference.js';
import { BB_AMOUNT_PRESETS, formatMoneyNote, normalizeBbAmount } from '../game/money.js';
import {
  DEFAULT_AI_SEAT,
  STARTING_STACK_OPTIONS,
  TRAINING_MODES,
  normalizeAiRole,
  resolveAiSettings,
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
  'BTN/SB': '单挑按钮/小盲 · 翻后位置',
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
  const ai = resolveAiSettings(config);
  const aiEnabled = ai.enabled;
  const aiHeadsUp = ai.headsUp;
  const positions = getPositions(ai.tableSize);
  const basePositions = getPositions(tableSize);
  const set = (patch) => onChange({ ...config, ...patch });

  const enableAi = () => {
    const nextHeadsUp = config.aiHeadsUp === true;
    const huSeats = getPositions(2);
    let heroSeat = config.heroSeat || 'random';
    if (nextHeadsUp) {
      if (heroSeat !== 'random' && !huSeats.includes(heroSeat)) heroSeat = 'random';
    } else if (heroSeat !== 'random' && !basePositions.includes(heroSeat)) {
      heroSeat = 'random';
    }
    let aiSeat = config.aiSeat || DEFAULT_AI_SEAT;
    if (nextHeadsUp) {
      aiSeat = heroSeat === 'BTN/SB' ? 'BB' : heroSeat === 'BB' ? 'BTN/SB' : 'random';
    } else {
      const conflict = (seat) => seat === heroSeat && heroSeat !== 'random';
      if (!basePositions.includes(aiSeat) || conflict(aiSeat)) {
        aiSeat = basePositions.find((seat) => !conflict(seat)) || DEFAULT_AI_SEAT;
      }
    }
    onChange({
      ...config,
      heroSeat,
      aiOpponentEnabled: true,
      aiRole: normalizeAiRole(config.aiRole),
      aiSeat,
      aiHeadsUp: nextHeadsUp,
      coachEnabled: config.coachEnabled === undefined ? true : config.coachEnabled === true,
    });
  };

  const chooseRuleStyle = (style) => {
    const patch = { opponentStyle: style };
    if (aiEnabled || config.aiOpponentEnabled || config.aiHeadsUp) {
      patch.aiOpponentEnabled = false;
      patch.aiHeadsUp = false;
      if (config.heroSeat !== 'random' && !basePositions.includes(config.heroSeat)) {
        patch.heroSeat = 'random';
      }
      if (ai.seat !== 'random' && !basePositions.includes(ai.seat)) {
        patch.aiSeat = DEFAULT_AI_SEAT;
      }
    }
    set(patch);
  };

  const switchHeadsUp = (next) => {
    const patch = { aiOpponentEnabled: true, aiHeadsUp: next === true };
    if (next) {
      const huSeats = getPositions(2);
      const heroSeat =
        config.heroSeat !== 'random' && huSeats.includes(config.heroSeat)
          ? config.heroSeat
          : 'random';
      patch.heroSeat = heroSeat;
      patch.aiSeat = heroSeat === 'BTN/SB' ? 'BB' : heroSeat === 'BB' ? 'BTN/SB' : 'random';
    } else {
      const heroSeat =
        config.heroSeat !== 'random' && basePositions.includes(config.heroSeat)
          ? config.heroSeat
          : 'random';
      patch.heroSeat = heroSeat;
      patch.aiSeat =
        ai.seat !== 'random' && basePositions.includes(ai.seat) && ai.seat !== heroSeat
          ? ai.seat
          : basePositions.find((seat) => seat !== heroSeat) || DEFAULT_AI_SEAT;
    }
    set(patch);
  };

  const setTableSize = (size) => {
    const nextPositions = getPositions(size);
    const heroSeat =
      config.heroSeat !== 'random' && !nextPositions.includes(config.heroSeat)
        ? 'random'
        : config.heroSeat || 'random';
    const patch = { tableSize: size, heroSeat };
    if (aiEnabled) {
      patch.aiHeadsUp = false;
      patch.aiSeat =
        ai.seat !== 'random' && nextPositions.includes(ai.seat) && ai.seat !== heroSeat
          ? ai.seat
          : nextPositions.find((seat) => seat !== heroSeat) || DEFAULT_AI_SEAT;
    }
    onChange({ ...config, ...patch });
  };

  const chooseHeroSeat = (seat) => {
    const patch = { heroSeat: seat };
    if (aiEnabled) {
      if (aiHeadsUp) {
        patch.aiSeat = seat === 'BTN/SB' ? 'BB' : seat === 'BB' ? 'BTN/SB' : 'random';
      } else if (seat !== 'random' && seat === ai.seat) {
        const options = positions.filter((p) => p !== seat);
        patch.aiSeat = options[0] || 'random';
      }
    }
    set(patch);
  };

  const chooseAiSeat = (seat) => {
    if (seat === ai.heroSeat) return;
    set({ aiOpponentEnabled: true, aiSeat: seat });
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
              className={`pill ${!aiHeadsUp && tableSize === size ? 'active' : ''}`}
              onClick={() => setTableSize(size)}
            >
              {size}-max
            </button>
          ))}
        </div>
        <div className="setup-note">
          {aiHeadsUp
            ? 'AI 单挑（Heads-up）模式：只有你和 AI 两人；桌型按钮用于切换到多人桌。'
            : tableSize === 8
              ? `8 人桌：前位更多、开池更紧；${TABLE_SIZE_ADJUST_TEXT}`
              : '6 人桌：UTG / HJ / CO / BTN / SB / BB'}
        </div>
      </section>

      <section className="setup-section">
        <div className="setup-label">你的位置</div>
        <div className="pill-row">
          <button
            className={`pill ${ai.heroSeat === 'random' ? 'active' : ''}`}
            onClick={() => chooseHeroSeat('random')}
          >
            随机
          </button>
          {positions.map((s) => (
            <button
              key={s}
              className={`pill ${ai.heroSeat === s ? 'active' : ''}`}
              onClick={() => chooseHeroSeat(s)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="setup-note">
          {ai.heroSeat === 'random'
            ? '每手随机落座'
            : ai.heroSeat === 'UTG+1' || ai.heroSeat === 'MP'
              ? `8-max 专属位置 · ${POSITION_HINTS[ai.heroSeat]}`
              : POSITION_HINTS[ai.heroSeat]}
        </div>
        {aiHeadsUp && (
          <div className="setup-note setup-note-soft">
            单挑模式：AI 自动坐在另一个位置；你选 BTN/SB 时翻后最后行动，选 BB 时翻前最后行动。
          </div>
        )}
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
            className={`pill ${!aiEnabled && config.opponentStyle === 'mix' ? 'active' : ''}`}
            onClick={() => chooseRuleStyle('mix')}
          >
            随机混合
          </button>
          {OPPONENT_IDS.map((id) => (
            <button
              key={id}
              className={`pill ${!aiEnabled && config.opponentStyle === id ? 'active' : ''}`}
              onClick={() => chooseRuleStyle(id)}
            >
              {OPPONENTS[id].name}
            </button>
          ))}
          <button
            type="button"
            className={`pill pill-agent ${aiEnabled ? 'active' : ''}`}
            onClick={enableAi}
          >
            🤖 AI 对手
          </button>
        </div>
        <div className="setup-note">
          {aiEnabled
            ? `🤖 AI 对手已启用：扮演「${OPPONENTS[ai.role]?.name || '职业玩家'}」，${
                aiHeadsUp
                  ? '单挑（只有你和 AI）'
                  : `占 ${ai.seat === 'random' ? '随机座位' : ai.seat}，其余 ${
                      basePositions.length - 2
                    } 个座位为规则对手`
              }。`
            : trainingMode === 'opponent'
              ? `对手专项已启用：整桌对手固定为「${OPPONENTS[trainingOpponent]?.name || '跟注站'}」，下方风格选择在本模式暂不生效。`
              : styleInfo
                ? `VPIP ${styleInfo.vpip}% · 弃牌 ${styleInfo.fold}% · 加注 ${styleInfo.raise}% · CBet ${styleInfo.cbet}%`
                : `其余 ${positions.length - 1} 个座位随机分配 5 类对手，每手重新混合`}
        </div>
      </section>

      <section className="setup-section setup-agent-section">
        <div className="setup-label">🤖 AI 对手设置</div>
        {!aiEnabled ? (
          <div className="setup-note">
            当前为规则对手（不产生 AI 调用费用）。点上方「🤖 AI 对手」启用后，可选择 AI
            扮演的角色、座位与多人桌 / 单挑。
          </div>
        ) : (
          <div className="agent-box">
            <div className="setup-sublabel">AI 扮演角色</div>
            <div className="pill-row">
              {OPPONENT_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`pill ${ai.role === id ? 'active' : ''}`}
                  onClick={() => set({ aiRole: id, aiOpponentEnabled: true })}
                >
                  {OPPONENTS[id].name}
                </button>
              ))}
            </div>
            <div className="setup-sublabel">对局形式</div>
            <div className="pill-row">
              <button
                type="button"
                className={`pill ${!aiHeadsUp ? 'active' : ''}`}
                onClick={() => switchHeadsUp(false)}
              >
                多人桌
              </button>
              <button
                type="button"
                className={`pill ${aiHeadsUp ? 'active' : ''}`}
                onClick={() => switchHeadsUp(true)}
              >
                单挑（只有你和 AI）
              </button>
            </div>
            <div className="setup-sublabel">AI 座位</div>
            {aiHeadsUp ? (
              <div className="setup-note agent-seat-note">
                单挑自动坐在另一位：
                {ai.seat === 'random' ? '由你的位置自动决定' : ai.seat}。
                {ai.heroSeat !== 'random' ? `你坐 ${ai.heroSeat}。` : '你随机落座，AI 自动补位。'}
              </div>
            ) : (
              <div className="pill-row">
                {basePositions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={ai.heroSeat === s}
                    className={`pill ${ai.seat === s ? 'active' : ''}`}
                    onClick={() => chooseAiSeat(s)}
                    title={ai.heroSeat === s ? '你的位置已占此座位' : `让 AI 坐 ${s}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            <div className="setup-note">
              {aiHeadsUp
                ? '单挑（Heads-up）：只有你和 AI 两人；翻前 BTN/SB 先行动，翻后大盲先行动。'
                : `AI 占 1 个座位${
                    ai.seat !== 'random' ? `（${ai.seat}）` : ''
                  }，其余 ${basePositions.length - 2} 个座位是规则对手。`}
            </div>
          </div>
        )}
        <div className="setup-note setup-note-soft">
          选 AI 对手时开局/决策会调用服务端 /api/agent；调用失败或超时会自动回退规则对手，游戏不会卡住。
        </div>
      </section>

      <section className="setup-section setup-coach-section">
        <div className="setup-label">AI 教练（盲评）</div>
        <div className="pill-row">
          <button
            type="button"
            className={`pill ${!ai.coachEnabled ? 'active' : ''}`}
            onClick={() => set({ coachEnabled: false })}
          >
            关闭
          </button>
          <button
            type="button"
            className={`pill ${ai.coachEnabled ? 'active' : ''}`}
            onClick={() => set({ coachEnabled: true })}
          >
            开启
          </button>
        </div>
        <div className="setup-note">
          {ai.coachEnabled
            ? 'AI 教练已开启：只在「轮末总结」和「大错（EV ≤ -3bb）一句点评」时调用，盲评只看 Hero 手牌、公共牌与行动线，不给对手私牌。'
            : 'AI 教练已关闭（默认关闭，不产生教练调用）：开启后仅在轮末总结与大错时点评。'}
        </div>
        <div className="setup-note setup-note-soft">
          盲评不读取对手私牌；方向性建议，非 solver 精确值。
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
