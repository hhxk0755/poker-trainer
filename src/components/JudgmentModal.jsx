import { useEffect, useMemo, useRef, useState } from 'react';
import { cardLabel, isRed } from '../game/cards.js';
import {
  appendTemplate,
  buildHandReview,
  buildQuickJudgmentOptions,
  buildQuickTemplates,
  insertTerm,
  isTemplateInserted,
  JUDGMENT_TERMS,
} from '../game/judgment.js';

export function JudgmentModal({ game, initialText = '', onSubmit, onSkip, onClose }) {
  const [text, setText] = useState(initialText);
  const inputRef = useRef(null);
  const [caretReq, setCaretReq] = useState(null);
  const ok = text.trim().length > 0;
  const recap = useMemo(() => buildHandReview(game), [game]);
  const templates = useMemo(() => buildQuickTemplates(game), [game]);
  const quickOptions = useMemo(() => buildQuickJudgmentOptions(game), [game]);

  useEffect(() => {
    if (!caretReq || !inputRef.current) return;
    const el = inputRef.current;
    el.focus();
    const pos = Math.max(0, Math.min(el.value.length, caretReq.pos));
    try {
      el.setSelectionRange(pos, pos);
    } catch {
      /* ignore unsupported */
    }
    if (caretReq.scrollEnd) el.scrollTop = el.scrollHeight;
  }, [caretReq]);

  const applyTemplate = (tpl) => {
    if (isTemplateInserted(text, tpl)) return;
    if (inputRef.current) inputRef.current.focus();
    const res = appendTemplate(text, tpl);
    setText(res.text);
    setCaretReq({ pos: res.cursor, scrollEnd: true });
  };

  const applyQuickOption = (opt) => {
    if (inputRef.current) inputRef.current.focus();
    setText(opt.text);
    setCaretReq({ pos: opt.text.length, scrollEnd: true });
  };

  const addTerm = (term) => {
    const el = inputRef.current;
    const start = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const res = insertTerm(text, start, end, term);
    if (el) el.focus();
    setText(res.text);
    setCaretReq({ pos: res.cursor });
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card judge-card">
        <div className="modal-kicker">复盘这一手</div>
        <h2 className="modal-title">先写判断（可选）</h2>
        <p className="modal-sub">写下你当时的思路，可选不强制；不写也可以直接看完整反馈。</p>

        <section className="judge-recap" aria-label="这一手回顾">
          <div className="judge-recap-head">
            <span className="judge-recap-title">这一手回顾</span>
            <span className="judge-recap-tag">只读事实</span>
          </div>
          <div className="judge-recap-grid">
            <div className="judge-recap-item">
              <span className="judge-recap-label">手牌</span>
              <span className="judge-recap-value judge-recap-cards">
                {recap.hole.length > 0
                  ? recap.hole.map((card) => (
                      <span
                        key={card}
                        className={`judge-recap-card ${isRed(card) ? 'red' : 'black'}`}
                      >
                        {cardLabel(card)}
                      </span>
                    ))
                  : '—'}
              </span>
            </div>
            <div className="judge-recap-item">
              <span className="judge-recap-label">位置</span>
              <span className="judge-recap-value">{recap.position}</span>
            </div>
            <div className="judge-recap-item">
              <span className="judge-recap-label">筹码深度</span>
              <span className="judge-recap-value">{recap.stackDepth}bb</span>
            </div>
            <div className="judge-recap-item">
              <span className="judge-recap-label">主要对手</span>
              <span className="judge-recap-value">{recap.opponentName}</span>
            </div>
          </div>
          {recap.board.length > 0 && (
            <div className="judge-recap-row">
              <span className="judge-recap-label">牌面</span>
              <span className="judge-recap-value">{recap.boardText}</span>
            </div>
          )}
          <div className="judge-recap-row">
            <span className="judge-recap-label">行动线</span>
            <span className="judge-recap-value judge-recap-actions">{recap.actionLine}</span>
          </div>
          <div className="judge-recap-row">
            <span className="judge-recap-label">结果</span>
            <span className="judge-recap-value">{recap.result}</span>
          </div>
        </section>

        <textarea
          ref={inputRef}
          className="judge-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="例如：BTN 位，对手是跟注站，A9s 开池；翻牌中顶对后持续下注拿价值……"
          rows={4}
          autoFocus
        />

        <div className="judge-tools">
          <div className="judge-tools-label">快捷模板 · 点一下追加半句，再补全你的理由</div>
          <div className="judge-template-row">
            {templates.map((tpl) => {
              const inserted = isTemplateInserted(text, tpl);
              return (
                <button
                  key={tpl.id}
                  type="button"
                  className={`judge-template-btn${inserted ? ' is-inserted' : ''}`}
                  title={inserted ? '已插入输入框' : tpl.text}
                  disabled={inserted}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyTemplate(tpl)}
                >
                  {inserted ? `${tpl.label} · 已插入` : tpl.label}
                </button>
              );
            })}
          </div>
        </div>

        {quickOptions.length > 0 && (
          <div className="judge-tools">
            <div className="judge-tools-label">一句话快捷选项 · 点一下填满，可继续改</div>
            <div className="judge-quick-row">
              {quickOptions.map((opt) => {
                const active = text.trim() === opt.text;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`judge-quick-btn${active ? ' is-active' : ''}`}
                    title={opt.text}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyQuickOption(opt)}
                  >
                    <span className="judge-quick-label">{opt.label}</span>
                    <span className="judge-quick-text">{opt.text}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="judge-tools">
          <div className="judge-tools-label">术语提示 · 点一下插入输入框</div>
          <div className="judge-term-row">
            {JUDGMENT_TERMS.map((term) => (
              <button
                key={term}
                type="button"
                className="judge-term-chip"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addTerm(term)}
              >
                {term}
              </button>
            ))}
          </div>
        </div>

        <div className="judge-foot">
          {!ok && (
            <span className="judge-warn judge-warn-optional">
              未填写判断？点下方「跳过，直接看反馈」也能查看完整反馈
            </span>
          )}
        </div>
        <button className="btn btn-primary btn-block" disabled={!ok} onClick={() => onSubmit(text)}>
          提交判断，解锁反馈
        </button>
        <button className="btn btn-ghost btn-block judge-skip-btn" onClick={onSkip}>
          跳过，直接看反馈
        </button>
        <button className="link-btn" onClick={onClose}>
          返回牌桌
        </button>
      </div>
    </div>
  );
}
