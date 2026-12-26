// league.js — the leaderboard (round-robin of all built-in bots) and the
// version comparison (bot version X vs version Y on the same opponents and
// seeds, with the orders where the result changed).
import { playDuel } from './engine.js';
import { getBot } from './bots.js';

export const LEAGUE_SEEDS = [1, 7, 42];
export const COMPARE_SEEDS = [1, 7, 42];

// Round-robin: every pair of bots, both seat orders, on LEAGUE_SEEDS.
// League points: 3 per win, 1 per draw. Rows sort by points, then average score.
export function runRoundRobin(bots, seeds = LEAGUE_SEEDS) {
  const table = new Map();
  for (const bot of bots) {
    table.set(bot.id, { id: bot.id, name: bot.name, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0, duels: 0 });
  }
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const log = playDuel(first, second, seed);
          const a = table.get(first.id);
          const b = table.get(second.id);
          const scoreFirst = log.totals[first.id];
          const scoreSecond = log.totals[second.id];
          a.scoreFor += scoreFirst; a.scoreAgainst += scoreSecond; a.duels++;
          b.scoreFor += scoreSecond; b.scoreAgainst += scoreFirst; b.duels++;
          if (scoreFirst > scoreSecond) { a.wins++; a.points += 3; b.losses++; }
          else if (scoreSecond > scoreFirst) { b.wins++; b.points += 3; a.losses++; }
          else { a.draws++; b.draws++; a.points++; b.points++; }
          duels.push({ seed, botA: first.id, botB: second.id, scoreA: scoreFirst, scoreB: scoreSecond, winner: log.winner });
        }
      }
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r,
    avgScore: r.duels === 0 ? 0 : r.scoreFor / r.duels,
  }));
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return { seeds, rows, duels };
}

// Version comparison: run version X and version Y of one bot against the same
// three opponents on the same seeds, and list the orders where the result
// changed between the two versions.
export function compareVersions(botId, versionX, versionY, opponentIds, seeds = COMPARE_SEEDS) {
  const botX = getBot(botId, versionX);
  const botY = getBot(botId, versionY);
  const perVersion = {};
  const changedOrders = [];
  for (const [label, bot] of [['X', botX], ['Y', botY]]) {
    let wins = 0, draws = 0, losses = 0, scoreFor = 0, duels = 0;
    for (const oppId of opponentIds) {
      const opp = getBot(oppId, 1);
      for (const seed of seeds) {
        for (const [first, second] of [[bot, opp], [opp, bot]]) {
          const log = playDuel(first, second, seed);
          const mine = log.totals[bot.id];
          const theirs = log.totals[opp.id];
          scoreFor += mine; duels++;
          if (mine > theirs) wins++;
          else if (mine === theirs) draws++;
          else losses++;
        }
      }
    }
    perVersion[label] = { version: bot.version, wins, draws, losses, duels, scoreFor, avgScore: duels === 0 ? 0 : scoreFor / duels };
  }
  // Orders where the result changed: same opponent, seed and seat order, the
  // winner of that order differs between the two versions' duels.
  for (const oppId of opponentIds) {
    const opp = getBot(oppId, 1);
    for (const seed of seeds) {
      for (const seat of ['home', 'away']) {
        const [firstX, secondX] = seat === 'home' ? [botX, opp] : [opp, botX];
        const [firstY, secondY] = seat === 'home' ? [botY, opp] : [opp, botY];
        const logX = playDuel(firstX, secondX, seed);
        const logY = playDuel(firstY, secondY, seed);
        for (let leg = 0; leg < 2; leg++) {
          for (let o = 0; o < 30; o++) {
            const ex = logX.legs[leg].played[o];
            const ey = logY.legs[leg].played[o];
            const winnerX = ex.winner === null ? null : (leg === 0 ? (ex.winner === 'A' ? firstX.id : secondX.id) : (ex.winner === 'A' ? secondX.id : firstX.id));
            const winnerY = ey.winner === null ? null : (leg === 0 ? (ey.winner === 'A' ? firstY.id : secondY.id) : (ey.winner === 'A' ? secondY.id : firstY.id));
            // Normalise: the "version bot" won the order, the opponent won it, or nobody.
            const norm = (w) => (w === null ? 'nobody' : w === botId ? 'version' : 'opponent');
            if (norm(winnerX) !== norm(winnerY)) {
              changedOrders.push({
                opponent: oppId, seed, seat, leg: leg + 1, order: ex.index,
                size: ex.size, ceiling: ex.ceiling,
                bidX: leg === 0 ? (firstX.id === botId ? ex.bidA : ex.bidB) : (firstX.id === botId ? ex.bidB : ex.bidA),
                bidY: leg === 0 ? (firstY.id === botId ? ey.bidA : ey.bidB) : (firstY.id === botId ? ey.bidB : ey.bidA),
                resultX: norm(winnerX), resultY: norm(winnerY),
              });
            }
          }
        }
      }
    }
  }
  const diff = {
    wins: perVersion.Y.wins - perVersion.X.wins,
    avgScore: perVersion.Y.avgScore - perVersion.X.avgScore,
    scoreFor: perVersion.Y.scoreFor - perVersion.X.scoreFor,
  };
  return { botId, versionX, versionY, opponents: opponentIds, seeds, perVersion, diff, changedOrders };
}
