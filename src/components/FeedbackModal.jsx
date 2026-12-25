import { POSITION_DIR_TEXT } from '../game/reference.js';

export function FeedbackModal({ feedback, judgment, onNext, onClose }) {
  const fb = feedback;
  const adj = fb.tableSizeAdjust;
  const posDirLabel = POSITION_DIR_TEXT[fb.positionDir] || fb.positionDir;

  return (
    <div className="modal-backdrop">
      <div className="modal-card feedback-card">
        <div className="modal-kicker">参考方向 · 已解锁</div>
        <div className="result-line">{fb.summary}</div>

        <div className="fb-block fb-plain">
          <div className="fb-label">你的判断</div>
          <div className="fb-judgment">“{judgment}”</div>
        </div>

        <div className="fb-block fb-direction">
          <div className="fb-label">方向</div>
          <div className="fb-direction-line">{fb.directionLine}</div>
          {fb.positionDirInfo && (
            <div className="fb-sub">
              翻前参考：{posDirLabel} · 开池约 {fb.positionDirInfo.openFreq}% · 尺度 {fb.positionDirInfo.sizing}
            </div>
          )}
          {fb.postflopDir && (
            <div className="fb-sub">
              翻后参考：{fb.postflopDir.label} · {fb.postflopDir.text}
              {fb.postflopDir.sizing ? `（${fb.postflopDir.sizing}）` : ''}
            </div>
          )}
        </div>

        <div className="fb-block">
          <div className="fb-label">理由</div>
          <div className="fb-text">{fb.reason}</div>
        </div>

        <div className="fb-block">
          <div className="fb-label">频率</div>
          <div className="fb-text">{fb.freqLine}</div>
        </div>

        {fb.sizing && (
          <div className="fb-block">
            <div className="fb-label">下注尺度</div>
            <div className="fb-text">{fb.sizing.line}</div>
          </div>
        )}

        {adj && adj.notes && adj.notes.length > 0 && (
          <div className="fb-block fb-adjust">
            <div className="fb-label">桌型修正 · {adj.label}</div>
            <div className="fb-text">{adj.text}</div>
            <ul className="fb-adjust-list">
              {adj.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        )}
        {adj && (!adj.notes || adj.notes.length === 0) && (
          <div className="fb-block fb-plain">
            <div className="fb-label">桌型修正</div>
            <div className="fb-text">{adj.text}</div>
          </div>
        )}

        <div className={`fb-tag ${fb.tag ? 'has-tag' : 'no-tag'}`}>
          <div>
            <span className="fb-label">错误标签</span>
            {fb.tagInfo && <div className="fb-tag-rule">{fb.tagInfo.rule}</div>}
          </div>
          <span className="fb-tag-value">{fb.tag ? fb.tag : '本手无标签'}</span>
        </div>

        <div className="fb-actions">
          <button className="btn btn-ghost" onClick={onClose}>
            关闭，看牌桌
          </button>
          <button className="btn btn-primary" onClick={onNext}>
            下一手
          </button>
        </div>
      </div>
    </div>
  );
}
