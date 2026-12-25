import { useState } from 'react';
import { summarizeResult } from '../game/feedback.js';

export function JudgmentModal({ game, initialText = '', onSubmit, onAbandon }) {
  const [text, setText] = useState(initialText);
  const ok = text.trim().length > 0;
  const summary = summarizeResult(game);

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-kicker">本手结束</div>
        <div className="result-line">{summary}</div>
        <h2 className="modal-title">先写判断</h2>
        <p className="modal-sub">这手你为什么这么打？写下你的思路，提交后才能解锁参考方向与反馈。</p>
        <textarea
          className="judge-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="例如：BTN 位，对手是跟注站，A9s 开池；翻牌中顶对后持续下注拿价值……"
          rows={4}
          autoFocus
        />
        <div className="judge-foot">
          {!ok && <span className="judge-warn">未填写判断，无法解锁反馈</span>}
        </div>
        <button className="btn btn-primary btn-block" disabled={!ok} onClick={() => onSubmit(text)}>
          提交判断，解锁反馈
        </button>
        <button className="link-btn" onClick={onAbandon}>
          放弃本手，重新发牌
        </button>
      </div>
    </div>
  );
}
