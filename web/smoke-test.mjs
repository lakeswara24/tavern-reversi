/* Smoke test for the Tavern Reversi frontend — runs in Node against the LIVE Onyx RPC.
 * 1. Re-implements the app's exact qeval + parse logic and reads game 1 (v1).
 * 2. Extracts the pure Reversi engine from app.js and replays game1-moves.json,
 *    asserting the final board equals the on-chain board string and that every
 *    move's flip count matches the on-chain tx log.
 * 3. Reads the v2 realm (profiles, achievements, tournaments) and the puzzles
 *    realm (daily rotation, solving state) — the pieces the frontend integration
 *    wires up. Counts that can grow (GameCount, TournamentCount) are asserted
 *    as lower bounds; finished games and seeded puzzles are pinned exactly.
 * Usage: node smoke-test.mjs
 */
import fs from 'node:fs';

const RPC_URL = 'https://rpc.onyx.testnets.gno.land:443';
const PKGPATH = 'gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi';
const PKGPATH_V2 = 'gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2';
const PKGPATH_PZ = 'gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles';
const DEV = 'g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4';
const OPP = 'g1hzf54cldu53nuj7rw4kcdnuxwfgx3x9rrgtsn3';
let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures++;
}

/* --- qeval + parse, mirrored from app.js --- */
async function qevalRaw(expr) {
  const data = Buffer.from(expr, 'utf8').toString('base64');
  const res = await fetch(RPC_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'abci_query',
      params: { path: 'vm/qeval', data, height: '0', prove: false } }) });
  if (!res.ok) throw new Error('RPC HTTP ' + res.status);
  const json = await res.json();
  const resp = json?.result?.response;
  if (!resp) throw new Error('unexpected response shape');
  const b64 = resp.ResponseBase?.Data || '';
  if (!b64) throw new Error('empty result');
  return Buffer.from(b64, 'base64').toString('utf8');
}
function parseQeval(raw) {
  const s = String(raw).trim();
  let m = s.match(/^\((-?\d+) int(64)?\)$/);
  if (m) return Number(m[1]);
  m = s.match(/^\((true|false) bool\)$/);
  if (m) return m[1] === 'true';
  m = s.match(/^\("(.*)" \.uverse\.address\)$/s);
  if (m) return JSON.parse('"' + m[1].replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"');
  m = s.match(/^\("(.*)" string\)$/s);
  if (m) return JSON.parse('"' + m[1].replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"');
  throw new Error('cannot parse qeval value: ' + s.slice(0, 80));
}
const qeval = async (expr) => parseQeval(await qevalRaw(PKGPATH + '.' + expr));
const qevalV2 = async (expr) => parseQeval(await qevalRaw(PKGPATH_V2 + '.' + expr));
const qevalPz = async (expr) => parseQeval(await qevalRaw(PKGPATH_PZ + '.' + expr));

/* --- extract the pure engine from app.js (no DOM touched) --- */
const src = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const start = src.indexOf('/* ================= Reversi engine');
const end = src.indexOf('/* ================= chain reads');
if (start < 0 || end < 0 || end <= start) throw new Error('engine section markers not found in app.js');
const engineSrc = 'const EMPTY = 0, BLACK = 1, WHITE = 2;\nconst FILES = "abcdefgh";\n' + src.slice(start, end);
const engine = new Function(`${engineSrc}; return { initialBoard, boardFromString, boardToString, flipsFor, legalMoves, applyMove, countDiscs, aiPickMove };`)();
const { initialBoard, boardToString, applyMove, countDiscs, legalMoves, aiPickMove } = engine;

/* --- 1. live reads --- */
const gameCount = await qeval('GameCount()');
check('GameCount() == 1', gameCount === 1, `got ${gameCount}`);
const boardStr = await qeval('GameBoard(1)');
const EXPECTED_BOARD = '2211111112112222112221221222211212122222122122221212222211222222';
check('GameBoard(1) matches REALM_API.md', boardStr === EXPECTED_BOARD, boardStr);
check('GameStatusString(1) == finished', (await qeval('GameStatusString(1)')) === 'finished');
const black = await qeval('GameDiscCount(1,1)');
const white = await qeval('GameDiscCount(1,2)');
check('Disc counts 23 / 41', black === 23 && white === 41, `${black}/${white}`);
check('GameWinner(1)', (await qeval('GameWinner(1)')) === 'g1hzf54cldu53nuj7rw4kcdnuxwfgx3x9rrgtsn3');
check('GameMoves(1) == 60', (await qeval('GameMoves(1)')) === 60);
check('GameLastMove(1) == h2', (await qeval('GameLastMove(1)')) === 'h2');
check('GameWager(1) == 1000000', (await qeval('GameWager(1)')) === 1000000);
check('Leaderboard(10)', (await qeval('Leaderboard(10)')) === 'g1hzf54cldu53nuj7rw4kcdnuxwfgx3x9rrgtsn3:1016:1-0-0;g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4:984:0-1-0');
check('OpenGames() empty', (await qeval('OpenGames()')) === '');
check('ActiveGames() empty', (await qeval('ActiveGames()')) === '');
const playerCount = await qeval('PlayerCount()');
check('PlayerCount() == 2', playerCount === 2, `got ${playerCount}`);
check('GameIsDraw(1) == false', (await qeval('GameIsDraw(1)')) === false);
check('GamePassCount(1) == 0', (await qeval('GamePassCount(1)')) === 0);
check('FinishedGames() == "1"', (await qeval('FinishedGames()')) === '1');

/* --- 1b. practice AI difficulty levels (pure engine, no chain) --- */
{
  const start = initialBoard(); // Black to move: d3, c4, f5, e6 are legal
  const legal = legalMoves(start, 1).map(m => m.y * 8 + m.x);
  for (const level of ['easy', 'medium', 'hard']) {
    const pick = aiPickMove(start, 1, level);
    check(`AI ${level} picks a legal opening move`, !!pick && legal.includes(pick.y * 8 + pick.x), pick ? `picked ${'abcdefgh'[pick.x]}${pick.y + 1}` : 'null');
  }
  // Corner test: a1 is legal for Black (White b1, Black c1) — hard must take it.
  const corner = initialBoard();
  corner[0 * 8 + 1] = 2; corner[0 * 8 + 2] = 1;
  const hardPick = aiPickMove(corner, 1, 'hard');
  check('AI hard takes the open corner a1', !!hardPick && hardPick.x === 0 && hardPick.y === 0, hardPick ? `picked ${'abcdefgh'[hardPick.x]}${hardPick.y + 1}` : 'null');
  // Easy stays legal over many random draws.
  let easyOk = true;
  for (let i = 0; i < 20; i++) {
    const p = aiPickMove(start, 1, 'easy');
    if (!p || !legal.includes(p.y * 8 + p.x)) { easyOk = false; break; }
  }
  check('AI easy stays legal over 20 random picks', easyOk);
  // No legal moves -> null (full board of Black, White to move).
  const full = new Array(64).fill(1);
  check('AI returns null with no legal moves', aiPickMove(full, 2, 'hard') === null);
  // AI-vs-AI full game at hard level terminates on a full board.
  let b = initialBoard(), turn = 1, guard = 0;
  while (guard++ < 200) {
    const mv = aiPickMove(b, turn, 'hard');
    if (mv) { const r = applyMove(b, mv.x, mv.y, turn); if (!r) break; b = r.board; }
    const next = turn === 1 ? 2 : 1;
    if (legalMoves(b, next).length) turn = next;
    else if (legalMoves(b, turn).length) { /* opponent passes */ }
    else break;
  }
  const fc = countDiscs(b);
  const endedClean = legalMoves(b, 1).length === 0 && legalMoves(b, 2).length === 0;
  check('AI hard-vs-hard plays a complete game (ends with no legal moves)', endedClean && guard <= 64, `${fc.black}/${fc.white} after ${guard} plies`);
}

/* --- 2. replay game 1 from game1-moves.json with the app's own engine --- */
const data = JSON.parse(fs.readFileSync(new URL('./game1-moves.json', import.meta.url), 'utf8'));
check('game1-moves.json has 60 moves', data.moves.length === 60);
let board = initialBoard();
let turn = 1; // BLACK
let flipsOk = true;
for (const m of data.moves) {
  const r = applyMove(board, m.x, m.y, turn);
  if (!r) { flipsOk = false; console.log(`  move ${m.n} ${m.coord}: ILLEGAL in replay`); break; }
  if (r.flips.length !== m.flips) { flipsOk = false; console.log(`  move ${m.n} ${m.coord}: flips ${r.flips.length} != log ${m.flips}`); }
  board = r.board;
  turn = turn === 1 ? 2 : 1;
}
check('all 60 replay moves legal with matching flip counts', flipsOk);
check('replay final board == on-chain board', boardToString(board) === boardStr, boardToString(board));
const c = countDiscs(board);
check('replay final counts 23 / 41', c.black === 23 && c.white === 41, `${c.black}/${c.white}`);

/* --- 3. v2 realm: games, profiles, achievements, tournaments --- */
const v2Count = await qevalV2('GameCount()');
check('v2 GameCount() >= 4', v2Count >= 4, `got ${v2Count}`);
check('v2 GameStatusString(2) == finished', (await qevalV2('GameStatusString(2)')) === 'finished');
check('v2 GameMoves(2) == 60', (await qevalV2('GameMoves(2)')) === 60);
const v2b2 = await qevalV2('GameDiscCount(2,1)');
const v2w2 = await qevalV2('GameDiscCount(2,2)');
check('v2 game 2 disc counts 17 / 47', v2b2 === 17 && v2w2 === 47, `${v2b2}/${v2w2}`);
check('v2 GameWinner(2) == opponent', (await qevalV2('GameWinner(2)')) === OPP);
check('v2 GameStatusString(3) == finished (resign)', (await qevalV2('GameStatusString(3)')) === 'finished');
check('v2 GameMoves(3) == 0', (await qevalV2('GameMoves(3)')) === 0);
check('v2 GameWager(3) == 100000', (await qevalV2('GameWager(3)')) === 100000);
const INITIAL = '0000000000000000000000000002100000012000000000000000000000000000';
check('v2 GameBoard(3) == initial position (0 moves)', (await qevalV2('GameBoard(3)')) === INITIAL);
const v2b4 = await qevalV2('GameBoard(4)');
check('v2 GameBoard(4) is a 64-char 0/1/2 board', /^[012]{64}$/.test(v2b4), v2b4.slice(0, 20) + '…');
const v2open = await qevalV2('OpenGames()');
check('v2 OpenGames() parses as an id list', v2open === '' || v2open.split(',').every(s => /^\d+$/.test(s)), JSON.stringify(v2open));
const v2lb = await qevalV2('Leaderboard(10)');
const v2lbRows = v2lb.split(';').filter(Boolean).map(r => r.split(':'));
check('v2 Leaderboard(10) parses to 2 rows incl. both test players',
  v2lbRows.length === 2 && v2lbRows.every(r => r.length === 3 && Number.isFinite(Number(r[1]))) &&
  v2lbRows.some(r => r[0] === DEV) && v2lbRows.some(r => r[0] === OPP), v2lb);
const prof = await qevalV2(`PlayerProfile("${DEV}")`);
const profParts = prof.split(':');
const hist = await qevalV2(`PlayerHistory("${DEV}")`);
const histRows = hist ? hist.split(';').filter(Boolean) : [];
const eloHist = await qevalV2(`PlayerEloHistory("${DEV}")`);
const eloHistVals = eloHist ? eloHist.split(',').map(Number) : [];
check('v2 PlayerProfile(dev) format + games == history rows + last Elo matches',
  profParts.length === 6 && Number.isFinite(Number(profParts[1])) &&
  Number(profParts[3]) === histRows.length &&
  eloHistVals[eloHistVals.length - 1] === Number(profParts[1]), prof);
check('v2 PlayerHistory(dev) game 1 is a win',
  histRows.length >= 1 && histRows[0].split(':')[2] === 'win', histRows[0] || '(empty)');
check('v2 PlayerEloHistory(dev) starts 1016 and ends at profile Elo',
  eloHistVals.length >= 1 && eloHistVals[0] === 1016 && eloHistVals[eloHistVals.length - 1] === Number(profParts[1]), eloHist);
const ach = await qevalV2(`PlayerAchievements("${DEV}")`);
check('v2 PlayerAchievements(dev) includes first_win, wager_win, giant_killer',
  ['first_win', 'wager_win', 'giant_killer'].every(a => ach.split(',').includes(a)), ach);
check('v2 AllAchievements() == all 7 ids in display order',
  (await qevalV2('AllAchievements()')) === 'first_win,win_streak_3,win_streak_5,tavern_regular,shutout,wager_win,giant_killer');
check('v2 HasAchievement(dev, first_win) true / unknown id false',
  (await qevalV2(`HasAchievement("${DEV}","first_win")`)) === true &&
  (await qevalV2(`HasAchievement("${DEV}","no_such_achievement")`)) === false);
check('v2 PlayerMatchResult(dev,1) == win / (dev,999) == ""',
  (await qevalV2(`PlayerMatchResult("${DEV}",1)`)) === 'win' &&
  (await qevalV2(`PlayerMatchResult("${DEV}",999)`)) === '');
const streak = await qevalV2(`PlayerStreak("${DEV}")`);
const bestStreak = await qevalV2(`PlayerBestStreak("${DEV}")`);
check('v2 PlayerStreak/BestStreak match profile fields',
  streak === Number(profParts[4]) && bestStreak === Number(profParts[5]) && bestStreak >= 1, `${streak}/${bestStreak}`);

/* --- 4. v2 tournaments --- */
const tCount = await qevalV2('TournamentCount()');
check('v2 TournamentCount() >= 2', tCount >= 2, `got ${tCount}`);
const tIds = await qevalV2('Tournaments()');
check('v2 Tournaments() includes 1', tIds.split(',').includes('1'), tIds);
check('v2 TournamentName(1) == "Tavern Cup"', (await qevalV2('TournamentName(1)')) === 'Tavern Cup');
check('v2 TournamentStatusString(1) == finished', (await qevalV2('TournamentStatusString(1)')) === 'finished');
const tMax = await qevalV2('TournamentMaxPlayers(1)');
const tPlayers = await qevalV2('TournamentPlayerCount(1)');
check('v2 Tournament 1 max 4 / 2 players', tMax === 4 && tPlayers === 2, `${tMax}/${tPlayers}`);
check('v2 TournamentWinner(1) == dev', (await qevalV2('TournamentWinner(1)')) === DEV);
const tStand = await qevalV2('TournamentStandings(1)');
const tStandRows = tStand.split(';').filter(Boolean).map(r => r.split(':'));
check('v2 TournamentStandings(1) parses, dev has 1 win',
  tStandRows.some(r => r[0] === DEV && Number(r[1]) === 1), tStand);
const tPl = await qevalV2('TournamentPlayers(1)');
check('v2 TournamentPlayers(1) includes both test players',
  tPl.split(',').includes(DEV) && tPl.split(',').includes(OPP), tPl);

/* --- 5. puzzles realm --- */
check('PuzzleCount() == 7', (await qevalPz('PuzzleCount()')) === 7);
check('PuzzleOfDay(0) == 1 and PuzzleOfDay(7) == 1 (rotation wraps)',
  (await qevalPz('PuzzleOfDay(0)')) === 1 && (await qevalPz('PuzzleOfDay(7)')) === 1);
const today = await qevalPz('Today()');
const todayPz = await qevalPz('TodayPuzzle()');
check('TodayPuzzle() in 1..7 and == PuzzleOfDay(Today())',
  todayPz >= 1 && todayPz <= 7 && (await qevalPz(`PuzzleOfDay(${today})`)) === todayPz, `today=${today} puzzle=${todayPz}`);
const PZ5_BOARD = '1000002001100020011021200212122002212002001011000010110000010000';
check('PuzzleBoard(5) == seeded position', (await qevalPz('PuzzleBoard(5)')) === PZ5_BOARD);
check('PuzzleSideString(5) == black', (await qevalPz('PuzzleSideString(5)')) === 'black');
check('PuzzleExpectedFlips(5) == 3', (await qevalPz('PuzzleExpectedFlips(5)')) === 3);
const pz5legal = await qevalPz('PuzzleLegalMoves(5)');
check('PuzzleLegalMoves(5) includes the best move a5', pz5legal.split(',').includes('a5'), pz5legal);
const pz5solvers = await qevalPz('PuzzleSolvers(5)');
const pz5attempts = await qevalPz('PuzzleAttempts(5)');
check('Puzzle 5 solvers >= 1 / attempts >= 2', pz5solvers >= 1 && pz5attempts >= 2, `${pz5solvers}/${pz5attempts}`);
check('HasSolved(dev,5) == true', (await qevalPz(`HasSolved("${DEV}",5)`)) === true);
check('PlayerSolved(dev) == "5"', (await qevalPz(`PlayerSolved("${DEV}")`)) === '5');
check('PuzzleSolution(5,dev) == "a5" / (5,opp) == "" (solution hidden until solved)',
  (await qevalPz(`PuzzleSolution(5,"${DEV}")`)) === 'a5' &&
  (await qevalPz(`PuzzleSolution(5,"${OPP}")`)) === '');
const pzLb = await qevalPz('PuzzleLeaderboard(10)');
check('PuzzleLeaderboard(10) starts with dev:1', pzLb.split(';')[0] === `${DEV}:1`, pzLb);
const pz1board = await qevalPz('PuzzleBoard(1)');
check('PuzzleBoard(1) is a 64-char board, side white',
  /^[012]{64}$/.test(pz1board) && (await qevalPz('PuzzleSideString(1)')) === 'white');

console.log(failures === 0 ? '\nALL SMOKE TESTS PASSED' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
