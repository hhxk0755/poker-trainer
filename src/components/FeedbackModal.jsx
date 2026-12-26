import { useMemo, useState } from 'react';
import { POSITION_DIR_TEXT } from '../game/reference.js';
import { buildReviewLayers } from '../game/review.js';
import { buildPlainFeedback } from '../game/plain.js';
import { ReviewLayers } from './ReviewLayers.jsx';
import { PracticeEntry } from './PracticeEntry.jsx';
import { withMoneyConversion } from '../game/money.js';

const FB_MODE_KEY = 'poker-trainer-feedback-mode';

function loadPlainMode() {
  try {
    const saved = localStorage.getItem(FB_MODE_KEY);
    if (saved === 'pro') return false;
    if (saved === 'plain') return true;
  } catch {
    /* ignore */
  }
  return true;
}

function savePlainMode(plain) {
  try {
    localStorage.setItem(FB_MODE_KEY, plain ? 'plain' : 'pro');
  } catch {
    /* ignore */
  }
}

function fmtEv(value) {
  const sign = value >= 0 ? '+' : '-';
  return `${sign}${Math.abs(value).toFixed(1)}`;
}

export function FeedbackModal({
  feedback,
  judgment,
  record,
  bbAmount,
  onNext,
  onClose,
  onCoach,
  onStartPractice,
  coachOneLiner,
}) {
  const fb = feedback;
  const [plainMode, setPlainMode] = useState(loadPlainMode);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const togglePlainMode = () => {
    const next = !plainMode;
    setPlainMode(next);
    savePlainMode(next);
  };
  const layers = useMemo(() => (record ? buildReviewLayers(record) : null), [record]);
  const plain = useMemo(() => buildPlainFeedback(fb), [fb]);
  const practiceSource = useMemo(
    () => ({
      position: record?.position || fb.position || null,
      heroCards: record?.heroCards || fb.heroCards || [],
      stackDepth: record?.stackDepth ?? fb.stackDepth ?? 100,
      opponentType:
        record?.opponentType || fb.opponentType || fb.mainOpponent?.type || null,
      tag: record?.tag ?? fb.tag ?? null,
    }),
    [fb, record],
  );
  const adj = fb.tableSizeAdjust;
  const counter = fb.counterCard || fb.mainOpponent?.counterCard || null;
  const posDirLabel = POSITION_DIR_TEXT[fb.positionDir] || fb.positionDir;
  const ev = fb.ev;
  const evTone = ev
    ? ev.directionText === '接近 0（中性）'
      ? 'neutral'
      : ev.sign === '+'
        ? 'pos'
        : 'neg'
    : '';
  const evResult = ev
    ? `${ev.result > 0 ? '+' : ''}${Number(ev.result).toFixed(2).replace(/\.?0+$/, '')}bb`
    : '';
  const gradeEvText = fb.grade?.evText
    ? withMoneyConversion(fb.grade.evText, fb.grade.estimate, bbAmount)
    : '';
  const evEstimateText = ev
    ? withMoneyConversion(`${fmtEv(ev.estimate)}bb`, ev.estimate, bbAmount)
    : '';
  const evResultText = ev ? withMoneyConversion(evResult, ev.result, bbAmount) : '';
  const evCompareText = ev
    ? bbAmount != null
      ? `决策 EV vs 实际结果：${evEstimateText} vs ${evResultText}`
      : ev.compareLine
    : '';

  return (
    <div className="modal-backdrop">
      <div className="modal-card feedback-card">
        <div className="fb-head">
          <div className="modal-kicker">{plainMode ? '大白话 · 参考方向' : '参考方向 · 已解锁'}</div>
          <button
            type="button"
            className={`fb-mode-btn${plainMode ? ' active' : ''}`}
            onClick={togglePlainMode}
          >
            {plainMode ? '看专业版' : '大白话'}
          </button>
        </div>
        <div className="result-line">{fb.summary}</div>
        {fb.grade && (
          <div className={`fb-grade fb-grade-${fb.grade.level}`}>
            <span className="fb-grade-badge">
              {fb.grade.icon} {fb.grade.label}
            </span>
            {gradeEvText && <span className="fb-grade-ev">{gradeEvText}</span>}
            {fb.grade.rightLine ? (
              <span className="fb-grade-right">{fb.grade.rightLine}</span>
            ) : (
              <span className="fb-grade-hint">{fb.grade.hint}</span>
            )}
          </div>
        )}

        {coachOneLiner && coachOneLiner.status && (
          <div className={`fb-coach-ai ${coachOneLiner.status}`}>
            <div className="fb-coach-ai-head">
              <span className="fb-coach-ai-title">🤖 AI 教练 · 大错快评</span>
              <span className="fb-coach-ai-badge">盲评</span>
            </div>
            {coachOneLiner.status === 'loading' && (
              <div className="fb-coach-ai-loading">
                <span className="thinking-dot" />
                <span>教练正在看这一手…</span>
              </div>
            )}
            {coachOneLiner.status === 'ok' && (
              <div className="fb-coach-ai-text">{coachOneLiner.text}</div>
            )}
            {coachOneLiner.status === 'error' && (
              <div className="fb-coach-ai-error">
                {coachOneLiner.error || 'AI 教练暂时不可用'}
              </div>
            )}
          </div>
        )}

        {plainMode ? (
          <div className="fb-plain-card">
            <div className="fb-plain-headline">{plain.headline}</div>
            <ul className="fb-plain-bullets">
              {plain.bullets.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          </div>
        ) : (
          <>
        <div className="fb-block fb-plain">
          <div className="fb-label">你的判断</div>
          {judgment ? (
            <div className="fb-judgment">“{judgment}”</div>
          ) : (
            <div className="fb-judgment fb-judgment-empty">（未写判断，已按实际动作自动评估）</div>
          )}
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

        {counter && (
          <div className="fb-block fb-counter">
            <div className="fb-counter-head">
              <span className="fb-label">对手对策卡 · {counter.name}</span>
              <span className={`fb-counter-role ${counter.role}`}>{counter.roleLabel}</span>
            </div>
            <div className="fb-counter-mantra">{counter.mantra}</div>
            <ul className="fb-counter-points">
              {counter.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <div className="fb-counter-note">补充参考（非本手记录） · {counter.disclaimer}</div>
          </div>
        )}

        <div className="fb-block">
          <div className="fb-label">频率</div>
          <div className="fb-text">{fb.freqLine}</div>
        </div>

        {ev && (
          <div className={`fb-block fb-ev fb-ev-${evTone}`}>
            <div className="fb-ev-head">
              <span className="fb-label">EV 评估</span>
              <span className={`fb-ev-badge ${evTone}`}>{ev.directionText}</span>
            </div>
            <div className="fb-ev-main">
              <span className={`fb-ev-estimate ${evTone}`}>{evEstimateText}</span>
              <span className="fb-ev-result">实际结果 {evResultText}</span>
            </div>
            <div className="fb-ev-compare">{evCompareText}</div>
            <div className="fb-text fb-ev-reason">{ev.reason}</div>
            <div className="fb-ev-note">{ev.note}</div>
          </div>
        )}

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
          </>
        )}

        {layers && (
          <div className="fb-review">
            <button
              type="button"
              className="fb-collapse-btn"
              aria-expanded={reviewOpen}
              onClick={() => setReviewOpen((open) => !open)}
            >
              <span className="fb-collapse-title">六层复盘 · 方向 / EV 归因 / 修正</span>
              <span className="fb-collapse-caret">{reviewOpen ? '收起 ▾' : '展开 ▸'}</span>
            </button>
            {reviewOpen && <ReviewLayers layers={layers} bbAmount={bbAmount} />}
          </div>
        )}

        {onCoach && (
          <button type="button" className="btn btn-ghost fb-coach-btn" onClick={onCoach}>
            教练路线 · 教练这手会怎么打
          </button>
        )}
        <div className="fb-more">
          <button
            type="button"
            className="fb-collapse-btn"
            aria-expanded={practiceOpen}
            onClick={() => setPracticeOpen((open) => !open)}
          >
            <span className="fb-collapse-title">🎯 针对训练</span>
            <span className="fb-collapse-caret">{practiceOpen ? '收起 ▾' : '展开 ▸'}</span>
          </button>
          {practiceOpen && (
            <PracticeEntry
              source={practiceSource}
              title="针对训练"
              onStartPractice={onStartPractice}
            />
          )}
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
