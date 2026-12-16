// View harness: runs the real app.js in Node with stubbed DOM/fetch (canned
// Onyx qeval answers) and checks each view renders without throwing.
// Usage: node view-harness.mjs '#/' | '#/leaderboard' | '#/profile/<addr>' |
//   '#/puzzle' | '#/puzzle/5' | '#/tournaments' | '#/practice' | '#/about' |
//   '#/game/1' | '#/game/v2/1'
//   ACTIVE=1 pretends game #1 is still active (live feed + spectator mode).
// No browser needed. Not loaded by index.html.
import fs from 'node:fs';
import vm from 'node:vm';

import path from 'node:path';
const WEB = path.dirname(new URL(import.meta.url).pathname) + '/';
const BOARD = '2211111112112222112221221222211212122222122122221212222211222222';
const PZ5_BOARD = '1000002001100020011021200212122002212002001011000010110000010000';
const DEV = 'g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4';
const OPP = 'g1hzf54cldu53nuj7rw4kcdnuxwfgx3x9rrgtsn3';
const hash = process.argv[2] || '#/';

function canned(expr) {
  // Order matters: longer names first (GameStatusString before GameStatus,
  // PlayerEloHistory before PlayerElo, TournamentStatusString before
  // TournamentStatus, PuzzleSideString before PuzzleSide).
  if (expr.includes('GameStatusString(')) return process.env.ACTIVE && expr.includes('(1)') ? '("active" string)' : '("finished" string)';
  if (expr.includes('GameStatus(')) return process.env.ACTIVE && expr.includes('(1)') ? '(1 int)' : '(2 int)';
  if (expr.includes('GameCount()')) return '(4 int)';
  if (expr.includes('GameBoard(')) return `("${BOARD}" string)`;
  if (expr.includes('GameCreator(')) return `("${DEV}" .uverse.address)`;
  if (expr.includes('GameOpponent(')) return `("${OPP}" .uverse.address)`;
  if (expr.includes('GameWager(')) return '(1000000 int64)';
  if (expr.includes('GameTurn(')) return '(1 int)';
  if (expr.includes('GameWinner(')) return `("${OPP}" .uverse.address)`;
  if (expr.includes('GameIsDraw(')) return '(false bool)';
  if (expr.includes('GameMoves(')) return '(60 int)';
  if (expr.includes('GameDiscCount(')) return expr.includes(',1)') ? '(23 int)' : '(41 int)';
  if (expr.includes('GameLastMove(')) return '("h2" string)';
  if (expr.includes('GamePassCount(')) return '(0 int)';
  // NOTE: the dotted form matters — 'PuzzleLegalMoves(' contains
  // 'LegalMoves(' and 'PuzzleLeaderboard(' contains 'Leaderboard('.
  if (expr.includes('.LegalMoves(')) return '("" string)';
  if (expr.includes('OpenGames()')) return '("" string)';
  if (expr.includes('ActiveGames()')) return process.env.ACTIVE ? '("1" string)' : '("" string)';
  if (expr.includes('FinishedGames()')) return '("1" string)';
  if (expr.includes('GamesOf(')) return '("1" string)';
  if (expr.includes('PlayerCount()')) return '(2 int)';
  if (expr.includes('.Leaderboard(')) return `("${DEV}:1015:2-1-0;${OPP}:985:1-2-0" string)`;
  // v2 profiles / achievements
  if (expr.includes('PlayerProfile(')) return `("${DEV}:1016:1-0-0:1:1:1" string)`;
  if (expr.includes('PlayerHistory(')) return `("1:${OPP}:win:2-2:100000:1016" string)`;
  if (expr.includes('PlayerEloHistory(')) return '("1016,999" string)';
  if (expr.includes('PlayerAchievements(')) return '("first_win,wager_win" string)';
  if (expr.includes('PlayerBestStreak(')) return '(1 int)';
  if (expr.includes('PlayerStreak(')) return '(1 int)';
  if (expr.includes('PlayerElo(')) return '(1016 int)';
  if (expr.includes('PlayerWins(')) return '(1 int)';
  if (expr.includes('PlayerLosses(')) return '(0 int)';
  if (expr.includes('PlayerDraws(')) return '(0 int)';
  if (expr.includes('PlayerGames(')) return '(1 int)';
  // v2 tournaments
  if (expr.includes('TournamentCount()')) return '(2 int)';
  if (expr.includes('Tournaments()')) return '("1,2" string)';
  if (expr.includes('TournamentName(')) return '("Tavern Cup" string)';
  if (expr.includes('TournamentStatusString(')) return '("finished" string)';
  if (expr.includes('TournamentStatus(')) return '(2 int)';
  if (expr.includes('TournamentCreator(')) return `("${DEV}" .uverse.address)`;
  if (expr.includes('TournamentWinner(')) return `("${DEV}" .uverse.address)`;
  if (expr.includes('TournamentMaxPlayers(')) return '(4 int)';
  if (expr.includes('TournamentPlayerCount(')) return '(2 int)';
  if (expr.includes('TournamentPlayers(')) return `("${DEV},${OPP}" string)`;
  if (expr.includes('TournamentStandings(')) return `("${DEV}:1;${OPP}:0" string)`;
  // puzzles
  if (expr.includes('PuzzleCount()')) return '(7 int)';
  if (expr.includes('TodayPuzzle()')) return '(5 int)';
  if (expr.includes('Today()')) return '(20794 int64)';
  if (expr.includes('PuzzleOfDay(')) return '(1 int)';
  if (expr.includes('PuzzleBoard(')) return `("${PZ5_BOARD}" string)`;
  if (expr.includes('PuzzleSideString(')) return '("black" string)';
  if (expr.includes('PuzzleSide(')) return '(1 int)';
  if (expr.includes('PuzzleExpectedFlips(')) return '(3 int)';
  if (expr.includes('PuzzleLegalMoves(')) return '("h1,e2,d3,h3,a4,h4,a5,f5,a6,b6" string)';
  if (expr.includes('PuzzleSolvers(')) return '(1 int)';
  if (expr.includes('PuzzleAttempts(')) return '(2 int)';
  if (expr.includes('PuzzleLeaderboard(')) return `("${DEV}:1" string)`;
  if (expr.includes('PuzzleSolution(')) return '("a5" string)';
  if (expr.includes('HasSolved(')) return '(false bool)';
  if (expr.includes('PlayerSolved(')) return '("5" string)';
  throw new Error('uncanned qeval: ' + expr);
}
async function stubFetch(url, opts) {
  if (typeof url === 'string' && url.startsWith('http')) {
    const body = JSON.parse(opts.body);
    const expr = Buffer.from(body.params.data, 'base64').toString('utf8');
    const val = canned(expr);
    return { ok: true, json: async () => ({ result: { response: { ResponseBase: { Data: Buffer.from(val, 'utf8').toString('base64') } } } }) };
  }
  if (String(url).endsWith('game1-moves.json')) {
    const data = JSON.parse(fs.readFileSync(WEB + 'game1-moves.json', 'utf8'));
    return { ok: true, json: async () => data };
  }
  throw new Error('unexpected fetch: ' + url);
}
function makeEl() {
  const listeners = {};
  const el = {
    innerHTML: '', textContent: '', hidden: false, className: '', value: '0',
    dataset: {}, style: {}, title: '', disabled: false,
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, f) { f ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    appendChild() {}, insertAdjacentHTML() {}, setAttribute() {}, getAttribute() { return null; },
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    _listeners: listeners,
  };
  return el;
}
const els = new Map();
const documentStub = {
  querySelector(s) { if (!els.has(s)) els.set(s, makeEl()); return els.get(s); },
  querySelectorAll() { return []; },
  createElement() { return makeEl(); },
  body: makeEl(),
};
const errors = [];
const sandbox = {
  console, setTimeout, setInterval, clearTimeout, clearInterval,
  document: documentStub,
  location: { hash, origin: 'http://127.0.0.1:8123', pathname: '/', href: 'http://127.0.0.1:8123/' + hash },
  navigator: {},
  localStorage: { getItem: () => null, setItem: () => {} },
  btoa: (s) => Buffer.from(s, 'utf8').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('utf8'),
  fetch: stubFetch,
};
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {};
sandbox.window.scrollTo = () => {};
sandbox.window.open = () => {};
vm.createContext(sandbox);
const src = fs.readFileSync(WEB + 'app.js', 'utf8');
try {
  vm.runInContext(src, sandbox, { filename: 'app.js' });
} catch (e) { console.log('TOP-LEVEL THROW: ' + (e && e.stack || e)); process.exit(2); }
// let boot() + async view loads settle
await new Promise(r => setTimeout(r, 1200));
const viewHtml = els.get('#view') ? els.get('#view').innerHTML : '';
/* viewHtml is #view's own innerHTML; sub-slots are separate stub elements
   (the stub DOM does not parse HTML), so slot content is checked per-slot. */
const checks = {
  '#/': ['Live at the tavern', 'wager-chips', 'Open a new table', 'live-list', 'Open tables'],
  '#/leaderboard': ['Leaderboard'],
  '#/practice': ['Practice table', 'pr-level-chips', 'Easy', 'Hard', 'Settings'],
  '#/about': ['How to play', 'Adena wallet', 'Testnet only'],
  '#/game/1': ['Table #1', 'Pot', 'Copy replay link', '2 GNOT', 'White wins'],
  '#/game/v2/1': ['Table #1', 'Pot', 'Copy replay link'],
  '#/profile/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4': ['Player profile'],
  '#/puzzle': ['Puzzle of the day', 'Top solvers', 'All puzzles'],
  '#/puzzle/5': ['Puzzle of the day', 'Top solvers', 'All puzzles'],
  '#/tournaments': ['Tournaments', 'Create a tournament'],
}[hash] || [];
let fail = 0;
// In ACTIVE mode game 1 is still in progress, so there is no winner banner.
const viewChecks = (process.env.ACTIVE && hash === '#/game/1')
  ? checks.filter(n => n !== 'White wins') : checks;
for (const needle of viewChecks) {
  const ok = viewHtml.includes(needle);
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${hash}] view contains "${needle}"`);
  if (!ok) fail++;
}
function checkSlot(id, needles) {
  const slot = els.get(id);
  for (const needle of needles) {
    const ok = slot && slot.innerHTML.includes(needle);
    console.log(`${ok ? 'PASS' : 'FAIL'}  [${hash}] ${id} contains "${needle}"`);
    if (!ok) fail++;
  }
}
// v2 game 1 must NOT show the v1 replay (that belongs to v1 game 1 only).
if (hash === '#/game/v2/1') {
  const hist = els.get('#history-slot');
  const ok = hist && !hist.innerHTML.includes('replay-controls');
  console.log(`${ok ? 'PASS' : 'FAIL'}  [#/game/v2/1] v2 game has no v1 replay controls`);
  if (!ok) fail++;
}
if (hash.startsWith('#/profile/')) {
  checkSlot('#profile-slot', ['Achievements', 'Match history', 'First Win', 'Elo history', 'res-win', 'ach-grid', 'spark', '1016']);
}
if (hash.startsWith('#/puzzle')) {
  checkSlot('#puzzle-slot', ['Puzzle #5', 'a5']);
  const board = els.get('#puzzle-board');
  console.log(`${board && board.innerHTML.includes('board') ? 'PASS' : 'FAIL'}  [${hash}] puzzle board rendered into #puzzle-board`);
  if (!(board && board.innerHTML.includes('board'))) fail++;
  checkSlot('#puzzle-lb', ['1']);
}
if (hash === '#/tournaments') {
  checkSlot('#tourney-list', ['Tavern Cup', 'Wins', 'finished']);
}
if (process.env.ACTIVE && hash === '#/') {
  const live = els.get('#live-list');
  const ok = live && live.innerHTML.includes('Watch live') && live.innerHTML.includes('live-badge');
  console.log(`${ok ? 'PASS' : 'FAIL'}  [#/] live feed renders active game with Watch live + ● live badge`);
  console.log('  live-list html: ' + (live ? live.innerHTML.slice(0, 400) : '(no element)'));
  if (!ok) fail++;
}
if (hash === '#/leaderboard') {
  const slot = els.get('#lb-slot');
  for (const needle of ['board-table', '1015', '#/profile/']) {
    const ok = slot && slot.innerHTML.includes(needle);
    console.log(`${ok ? 'PASS' : 'FAIL'}  [${hash}] #lb-slot contains "${needle}"`);
    if (!ok) fail++;
  }
}
if (process.env.ACTIVE && hash === '#/game/1') {
  const ok = viewHtml.includes('Spectating live') && viewHtml.includes('copy-spectate-link');
  console.log(`${ok ? 'PASS' : 'FAIL'}  [#/game/1] spectator mode: "Spectating live" + share button (no wallet)`);
  if (!ok) fail++;
}
if (hash === '#/game/1') {
  const slot = els.get('#board-slot');
  console.log(`${slot && slot.innerHTML.includes('board') ? 'PASS' : 'FAIL'}  [${hash}] board rendered into #board-slot`);
  if (!(slot && slot.innerHTML.includes('board'))) fail++;
  const hist = els.get('#history-slot');
  console.log(`${hist && hist.innerHTML.includes('replay-controls') ? 'PASS' : 'FAIL'}  [${hash}] replay controls rendered`);
  if (!(hist && hist.innerHTML.includes('replay-controls'))) fail++;
}
console.log(fail === 0 ? 'VIEW OK' : `${fail} VIEW FAILURE(S)`);
process.exit(fail === 0 ? 0 : 1);
