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

const OPP_PACE_MS = 650;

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

  const startHand = (cfg = config) => {
    setGame(
      createHand({
        heroSeat: cfg.heroSeat,
        stackDepth: cfg.stackDepth,
        opponentStyle: cfg.opponentStyle,
        tableSize: cfg.tableSize || 6,
      }),
    );
    setModal('none');
    setJudgment('');
    setFeedback(null);
  };

  const phase = game?.phase;
  const handId = game?.handId;

  useEffect(() => {
    if (!game || game.phase !== 'betting') return undefined;
    const actor = game.players[game.actor];
    if (!actor || actor.isHero) return undefined;
    const timer = setTimeout(() => {
      setGame((g) => (g && g.phase === 'betting' && g.actor != null && !g.players[g.actor].isHero ? stepAuto(g) : g));
    }, OPP_PACE_MS);
    return () => clearTimeout(timer);
  }, [game]);

  useEffect(() => {
    if (phase === 'hand-over') setModal('judge');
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
        <Table game={game} />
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
