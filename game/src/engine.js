// engine.js — the sealed-bid duel engine. One duel is 30 delivery orders, played
// twice with the seats swapped. Every rule below follows the bounty brief exactly:
//   - each order needs 1 to 5 capacity units and pays at most 8 to 28 points
//     (the price ceiling);
//   - each bot starts with 24 capacity units, in each leg;
//   - a bid is valid only if it is above the bot's cost (3 points per capacity
//     unit), not above the price ceiling, and the bot has enough capacity left;
//   - the lowest valid bid wins; on equal bids a fixed seat priority decides
//     (seat A wins ties — shown in the app);
//   - the winner spends the capacity and earns its own bid minus its cost;
//   - an order with no valid bid goes to nobody;
//   - the higher total score over both legs wins the duel; equal totals draw.
import { hashString, mulberry32 } from './random.js';

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const MIN_ORDER_SIZE = 1;
export const MAX_ORDER_SIZE = 5;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;
// Fixed seat priority on equal bids: seat A wins the tie. Shown in the UI.
export const TIE_SEAT = 'A';

// One delivery order: { index, size, ceiling, cost }.
export function createOrderSequence(seed) {
  const rng = mulberry32(seed >>> 0);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = MIN_ORDER_SIZE + Math.floor(rng() * (MAX_ORDER_SIZE - MIN_ORDER_SIZE + 1));
    const ceiling = MIN_CEILING + Math.floor(rng() * (MAX_CEILING - MIN_CEILING + 1));
    orders.push({ index: i + 1, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

// Check one bid against the order and the bot's remaining capacity.
// Returns { valid, reason } — reason is a short code the UI turns into words.
export function validateBid(bid, order, ownCapacity) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not-integer' };
  if (order.size > ownCapacity) return { valid: false, reason: 'no-capacity' };
  if (bid <= order.cost) return { valid: false, reason: 'at-or-below-cost' };
  if (bid > order.ceiling) return { valid: false, reason: 'above-ceiling' };
  return { valid: true, reason: 'valid' };
}

// Ask one bot for its bid. A bot that throws, or answers anything but an integer
// or null, is treated as passing on that order — the duel never crashes.
export function askBot(bot, state) {
  try {
    const answer = bot.bid(state);
    if (answer === null || answer === undefined) return null;
    if (Number.isInteger(answer)) return answer;
    return null;
  } catch {
    return null;
  }
}

// Play one leg: seatA and seatB are bot objects. Returns the leg record.
export function playLeg(orders, seatA, seatB, seed, leg) {
  const cap = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const played = [];
  const ordersLeft0 = orders.length;
  for (const order of orders) {
    const stateA = {
      orderIndex: order.index, orderSize: order.size, ceiling: order.ceiling,
      ownCapacity: cap.A, ownScore: score.A, ordersLeft: ordersLeft0 - order.index + 1,
      leg, seed, seat: 'A', botId: seatA.id, botVersion: seatA.version, version: seatA.version,
    };
    const stateB = {
      orderIndex: order.index, orderSize: order.size, ceiling: order.ceiling,
      ownCapacity: cap.B, ownScore: score.B, ordersLeft: ordersLeft0 - order.index + 1,
      leg, seed, seat: 'B', botId: seatB.id, botVersion: seatB.version, version: seatB.version,
    };
    const bidA = askBot(seatA, stateA);
    const bidB = askBot(seatB, stateB);
    const checkA = validateBid(bidA, order, cap.A);
    const checkB = validateBid(bidB, order, cap.B);
    let winner = null;
    let reason = '';
    if (checkA.valid && checkB.valid) {
      if (bidA < bidB) { winner = 'A'; reason = 'lowest-valid-bid'; }
      else if (bidB < bidA) { winner = 'B'; reason = 'lowest-valid-bid'; }
      else { winner = TIE_SEAT; reason = 'tie-seat-priority'; }
    } else if (checkA.valid) { winner = 'A'; reason = 'only-valid-bid'; }
    else if (checkB.valid) { winner = 'B'; reason = 'only-valid-bid'; }
    else { winner = null; reason = 'no-valid-bid'; }
    if (winner !== null) {
      const bid = winner === 'A' ? bidA : bidB;
      cap[winner] -= order.size;
      score[winner] += bid - order.cost;
    }
    played.push({
      index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bidA, bidB, validA: checkA.valid, validB: checkB.valid,
      reasonA: checkA.reason, reasonB: checkB.reason,
      winner, reason, capA: cap.A, capB: cap.B, scoreA: score.A, scoreB: score.B,
    });
  }
  return { leg, seatA: seatA.id, seatB: seatB.id, scoreA: score.A, scoreB: score.B, played };
}

// Play a full duel: the same 30 orders twice, seats swapped, each bot starting
// again with 24 capacity in each leg. Returns the full duel log.
export function playDuel(botA, botB, seed) {
  const orders = createOrderSequence(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1);
  const leg2 = playLeg(orders, botB, botA, seed, 2);
  // Leg 2 seats are swapped: leg2.scoreA belongs to botB, leg2.scoreB to botA.
  const totalA = leg1.scoreA + leg2.scoreB;
  const totalB = leg1.scoreB + leg2.scoreA;
  const winner = totalA > totalB ? botA.id : totalB > totalA ? botB.id : null;
  const log = {
    seed: seed >>> 0,
    botA: { id: botA.id, name: botA.name, version: botA.version },
    botB: { id: botB.id, name: botB.name, version: botB.version },
    orders,
    legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner,
    tieSeat: TIE_SEAT,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short hash of a duel log, from its canonical JSON (everything but the hash
// itself). The same seed and the same two bots always hash the same.
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  return hashString(JSON.stringify(rest));
}

// One plain sentence explaining why an order went the way it did, for replay.
export function describeOrderOutcome(entry, nameA, nameB) {
  const bidText = (bid) => (bid === null ? 'passed' : `bid ${bid}`);
  if (entry.reason === 'no-valid-bid') {
    return `No valid bid — ${nameA} ${bidText(entry.bidA)} (${entry.reasonA}), ${nameB} ${bidText(entry.bidB)} (${entry.reasonB}). Order goes to nobody.`;
  }
  const winnerName = entry.winner === 'A' ? nameA : nameB;
  const winBid = entry.winner === 'A' ? entry.bidA : entry.bidB;
  const loserName = entry.winner === 'A' ? nameB : nameA;
  const loseBid = entry.winner === 'A' ? entry.bidB : entry.bidA;
  const loseValid = entry.winner === 'A' ? entry.validB : entry.validA;
  if (entry.reason === 'tie-seat-priority') {
    return `${winnerName} wins the tie at ${winBid} — seat ${TIE_SEAT} has priority on equal bids.`;
  }
  if (entry.reason === 'only-valid-bid') {
    const loseReason = entry.winner === 'A' ? entry.reasonB : entry.reasonA;
    return `${winnerName} wins with ${winBid} — ${loserName}'s bid was not valid (${loseReason}).`;
  }
  if (!loseValid) {
    return `${winnerName} wins with the lowest valid bid ${winBid} — ${loserName} ${bidText(loseBid)} was not valid.`;
  }
  return `${winnerName} wins with the lowest valid bid ${winBid} (cost ${entry.cost}) — ${loserName} bid ${loseBid}.`;
}
