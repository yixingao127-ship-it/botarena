// serde.js — JSON export and import of a full duel log. A developer exports a
// duel from the arena or the replay screen, and imports it back (or a duel a
// friend sent) to step through it in the replay screen. Import re-checks the
// log hash, so a tampered log is flagged instead of silently replayed.
import { hashDuelLog } from './engine.js';

// Serialise a duel log to the JSON the developer page exports.
export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

// Parse exported JSON back into a duel log. Returns { log, hashOk } — hashOk
// is false when the file was edited after export (the hash no longer matches).
export function importDuelLog(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('not valid JSON');
  }
  if (!log || typeof log !== 'object') throw new Error('not a duel log');
  if (!Number.isInteger(log.seed)) throw new Error('duel log has no seed');
  if (!log.botA || !log.botB) throw new Error('duel log names no bots');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('duel log has no two legs');
  if (!log.orders || log.orders.length !== 30) throw new Error('duel log has no 30 orders');
  for (const leg of log.legs) {
    if (!Array.isArray(leg.played) || leg.played.length !== 30) throw new Error('duel log leg has no 30 played orders');
  }
  const hashOk = log.hash === hashDuelLog(log);
  return { log, hashOk };
}
