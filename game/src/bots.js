// bots.js — the built-in reference bots. Every bot is a plain JavaScript object
// with the bot interface the developer page documents:
//
//   { id, name, version, description, bid(state) }
//   state = { orderIndex, orderSize, ceiling, ownCapacity, ownScore,
//             ordersLeft, leg, seed, seat, botId, botVersion }
//   bid(state) returns one hidden integer bid, or null to pass.
//
// A bot sees only the visible state: the order size, the price ceiling and its
// own remaining capacity (plus its own score and how many orders are left).
// Every bot is deterministic: the same seed and the same visible state always
// give the same bid. Zufall-fix draws its "random" bid from a seed built from
// the duel seed, so it is random-looking but fully replayable.
import { mulberry32 } from './random.js';

function canAfford(state) {
  return state.orderSize <= state.ownCapacity;
}
function costOf(state) {
  return 3 * state.orderSize;
}

// Sprint — bids low to win volume: always the cheapest valid bid, cost + 1,
// whenever it can afford the order. Version 2 skips orders whose margin is
// only 1 point when many orders are still to come.
const Sprint = {
  id: 'sprint',
  name: 'Sprint',
  version: 1,
  tagline: 'Bids low to win volume',
  description: 'Always bids the cheapest valid price (cost + 1) when it can afford the order. Wins a lot of orders, but each one pays almost nothing.',
  bid(state) {
    if (!canAfford(state)) return null;
    const cost = costOf(state);
    if (state.ceiling <= cost) return null;
    if (state.version === 2 && state.ceiling - cost < 2 && state.ordersLeft > 10) return null;
    return cost + 1;
  },
};

// Marge — bids for margin: always asks the full ceiling, taking only the
// orders nobody undercuts. Wins few orders, but each one pays the maximum.
const Marge = {
  id: 'marge',
  name: 'Marge',
  version: 1,
  tagline: 'Bids for margin',
  description: 'Always bids the full price ceiling. Wins only when the opponent bids higher or passes, but every win pays the maximum margin.',
  bid(state) {
    if (!canAfford(state)) return null;
    const cost = costOf(state);
    if (state.ceiling <= cost) return null;
    return state.ceiling;
  },
};

// Taktik — adapts to remaining capacity and orders left. When capacity is
// plentiful it bids low to bank orders; when capacity is scarce it only takes
// high-margin orders and passes on the rest. Version 2 also weighs the order
// size: it never spends scarce capacity on a big order with a thin margin.
const Taktik = {
  id: 'taktik',
  name: 'Taktik',
  version: 1,
  tagline: 'Adapts to capacity and orders left',
  description: 'Reads its remaining capacity against the orders still to come. Plenty of capacity: bids low to win volume. Scarce capacity: bids high and passes on thin margins.',
  bid(state) {
    if (!canAfford(state)) return null;
    const cost = costOf(state);
    if (state.ceiling <= cost) return null;
    const margin = state.ceiling - cost;
    const demand = Math.max(1, state.ordersLeft * 3); // average order is 3 units
    const ratio = state.ownCapacity / demand;
    if (state.version === 2 && ratio < 0.7 && state.orderSize >= 4 && margin < 6) return null;
    if (ratio >= 1.2) return cost + 1;
    if (ratio >= 0.7) return cost + Math.max(1, Math.ceil(margin * 0.35));
    if (margin < 3) return null;
    return state.ceiling - 1;
  },
};

// Zufall-fix — seeded pseudo-random: draws a bid between cost + 1 and the
// ceiling from a PRNG seeded by the duel seed, the bot and the order, so the
// same duel always replays the same "random" bids.
const ZufallFix = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: 1,
  tagline: 'Seeded pseudo-random',
  description: 'Draws a bid between cost + 1 and the ceiling from a seeded random generator. Looks random, but the same seed always replays the same bids — the baseline every other bot must beat.',
  bid(state) {
    if (!canAfford(state)) return null;
    const cost = costOf(state);
    if (state.ceiling <= cost) return null;
    const rng = mulberry32(
      (state.seed ^ (state.leg * 2654435761) ^ (state.orderIndex * 40503) ^ 0x9e3779b9) >>> 0,
    );
    return cost + 1 + Math.floor(rng() * (state.ceiling - cost));
  },
};

// Balanced — bids the middle of the valid range: half the margin above cost.
// Steady, never extreme, and a useful third reference point.
const Balanced = {
  id: 'balanced',
  name: 'Balanced',
  version: 1,
  tagline: 'Bids the middle of the range',
  description: 'Bids halfway between cost and the ceiling. Neither the cheapest nor the dearest — a steady middle that wins some orders at a fair margin.',
  bid(state) {
    if (!canAfford(state)) return null;
    const cost = costOf(state);
    if (state.ceiling <= cost) return null;
    return cost + Math.max(1, Math.round((state.ceiling - cost) / 2));
  },
};

export const BOTS = [Sprint, Marge, Taktik, ZufallFix, Balanced];

// Return a bot object for an id, optionally at a different version.
// Version 2 exists for Sprint and Taktik (the version-comparison screen runs
// v1 against v2 of the same bot); other bots only ship v1.
export function getBot(id, version = 1) {
  const base = BOTS.find((b) => b.id === id);
  if (!base) throw new Error(`unknown bot: ${id}`);
  if (version === 1) return base;
  if ((id === 'sprint' || id === 'taktik') && version === 2) {
    return { ...base, version: 2, name: `${base.name} v2` };
  }
  return base;
}

export function botVersions(id) {
  return id === 'sprint' || id === 'taktik' ? [1, 2] : [1];
}

export function listBots() {
  return BOTS.map((b) => ({ id: b.id, name: b.name, version: b.version, tagline: b.tagline }));
}
