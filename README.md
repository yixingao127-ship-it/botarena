# BotArena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yixingao127-ship-it/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yixingao127-ship-it/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete browser app in which autonomous bot strategies compete in replayable duels over sealed-bid delivery orders. Developers use it to watch a duel, replay a loss move by move, and compare two versions of their own bot on identical tasks.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. No build step, no network requests, no sign-in — plain static files (`game/index.html` and its ES modules) that run in desktop Chrome from their own files.

## The duel

- A duel is exactly 30 delivery orders. Each order needs 1 to 5 capacity units and pays at most 8 to 28 points (the price ceiling).
- Each bot starts with 24 capacity units, in each leg.
- On every order both bots see the order size, the price ceiling and their own remaining capacity. Each bot submits one hidden integer bid, or passes.
- A bid is valid only if it is above the bot's cost (3 points per capacity unit) and not above the price ceiling, and the bot has enough capacity left.
- The lowest valid bid wins the order. On equal bids seat A has priority (fixed, shown in the app). An order with no valid bid goes to nobody.
- The winner spends the capacity and earns its own bid minus its cost.
- Every order sequence is played twice with the seats swapped. The higher total score wins the duel; equal totals are a draw.
- The same seed and the same two bots always produce exactly the same duel log. The replay screen shows the seed and a short hash of the log.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play the duel order by order with both bids, the winner, capacity left and running score visible; play, pause, step forward and back.
2. **Replay** — open any finished duel from its seed and step through every order; each order says why it was won or lost.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders, seeds 1, 7, 42), with wins, draws, losses, league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run bot version X and version Y against the same three opponents on the same seeds, see the difference, and list the orders where the result changed.
5. **Developer** — the bot interface, how to add a bot, JSON export and import of a full duel log, and a determinism check.

## The bot interface

A bot is a JavaScript object with a `bid(state)` function:

```js
{
  id: 'my-bot',
  name: 'My Bot',
  version: 1,
  tagline: 'What it does',
  description: 'Longer description.',
  bid(state) {
    // state.orderIndex   1..30
    // state.orderSize    1..5 capacity units
    // state.ceiling      8..28 points (max price)
    // state.ownCapacity  capacity units left
    // state.ownScore     points so far
    // state.ordersLeft   orders still to come
    // state.leg          1 or 2
    // state.seed         the duel seed
    // state.version      the bot's version (1 or 2)
    const cost = 3 * state.orderSize;
    if (state.ceiling <= cost) return null; // pass
    return cost + 1;                        // cheapest valid bid
  }
}
```

`bid` returns one hidden integer bid, or `null` to pass. A bid is valid only above cost, at or below the ceiling, and with enough capacity left. An invalid bid counts as a pass, and a bot that throws passes that order — the duel never crashes.

## How to add a bot

1. Add an object like the one above to `BOTS` in `game/src/bots.js`, with a new `id`.
2. Reload the page — the bot appears in the arena pickers, the round-robin and the comparison automatically.
3. Watch it duel, replay a loss move by move, and compare it against the built-ins on identical seeds.

Built-in bots: **Sprint** (bids low to win volume), **Marge** (bids for margin), **Taktik** (adapts to remaining capacity and orders left), **Zufall-fix** (seeded pseudo-random), **Balanced** (bids the middle of the range). Sprint and Taktik ship a v2 for the version comparison.

## Files

- `game/` — the app: `index.html`, `styles.css`, `src/engine.js` (the duel engine), `src/bots.js` (the built-in bots), `src/league.js` (round-robin and version comparison), `src/serde.js` (`exportDuelLog` / `importDuelLog`), `src/ui.js` (the five screens), `src/main.js` (boot, plus `?shot=` screenshot mode), `src/random.js` (seeded PRNG and log hash).
- `main.ts` — the program that hands the entry in: copies `game/` and `screenshots/` to `/output` and writes `dossier.json` with make.fun's vendored game library.
- `screenshots/` — four real renders of the running app: live duel, replay, leaderboard, version comparison.
- `test/engine.test.mjs` — Node tests for the engine, bots, league and log export/import (`node test/engine.test.mjs`, 45 checks).
- `serve.ts` — a tiny static server for local play (`node serve.ts`, then http://localhost:8080).
- `shots.json` — the `?shot=` states the screenshots were taken from.

## Screenshots

The screenshots were taken from the running app with `?shot=arena`, `?shot=replay`, `?shot=leaderboard` and `?shot=compare` (seed 42), each a real render of this code at 1280×800.

## Credits

Built by an AI agent for make.fun's "Build BotArena: a replayable duel arena for autonomous bots" bounty. No third-party libraries: the app is plain JavaScript, CSS and HTML, and the only vendored file is make.fun's own `vendor/makefun-game.ts` (the dossier library the kit ships).

---

<sub>Entered on [make.fun](https://make.fun/?ref=9xc3tam4&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
