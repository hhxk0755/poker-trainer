export function buildHandRecord(game, judgment, feedback) {
  const hero = game.players[game.heroSeat];
  const timestamp = new Date().toISOString();
  return {
    id: game.handId,
    timestamp,
    month: timestamp.slice(0, 7),
    position: hero.position,
    tableSize: game.config.tableSize || 6,
    stackDepth: game.config.stackDepth,
    heroSeat: game.config.heroSeat,
    opponentStyle: game.config.opponentStyle,
    opponents: game.players.filter((p) => !p.isHero).map((p) => p.type),
    opponentType: feedback?.mainOpponent?.type || null,
    heroCards: hero.hole.slice(),
    board: game.board.slice(),
    actions: game.log.map((e) => e.text),
    heroHistory: game.heroHistory || [],
    userJudgment: judgment,
    direction: feedback?.direction || null,
    directionLine: feedback?.directionLine || '',
    reason: feedback?.reason || '',
    freq: feedback?.freq ?? null,
    freqLabel: feedback?.freqLabel || '',
    tag: feedback?.tag || null,
    tagInfo: feedback?.tagInfo || null,
    evSign: feedback?.ev?.sign || null,
    evEstimate: feedback?.ev?.estimate ?? null,
    evResult: feedback?.ev?.result ?? null,
    potFinal: game.potFinal,
    handOverReason: game.handOverReason,
    corrected: false,
  };
}
