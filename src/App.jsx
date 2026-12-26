import { useEffect, useRef, useState } from 'react';
import { createHand, heroAct, stepAuto, legalActions, STREET_NAMES } from './game/engine.js';
import { buildFeedback } from './game/feedback.js';
import { buildBigMistakeBadge, buildHandGrade } from './game/grade.js';
import {
  PRACTICE_TARGET_STREAK,
  createPracticeState,
  getPracticePlan,
  updatePracticeProgress,
  nextFocusTag,
} from './game/practice.js';
import { buildHandRecord } from './storage/record.js';
import { getAllHands, saveHand, closeRound } from './storage/db.js';
import { loadBbAmount, saveBbAmount } from './game/money.js';
import { loadConfig, saveConfig } from './game/config.js';
import { ROUND_SIZE, getRoundState, getRoundHands, buildRoundReport } from './storage/rounds.js';
import { SetupPanel } from './components/SetupPanel.jsx';
import { Table } from './components/Table.jsx';
import { ActionLog } from './components/ActionLog.jsx';
import { ActionBar } from './components/ActionBar.jsx';
import { JudgmentModal } from './components/JudgmentModal.jsx';
import { FeedbackModal } from './components/FeedbackModal.jsx';
import { StatsPanel } from './components/StatsPanel.jsx';
import { RoundReportModal } from './components/RoundReportModal.jsx';
import { CoachRouteModal } from './components/CoachRouteModal.jsx';
import { PracticeBar } from './components/PracticeBar.jsx';
import {
  sfxDeal,
  sfxFlip,
  sfxChips,
  sfxFold,
  sfxYourTurn,
  sfxWin,
  sfxTick,
  setMuted,
  startBgm,
  stopBgm,
  unlockAudio,
} from './audio/sfx.js';

const OPP_PACE_MIN = 800;
const OPP_PACE_MAX = 1250;
const paceMs = () => OPP_PACE_MIN + Math.floor(Math.random() * (OPP_PACE_MAX - OPP_PACE_MIN + 1));
const MUTE_KEY = 'poker-trainer-muted';
const BGM_KEY = 'poker-trainer-bgm';
const BGM_DEFAULT = 'groove';
const BGM_MENU = ['quiet', 'groove', 'tense', 'laoqian', 'off'];
const BGM_LABELS = { quiet: '安静', groove: '有节奏', tense: '紧张', laoqian: '老钱风', off: '关' };

function loadBgmStyle() {
  try {
    const saved = localStorage.getItem(BGM_KEY);
    if (BGM_MENU.includes(saved)) return saved;
  } catch {
    /* ignore */
  }
  return BGM_DEFAULT;
}

async function loadReportForRound(roundIndex) {
  const hands = await getAllHands();
  const current = getRoundHands(hands, roundIndex);
  const prev = roundIndex > 1 ? getRoundHands(hands, roundIndex - 1) : [];
  return buildRoundReport(roundIndex, current, prev.length ? prev : null);
}

export default function App() {
  const [config, setConfig] = useState(loadConfig);
  const [screen, setScreen] = useState('setup');
  const [game, setGame] = useState(null);
  const [modal, setModal] = useState('none');
  const [judgment, setJudgment] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [handRecord, setHandRecord] = useState(null);
  const [bubble, setBubble] = useState(null);
  const [muted, setMutedState] = useState(() => {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [bgm, setBgm] = useState(loadBgmStyle);
  const [bbAmount, setBbAmount] = useState(loadBbAmount);
  const [musicOpen, setMusicOpen] = useState(false);
  const [round, setRound] = useState({ roundIndex: 1, count: 0, closed: false, ready: false });
  const [roundReport, setRoundReport] = useState(null);
  const [reportShownIndex, setReportShownIndex] = useState(null);
  const [assessing, setAssessing] = useState(false);
  const [practice, setPractice] = useState(null);
  const pendingSaveRef = useRef(Promise.resolve());
  const autoSavedHandRef = useRef(null);
  const handRoundIndexRef = useRef(null);
  const musicBoxRef = useRef(null);

  useEffect(() => {
    let alive = true;
    getAllHands()
      .then((hands) => {
        if (!alive) return;
        const rs = getRoundState(hands);
        setRound({ roundIndex: rs.currentRound, count: rs.currentCount, closed: false, ready: true });
      })
      .catch(() => {
        if (alive) setRound((r) => ({ ...r, ready: true }));
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setMuted(muted);
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [muted]);

  useEffect(() => {
    try {
      localStorage.setItem(BGM_KEY, bgm);
    } catch {
      /* ignore */
    }
  }, [bgm]);

  useEffect(() => {
    saveConfig(config);
  }, [config]);

  /* 首次用户手势后解锁 AudioContext，并在自动播放被拒后于后续手势重试 */
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const onTable = !!game;
  /* BGM 只在牌桌界面播放；切换风格 / 离开牌桌 / 卸载时清理定时器和节点 */
  useEffect(() => {
    if (!onTable || bgm === 'off') {
      stopBgm();
      return undefined;
    }
    startBgm(bgm);
    return () => stopBgm();
  }, [onTable, bgm]);

  useEffect(() => {
    if (!musicOpen) return undefined;
    const onPointerDown = (e) => {
      if (musicBoxRef.current && !musicBoxRef.current.contains(e.target)) {
        setMusicOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMusicOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [musicOpen]);

  const toggleMute = () => setMutedState((m) => !m);
  const onChangeBbAmount = (value) => setBbAmount(saveBbAmount(value));

  const resolveTarget = (target, tableSize = 6) => {
    const isSpec = target && typeof target === 'object' && !Array.isArray(target);
    const focus = isSpec ? target.focus ?? null : target ?? null;
    const options = isSpec ? { ...target } : null;
    const plan = focus || options ? getPracticePlan(focus, tableSize || 6, options || {}) : null;
    return { isSpec, focus, options, plan };
  };

  const startHand = (cfg = config, target = null) => {
    setRound((r) =>
      r.closed ? { ...r, roundIndex: r.roundIndex + 1, count: 0, closed: false } : r,
    );
    const { focus, options, plan } = resolveTarget(target, cfg.tableSize || 6);
    const effective = plan ? { ...cfg, ...plan.configPatch } : cfg;
    const practiceArg = options ? { ...options, focus } : null;
    setGame(
      createHand({
        heroSeat: effective.heroSeat,
        stackDepth: effective.stackDepth,
        opponentStyle: effective.opponentStyle,
        tableSize: effective.tableSize || 6,
        focus,
        ...(practiceArg ? { practice: practiceArg } : {}),
      }),
    );
    sfxDeal();
    setModal('none');
    setRoundReport(null);
    setJudgment('');
    setFeedback(null);
    setHandRecord(null);
    handRoundIndexRef.current = null;
  };

  const startPractice = (target) => {
    if (!target) return;
    const { isSpec, focus, options, plan } = resolveTarget(target, config.tableSize || 6);
    if (!focus && !options) return;
    const state = createPracticeState(
      isSpec ? { ...options, focus } : focus,
      PRACTICE_TARGET_STREAK,
      options,
    );
    setPractice(state);
    setRoundReport(null);
    setScreen('setup');
    startHand({ ...config, ...(plan ? plan.configPatch : {}) }, target);
  };

  const currentPracticeTarget = () => {
    if (!practice) return null;
    if (!practice.dimensions) return practice.focus ?? null;
    return {
      focus: practice.focus ?? null,
      positions: practice.dimensions.positions,
      handTypes: practice.dimensions.handTypes,
      opponentType: practice.dimensions.opponentType,
      stackDepth: practice.dimensions.stackDepth,
      label: practice.dimensions.label || practice.label || undefined,
      hint: practice.dimensions.hint || undefined,
    };
  };

  const phase = game?.phase;
  const handId = game?.handId;
  const street = game?.street;
  const logLen = game?.log?.length || 0;
  const lastLogEntry = game?.log?.[logLen - 1] || null;

  /* 音效：依据日志最后一条 + 街道变化 */
  useEffect(() => {
    if (!lastLogEntry) return;
    /* 桌面动作浮标：显示最近一条动作，1.6s 后消失 */
    if (lastLogEntry.kind === 'action') {
      setBubble({ text: lastLogEntry.text, seat: lastLogEntry.seat, id: Date.now() });
    }
    if (lastLogEntry.kind === 'street') {
      const st = lastLogEntry.street;
      if (st === 'flop' || st === 'turn' || st === 'river') sfxFlip(st);
      return;
    }
    if (lastLogEntry.kind === 'action') {
      const t = lastLogEntry.text || '';
      if (t.includes('弃牌')) sfxFold();
      else if (t.includes('下注') || t.includes('加注')) sfxChips();
      else sfxTick();
      /* 轮到对手时轻提示 */
      if (game && game.phase === 'betting') {
        const actor = game.players[game.actor];
        if (actor && !actor.isHero) sfxTick();
      }
    }
  }, [logLen]);

  /* 浮标自动消失 */
  useEffect(() => {
    if (!bubble) return undefined;
    const t = setTimeout(() => setBubble(null), 1600);
    return () => clearTimeout(t);
  }, [bubble]);

  /* 轮到你行动：提示音 */
  useEffect(() => {
    if (!game || game.phase !== 'betting') return;
    const actor = game.players[game.actor];
    if (actor && actor.isHero) sfxYourTurn();
  }, [game?.actor, game?.street, game?.handId]);

  useEffect(() => {
    if (!game || game.phase !== 'betting') return undefined;
    const actor = game.players[game.actor];
    if (!actor || actor.isHero) return undefined;
    const timer = setTimeout(() => {
      setGame((g) => (g && g.phase === 'betting' && g.actor != null && !g.players[g.actor].isHero ? stepAuto(g) : g));
    }, paceMs());
    return () => clearTimeout(timer);
  }, [game]);

  useEffect(() => {
    if (phase !== 'hand-over' || !game) return;
    if (game.heroSeat != null) sfxWin();
    if (autoSavedHandRef.current === handId) return;
    autoSavedHandRef.current = handId;

    const fb = buildFeedback(game, '');
    const handRoundIndex = round.roundIndex;
    handRoundIndexRef.current = handRoundIndex;
    const record = buildHandRecord(game, '', fb, handRoundIndex);
    setFeedback(fb);
    setHandRecord(record);
    setPractice((p) => (p ? updatePracticeProgress(p, fb.tag) : p));
    setRound((r) => {
      if (r.roundIndex !== handRoundIndex) return r;
      const nextCount = Math.min(ROUND_SIZE, r.count + 1);
      return { ...r, count: nextCount, closed: nextCount >= ROUND_SIZE };
    });
    pendingSaveRef.current = pendingSaveRef.current
      .catch(() => {})
      .then(() => saveHand(record))
      .then(async () => {
        const hands = await getAllHands();
        const rs = getRoundState(hands);
        const saved = rs.rounds.find((x) => x.index === handRoundIndex);
        if (!saved) return;
        setRound((r) =>
          r.roundIndex === handRoundIndex
            ? { ...r, count: saved.count, closed: saved.closed, ready: true }
            : r,
        );
      })
      .catch((err) => {
        console.warn('手牌存档失败', err);
      });
  }, [phase, handId]);

  const onAction = (action) => {
    setGame((g) => (g ? heroAct(g, action) : g));
  };

  const openRoundReport = async (roundIndex) => {
    try {
      await pendingSaveRef.current.catch(() => {});
      const report = await loadReportForRound(roundIndex);
      setRoundReport(report);
      setReportShownIndex(roundIndex);
      setModal('none');
    } catch (err) {
      console.warn('生成轮次评估失败', err);
    }
  };

  const onOpenReview = () => {
    if (!game || phase !== 'hand-over') return;
    if (!feedback) setFeedback(buildFeedback(game, judgment || ''));
    setModal('judge');
  };

  const onSubmitJudgment = (text) => {
    if (!game) return;
    const clean = (text || '').trim();
    if (!clean) {
      setModal('feedback');
      return;
    }
    setJudgment(clean);
    const fb = buildFeedback(game, clean);
    setFeedback(fb);
    setModal('feedback');

    const handRoundIndex = handRoundIndexRef.current ?? round.roundIndex;
    const fresh = buildHandRecord(game, clean, fb, handRoundIndex);
    const prev = handRecord;
    const record =
      prev && prev.id === fresh.id
        ? { ...fresh, timestamp: prev.timestamp, month: prev.month }
        : fresh;
    setHandRecord(record);
    pendingSaveRef.current = pendingSaveRef.current
      .catch(() => {})
      .then(() => saveHand(record))
      .catch((err) => {
        console.warn('手牌存档失败', err);
      });
  };

  const onSkipJudgment = () => {
    if (!game) return;
    if (!feedback) setFeedback(buildFeedback(game, judgment || ''));
    setModal('feedback');
  };

  const handleNextHand = () => {
    if (round.closed && reportShownIndex !== round.roundIndex) {
      openRoundReport(round.roundIndex);
      return;
    }
    startHand(config, currentPracticeTarget());
  };

  const onFeedbackClose = () => {
    setModal('none');
  };

  const onEarlyAssess = async () => {
    if (assessing || !round.ready || round.closed || round.count <= 0) return;
    const closingIndex = round.roundIndex;
    setAssessing(true);
    try {
      await pendingSaveRef.current.catch(() => {});
      await closeRound(closingIndex);
      const report = await loadReportForRound(closingIndex);
      setRoundReport(report);
      setReportShownIndex(closingIndex);
      setRound((r) =>
        r.roundIndex === closingIndex
          ? { ...r, roundIndex: closingIndex + 1, count: 0, closed: false }
          : r,
      );
      setGame(null);
      setScreen('setup');
      setModal('none');
      setPractice(null);
      setJudgment('');
      setFeedback(null);
      setHandRecord(null);
    } catch (err) {
      console.warn('提前评估失败', err);
    } finally {
      setAssessing(false);
    }
  };

  const onReportStartNext = () => {
    setRoundReport(null);
    startHand(config, currentPracticeTarget());
  };

  const onReportStartPractice = (focusTag) => {
    if (!focusTag) return;
    startPractice(focusTag);
  };

  const openRecords = () => {
    setRoundReport(null);
    setGame(null);
    setModal('none');
    setPractice(null);
    setScreen('stats');
  };

  const roundReportModal = roundReport ? (
    <RoundReportModal
      report={roundReport}
      bbAmount={bbAmount}
      onStartNext={onReportStartNext}
      onOpenStats={openRecords}
      onStartPractice={onReportStartPractice}
      onClose={() => setRoundReport(null)}
    />
  ) : null;

  if (!game) {
    if (screen === 'stats') {
      return (
        <>
          <div className="app setup-screen stats-screen">
            <StatsPanel
              bbAmount={bbAmount}
              onBack={() => setScreen('setup')}
              onStartPractice={startPractice}
            />
          </div>
          {roundReportModal}
        </>
      );
    }
    return (
      <>
        <div className="app setup-screen">
          <SetupPanel
            config={config}
            onChange={setConfig}
            onStart={() => {
              setPractice(null);
              startHand(config);
            }}
            onOpenStats={() => setScreen('stats')}
            bbAmount={bbAmount}
            onChangeBbAmount={onChangeBbAmount}
          />
        </div>
        {roundReportModal}
      </>
    );
  }

  const heroTurn = game.phase === 'betting' && game.actor === game.heroSeat;
  const legal = heroTurn ? legalActions(game) : null;
  const hero = game.players[game.heroSeat];
  const handGrade =
    phase === 'hand-over' && feedback
      ? feedback.grade || buildHandGrade(feedback)
      : null;
  const bigMistake =
    phase === 'hand-over' && feedback
      ? feedback.bigMistake ||
        buildBigMistakeBadge({
          ...feedback.grade,
          ...feedback,
          estimate: feedback.ev?.estimate,
        })
      : null;

  return (
    <div className="app table-screen">
      <header className="topbar">
        <div className="topbar-main">
          <div className="topbar-title">扑克训练器</div>
          <div className="topbar-chips">
            <span className="chip">{game.config.tableSize || 6}-max</span>
            <span className="chip">{hero.position}</span>
            <span className="chip">{game.config.stackDepth}bb</span>
            <span className="chip">{game.phase === 'hand-over' ? '已结束' : STREET_NAMES[game.street]}</span>
          </div>
          <button
            className="topbar-btn"
            onClick={toggleMute}
            title={muted ? '声音已关' : '声音已开'}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <div className="music-box" ref={musicBoxRef}>
            <button
              type="button"
              className={`topbar-btn music-btn${musicOpen ? ' open' : ''}${bgm === 'off' ? ' is-off' : ''}`}
              onClick={() => setMusicOpen((open) => !open)}
              title={`背景音乐：${BGM_LABELS[bgm]}`}
              aria-label={`背景音乐：${BGM_LABELS[bgm]}`}
              aria-haspopup="menu"
              aria-expanded={musicOpen}
            >
              🎵
            </button>
            {musicOpen && (
              <div className="music-menu" role="menu" aria-label="背景音乐">
                <div className="music-menu-title">背景音乐</div>
                {BGM_MENU.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={bgm === id}
                    className={`music-option${bgm === id ? ' active' : ''}`}
                    onClick={() => {
                      setBgm(id);
                      setMusicOpen(false);
                    }}
                  >
                    {BGM_LABELS[id]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            className="topbar-btn"
            onClick={() => {
              setMusicOpen(false);
              setGame(null);
              setModal('none');
              setPractice(null);
              setScreen('setup');
            }}
          >
            设置
          </button>
        </div>
        <div className="round-strip">
          <span className="round-label">第 {round.roundIndex} 轮</span>
          <span className="round-count">
            本轮 {Math.min(round.count, ROUND_SIZE)}/{ROUND_SIZE} 手
          </span>
          <div className="round-track">
            <div
              className="round-track-fill"
              style={{ width: `${Math.min(100, Math.round((round.count / ROUND_SIZE) * 100))}%` }}
            />
          </div>
          <button
            type="button"
            className="round-record-btn"
            onClick={openRecords}
            title="我的手牌记录（错题本 / 统计 / 轮次）"
            aria-label="我的手牌记录"
          >
            记录
          </button>
          <button
            type="button"
            className="round-assess-btn"
            onClick={onEarlyAssess}
            disabled={!round.ready || round.closed || round.count <= 0 || assessing}
            title={
              !round.ready
                ? '正在读取轮次进度'
                : round.closed
                  ? '本轮已完成'
                  : round.count <= 0
                    ? '本轮暂无已存档手牌'
                    : '立即评估本轮并结束'
            }
          >
            {assessing ? '评估中…' : '提前评估'}
          </button>
        </div>
        {practice && (
          <PracticeBar
            practice={practice}
            plan={getPracticePlan(
              practice.focus,
              game.config.tableSize || 6,
              practice.dimensions || undefined,
            )}
            onExit={() => setPractice(null)}
            onNextFocus={() => startPractice(nextFocusTag(practice.focus))}
          />
        )}
      </header>

      <main className="table-main">
        <Table
          game={game}
          bubble={bubble}
          grade={handGrade}
          bigMistake={bigMistake}
          bbAmount={bbAmount}
          onOpenReview={onOpenReview}
        />
      </main>

      <ActionLog log={game.log} />

      <ActionBar
        game={game}
        legal={legal}
        heroTurn={heroTurn}
        onAction={onAction}
        onNext={handleNextHand}
        onReopen={onOpenReview}
        onCoach={() => setModal('coach')}
        practice={practice}
      />

      {modal === 'judge' && (
        <JudgmentModal
          key={game.handId}
          game={game}
          initialText={judgment}
          onSubmit={onSubmitJudgment}
          onSkip={onSkipJudgment}
          onClose={() => setModal('none')}
        />
      )}
      {modal === 'feedback' && feedback && (
        <FeedbackModal
          feedback={feedback}
          judgment={judgment}
          record={handRecord}
          bbAmount={bbAmount}
          onNext={handleNextHand}
          onClose={onFeedbackClose}
          onCoach={() => setModal('coach')}
          onStartPractice={startPractice}
        />
      )}
      {modal === 'coach' && game && (
        <CoachRouteModal
          game={game}
          feedback={feedback}
          onStartPractice={startPractice}
          onClose={() => setModal('none')}
        />
      )}
      {roundReportModal}
    </div>
  );
}
