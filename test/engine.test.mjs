// engine.test.mjs — Node tests for the BotArena duel engine, bots, league and
// duel-log export/import. Run: node test/engine.test.mjs (exits non-zero on
// the first failure, prints PASS lines otherwise).
import { createOrderSequence, validateBid, playLeg, playDuel, hashDuelLog, ORDERS_PER_DUEL, START_CAPACITY } from '../game/src/engine.js';
import { getBot, BOTS } from '../game/src/bots.js';
import { runRoundRobin, compareVersions } from '../game/src/league.js';
import { exportDuelLog, importDuelLog } from '../game/src/serde.js';

let passed = 0;
function check(name, cond) {
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exitCode = 1;
    throw new Error(name);
  }
  passed++;
  console.log(`PASS: ${name}`);
}

// --- order generation ---
const orders = createOrderSequence(42);
check('30 orders per duel', orders.length === ORDERS_PER_DUEL);
check('order sizes are 1..5', orders.every((o) => o.size >= 1 && o.size <= 5));
check('ceilings are 8..28', orders.every((o) => o.ceiling >= 8 && o.ceiling <= 28));
check('cost is 3 per capacity unit', orders.every((o) => o.cost === 3 * o.size));
check('same seed draws the same orders', JSON.stringify(createOrderSequence(42)) === JSON.stringify(orders));
check('another seed draws other orders', JSON.stringify(createOrderSequence(7)) !== JSON.stringify(orders));

// --- bid validation ---
const order = { index: 1, size: 2, ceiling: 20, cost: 6 };
check('bid at cost is invalid', validateBid(6, order, 24).valid === false);
check('bid cost+1 is valid', validateBid(7, order, 24).valid === true);
check('bid at ceiling is valid', validateBid(20, order, 24).valid === true);
check('bid above ceiling is invalid', validateBid(21, order, 24).valid === false);
check('pass is not a valid bid', validateBid(null, order, 24).valid === false);
check('order bigger than capacity left is invalid', validateBid(7, order, 1).valid === false);

// --- one leg, hand-built: no valid bid goes to nobody ---
const impossible = [{ index: 1, size: 5, ceiling: 8, cost: 15 }];
const leg = playLeg(impossible, getBot('sprint'), getBot('marge'), 1, 1);
check('no valid bid: nobody wins the order', leg.played[0].winner === null && leg.played[0].reason === 'no-valid-bid');
check('no valid bid: no capacity spent, no score', leg.played[0].capA === 24 && leg.played[0].scoreA === 0);

// --- tie priority: two identical Marge bots always tie at the ceiling ---
const tieLeg = playLeg(
  [{ index: 1, size: 1, ceiling: 20, cost: 3 }],
  getBot('marge'), getBot('marge'), 1, 1,
);
check('equal bids: seat A wins the tie', tieLeg.played[0].winner === 'A' && tieLeg.played[0].reason === 'tie-seat-priority');

// --- a full duel ---
const duel = playDuel(getBot('sprint'), getBot('marge'), 42);
check('duel has two legs of 30 orders', duel.legs.length === 2 && duel.legs.every((l) => l.played.length === 30));
check('each leg starts at 24 capacity', duel.legs.every((l) => l.played[0].capA + (l.played[0].winner === 'A' ? l.played[0].size : 0) === 24 || l.played[0].capA === 24));
check('capacity never goes below zero', duel.legs.every((l) => l.played.every((p) => p.capA >= 0 && p.capB >= 0)));
check('scores only rise on a win', duel.legs.every((l) => {
  let prevA = 0, prevB = 0;
  for (const p of l.played) {
    if (p.scoreA < prevA || p.scoreB < prevB) return false;
    prevA = p.scoreA; prevB = p.scoreB;
  }
  return true;
}));
check('totals equal the legs added up', duel.totals.sprint === duel.legs[0].scoreA + duel.legs[1].scoreB && duel.totals.marge === duel.legs[0].scoreB + duel.legs[1].scoreA);
check('winner matches the totals', (duel.totals.sprint > duel.totals.marge) === (duel.winner === 'sprint'));
check('log hash matches a recomputation', duel.hash === hashDuelLog(duel));
check('same seed and bots replay the same log', JSON.stringify(playDuel(getBot('sprint'), getBot('marge'), 42)) === JSON.stringify(duel));
check('another seed replays a different log', playDuel(getBot('sprint'), getBot('marge'), 7).hash !== duel.hash);
check('Zufall-fix replays the same bids', JSON.stringify(playDuel(getBot('zufall-fix'), getBot('balanced'), 99)) === JSON.stringify(playDuel(getBot('zufall-fix'), getBot('balanced'), 99)));

// --- every bot can finish a duel without crashing ---
for (const bot of BOTS) {
  const d = playDuel(bot, getBot('taktik'), 5);
  check(`${bot.name} finishes a duel`, d.legs.length === 2 && typeof d.hash === 'string');
}

// --- round-robin ---
const league = runRoundRobin(BOTS, [1, 7, 42]);
check('leaderboard has one row per bot', league.rows.length === BOTS.length);
check('each bot plays 24 duels', league.rows.every((r) => r.duels === 24));
check('wins+draws+losses add up to duels', league.rows.every((r) => r.wins + r.draws + r.losses === r.duels));
check('points are 3 per win, 1 per draw', league.rows.every((r) => r.points === r.wins * 3 + r.draws));
check('leaderboard is sorted by points', league.rows.every((r, i, a) => i === 0 || a[i - 1].points >= r.points));

// --- version comparison ---
const cmp = compareVersions('taktik', 1, 2, ['sprint', 'marge', 'zufall-fix'], [1, 7, 42]);
check('each version plays 18 duels', cmp.perVersion.X.duels === 18 && cmp.perVersion.Y.duels === 18);
check('changed orders list is an array', Array.isArray(cmp.changedOrders));
check('comparison diff is computed', typeof cmp.diff.avgScore === 'number');

// --- version behaviour: v2 bots must actually play differently from v1 ---
const v2state = { orderIndex: 5, orderSize: 2, ceiling: 7, ownCapacity: 24, ownScore: 0, ordersLeft: 20, leg: 1, seed: 42, seat: 'A', botId: 'sprint', botVersion: 2, version: 2 };
check('Sprint v2 passes a 1-point margin order early on', getBot('sprint', 2).bid(v2state) === null);
check('Sprint v1 takes the same order', getBot('sprint', 1).bid({ ...v2state, version: 1, botVersion: 1 }) === 7);
const taktikV2 = compareVersions('taktik', 1, 2, ['sprint', 'marge', 'zufall-fix'], [1, 7, 42]);
check('Taktik v2 changes at least one order result', taktikV2.changedOrders.length > 0);
check('Taktik v2 differs from v1 on average', taktikV2.diff.avgScore !== 0);

// --- export / import ---
const exported = exportDuelLog(duel);
const imported = importDuelLog(exported);
check('export then import keeps the log', imported.log.hash === duel.hash && imported.hashOk === true);
const tampered = JSON.parse(exported);
tampered.totals.sprint += 100;
check('a tampered log fails the hash check', importDuelLog(JSON.stringify(tampered)).hashOk === false);
let threw = false;
try { importDuelLog('{not json'); } catch { threw = true; }
check('invalid JSON is refused', threw);

console.log(`\n${passed} checks passed.`);
