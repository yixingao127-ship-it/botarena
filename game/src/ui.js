// ui.js — BotArena's five screens, all driven by the real duel engine:
// Arena (live duel with play/pause/step), Replay (step a finished duel from
// its seed), Leaderboard (round-robin), Version comparison, Developer
// (bot interface, JSON export/import of a duel log).
import { playDuel, describeOrderOutcome, START_CAPACITY } from './engine.js';
import { BOTS, getBot, botVersions } from './bots.js';
import { runRoundRobin, compareVersions } from './league.js';
import { exportDuelLog, importDuelLog } from './serde.js';

const TOTAL_EVENTS = 60; // 30 orders x 2 legs

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function botOptions(selectedId) {
  return BOTS.map((b) => `<option value="${esc(b.id)}" ${b.id === selectedId ? 'selected' : ''}>${esc(b.name)} — ${esc(b.tagline)}</option>`).join('');
}
function seatName(log, seat, leg) {
  // The bot sitting in `seat` ('A' or 'B') during `leg` (0 or 1).
  if (leg === 0) return seat === 'A' ? log.botA.name : log.botB.name;
  return seat === 'A' ? log.botB.name : log.botA.name;
}
function botIdInSeat(log, seat, leg) {
  if (leg === 0) return seat === 'A' ? log.botA.id : log.botB.id;
  return seat === 'A' ? log.botB.id : log.botA.id;
}

// Running totals after `index` events have been revealed (index 0..60).
function runningState(log, index) {
  const leg1Shown = Math.min(index, 30);
  const leg2Shown = Math.max(0, Math.min(index - 30, 30));
  const totalA = (leg1Shown > 0 ? log.legs[0].played[leg1Shown - 1].scoreA : 0)
    + (leg2Shown > 0 ? log.legs[1].played[leg2Shown - 1].scoreB : 0);
  const totalB = (leg1Shown > 0 ? log.legs[0].played[leg1Shown - 1].scoreB : 0)
    + (leg2Shown > 0 ? log.legs[1].played[leg2Shown - 1].scoreA : 0);
  const leg = index < 30 ? 0 : 1;
  const capA = leg === 0
    ? (leg1Shown > 0 ? log.legs[0].played[leg1Shown - 1].capA : START_CAPACITY)
    : (leg2Shown > 0 ? log.legs[1].played[leg2Shown - 1].capB : START_CAPACITY);
  const capB = leg === 0
    ? (leg1Shown > 0 ? log.legs[0].played[leg1Shown - 1].capB : START_CAPACITY)
    : (leg2Shown > 0 ? log.legs[1].played[leg2Shown - 1].capA : START_CAPACITY);
  return { totalA, totalB, capA, capB, leg };
}

// The 60-row order table. Rows after `index` are future orders: bids stay
// hidden (sealed) until the order is played.
function orderTableHTML(log, index) {
  const rows = [];
  for (let leg = 0; leg < 2; leg++) {
    for (let j = 0; j < 30; j++) {
      const g = leg * 30 + j;
      const e = log.legs[leg].played[j];
      const revealed = g <= index;
      const cls = g === index && index < TOTAL_EVENTS ? 'current' : (revealed ? '' : 'future');
      const bidA = revealed ? (e.bidA === null ? 'pass' : e.bidA) : '·';
      const bidB = revealed ? (e.bidB === null ? 'pass' : e.bidB) : '·';
      const winner = !revealed ? '—' : e.winner === null ? 'nobody' : esc(seatName(log, e.winner, leg));
      const winnerCls = !revealed ? '' : e.winner === null ? 'nowin' : 'win';
      rows.push(`<tr class="${cls}"><td>Leg ${leg + 1}</td><td>${e.index}</td><td>${e.size}</td><td>${e.ceiling}</td><td>${e.cost}</td>`
        + `<td><span class="bid-a">${bidA}</span></td><td><span class="bid-b">${bidB}</span></td>`
        + `<td class="${winnerCls}">${winner}</td><td>${revealed ? e.capA : '—'}</td><td>${revealed ? e.capB : '—'}</td>`
        + `<td>${revealed ? e.scoreA : '—'}</td><td>${revealed ? e.scoreB : '—'}</td></tr>`);
    }
  }
  return `<div class="table-wrap"><table>
    <thead><tr><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th><th>Cost</th><th>Bid A</th><th>Bid B</th><th>Winner</th><th>Cap A</th><th>Cap B</th><th>Score A</th><th>Score B</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>`;
}

function scoreboardHTML(log, index) {
  const r = runningState(log, index);
  const finished = index >= TOTAL_EVENTS;
  const result = finished
    ? (log.winner === null ? 'Draw' : `${esc(log.winner === log.botA.id ? log.botA.name : log.botB.name)} wins the duel`)
    : `Leg ${r.leg + 1} of 2`;
  const bar = (cap) => `<div class="capbar"><div style="width:${(cap / START_CAPACITY) * 100}%"></div></div>`;
  return `<div class="scoreboard">
    <div class="bot-card a"><div class="name">${esc(log.botA.name)}</div><div class="tag">Seat A · ${esc(getBot(log.botA.id).tagline)}</div>
      <div class="big-score">${r.totalA}</div><div class="cap">Capacity left in this leg: ${r.capA} / ${START_CAPACITY}</div>${bar(r.capA)}</div>
    <div class="vs"><div class="vs-mark">VS</div><div class="leg">${result}</div>
      <div class="result">${finished ? `${r.totalA} – ${r.totalB}` : `Order ${Math.min(index + 1, TOTAL_EVENTS)} / ${TOTAL_EVENTS}`}</div></div>
    <div class="bot-card b"><div class="name">${esc(log.botB.name)}</div><div class="tag">Seat B · ${esc(getBot(log.botB.id).tagline)}</div>
      <div class="big-score">${r.totalB}</div><div class="cap">Capacity left in this leg: ${r.capB} / ${START_CAPACITY}</div>${bar(r.capB)}</div>
  </div>`;
}

function currentOrderHTML(log, index) {
  if (index >= TOTAL_EVENTS) {
    const r = runningState(log, index);
    return `<div class="reason"><strong>Duel finished.</strong> ${esc(log.winner === null ? 'Equal totals — a draw.' : `${log.winner === log.botA.id ? log.botA.name : log.botB.name} wins ${Math.max(r.totalA, r.totalB)} – ${Math.min(r.totalA, r.totalB)}.`)} Open the Replay tab to step through it again from seed ${log.seed}.</div>`;
  }
  const leg = index < 30 ? 0 : 1;
  const entry = log.legs[leg].played[index % 30];
  const nameA = seatName(log, 'A', leg);
  const nameB = seatName(log, 'B', leg);
  return `<div class="order-now">
    <div class="stat"><div class="k">Order (leg ${leg + 1}, #${entry.index})</div><div class="v">${entry.size} units <small>· ceiling ${entry.ceiling} · cost ${entry.cost}</small></div></div>
    <div class="stat"><div class="k">${esc(nameA)} bids</div><div class="v">${entry.bidA === null ? 'pass' : entry.bidA}</div></div>
    <div class="stat"><div class="k">${esc(nameB)} bids</div><div class="v">${entry.bidB === null ? 'pass' : entry.bidB}</div></div>
    <div class="stat"><div class="k">Winner</div><div class="v">${entry.winner === null ? 'nobody' : esc(seatName(log, entry.winner, leg))}</div></div>
  </div>
  <div class="reason"><strong>Why:</strong> ${esc(describeOrderOutcome(entry, nameA, nameB))}</div>`;
}

export function initApp(document) {
  const $ = (sel) => document.querySelector(sel);
  const panels = {};
  document.querySelectorAll('.tab').forEach((tab) => {
    panels[tab.dataset.tab] = document.getElementById(`tab-${tab.dataset.tab}`);
    tab.addEventListener('click', () => showTab(tab.dataset.tab));
  });
  function showTab(name) {
    document.querySelectorAll('.tab').forEach((t) => {
      const on = t.dataset.tab === name;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
    if (name === 'leaderboard' && !app.league) renderLeaderboard();
    if (name === 'compare' && !app.compare) renderCompare();
    if (name === 'developer') renderDeveloper();
  }

  const app = {
    league: null,
    compare: null,
    importedLog: null,
    arena: { log: null, index: 0, timer: null, speed: 1200 },
    replay: { log: null, index: 0 },
  };

  // ---------- Arena ----------
  function renderArena() {
    const a = app.arena;
    const panel = panels.arena;
    const botA = a.log ? a.log.botA.id : 'sprint';
    const botB = a.log ? a.log.botB.id : 'marge';
    const seed = a.log ? a.log.seed : 42;
    panel.innerHTML = `<h2>Arena — live duel</h2>
      <p class="lede">Two bots bid on 30 delivery orders, twice, seats swapped. Watch every bid, the winner, the capacity left and the running score.</p>
      <div class="controls">
        <label class="field">Bot A (seat A)<select id="arena-bot-a">${botOptions(botA)}</select></label>
        <label class="field">Bot B (seat B)<select id="arena-bot-b">${botOptions(botB)}</select></label>
        <label class="field">Seed<input id="arena-seed" type="number" value="${seed}" min="0" max="999999"></label>
        <button id="arena-start">▶ Start duel</button>
        <button id="arena-play" class="ghost">▶ Play</button>
        <button id="arena-pause" class="ghost">⏸ Pause</button>
        <button id="arena-back" class="ghost">◀ Step back</button>
        <button id="arena-fwd" class="ghost">Step ▶</button>
        <label class="field">Speed<select id="arena-speed"><option value="600">fast · 0.6s</option><option value="1200" selected>normal · 1.2s</option><option value="2500">slow · 2.5s</option></select></label>
      </div>
      <div id="arena-body"></div>`;
    const start = () => {
      stopPlay();
      const idA = $('#arena-bot-a').value;
      const idB = $('#arena-bot-b').value;
      const s = Math.max(0, Math.floor(Number($('#arena-seed').value) || 0));
      a.log = playDuel(getBot(idA), getBot(idB), s);
      a.index = 0;
      drawArena();
    };
    const drawArena = () => {
      const body = $('#arena-body');
      if (!a.log) { body.innerHTML = '<p class="note">Pick two bots and a seed, then start the duel.</p>'; return; }
      body.innerHTML = scoreboardHTML(a.log, a.index)
        + `<div class="progress"><div style="width:${(a.index / TOTAL_EVENTS) * 100}%"></div></div>`
        + `<div class="progress-label">Order ${Math.min(a.index + 1, TOTAL_EVENTS)} of ${TOTAL_EVENTS} · Seed ${a.log.seed} · Log hash <span class="mono">#${a.log.hash}</span> · Seat A wins ties</div>`
        + currentOrderHTML(a.log, a.index)
        + orderTableHTML(a.log, a.index);
      $('#arena-play').disabled = a.index >= TOTAL_EVENTS;
      $('#arena-fwd').disabled = a.index >= TOTAL_EVENTS;
      $('#arena-back').disabled = a.index <= 0;
    };
    const stopPlay = () => { if (a.timer) { clearInterval(a.timer); a.timer = null; } };
    const step = (d) => { stopPlay(); a.index = Math.max(0, Math.min(TOTAL_EVENTS, a.index + d)); drawArena(); };
    $('#arena-start').addEventListener('click', start);
    $('#arena-play').addEventListener('click', () => {
      stopPlay();
      if (a.index >= TOTAL_EVENTS) return;
      a.timer = setInterval(() => {
        a.index++;
        if (a.index >= TOTAL_EVENTS) stopPlay();
        drawArena();
      }, a.speed);
    });
    $('#arena-pause').addEventListener('click', stopPlay);
    $('#arena-back').addEventListener('click', () => step(-1));
    $('#arena-fwd').addEventListener('click', () => step(1));
    $('#arena-speed').addEventListener('change', (e) => { a.speed = Number(e.target.value); });
    if (!a.log) { a.log = playDuel(getBot('sprint'), getBot('marge'), 42); a.index = 0; }
    drawArena();
  }

  // ---------- Replay ----------
  function renderReplay() {
    const r = app.replay;
    const panel = panels.replay;
    panel.innerHTML = `<h2>Replay — step through a finished duel</h2>
      <p class="lede">A finished duel reopens from its seed alone: the same seed and the same two bots always produce exactly the same log. Step order by order and see why each one was won or lost.</p>
      <div class="controls">
        <label class="field">Bot A<select id="replay-bot-a">${botOptions(r.log ? r.log.botA.id : 'sprint')}</select></label>
        <label class="field">Bot B<select id="replay-bot-b">${botOptions(r.log ? r.log.botB.id : 'marge')}</select></label>
        <label class="field">Seed<input id="replay-seed" type="number" value="${r.log ? r.log.seed : 42}" min="0" max="999999"></label>
        <button id="replay-load">↻ Load duel from seed</button>
        <button id="replay-back" class="ghost">◀ Step back</button>
        <button id="replay-fwd" class="ghost">Step ▶</button>
        <button id="replay-first" class="ghost">⏮ First order</button>
        <button id="replay-last" class="ghost">Last order ⏭</button>
      </div>
      <div id="replay-body"></div>`;
    const drawReplay = () => {
      const body = $('#replay-body');
      if (!r.log) { body.innerHTML = '<p class="note">Load a duel from its seed, or import a duel log on the Developer tab.</p>'; return; }
      const hashNote = r.hashOk === false ? '<span class="ok" style="color:#f87171">⚠ hash mismatch — this log was edited after export</span>' : '<span class="ok">✓ hash verified — log is unchanged</span>';
      body.innerHTML = `<div class="seed-banner"><span class="seed"><small>SEED&nbsp;</small>${r.log.seed}</span><span class="hash"><small>LOG&nbsp;</small>#${r.log.hash}</span>${hashNote}</div>`
        + scoreboardHTML(r.log, r.index)
        + `<div class="progress"><div style="width:${(r.index / TOTAL_EVENTS) * 100}%"></div></div>`
        + `<div class="progress-label">Order ${Math.min(r.index + 1, TOTAL_EVENTS)} of ${TOTAL_EVENTS} · ${esc(r.log.botA.name)} vs ${esc(r.log.botB.name)} · Seat A wins ties</div>`
        + currentOrderHTML(r.log, r.index)
        + orderTableHTML(r.log, r.index);
      $('#replay-back').disabled = r.index <= 0;
      $('#replay-fwd').disabled = r.index >= TOTAL_EVENTS;
    };
    const step = (d) => { r.index = Math.max(0, Math.min(TOTAL_EVENTS, r.index + d)); drawReplay(); };
    $('#replay-load').addEventListener('click', () => {
      r.log = playDuel(getBot($('#replay-bot-a').value), getBot($('#replay-bot-b').value), Math.max(0, Math.floor(Number($('#replay-seed').value) || 0)));
      r.hashOk = true;
      r.index = 0;
      drawReplay();
    });
    $('#replay-back').addEventListener('click', () => step(-1));
    $('#replay-fwd').addEventListener('click', () => step(1));
    $('#replay-first').addEventListener('click', () => { r.index = 0; drawReplay(); });
    $('#replay-last').addEventListener('click', () => { r.index = TOTAL_EVENTS; drawReplay(); });
    if (!r.log) {
      r.log = app.importedLog || playDuel(getBot('sprint'), getBot('marge'), 42);
      r.hashOk = true;
      r.index = 0;
    }
    drawReplay();
  }

  // ---------- Leaderboard ----------
  function renderLeaderboard() {
    const panel = panels.leaderboard;
    const league = runRoundRobin(BOTS);
    app.league = league;
    const rows = league.rows.map((r, i) => `<tr><td>${i + 1}</td><td><strong>${esc(r.name)}</strong></td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><strong>${r.points}</strong></td><td>${r.avgScore.toFixed(1)}</td><td>${r.scoreFor}</td><td>${r.scoreAgainst}</td></tr>`).join('');
    panel.innerHTML = `<h2>Leaderboard — round-robin</h2>
      <p class="lede">Every pair of built-in bots, both seat orders, on seeds 1, 7 and 42 — ${league.duels.length} duels. League points: 3 per win, 1 per draw. Average score is the mean total across a bot's duels.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>#</th><th>Bot</th><th>Wins</th><th>Draws</th><th>Losses</th><th>Points</th><th>Avg score</th><th>Score for</th><th>Score against</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      <p class="note">Sprint wins volume at cost + 1; Marge takes only full-ceiling orders; Taktik adapts to capacity; Zufall-fix is the seeded-random baseline; Balanced bids the middle. The table is computed live by the duel engine — change a bot and it changes.</p>`;
  }

  // ---------- Version comparison ----------
  function renderCompare() {
    const panel = panels.compare;
    const versioned = BOTS.filter((b) => botVersions(b.id).length > 1);
    panel.innerHTML = `<h2>Version comparison — v1 vs v2 on identical tasks</h2>
      <p class="lede">Run two versions of the same bot against the same three opponents on the same seeds, and see the difference — plus every order where the result changed.</p>
      <div class="controls">
        <label class="field">Bot<select id="cmp-bot">${versioned.map((b) => `<option value="${esc(b.id)}" ${b.id === 'taktik' ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
        <label class="field">Version X<select id="cmp-x"><option value="1">v1</option></select></label>
        <label class="field">Version Y<select id="cmp-y"><option value="2">v2</option></select></label>
        <button id="cmp-run">▶ Run comparison</button>
      </div>
      <div id="cmp-body"></div>`;
    const run = () => {
      const botId = $('#cmp-bot').value;
      const opponents = BOTS.map((b) => b.id).filter((id) => id !== botId).slice(0, 3);
      const cmp = compareVersions(botId, 1, 2, opponents);
      app.compare = cmp;
      const x = cmp.perVersion.X;
      const y = cmp.perVersion.Y;
      const diffCls = cmp.diff.avgScore > 0 ? 'diff-up' : cmp.diff.avgScore < 0 ? 'diff-down' : 'diff-same';
      const diffText = cmp.diff.avgScore > 0 ? `v2 ahead by ${cmp.diff.avgScore.toFixed(1)} points per duel` : cmp.diff.avgScore < 0 ? `v1 ahead by ${(-cmp.diff.avgScore).toFixed(1)} points per duel` : 'no difference on average';
      const changed = cmp.changedOrders.slice(0, 40).map((c) => `<tr><td>${esc(getBot(c.opponent).name)}</td><td>${c.seed}</td><td>${c.seat}</td><td>Leg ${c.leg} · #${c.order}</td><td>${c.size}</td><td>${c.ceiling}</td><td>${c.bidX === null ? 'pass' : c.bidX}</td><td>${c.bidY === null ? 'pass' : c.bidY}</td><td>${c.resultX} → ${c.resultY}</td></tr>`).join('');
      $('#cmp-body').innerHTML = `<div class="grid2">
        <div class="card"><h3>${esc(getBot(botId).name)} v1</h3><p>${x.wins} wins · ${x.draws} draws · ${x.losses} losses over ${x.duels} duels<br>Average score <strong>${x.avgScore.toFixed(1)}</strong> · total ${x.scoreFor}</p></div>
        <div class="card"><h3>${esc(getBot(botId).name)} v2</h3><p>${y.wins} wins · ${y.draws} draws · ${y.losses} losses over ${y.duels} duels<br>Average score <strong>${y.avgScore.toFixed(1)}</strong> · total ${y.scoreFor}</p></div>
      </div>
      <p class="note" style="font-size:15px"><span class="${diffCls}">${diffText}</span> — ${cmp.changedOrders.length} orders changed result between the versions (showing first ${Math.min(40, cmp.changedOrders.length)}). Opponents: ${opponents.map((id) => esc(getBot(id).name)).join(', ')} · seeds 1, 7, 42 · both seat orders.</p>
      ${cmp.changedOrders.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Opponent</th><th>Seed</th><th>Seat</th><th>Order</th><th>Size</th><th>Ceiling</th><th>Bid v1</th><th>Bid v2</th><th>Result</th></tr></thead>
        <tbody>${changed}</tbody></table></div>` : '<p class="note">No order changed result — the two versions play identically on these tasks.</p>'}`;
    };
    $('#cmp-run').addEventListener('click', run);
    run();
  }

  // ---------- Developer ----------
  function renderDeveloper() {
    const panel = panels.developer;
    const current = app.arena.log;
    panel.innerHTML = `<h2>Developer — build your own bot</h2>
      <p class="lede">A bot is a JavaScript function that receives the visible state and returns one hidden integer bid, or null to pass. Drop a new bot into <code>game/src/bots.js</code> and it joins the arena, the leaderboard and the comparison.</p>
      <div class="grid2">
        <div class="card"><h3>The bot interface</h3>
<pre><code>// bid(state) — return an integer bid, or null to pass.
{
  id: 'my-bot',          // unique id
  name: 'My Bot',
  version: 1,
  tagline: 'What it does',
  description: 'Longer description.',
  bid(state) {           // state is all the bot may see:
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
    if (state.ceiling &lt;= cost) return null;
    return cost + 1;     // cheapest valid bid
  }
}</code></pre>
          <p>A bid is valid only above cost (3 per unit), at or below the ceiling, and with enough capacity left. An invalid bid counts as a pass. A bot that throws also passes that order — the duel never crashes.</p></div>
        <div class="card"><h3>Add a bot in three steps</h3>
          <p>1. Add the object above to <code>BOTS</code> in <code>game/src/bots.js</code>, with a new <code>id</code>.</p>
          <p>2. Reload the page — the bot appears in the arena pickers, the round-robin and the comparison automatically.</p>
          <p>3. Watch it duel, replay a loss move by move, and compare it against the built-ins on identical seeds.</p>
          <h3 style="margin-top:18px">Determinism check</h3>
          <p>Replay the current arena duel twice from its seed and compare the log hashes.</p>
          <button id="dev-verify">✓ Verify determinism</button>
          <p class="note" id="dev-verify-out"></p></div>
      </div>
      <div class="card" style="margin-top:16px"><h3>Duel log — JSON export &amp; import</h3>
        <p>Export the current arena duel as JSON, or paste a duel log here and open it in the Replay tab. Import re-checks the log hash, so an edited log is flagged.</p>
        <textarea id="dev-log" spellcheck="false" placeholder="A duel log appears here after export, or paste one to import."></textarea>
        <div class="controls" style="margin-top:10px">
          <button id="dev-export">⬇ Export current duel</button>
          <button id="dev-copy" class="ghost">⧉ Copy JSON</button>
          <button id="dev-import">⬆ Import &amp; open in Replay</button>
          <label class="field">…or choose a .json file<input id="dev-file" type="file" accept=".json,application/json"></label>
        </div>
        <p class="note" id="dev-import-out"></p></div>`;
    $('#dev-verify').addEventListener('click', () => {
      if (!current) return;
      const a = playDuel(getBot(current.botA.id, current.botA.version), getBot(current.botB.id, current.botB.version), current.seed);
      const b = playDuel(getBot(current.botA.id, current.botA.version), getBot(current.botB.id, current.botB.version), current.seed);
      $('#dev-verify-out').textContent = a.hash === b.hash
        ? `✓ Deterministic: two replays of seed ${current.seed} both hash to #${a.hash}.`
        : `✗ MISMATCH: ${a.hash} vs ${b.hash} — the engine is not deterministic!`;
    });
    $('#dev-export').addEventListener('click', () => {
      if (!current) { $('#dev-log').value = 'No duel yet — start one on the Arena tab first.'; return; }
      $('#dev-log').value = exportDuelLog(current);
      const blob = new Blob([$('#dev-log').value], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `botarena-duel-seed-${current.seed}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    $('#dev-copy').addEventListener('click', () => { $('#dev-log').select(); document.execCommand('copy'); });
    const doImport = (text) => {
      try {
        const { log, hashOk } = importDuelLog(text);
        app.importedLog = log;
        app.replay.log = log;
        app.replay.hashOk = hashOk;
        app.replay.index = 0;
        $('#dev-import-out').textContent = hashOk
          ? `✓ Imported duel: ${log.botA.name} vs ${log.botB.name}, seed ${log.seed}, hash #${log.hash}. Open the Replay tab.`
          : `⚠ Imported, but the hash does not match — this log was edited after export. It still opens in Replay, flagged.`;
        showTab('replay');
        renderReplay();
      } catch (err) {
        $('#dev-import-out').textContent = `✗ Could not import: ${err.message}`;
      }
    };
    $('#dev-import').addEventListener('click', () => doImport($('#dev-log').value));
    $('#dev-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => doImport(String(reader.result));
      reader.readAsText(file);
    });
  }

  // ---------- boot ----------
  renderArena();
  renderReplay();

  // Screenshot mode: ?shot=arena|replay|leaderboard|compare renders a fixed,
  // interesting state of that screen, so screenshots are real renders of the
  // app's own code. ?seed= overrides the seed.
  function applyShot(shot, seedParam) {
    const seed = seedParam !== null && !Number.isNaN(Number(seedParam)) ? Math.max(0, Math.floor(Number(seedParam))) : 42;
    if (shot === 'arena') {
      app.arena.log = playDuel(getBot('sprint'), getBot('marge'), seed);
      app.arena.index = 17;
      renderArena();
      showTab('arena');
    } else if (shot === 'replay') {
      app.replay.log = playDuel(getBot('sprint'), getBot('marge'), seed);
      app.replay.hashOk = true;
      app.replay.index = 17;
      renderReplay();
      showTab('replay');
    } else if (shot === 'leaderboard') {
      renderLeaderboard();
      showTab('leaderboard');
    } else if (shot === 'compare') {
      renderCompare();
      showTab('compare');
    }
  }
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (shot) applyShot(shot, params.get('seed'));
  return { showTab, applyShot, app };
}
