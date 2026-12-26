export const DEFAULT_STARTING_STACK = 200;
export const STARTING_STACK_OPTIONS = Object.freeze([100, 200, 300, 500]);
export const CHIP_STACK_OPTIONS = STARTING_STACK_OPTIONS;

export const SHORT_STACK_THRESHOLD = 50;
export const BIG_STACK_THRESHOLD = 150;

export const SESSION_END_HERO_BUST = 'hero-bust';
export const SESSION_END_LAST_PLAYER = 'last-player';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function normalizeStartingStack(value) {
  if (value === null || value === undefined || value === '') return DEFAULT_STARTING_STACK;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_STARTING_STACK;
  return r2(n);
}

export function formatSignedBb(value) {
  const v = r2(value);
  const abs = String(Math.abs(v));
  if (v > 0) return `+${abs}`;
  if (v < 0) return `-${abs}`;
  return '0';
}

/* ---------- 对手筹码心态 ---------- */

const MENTALITY_DEFS = Object.freeze({
  short: Object.freeze({
    id: 'short',
    key: 'short',
    label: '保守',
    title: '筹码少 · 保守',
    note: '少打、少诈唬、更挑牌',
    enter: 0.68,
    aggro: 0.78,
    bluff: 0.42,
    defend: 0.78,
    continue: 0.78,
    strengthShift: -6,
  }),
  normal: Object.freeze({
    id: 'normal',
    key: 'normal',
    label: '常规',
    title: '筹码适中 · 常规',
    note: '按常规概率曲线行动',
    enter: 1,
    aggro: 1,
    bluff: 1,
    defend: 1,
    continue: 1,
    strengthShift: 0,
  }),
  deep: Object.freeze({
    id: 'deep',
    key: 'deep',
    label: '放松',
    title: '筹码多 · 放松',
    note: '可以飘一点、更容易榨取',
    enter: 1.18,
    aggro: 1.1,
    bluff: 1.45,
    defend: 1.14,
    continue: 1.14,
    strengthShift: 3,
  }),
});

export const STACK_MENTALITIES = MENTALITY_DEFS;

export function getStackMentality(stack) {
  const s = Number(stack);
  if (Number.isFinite(s) && s < SHORT_STACK_THRESHOLD) return MENTALITY_DEFS.short;
  if (Number.isFinite(s) && s > BIG_STACK_THRESHOLD) return MENTALITY_DEFS.deep;
  return MENTALITY_DEFS.normal;
}

/* ---------- 现金局筹码 session ---------- */

export function createChipSession({ startingStack = DEFAULT_STARTING_STACK, tableSize = 6 } = {}) {
  const stack = normalizeStartingStack(startingStack);
  const n = Number(tableSize);
  const size = n === 2 ? 2 : n === 8 ? 8 : 6;
  return {
    startingStack: stack,
    totalBuyIn: stack,
    topUps: 0,
    handsPlayed: 0,
    heroStack: stack,
    opponentsLeft: size - 1,
    seats: null,
    ended: false,
    endReason: null,
  };
}

export const createSession = createChipSession;

export function buildCarrySeatsFromPlayers(players = []) {
  if (!Array.isArray(players)) return [];
  return players.map((p, idx) => {
    const stack = Math.max(0, r2(p?.stack));
    const isHero = !!p?.isHero;
    const carry = {
      isHero,
      seat: Number.isInteger(p?.seat) ? p.seat : idx,
      type: p?.type ?? null,
      stack,
      out: isHero ? false : !!p?.out || stack <= 1e-9,
    };
    if (p?.isAI) carry.isAI = true;
    return carry;
  });
}

export function buildCarrySeats(source) {
  const list = Array.isArray(source) ? source : source?.seats;
  if (!Array.isArray(list) || !list.length) return [];
  return buildCarrySeatsFromPlayers(list);
}

export function syncSessionFromPlayers(session, players = []) {
  if (!session || !Array.isArray(players) || !players.length) return session;
  const seats = buildCarrySeatsFromPlayers(players);
  const heroSeat = seats.find((s) => s.isHero) || null;
  const heroStack = heroSeat ? heroSeat.stack : Math.max(0, r2(getSessionHeroStack(session)));
  const opponentsLeft = seats.filter((s) => !s.isHero && !s.out && s.stack > 1e-9).length;
  let ended = !!session.ended;
  let endReason = session.endReason || null;
  if (!ended) {
    if (heroStack <= 1e-9) {
      ended = true;
      endReason = SESSION_END_HERO_BUST;
    } else if (opponentsLeft === 0) {
      ended = true;
      endReason = SESSION_END_LAST_PLAYER;
    }
  }
  return {
    ...session,
    seats,
    heroStack,
    opponentsLeft,
    handsPlayed: (Number(session.handsPlayed) || 0) + 1,
    ended,
    endReason,
  };
}

export function syncSessionFromHand(session, game) {
  if (!game || !Array.isArray(game.players)) return session;
  return syncSessionFromPlayers(session, game.players);
}

export function getSessionHeroSeat(session) {
  if (!session || !Array.isArray(session.seats)) return null;
  return session.seats.find((s) => s.isHero) || null;
}

export function getSessionHeroStack(session) {
  if (!session) return 0;
  const seat = getSessionHeroSeat(session);
  if (seat) return Math.max(0, r2(seat.stack));
  if (session.heroStack != null && Number.isFinite(Number(session.heroStack))) {
    return Math.max(0, r2(session.heroStack));
  }
  return normalizeStartingStack(session.startingStack);
}

export function getSessionNet(session, liveHeroStack) {
  if (!session) return 0;
  const stack =
    liveHeroStack != null && Number.isFinite(Number(liveHeroStack))
      ? Number(liveHeroStack)
      : getSessionHeroStack(session);
  const buyIn = Number.isFinite(Number(session.totalBuyIn))
    ? Number(session.totalBuyIn)
    : normalizeStartingStack(session.startingStack);
  return r2(stack - buyIn);
}

export function topUpStack(stack, startingStack) {
  const cur = Math.max(0, r2(stack));
  const target = normalizeStartingStack(startingStack);
  if (cur <= 1e-9 || cur >= target - 1e-9) {
    return { stack: cur, amount: 0, toppedUp: false };
  }
  const amount = r2(target - cur);
  return { stack: target, amount, toppedUp: true };
}

export function topUpSession(session, liveHeroStack) {
  if (!session || session.ended) {
    return { session, amount: 0, toppedUp: false };
  }
  const cur = liveHeroStack != null ? liveHeroStack : getSessionHeroStack(session);
  const res = topUpStack(cur, session.startingStack);
  if (!res.toppedUp) return { session, amount: 0, toppedUp: false };
  const seats = Array.isArray(session.seats)
    ? session.seats.map((s) => (s.isHero ? { ...s, stack: res.stack } : s))
    : session.seats;
  const nextSession = {
    ...session,
    heroStack: res.stack,
    totalBuyIn: r2(
      (Number.isFinite(Number(session.totalBuyIn))
        ? Number(session.totalBuyIn)
        : normalizeStartingStack(session.startingStack)) + res.amount,
    ),
    topUps: (Number(session.topUps) || 0) + 1,
    seats,
  };
  return { session: nextSession, amount: res.amount, toppedUp: true };
}

export function canTopUp(session, liveHeroStack) {
  if (!session || session.ended) return false;
  const cur = liveHeroStack != null ? liveHeroStack : getSessionHeroStack(session);
  return topUpStack(cur, session.startingStack).toppedUp;
}

export function topUpGameAndSession(game, session) {
  if (!game || !session || session.ended) {
    return { game, session, amount: 0, toppedUp: false };
  }
  const heroSeat =
    game.heroSeat != null && game.players?.[game.heroSeat]
      ? game.heroSeat
      : Array.isArray(game.players)
        ? game.players.findIndex((p) => p?.isHero)
        : -1;
  const hero = heroSeat >= 0 ? game.players?.[heroSeat] : null;
  if (!hero || hero.out) return { game, session, amount: 0, toppedUp: false };
  const res = topUpStack(hero.stack, session.startingStack);
  if (!res.toppedUp) return { game, session, amount: 0, toppedUp: false };
  const nextGame = JSON.parse(JSON.stringify(game));
  const nextHero = nextGame.players[heroSeat];
  nextHero.stack = res.stack;
  if (nextHero.allIn && nextHero.stack > 0) nextHero.allIn = false;
  if (Array.isArray(nextGame.log)) {
    nextGame.log.push({
      street: nextGame.street || 'preflop',
      kind: 'info',
      text: `补码 ${res.amount}bb，筹码回到本轮起始 ${res.stack}bb`,
    });
  }
  const nextSession = {
    ...session,
    heroStack: res.stack,
    totalBuyIn: r2(
      (Number.isFinite(Number(session.totalBuyIn))
        ? Number(session.totalBuyIn)
        : normalizeStartingStack(session.startingStack)) + res.amount,
    ),
    topUps: (Number(session.topUps) || 0) + 1,
    seats: Array.isArray(session.seats)
      ? session.seats.map((s) => (s.isHero ? { ...s, stack: res.stack } : s))
      : session.seats,
  };
  return { game: nextGame, session: nextSession, amount: res.amount, toppedUp: true };
}

export const applyTopUp = topUpGameAndSession;
