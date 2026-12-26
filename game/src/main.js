// main.js — BotArena entrypoint: boot the five screens. The app reads an
// optional ?shot=arena|replay|leaderboard|compare (with ?seed=) to render a
// fixed state of one screen — how the screenshots are taken, as real renders
// of this code.
import { initApp } from './ui.js';

initApp(document);
