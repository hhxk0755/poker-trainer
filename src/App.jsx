import { useEffect, useState } from 'react';
import { createHand, heroAct, stepAuto, legalActions, STREET_NAMES } from './game/engine.js';
import { buildFeedback } from './game/feedback.js';
import { buildHandRecord } from './storage/record.js';
import { saveHand } from './storage/db.js';
import { SetupPanel } from './components/SetupPanel.jsx';
import { Table } from './components/Table.jsx';
import { ActionLog } from './components/ActionLog.jsx';
import { ActionBar } from './components/ActionBar.jsx';
import { JudgmentModal } from './components/JudgmentModal.jsx';
import { FeedbackModal } from './components/FeedbackModal.jsx';
import { StatsPanel } from './components/StatsPanel.jsx';
import {
  sfxDeal,
  sfxFlip,
  sfxChips,
  sfxFold,
  sfxYourTurn,
  sfxWin,
  sfxTick,
  setMuted,
} from './audio/sfx.js';

const OPP_PACE_MIN = 800;
const OPP_PACE_MAX = 1250;
const paceMs = () => OPP_PACE_MIN + Math.floor(Math.random() * (OPP_PACE_MAX - OPP_PACE_MIN + 1));
const MUTE_KEY = 'poker-trainer-muted';

export default function App() {
  const [config, setConfig] = useState({
    heroSeat: 'random',
    stackDepth: 100,
    opponentStyle: 'mix',
    tableSize: 6,
  });
  const [screen, setScreen] = useState('setup');
  const [game, setGame] = useState(null);
  const [modal, setModal] = useState('none');
  const [judgment, setJudgment] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [bubble, setBubble] = useState(null);
  const [muted, setMutedState] = useState(() => {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setMuted(muted);
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [muted]);

  const toggleMute = () => setMutedState((m) => !m);

  const startHand = (cfg = config) => {
    setGame(
      createHand({
        heroSeat: cfg.heroSeat,
        stackDepth: cfg.stackDepth,
        opponentStyle: cfg.opponentStyle,
        tableSize: cfg.tableSize || 6,
      }),
    );
    sfxDeal();
    setModal('none');
    setJudgment('');
    setFeedback(null);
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
    if (phase === 'hand-over') {
      setModal('judge');
      if (game && game.heroSeat != null) sfxWin();
    }
  }, [phase, handId]);

  const onAction = (action) => {
    setGame((g) => (g ? heroAct(g, action) : g));
  };

  const onSubmitJudgment = (text) => {
    const clean = text.trim();
    if (!clean || !game) return;
    setJudgment(clean);
    const fb = buildFeedback(game, clean);
    setFeedback(fb);
    setModal('feedback');
    saveHand(buildHandRecord(game, clean, fb)).catch((err) => {
      console.warn('手牌存档失败', err);
    });
  };

  if (!game) {
    if (screen === 'stats') {
      return (
        <div className="app setup-screen stats-screen">
          <StatsPanel onBack={() => setScreen('setup')} />
        </div>
      );
    }
    return (
      <div className="app setup-screen">
        <SetupPanel
          config={config}
          onChange={setConfig}
          onStart={() => startHand(config)}
          onOpenStats={() => setScreen('stats')}
        />
      </div>
    );
  }

  const heroTurn = game.phase === 'betting' && game.actor === game.heroSeat;
  const legal = heroTurn ? legalActions(game) : null;
  const hero = game.players[game.heroSeat];

  return (
    <div className="app table-screen">
      <header className="topbar">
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
        <button
          className="topbar-btn"
          onClick={() => {
            setGame(null);
            setModal('none');
            setScreen('setup');
          }}
        >
          设置
        </button>
      </header>

      <main className="table-main">
        <Table game={game} bubble={bubble} />
      </main>

      <ActionLog log={game.log} />

      <ActionBar
        game={game}
        legal={legal}
        heroTurn={heroTurn}
        onAction={onAction}
        onNext={() => startHand(config)}
        onReopen={() => setModal(feedback ? 'feedback' : 'judge')}
      />

      {modal === 'judge' && (
        <JudgmentModal
          key={game.handId}
          game={game}
          initialText={judgment}
          onSubmit={onSubmitJudgment}
          onAbandon={() => startHand(config)}
        />
      )}
      {modal === 'feedback' && feedback && (
        <FeedbackModal
          feedback={feedback}
          judgment={judgment}
          onNext={() => startHand(config)}
          onClose={() => setModal('none')}
        />
      )}
    </div>
  );
}
