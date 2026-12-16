/* Tavern Reversi — static frontend for the on-chain Reversi realm on Onyx testnet.
 * Reads state straight from the public Onyx RPC (vm/qeval) — the RPC sends
 * `access-control-allow-origin: *`, so no proxy or backend is needed.
 * Writes go through the Adena browser wallet (window.adena / @adena-wallet/sdk
 * 0.0.14). This page never asks for, and never touches, a seed phrase or
 * private key. Testnet only — no real funds.
 */
'use strict';

/* ================= config ================= */
const PKGPATH = 'gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi';
const PKGPATH_V2 = 'gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2';
const PKGPATH_PZ = 'gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles';
const RPC_URL = 'https://rpc.onyx.testnets.gno.land:443';
const GNOWEB_BASE = 'https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi';
const GNOWEB_V2 = 'https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2';
const GNOWEB_PZ = 'https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles';
/* v2 is the primary realm for NEW games (profiles, achievements,
   tournaments); v1 stays live, untouched, and still serves the game-#1
   replay. Puzzles live in their own realm. */
const PKGPATH_PRIMARY = PKGPATH_V2;
const CHAIN_ID = 'onyx-1';
const ADENA_INSTALL_URL = 'https://chromewebstore.google.com/detail/oefglhbffgfkcpboeackfgdagmlnihnh';
const GAS_WANTED = 15000000;   // per REALM_API.md (moves measured ~7.4M gas)
const GAS_FEE_UGNOT = 20000;   // 20000ugnot fee
const POLL_GAME_MS = 8000;
const POLL_LOBBY_MS = 15000;
const FILES = 'abcdefgh';
const EMPTY = 0, BLACK = 1, WHITE = 2;

/* ================= tiny DOM helpers ================= */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function shortAddr(a) {
  if (!a) return '—';
  return a.length > 14 ? a.slice(0, 7) + '…' + a.slice(-5) : a;
}
function fmtGnot(ugnot) {
  const n = Number(ugnot);
  if (!Number.isFinite(n)) return '—';
  return (n / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' GNOT';
}
function coordName(x, y) { return FILES[x] + (y + 1); }
function toast(msg, ms) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.hidden = true; }, ms || 5000);
}

/* ================= sound effects (WebAudio, no external files) =================
 * All sounds are synthesized with oscillators — zero assets to fetch.
 * AudioContext is created lazily on the first user gesture (browsers block
 * audio before interaction), and the mute choice persists in localStorage. */
const Sound = {
  ctx: null,
  muted: false,
  init() {
    try { this.muted = localStorage.getItem('tavern-sound') === 'off'; } catch (e) { this.muted = false; }
  },
  ensure() {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch (e) { return null; }
  },
  tone(freq, dur, type, gain, when, slideTo) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  },
  play(name) {
    if (this.muted) return;
    if (!this.ctx && name !== 'click') { /* first sound needs a gesture; try anyway */ }
    switch (name) {
      case 'place': // wooden knock + soft thock
        this.tone(340, 0.09, 'triangle', 0.16, 0, 170);
        this.tone(120, 0.07, 'sine', 0.10, 0.01);
        break;
      case 'flip': // quick cascade, one blip per flipped disc feel
        this.tone(520, 0.06, 'sine', 0.09, 0, 760);
        this.tone(760, 0.05, 'sine', 0.07, 0.05, 980);
        break;
      case 'pass': this.tone(220, 0.18, 'sine', 0.10, 0, 160); break;
      case 'join': this.tone(523, 0.10, 'triangle', 0.12); this.tone(784, 0.14, 'triangle', 0.12, 0.09); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.13, i * 0.11)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.tone(f, 0.25, 'sine', 0.11, i * 0.13)); break;
      case 'click': this.tone(880, 0.04, 'sine', 0.06); break;
      case 'error': this.tone(140, 0.2, 'sawtooth', 0.06, 0, 90); break;
      case 'turn': this.tone(660, 0.07, 'sine', 0.07, 0, 520); break;
    }
  },
  toggle() {
    this.muted = !this.muted;
    try { localStorage.setItem('tavern-sound', this.muted ? 'off' : 'on'); } catch (e) {}
    renderSoundUI();
    if (!this.muted) this.play('click');
    return this.muted;
  },
};
Sound.init();
function renderSoundUI() {
  const b = $('#sound-btn');
  if (!b) return;
  b.textContent = Sound.muted ? '♪ Sound off' : '♪ Sound on';
  b.setAttribute('aria-pressed', String(!Sound.muted));
  b.classList.toggle('muted-btn', Sound.muted);
}
function copyLinkToClipboard(text, okMsg) {
  const done = () => toast(okMsg || 'Link copied to clipboard ✓');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); document.body.removeChild(ta); done();
  } catch (e) { toast('Copy failed — the link is: ' + text, 8000); }
}

/* ================= Reversi engine (local, for hints/replay/practice) ================= */
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function initialBoard() {
  const b = new Array(64).fill(EMPTY);
  b[3 * 8 + 3] = WHITE; b[4 * 8 + 4] = WHITE;   // d4, e5
  b[4 * 8 + 3] = BLACK; b[3 * 8 + 4] = BLACK;   // d5, e4
  return b;
}
function boardFromString(s) {
  if (typeof s !== 'string' || s.length !== 64) return null;
  return Array.from(s, ch => Number(ch));
}
function boardToString(b) { return b.join(''); }
function flipsFor(b, x, y, color) {
  if (b[y * 8 + x] !== EMPTY) return [];
  const opp = color === BLACK ? WHITE : BLACK;
  const out = [];
  for (const [dx, dy] of DIRS) {
    const line = [];
    let nx = x + dx, ny = y + dy;
    while (nx >= 0 && nx < 8 && ny >= 0 && ny < 8 && b[ny * 8 + nx] === opp) {
      line.push(ny * 8 + nx);
      nx += dx; ny += dy;
    }
    if (line.length && nx >= 0 && nx < 8 && ny >= 0 && ny < 8 && b[ny * 8 + nx] === color) out.push(...line);
  }
  return out;
}
function legalMoves(b, color) {
  const moves = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    if (flipsFor(b, x, y, color).length) moves.push({ x, y });
  }
  return moves;
}
function applyMove(b, x, y, color) {
  const flips = flipsFor(b, x, y, color);
  if (!flips.length) return null;
  const nb = b.slice();
  nb[y * 8 + x] = color;
  for (const i of flips) nb[i] = color;
  return { board: nb, flips };
}
function countDiscs(b) {
  let black = 0, white = 0;
  for (const c of b) { if (c === BLACK) black++; else if (c === WHITE) white++; }
  return { black, white };
}
/* Practice AI — three difficulty levels (see README / FRONTEND_NOTES).
 * easy:   mostly random with a slight positional nudge (a casual tavern regular).
 * medium: the classic positional play (corners good, X/C squares bad) + mobility.
 * hard:   positional + mobility + corner priority + a shallow 1-ply search:
 *         after each candidate move it scores the opponent's best reply and
 *         subtracts it, so it avoids moves that hand the opponent a corner. */
const POS_WEIGHT = [
  120, -20, 20, 5, 5, 20, -20, 120,
  -20, -40, -5, -5, -5, -5, -40, -20,
  20, -5, 15, 3, 3, 15, -5, 20,
  5, -5, 3, 3, 3, 3, -5, 5,
  5, -5, 3, 3, 3, 3, -5, 5,
  20, -5, 15, 3, 3, 15, -5, 20,
  -20, -40, -5, -5, -5, -5, -40, -20,
  120, -20, 20, 5, 5, 20, -20, 120,
];
function aiScorePositional(b, color, move) {
  const r = applyMove(b, move.x, move.y, color);
  if (!r) return -Infinity;
  const opp = color === BLACK ? WHITE : BLACK;
  let score = POS_WEIGHT[move.y * 8 + move.x] + r.flips.length * 2;
  const oppMoves = legalMoves(r.board, opp);
  score -= oppMoves.length * 3;                    // mobility: leave opponent few moves
  const corners = [[0, 0], [7, 0], [0, 7], [7, 7]];
  for (const m of oppMoves) {
    if ((m.x === 0 || m.x === 7) && (m.y === 0 || m.y === 7)) score -= 90; // never gift a corner
  }
  if ((move.x === 0 || move.x === 7) && (move.y === 0 || move.y === 7)) score += 60; // take corners
  const c = countDiscs(r.board);
  score += (color === BLACK ? c.black - c.white : c.white - c.black) * 0.5;
  return score;
}
function aiPickMove(b, color, level) {
  const moves = legalMoves(b, color);
  if (!moves.length) return null;
  level = level || 'medium';
  if (level === 'easy') {
    // 70% pure random, 30% positional — beatable, but not brain-dead.
    if (Math.random() < 0.7) return moves[Math.floor(Math.random() * moves.length)];
    let best = null, bestScore = -Infinity;
    for (const m of moves) {
      const s = POS_WEIGHT[m.y * 8 + m.x] + Math.random() * 20;
      if (s > bestScore) { bestScore = s; best = m; }
    }
    return best;
  }
  if (level === 'medium') {
    let best = null, bestScore = -Infinity;
    for (const m of moves) {
      const s = aiScorePositional(b, color, m);
      if (s > bestScore) { bestScore = s; best = m; }
    }
    return best;
  }
  // hard: 1-ply search — score each candidate by (my positional score minus
  // the opponent's best positional reply), plus a bigger corner bonus.
  const opp = color === BLACK ? WHITE : BLACK;
  let best = null, bestScore = -Infinity;
  for (const m of moves) {
    const r = applyMove(b, m.x, m.y, color);
    if (!r) continue;
    let score = aiScorePositional(b, color, m);
    const oppMoves = legalMoves(r.board, opp);
    let oppBest = 0;
    for (const om of oppMoves) oppBest = Math.max(oppBest, aiScorePositional(r.board, opp, om));
    score -= oppBest * 0.85;
    // endgame: when the board is nearly full, raw disc count decides.
    const filled = 64 - r.board.filter(c => c === EMPTY).length;
    if (filled >= 52) {
      const c = countDiscs(r.board);
      score += (color === BLACK ? c.black - c.white : c.white - c.black) * 4;
    }
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

/* ================= chain reads (vm/qeval) ================= */
let rpcDown = false;
async function qevalRaw(expr) {
  const data = btoa(expr); // expr is pure ASCII
  const res = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'abci_query',
      params: { path: 'vm/qeval', data, height: '0', prove: false } }),
  });
  if (!res.ok) throw new Error('RPC HTTP ' + res.status);
  const json = await res.json();
  const resp = json && json.result && json.result.response;
  if (!resp) throw new Error('RPC: unexpected response shape');
  const b64 = (resp.ResponseBase && resp.ResponseBase.Data) || '';
  if (resp.ResponseBase && resp.ResponseBase.Error) throw new Error('qeval: ' + resp.ResponseBase.Error);
  if (!b64) throw new Error('qeval: empty result');
  return atob(b64);
}
/* Parse Go-syntax qeval values: (17 int), ("finished" string),
   ("g1..." .uverse.address), (true bool). Never eval(). */
function parseQeval(raw) {
  const s = String(raw).trim();
  let m = s.match(/^\((-?\d+) int(64)?\)$/);
  if (m) return { type: 'int', value: Number(m[1]) };
  m = s.match(/^\((true|false) bool\)$/);
  if (m) return { type: 'bool', value: m[1] === 'true' };
  m = s.match(/^\("(.*)" \.uverse\.address\)$/s);
  if (m) return { type: 'address', value: JSON.parse('"' + m[1].replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"') };
  m = s.match(/^\("(.*)" string\)$/s);
  if (m) return { type: 'string', value: JSON.parse('"' + m[1].replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"') };
  throw new Error('cannot parse qeval value: ' + s.slice(0, 80));
}
async function qeval(expr) {
  const raw = await qevalRaw(expr);
  return parseQeval(raw).value;
}
/* qeval against a specific realm. qe() = v1 (legacy, game-#1 replay),
   qe2() = v2 (the primary realm for new games), qep() = puzzles. */
function qe(expr) { return PKGPATH + '.' + expr; }
function qe2(expr) { return PKGPATH_V2 + '.' + expr; }
function qep(expr) { return PKGPATH_PZ + '.' + expr; }
async function qevalPkg(pkgpath, expr) {
  const raw = await qevalRaw(pkgpath + '.' + expr);
  return parseQeval(raw).value;
}

function setRpcStatus(ok, note) {
  const pill = $('#net-pill');
  if (ok) {
    if (rpcDown) { rpcDown = false; hideBanner(); }
    pill.textContent = '● Onyx · live';
    pill.className = 'pill net ok';
  } else {
    rpcDown = true;
    pill.textContent = '● Onyx · unreachable';
    pill.className = 'pill net bad';
    showBanner('Can’t reach the Onyx RPC right now (' + esc(note || 'network error') + '). The board below may be stale — retrying automatically. You can still open the realm on <a href="' + GNOWEB_V2 + '" target="_blank" rel="noopener">gnoweb ↗</a>.', true);
  }
}
function showBanner(html, isError) {
  const b = $('#banner');
  b.innerHTML = html;
  b.className = 'banner' + (isError ? ' error' : '');
  b.hidden = false;
}
function hideBanner() { const b = $('#banner'); b.hidden = true; b.innerHTML = ''; }

/* ---- realm reads (v2 is the primary realm; pkgpath param lets the
   game view still read v1 for the game-#1 replay) ---- */
async function fetchGame(id, pkgpath) {
  const pkg = pkgpath || PKGPATH_PRIMARY;
  const q = expr => qevalPkg(pkg, expr);
  const [status, statusStr, creator, opponent, wager, turn, winner, isDraw,
    moves, boardStr, black, white, lastMove, passCount] = await Promise.all([
    q('GameStatus(' + id + ')'),
    q('GameStatusString(' + id + ')'),
    q('GameCreator(' + id + ')'),
    q('GameOpponent(' + id + ')'),
    q('GameWager(' + id + ')'),
    q('GameTurn(' + id + ')'),
    q('GameWinner(' + id + ')'),
    q('GameIsDraw(' + id + ')'),
    q('GameMoves(' + id + ')'),
    q('GameBoard(' + id + ')'),
    q('GameDiscCount(' + id + ',1)'),
    q('GameDiscCount(' + id + ',2)'),
    q('GameLastMove(' + id + ')'),
    q('GamePassCount(' + id + ')'),
  ]);
  let legal = [];
  try {
    const lm = await q('LegalMoves(' + id + ',' + turn + ')');
    if (lm) legal = lm.split(',').filter(Boolean).map(c => ({
      x: FILES.indexOf(c[0]), y: Number(c.slice(1)) - 1, name: c,
    })).filter(m => m.x >= 0 && m.y >= 0 && m.y < 8);
  } catch (e) { /* fall back to local engine on the fetched board */ }
  return { id, pkgpath: pkg, status, statusStr, creator, opponent, wager, turn, winner, isDraw,
    moves, boardStr, black, white, lastMove, passCount, legal };
}
async function fetchGameList() {
  const [count, open, active, finished] = await Promise.all([
    qeval(qe2('GameCount()')),
    qeval(qe2('OpenGames()')),
    qeval(qe2('ActiveGames()')),
    qeval(qe2('FinishedGames()')),
  ]);
  const parseIds = s => (s ? s.split(',').map(Number).filter(n => n > 0) : []);
  return { count, open: parseIds(open), active: parseIds(active), finished: parseIds(finished) };
}
async function fetchLeaderboard(top) {
  const raw = await qeval(qe2('Leaderboard(' + (top || 10) + ')'));
  if (!raw) return [];
  return raw.split(';').filter(Boolean).map((row, i) => {
    const [addr, elo, wld] = row.split(':');
    const [w, l, d] = (wld || '0-0-0').split('-').map(Number);
    return { rank: i + 1, addr, elo: Number(elo), wins: w, losses: l, draws: d };
  });
}
async function fetchPlayerStats(addr) {
  const [elo, w, l, d, games] = await Promise.all([
    qeval(qe2('PlayerElo("' + addr + '")')),
    qeval(qe2('PlayerWins("' + addr + '")')),
    qeval(qe2('PlayerLosses("' + addr + '")')),
    qeval(qe2('PlayerDraws("' + addr + '")')),
    qeval(qe2('PlayerGames("' + addr + '")')),
  ]);
  return { elo, wins: w, losses: l, draws: d, games };
}

/* ---- v2 player profiles / achievements ----
 * PlayerProfile returns "address:elo:wins-losses-draws:games:currentStreak:bestStreak".
 * PlayerHistory returns "gameID:opponent:result:myScore-oppScore:wager:eloAfter;..."
 * (oldest first). PlayerEloHistory returns "eloAfter,eloAfter,..." (oldest first). */
const ACHIEVEMENTS = {
  first_win:      { icon: '🏆', label: 'First Win',      desc: 'Win your first game at the tavern.' },
  win_streak_3:   { icon: '🔥', label: 'Hot Streak',     desc: 'Win 3 games in a row.' },
  win_streak_5:   { icon: '🔥', label: 'On Fire',        desc: 'Win 5 games in a row.' },
  tavern_regular: { icon: '🍻', label: 'Tavern Regular', desc: 'Finish 10 games.' },
  shutout:        { icon: '🎯', label: 'Shutout',        desc: 'Win a game with your opponent on 0 discs.' },
  wager_win:      { icon: '💰', label: 'High Roller',    desc: 'Win a wagered game.' },
  giant_killer:   { icon: '⚔️', label: 'Giant Killer',   desc: 'Beat an opponent rated higher than you.' },
};
async function fetchPlayerProfile(addr) {
  const [profile, history, eloHistory, achievements, streak, bestStreak] = await Promise.all([
    qeval(qe2('PlayerProfile("' + addr + '")')),
    qeval(qe2('PlayerHistory("' + addr + '")')),
    qeval(qe2('PlayerEloHistory("' + addr + '")')),
    qeval(qe2('PlayerAchievements("' + addr + '")')),
    qeval(qe2('PlayerStreak("' + addr + '")')),
    qeval(qe2('PlayerBestStreak("' + addr + '")')),
  ]);
  const parts = String(profile || '').split(':');
  const [w, l, d] = (parts[2] || '0-0-0').split('-').map(Number);
  const matches = history ? history.split(';').filter(Boolean).map(row => {
    const [gameID, opponent, result, score, wager, eloAfter] = row.split(':');
    const [myScore, oppScore] = (score || '0-0').split('-').map(Number);
    return { gameID: Number(gameID), opponent, result, myScore, oppScore, wager: Number(wager), eloAfter: Number(eloAfter) };
  }) : [];
  return {
    addr, elo: Number(parts[1]) || 1000, wins: w || 0, losses: l || 0, draws: d || 0,
    games: Number(parts[3]) || 0, streak, bestStreak,
    matches, eloHistory: eloHistory ? eloHistory.split(',').filter(Boolean).map(Number) : [],
    achievements: achievements ? achievements.split(',').filter(Boolean) : [],
  };
}

/* ---- puzzles ---- */
async function fetchPuzzle(id) {
  const [board, side, sideStr, expectedFlips, legal, solvers, attempts] = await Promise.all([
    qeval(qep('PuzzleBoard(' + id + ')')),
    qeval(qep('PuzzleSide(' + id + ')')),
    qeval(qep('PuzzleSideString(' + id + ')')),
    qeval(qep('PuzzleExpectedFlips(' + id + ')')),
    qeval(qep('PuzzleLegalMoves(' + id + ')')),
    qeval(qep('PuzzleSolvers(' + id + ')')),
    qeval(qep('PuzzleAttempts(' + id + ')')),
  ]);
  const legalMovesArr = legal ? legal.split(',').filter(Boolean).map(c => ({
    x: FILES.indexOf(c[0]), y: Number(c.slice(1)) - 1, name: c,
  })).filter(m => m.x >= 0 && m.y >= 0 && m.y < 8) : [];
  return { id, board, side, sideStr, expectedFlips, legal: legalMovesArr, solvers, attempts };
}
async function fetchPuzzleLeaderboard(top) {
  const raw = await qeval(qep('PuzzleLeaderboard(' + (top || 10) + ')'));
  if (!raw) return [];
  return raw.split(';').filter(Boolean).map((row, i) => {
    const [addr, solved] = row.split(':');
    return { rank: i + 1, addr, solved: Number(solved) };
  });
}

/* ---- tournaments (minimal registry: create / join / start / record / finish) ---- */
async function fetchTournament(id) {
  const [name, creator, status, statusStr, maxPlayers, playerCount, players, standings, winner] = await Promise.all([
    qeval(qe2('TournamentName(' + id + ')')),
    qeval(qe2('TournamentCreator(' + id + ')')),
    qeval(qe2('TournamentStatus(' + id + ')')),
    qeval(qe2('TournamentStatusString(' + id + ')')),
    qeval(qe2('TournamentMaxPlayers(' + id + ')')),
    qeval(qe2('TournamentPlayerCount(' + id + ')')),
    qeval(qe2('TournamentPlayers(' + id + ')')),
    qeval(qe2('TournamentStandings(' + id + ')')),
    qeval(qe2('TournamentWinner(' + id + ')')),
  ]);
  const playerList = players ? players.split(',').filter(Boolean) : [];
  const standingRows = standings ? standings.split(';').filter(Boolean).map(row => {
    const [addr, wins] = row.split(':');
    return { addr, wins: Number(wins) };
  }) : [];
  return { id, name, creator, status, statusStr, maxPlayers, playerCount, players: playerList, standings: standingRows, winner };
}
async function fetchTournamentList() {
  const [count, ids] = await Promise.all([
    qeval(qe2('TournamentCount()')),
    qeval(qe2('Tournaments()')),
  ]);
  const arr = ids ? ids.split(',').map(Number).filter(n => n > 0) : [];
  const list = await Promise.all(arr.map(id => fetchTournament(id).catch(() => null)));
  return { count, tournaments: list.filter(Boolean) };
}

/* ================= Adena wallet ================= */
const wallet = { address: null, chainId: null, connected: false };
function adena() { return (typeof window !== 'undefined' && window.adena) || null; }
function adenaDetected() { return !!adena(); }

async function connectWallet() {
  const a = adena();
  if (!a) {
    showBanner('Adena wallet not found in this browser. Install the <a href="' + ADENA_INSTALL_URL + '" target="_blank" rel="noopener">Adena extension ↗</a>, create or import a wallet, fund it with testnet GNOT from the <a href="https://faucet.gno.land" target="_blank" rel="noopener">faucet ↗</a>, then reload this page. You can still watch every game without a wallet.', true);
    return false;
  }
  try {
    const res = await a.AddEstablish('Tavern Reversi');
    if (res.status !== 'success') throw new Error(res.message || 'connection rejected');
    const acc = await a.GetAccount();
    if (acc.status !== 'success' || !acc.data) throw new Error(acc.message || 'no account returned');
    wallet.address = acc.data.address;
    wallet.chainId = acc.data.chainId;
    wallet.connected = true;
    renderWalletUI();
    if (wallet.chainId !== CHAIN_ID) {
      showBanner('Adena is on chain <b>' + esc(wallet.chainId) + '</b>, but Tavern Reversi lives on <b>' + CHAIN_ID + '</b> (Onyx testnet). Use the “Switch to Onyx” button in the wallet bar.', true);
    } else {
      hideBanner();
      toast('Connected as ' + shortAddr(wallet.address));
    }
    route(); // re-render the current view (lobby "Your tables", game actions, …)
    if (typeof a.On === 'function') {
      a.On('changedAccount', () => { wallet.connected = false; wallet.address = null; renderWalletUI(); route(); });
      a.On('changedNetwork', () => { connectWallet().catch(() => {}); });
    }
    return true;
  } catch (e) {
    toast('Adena connection failed: ' + (e && e.message ? e.message : e));
    return false;
  }
}
async function switchToOnyx() {
  const a = adena();
  if (!a) return;
  try {
    const res = await a.SwitchNetwork(CHAIN_ID);
    if (res.status !== 'success') {
      // Network may not be added yet — add it, then switch.
      const add = await a.AddNetwork({ chainId: CHAIN_ID, chainName: 'Onyx Testnet', rpcUrl: RPC_URL });
      if (add.status !== 'success') throw new Error(add.message || 'could not add Onyx network');
      const sw2 = await a.SwitchNetwork(CHAIN_ID);
      if (sw2.status !== 'success') throw new Error(sw2.message || 'could not switch network');
    }
    await connectWallet();
  } catch (e) {
    toast('Could not switch Adena to Onyx: ' + (e && e.message ? e.message : e));
  }
}
function renderWalletUI() {
  const btn = $('#wallet-btn');
  const addrEl = $('#wallet-addr');
  if (wallet.connected && wallet.address) {
    btn.textContent = wallet.chainId === CHAIN_ID ? 'Connected ✓' : 'Switch to Onyx';
    btn.onclick = wallet.chainId === CHAIN_ID ? () => toast('Already connected as ' + wallet.address) : switchToOnyx;
    addrEl.textContent = shortAddr(wallet.address);
    addrEl.hidden = false;
    addrEl.title = wallet.address;
  } else {
    btn.textContent = adenaDetected() ? 'Connect Adena' : 'Get Adena';
    btn.onclick = adenaDetected() ? connectWallet : () => window.open(ADENA_INSTALL_URL, '_blank', 'noopener');
    addrEl.hidden = true;
  }
}
/* Build a /vm.m_call message exactly as @gnolang/gno-js-client 1.4.5 defines
   MsgCall: { caller, send: "<amount><denom>" | "", max_deposit, pkg_path, func, args } */
function buildMsgCall(func, args, sendUgnot, pkgpath) {
  return {
    type: '/vm.m_call',
    value: {
      caller: wallet.address,
      send: sendUgnot ? String(sendUgnot) + 'ugnot' : '',
      max_deposit: '',
      pkg_path: pkgpath || PKGPATH_PRIMARY,
      func,
      args: args.map(String),
    },
  };
}
/* Show a human-readable preview, then ask Adena to sign + broadcast.
   pkgpath defaults to the v2 realm; pass PKGPATH_PZ for puzzle solves. */
let pendingTx = null;
function requestTx({ title, func, args, sendUgnot, summary, onSent, pkgpath }) {
  if (!wallet.connected) { toast('Connect Adena first — the button is at the top right.'); return; }
  if (wallet.chainId !== CHAIN_ID) { toast('Switch Adena to the Onyx testnet first.'); return; }
  const pkg = pkgpath || PKGPATH_PRIMARY;
  const realmName = pkg === PKGPATH_PZ ? 'tavern_puzzles' : pkg === PKGPATH ? 'tavern_reversi (v1)' : 'tavern_reversi_v2';
  pendingTx = { func, args, sendUgnot, onSent, pkgpath: pkg };
  const dl = $('#tx-preview');
  dl.innerHTML =
    '<dt>Action</dt><dd><strong>' + esc(title) + '</strong></dd>' +
    '<dt>Realm</dt><dd><code>' + esc(realmName) + '</code></dd>' +
    '<dt>Realm call</dt><dd><code>' + esc(func) + '(' + args.map(a => esc(a)).join(', ') + ')</code></dd>' +
    '<dt>From</dt><dd><code>' + esc(wallet.address) + '</code></dd>' +
    (sendUgnot ? '<dt>Stake sent</dt><dd><strong>' + esc(fmtGnot(sendUgnot)) + '</strong> (' + esc(String(sendUgnot)) + ' ugnot)</dd>' : '<dt>Stake sent</dt><dd>none</dd>') +
    '<dt>Gas</dt><dd>up to 15,000,000 gas · fee 20,000 ugnot (≈ 0.02 GNOT) — a move costs roughly 0.02–0.05 GNOT in fees on testnet</dd>' +
    (summary ? '<dt>Note</dt><dd>' + esc(summary) + '</dd>' : '');
  $('#tx-status').textContent = '';
  $('#tx-status').className = 'tx-status';
  $('#tx-send').disabled = false;
  $('#tx-modal').hidden = false;
}
async function sendPendingTx() {
  if (!pendingTx) return;
  const a = adena();
  const statusEl = $('#tx-status');
  $('#tx-send').disabled = true;
  statusEl.textContent = 'Waiting for Adena — check the extension popup…';
  try {
    const res = await a.DoContract({
      messages: [buildMsgCall(pendingTx.func, pendingTx.args, pendingTx.sendUgnot, pendingTx.pkgpath)],
      gasFee: GAS_FEE_UGNOT,
      gasWanted: GAS_WANTED,
      memo: 'Tavern Reversi: ' + pendingTx.func,
    });
    if (res.status !== 'success') throw new Error(res.message || ('Adena returned ' + res.type));
    const hash = res.data && res.data.hash;
    statusEl.textContent = 'Transaction sent ✓  hash ' + (hash || '(see Adena)') + ' — waiting for the chain…';
    statusEl.className = 'tx-status ok';
    toast('Transaction sent' + (hash ? ': ' + hash : ''));
    const done = pendingTx.onSent;
    pendingTx = null;
    setTimeout(() => { $('#tx-modal').hidden = true; if (done) done(hash); }, 1200);
  } catch (e) {
    statusEl.textContent = 'Failed: ' + (e && e.message ? e.message : e);
    statusEl.className = 'tx-status err';
    $('#tx-send').disabled = false;
  }
}
$('#tx-cancel').addEventListener('click', () => { $('#tx-modal').hidden = true; pendingTx = null; });
$('#tx-send').addEventListener('click', sendPendingTx);

/* ================= board rendering ================= */
function renderBoardInto(container, board, opts) {
  opts = opts || {};
  const legalSet = new Set((opts.legal || []).map(m => m.y * 8 + m.x));
  const last = opts.lastMove; // {x,y} or null
  const prev = opts.prevBoard || null;
  const placed = opts.placed; // {x,y} just placed
  const turnCls = opts.turnColor ? ' board-turn-' + opts.turnColor : '';
  let html = '<div class="board-shell"><div class="ranks" aria-hidden="true">' +
    [8, 7, 6, 5, 4, 3, 2, 1].map(n => '<span>' + n + '</span>').join('') + '</div><div><div class="board' + turnCls + '" role="grid" aria-label="Reversi board">';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i = y * 8 + x;
      const v = board[i];
      const isLegal = legalSet.has(i);
      const isLast = last && last.x === x && last.y === y;
      const flipped = prev && prev[i] !== EMPTY && prev[i] !== v;
      const isPlaced = placed && placed.x === x && placed.y === y;
      const label = coordName(x, y) + (v === BLACK ? ', black disc' : v === WHITE ? ', white disc' : isLegal ? ', legal move' : ', empty');
      html += '<button type="button" class="cell' + (isLegal ? ' legal' : '') + (isLast ? ' last' : '') +
        '" data-x="' + x + '" data-y="' + y + '" role="gridcell" aria-label="' + label + '"' +
        (isLegal && opts.onLegal ? '' : ' tabindex="-1"') + '>';
      if (v !== EMPTY) {
        html += '<span class="disc ' + (v === BLACK ? 'black' : 'white') + (flipped ? ' flipped' : '') + (isPlaced ? ' placed' : '') + '"></span>';
      } else if (isLegal) {
        html += '<span class="hint"></span>';
      }
      html += '</button>';
    }
  }
  html += '</div><div class="coord-row" aria-hidden="true">' + FILES.split('').map(f => '<span>' + f + '</span>').join('') + '</div></div></div>';
  container.innerHTML = html;
  if (opts.onLegal) {
    $$('.cell.legal', container).forEach(cell => {
      cell.addEventListener('click', () => opts.onLegal(Number(cell.dataset.x), Number(cell.dataset.y)));
    });
  }
}
function scoreHtml(color, count, addr, isTurn, label) {
  return '<div class="score' + (isTurn ? ' turn' : '') + '">' +
    '<span class="pip ' + (color === BLACK ? 'black' : 'white') + '" aria-hidden="true"></span>' +
    '<div class="who"><b>' + count + '</b><small>' + esc(label || (color === BLACK ? 'Black' : 'White')) +
    (addr ? ' · ' + esc(shortAddr(addr)) : '') + (isTurn ? ' · to move' : '') + '</small></div></div>';
}

/* ================= router ================= */
let pollTimer = null;
function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
/* Game-link resolution:
 *   #/game/1        → v1 game 1 (the original 60-move match + replay; legacy link, must keep working)
 *   #/game/v1/<id>  → v1 realm explicitly
 *   #/game/v2/<id>  → v2 realm explicitly (all new games live here)
 *   #/game/<id>     → v2 for any id > 1 (v1 only ever had game 1) */
function resolveGameRoute(parts) {
  if (parts[1] === 'v1' && parts[2]) return { id: Number(parts[2]), pkgpath: PKGPATH, gnoweb: GNOWEB_BASE };
  if (parts[1] === 'v2' && parts[2]) return { id: Number(parts[2]), pkgpath: PKGPATH_V2, gnoweb: GNOWEB_V2 };
  const id = Number(parts[1]);
  if (id === 1) return { id, pkgpath: PKGPATH, gnoweb: GNOWEB_BASE };
  return { id, pkgpath: PKGPATH_V2, gnoweb: GNOWEB_V2 };
}
function route() {
  stopPolling();
  const hash = location.hash || '#/';
  const parts = hash.replace(/^#\/?/, '').split('/');
  $$('.topnav a').forEach(a => a.classList.toggle('active', a.dataset.nav === (parts[0] || 'lobby')));
  if (parts[0] === 'game' && parts[1]) {
    const r = resolveGameRoute(parts);
    renderGameView(r.id, r.pkgpath, r.gnoweb);
  }
  else if (parts[0] === 'leaderboard') renderLeaderboardView();
  else if (parts[0] === 'practice') renderPracticeView();
  else if (parts[0] === 'about') renderAboutView();
  else if (parts[0] === 'profile') renderProfileView(parts[1] || (wallet.connected ? wallet.address : null));
  else if (parts[0] === 'puzzle') renderPuzzleView(parts[1] ? Number(parts[1]) : null);
  else if (parts[0] === 'tournaments') renderTournamentsView();
  else renderLobbyView();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

/* ================= lobby ================= */
async function renderLobbyView() {
  const view = $('#view');
  view.innerHTML = '<section class="hero"><h1>Pull up a chair. The board is set.</h1>' +
    '<p class="lede">Tavern Reversi is Reversi played for real on the Gno.land testnet: every disc flip is an on-chain transaction, every win moves your Elo, and every wagered table pays the winner from escrow. Free tables cost nothing but gas.</p>' +
    '<div class="stat-row"><div class="stat"><b id="stat-games">…</b><span>games played</span></div>' +
    '<div class="stat"><b id="stat-open">…</b><span>open tables</span></div>' +
    '<div class="stat"><b id="stat-players">…</b><span>players rated</span></div>' +
    '<div class="stat"><b id="stat-top">…</b><span>top Elo</span></div></div></section>' +
    '<div class="grid-2-wide"><div>' +
    '<h2>🔴 Live at the tavern</h2><p class="muted small" style="margin-top:-6px">Matches in progress right now — pull up a chair and watch, no wallet needed.</p><div id="live-list"><div class="panel empty">Listening for live games…</div></div>' +
    '<h2 style="margin-top:22px">Open tables</h2><div id="open-list"><div class="panel empty">Loading tables…</div></div>' +
    '<h2 style="margin-top:22px">Recent tables</h2><div id="recent-list"><div class="panel empty">Loading…</div></div>' +
    '</div><div><div class="panel"><h2 style="margin-top:0">Open a new table</h2>' +
    '<p class="muted small">You play Black and move first. A challenger joins as White and matches your wager exactly. The pot (2× wager) is held by the realm and paid to the winner — a draw splits it.</p>' +
    '<label for="wager">Wager per player (GNOT, testnet)</label>' +
    '<div class="wager-chips" role="group" aria-label="Wager presets">' +
    ['0', '1', '5', '10'].map((v, i) => '<button type="button" class="chip' + (i === 0 ? ' active' : '') + '" data-wager="' + v + '">' + (v === '0' ? 'Free · 0' : v + ' GNOT') + '</button>').join('') +
    '</div>' +
    '<input id="wager" type="number" min="0" step="0.000001" value="0" inputmode="decimal">' +
    '<p class="small muted">0 = free game. 1 GNOT = 1,000,000 ugnot. The pot is 2× the wager — the winner takes it all, a draw splits it. You’ll also pay ~0.02–0.05 GNOT in gas per move.</p>' +
    '<button id="create-btn" class="btn btn-gold" type="button" style="width:100%;margin-top:10px">Create table (sign with Adena)</button>' +
    '<p id="create-note" class="small muted" style="margin-top:10px">Needs the Adena wallet on the Onyx testnet, funded with testnet GNOT (<a href="https://faucet.gno.land" target="_blank" rel="noopener">faucet ↗</a>). No wallet? You can still watch any game below.</p>' +
    '</div>' +
    '<div class="panel" style="margin-top:18px"><h3 style="margin-top:0">Your tables</h3><div id="my-games"><p class="muted small">Connect Adena to see the tables you’re playing.</p></div></div>' +
    '<div class="panel" style="margin-top:18px"><h3 style="margin-top:0">The first match, on the record</h3>' +
    '<p class="small">Game #1 was played live on Onyx on 7 Dec 2026 — 60 moves, 1 GNOT a side, <strong>White won 41–23</strong>. <a href="#/game/1">Replay all 60 moves →</a></p></div>' +
    '</div></div>';

  $('#create-btn').addEventListener('click', () => {
    const gnot = parseFloat($('#wager').value);
    if (Number.isNaN(gnot) || gnot < 0) { toast('Wager must be 0 or more GNOT.'); return; }
    const ugnot = Math.round(gnot * 1e6);
    if (ugnot > 0 && ugnot < 1) { toast('Wager too small — use at least 0.000001 GNOT.'); return; }
    if (!wallet.connected && !adenaDetected()) {
      showBanner('No Adena wallet detected. Install the <a href="' + ADENA_INSTALL_URL + '" target="_blank" rel="noopener">Adena extension ↗</a> first — or <a href="' + GNOWEB_V2 + '" target="_blank" rel="noopener">open the realm on gnoweb ↗</a> and use its Call tab.', true);
      return;
    }
    if (!wallet.connected) { connectWallet().then(ok => { if (ok) doCreate(ugnot); }); return; }
    doCreate(ugnot);
  });
  function doCreate(ugnot) {
    requestTx({
      title: 'Create a new Reversi table',
      func: 'CreateGame', args: [String(ugnot)], sendUgnot: ugnot,
      summary: ugnot ? 'Your ' + fmtGnot(ugnot) + ' stake is escrowed by the realm until the game ends or you cancel the open table.' : 'Free game — no stake, gas only.',
      onSent: () => { toast('Table created — refreshing the lobby…'); setTimeout(renderLobbyView, 6000); },
    });
  }
  $$('.wager-chips .chip').forEach(chip => chip.addEventListener('click', () => {
    $$('.wager-chips .chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    $('#wager').value = chip.dataset.wager;
    Sound.play('click');
  }));
  $('#wager').addEventListener('input', () => {
    const v = $('#wager').value;
    $$('.wager-chips .chip').forEach(c => c.classList.toggle('active', c.dataset.wager === String(Number(v)) && String(Number(v)) === v));
  });
  loadLobby();
  pollTimer = setInterval(loadLobby, POLL_LOBBY_MS);
  refreshMyGames();

  async function loadLobby() {
    try {
      const list = await fetchGameList();
      setRpcStatus(true);
      $('#stat-games').textContent = list.count;
      $('#stat-open').textContent = list.open.length;
      const lb = await fetchLeaderboard(1).catch(() => []);
      $('#stat-top').textContent = lb.length ? lb[0].elo : '—';
      try { $('#stat-players').textContent = await qeval(qe2('PlayerCount()')); } catch (e) { $('#stat-players').textContent = '—'; }

      // live games feed — active matches, newest first, with a watch link
      const liveEl = $('#live-list');
      if (liveEl) {
        if (!list.active.length) {
          liveEl.innerHTML = '<div class="panel empty">No match in progress right now — open a table and the tavern comes alive.</div>';
        } else {
          const liveCards = await Promise.all(list.active.map(id => fetchGame(id).catch(() => null)));
          liveEl.innerHTML = '<ul class="game-list">' + liveCards.filter(Boolean).map(g => gameCardHtml(g, false, true)).join('') + '</ul>';
        }
      }
      // open tables
      const openEl = $('#open-list');
      if (!list.open.length) {
        openEl.innerHTML = '<div class="panel empty">No open tables right now — be the first to open one. The house is quiet… too quiet.</div>';
      } else {
        const cards = await Promise.all(list.open.map(id => fetchGame(id).catch(() => null)));
        openEl.innerHTML = '<ul class="game-list">' + cards.filter(Boolean).map(g => gameCardHtml(g, true)).join('') + '</ul>';
      }
      // recent tables: newest active + finished, max 6
      const recentIds = [...list.active, ...list.finished].sort((a, b) => b - a).slice(0, 6);
      const recentEl = $('#recent-list');
      if (!recentIds.length) {
        recentEl.innerHTML = '<div class="panel empty">No finished tables yet.</div>';
      } else {
        const cards = await Promise.all(recentIds.map(id => fetchGame(id).catch(() => null)));
        recentEl.innerHTML = '<ul class="game-list">' + cards.filter(Boolean).map(g => gameCardHtml(g, false)).join('') + '</ul>';
      }
    } catch (e) {
      setRpcStatus(false, e && e.message ? e.message : 'fetch failed');
      if ($('#open-list')) $('#open-list').innerHTML = '<div class="panel empty">Couldn’t load the tables — the RPC may be slow. Retrying…</div>';
    }
  }
  async function refreshMyGames() {
    const el = $('#my-games');
    if (!el) return;
    if (!wallet.connected) { el.innerHTML = '<p class="muted small">Connect Adena to see the tables you’re playing.</p>'; return; }
    try {
      const ids = await qeval(qe2('GamesOf("' + wallet.address + '")'));
      const arr = ids ? ids.split(',').map(Number).filter(n => n > 0).sort((a, b) => b - a) : [];
      if (!arr.length) { el.innerHTML = '<p class="muted small">No tables yet — open one above or join an open table.</p>'; return; }
      const cards = await Promise.all(arr.slice(0, 5).map(id => fetchGame(id).catch(() => null)));
      const stats = await fetchPlayerStats(wallet.address).catch(() => null);
      el.innerHTML = (stats ? '<p class="small">Your Elo: <strong>' + stats.elo + '</strong> · ' + stats.wins + 'W / ' + stats.losses + 'L / ' + stats.draws + 'D</p>' : '') +
        '<ul class="game-list">' + cards.filter(Boolean).map(g => gameCardHtml(g, false)).join('') + '</ul>';
    } catch (e) {
      el.innerHTML = '<p class="muted small">Couldn’t load your tables (' + esc(e.message || 'RPC error') + ').</p>';
    }
  }
}
function gameCardHtml(g, showJoin, watchMode) {
  const board = boardFromString(g.boardStr) || initialBoard();
  let mini = '';
  for (let i = 0; i < 64; i++) mini += '<i class="' + (board[i] === BLACK ? 'b' : board[i] === WHITE ? 'w' : '') + '"></i>';
  const gameLink = g.pkgpath === PKGPATH ? '#/game/v1/' + g.id : '#/game/v2/' + g.id;
  const title = g.statusStr === 'finished'
    ? (g.isDraw ? 'Draw' : (g.winner === g.creator ? 'Black wins' : 'White wins')) + ' · ' + g.black + '–' + g.white
    : g.statusStr === 'open' ? 'Waiting for a challenger' : (g.turn === BLACK ? 'Black to move' : 'White to move') + ' · ' + g.black + '–' + g.white;
  const pot = g.wager > 0 ? ' · pot <strong>' + esc(fmtGnot(g.wager * 2)) + '</strong>' : ' · free game';
  const cta = showJoin ? '<span class="btn btn-dark btn-sm">Join table →</span>'
    : watchMode ? '<span class="btn btn-dark btn-sm"><span class="live-dot" aria-hidden="true"></span> Watch live →</span>'
    : '<span class="btn btn-ghost btn-sm">View →</span>';
  return '<li><a class="game-card" href="' + gameLink + '">' +
    '<span class="mini-board" aria-hidden="true">' + mini + '</span>' +
    '<span class="gc-main"><strong>Table #' + g.id + '</strong> <span class="badge ' + g.statusStr + '">' + g.statusStr + '</span>' +
    (g.statusStr === 'active' ? ' <span class="badge live-badge">● live</span>' : '') +
    '<span class="gc-meta" style="display:block">' + esc(title) + '<br>' +
    'Black ' + esc(shortAddr(g.creator)) + ' · White ' + (g.opponent ? esc(shortAddr(g.opponent)) : '—') + '<br>' +
    'Wager ' + esc(fmtGnot(g.wager)) + pot + ' · ' + g.moves + ' moves' +
    (g.lastMove ? ' · last ' + esc(g.lastMove) : '') + '</span></span>' +
    cta +
    '</a></li>';
}

/* ================= game detail ================= */
let gameState = null; // {id, pkgpath, data, replayIndex, replayMoves}
async function renderGameView(id, pkgpath, gnowebBase) {
  pkgpath = pkgpath || PKGPATH_PRIMARY;
  gnowebBase = gnowebBase || GNOWEB_V2;
  const view = $('#view');
  view.innerHTML = '<div class="loading"><div class="spinner"></div><p>Fetching table #' + id + ' from the chain…</p></div>';
  gameState = { id, pkgpath, data: null, replayIndex: null, replayMoves: null, prevBoard: null };
  try {
    const data = await fetchGame(id, pkgpath);
    setRpcStatus(true);
    gameState.data = data;
    renderGame();
    pollTimer = setInterval(refreshGame, POLL_GAME_MS);
  } catch (e) {
    setRpcStatus(false, e && e.message ? e.message : 'fetch failed');
    view.innerHTML = '<div class="panel"><h2>Table #' + id + ' couldn’t be loaded</h2>' +
      '<p>' + esc(e && e.message ? e.message : 'Unknown error') + '</p>' +
      '<p class="muted">The realm only has ' + 'games that exist — this ID may not exist yet, or the RPC is unreachable. ' +
      '<a href="' + gnowebBase + ':' + id + '" target="_blank" rel="noopener">Try the gnoweb page for this table ↗</a> or <a href="#/">back to the lobby</a>.</p></div>';
  }

  async function refreshGame() {
    if (!gameState || gameState.id !== id) return;
    try {
      const data = await fetchGame(id, pkgpath);
      setRpcStatus(true);
      const changed = !gameState.data || data.boardStr !== gameState.data.boardStr || data.status !== gameState.data.status;
      const prevMoves = gameState.data ? gameState.data.moves : 0;
      const prevStatus = gameState.data ? gameState.data.status : null;
      gameState.prevBoard = gameState.data ? boardFromString(gameState.data.boardStr) : null;
      gameState.data = data;
      if (changed) {
        if (data.moves > prevMoves) Sound.play(data.status === 2 ? (data.isDraw ? 'pass' : 'win') : 'flip');
        else if (prevStatus !== null && data.status !== prevStatus) Sound.play('turn');
        renderGame();
      }
    } catch (e) { setRpcStatus(false, e && e.message ? e.message : 'fetch failed'); }
  }

  function renderGame() {
    const g = gameState.data;
    const board = boardFromString(g.boardStr) || initialBoard();
    const isReplay = gameState.replayIndex != null && gameState.replayMoves;
    let dispBoard = board, dispBlack = g.black, dispWhite = g.white, dispTurn = g.turn;
    let lastMoveCoord = g.lastMove || null;
    if (isReplay) {
      dispBoard = initialBoard();
      let turn = BLACK;
      for (let i = 0; i < gameState.replayIndex; i++) {
        const mv = gameState.replayMoves[i];
        const r = applyMove(dispBoard, mv.x, mv.y, turn);
        if (!r) break;
        dispBoard = r.board;
        turn = turn === BLACK ? WHITE : BLACK;
      }
      const c = countDiscs(dispBoard);
      dispBlack = c.black; dispWhite = c.white; dispTurn = turn;
      lastMoveCoord = gameState.replayIndex > 0 ? gameState.replayMoves[gameState.replayIndex - 1].coord : null;
    }
    const last = lastMoveCoord ? { x: FILES.indexOf(lastMoveCoord[0]), y: Number(lastMoveCoord.slice(1)) - 1 } : null;
    const myColor = wallet.connected
      ? (wallet.address === g.creator ? BLACK : wallet.address === g.opponent ? WHITE : null) : null;
    const myTurn = !isReplay && g.statusStr === 'active' && myColor && myColor === g.turn;
    const canJoin = !isReplay && g.statusStr === 'open' && wallet.connected && wallet.address !== g.creator;
    const spectating = !isReplay && g.statusStr === 'active' && !myColor; // watching someone else's match
    const legal = (!isReplay && g.statusStr === 'active') ? g.legal : [];
    const turnName = g.statusStr === 'finished' ? 'Game over' : (g.turn === BLACK ? 'Black to move' : 'White to move');

    let statusLine;
    if (isReplay) {
      statusLine = 'Replay · move ' + gameState.replayIndex + ' of ' + gameState.replayMoves.length;
    } else if (g.statusStr === 'finished') {
      statusLine = g.isDraw ? 'Draw — the pot was split.' : 'Game over';
    } else if (g.statusStr === 'open') {
      statusLine = 'Waiting for a challenger to join as White.';
    } else if (myTurn) {
      statusLine = '<span class="you">Your move</span> — tap a glowing square.';
    } else if (myColor) {
      statusLine = 'Waiting for your opponent…';
    } else if (spectating) {
      statusLine = '<span class="live-dot" aria-hidden="true"></span> Spectating live — ' + turnName.toLowerCase() + '. The board refreshes as they play.';
    } else {
      statusLine = turnName + '.';
    }

    view.innerHTML =
      '<p><a href="#/">← Lobby</a> &nbsp;·&nbsp; <a href="' + gnowebBase + ':' + g.id + '" target="_blank" rel="noopener">View on gnoweb ↗</a></p>' +
      '<div class="grid-2-wide"><div class="board-wrap">' +
      '<div class="scorebar">' +
      scoreHtml(BLACK, dispBlack, g.creator, !isReplay && g.statusStr === 'active' && g.turn === BLACK, 'Black' + (g.creator === wallet.address ? ' (you)' : '')) +
      scoreHtml(WHITE, dispWhite, g.opponent, !isReplay && g.statusStr === 'active' && g.turn === WHITE, 'White' + (g.opponent === wallet.address ? ' (you)' : '')) +
      '</div>' +
      '<div class="pot-banner' + (g.wager > 0 ? '' : ' free') + '" role="status">' +
        '<span class="pot-label">🏆 Pot</span><span class="pot-amount">' + esc(fmtGnot(g.wager * 2)) + '</span>' +
        '<span class="pot-note">' + (g.wager > 0 ? 'winner takes all · draw splits it' : 'free game — glory only, no pot') + '</span>' +
      '</div>' +
      (spectating ? '<p class="spectator-badge">👀 You are spectating — read-only, no wallet needed. <button class="btn btn-ghost btn-sm" id="copy-spectate-link" type="button">Copy link to share</button></p>' : '') +
      '<p class="turn-line">' + statusLine + '</p>' +
      '<div class="board-frame"><div id="board-slot"></div></div>' +
      (g.statusStr === 'finished' && !isReplay ? gameOverHtml(g) : '') +
      '</div><div>' +
      '<div class="panel"><h2 style="margin-top:0">Table #' + g.id + ' <span class="badge ' + g.statusStr + '">' + g.statusStr + '</span></h2>' +
      '<dl class="kv">' +
      '<dt>Black</dt><dd><code>' + esc(g.creator) + '</code>' + (g.creator === wallet.address ? ' (you)' : '') + '</dd>' +
      '<dt>White</dt><dd>' + (g.opponent ? '<code>' + esc(g.opponent) + '</code>' + (g.opponent === wallet.address ? ' (you)' : '') : '<i>waiting for a challenger…</i>') + '</dd>' +
      '<dt>Wager</dt><dd>' + esc(fmtGnot(g.wager)) + ' per player · pot ' + esc(fmtGnot(g.wager * 2)) + '</dd>' +
      '<dt>Moves</dt><dd>' + g.moves + (g.lastMove ? ' · last move ' + esc(g.lastMove) : '') + (g.passCount ? ' · ' + g.passCount + ' pass(es)' : '') + '</dd>' +
      '<dt>Winner</dt><dd>' + (g.statusStr === 'finished' ? (g.isDraw ? 'Draw' : esc(shortAddr(g.winner)) + ' <code>' + esc(g.winner) + '</code>') : '—') + '</dd>' +
      '</dl>' +
      '<div class="share-row"><button class="btn btn-ghost btn-sm" id="copy-link" type="button">🔗 Copy replay link</button>' +
      '<span class="small muted">Share this table — anyone can watch it live or replay it later.</span></div>' +
      '<div id="game-actions"></div>' +
      '<p class="small muted">State is read live from the Onyx RPC and refreshes every few seconds. If the board looks stale, the RPC may be slow — the gnoweb link above always shows the chain’s own view.</p>' +
      '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-top:0">Move history</h3><div id="history-slot"></div></div>' +
      '</div></div>';

    renderBoardInto($('#board-slot'), dispBoard, {
      legal: (myTurn || (!wallet.connected && g.statusStr === 'active')) ? legal : [],
      last,
      turnColor: g.turn === BLACK ? 'black' : 'white',
      prevBoard: gameState.prevBoard,
      onLegal: myTurn ? (x, y) => {
        const r = applyMove(board, x, y, g.turn);
        requestTx({
          title: 'Play ' + coordName(x, y),
          func: 'MakeMove', args: [String(g.id), String(x), String(y)], sendUgnot: 0,
          summary: 'Flips ' + (r ? r.flips.length : '?') + ' disc(s). Table #' + g.id + ', ' + (g.turn === BLACK ? 'Black' : 'White') + ' to move.',
          onSent: () => { toast('Move sent — the board refreshes in a few seconds.'); setTimeout(refreshGame, 6000); },
        });
      } : null,
    });

    // share / replay links — the URL itself is the replay: #/game/v2/<id>
    // (v1 game 1 keeps its legacy link #/game/1)
    const gameLink = pkgpath === PKGPATH ? '#/game/1' : '#/game/v2/' + g.id;
    const shareUrl = location.origin + location.pathname + gameLink;
    const copyBtn = $('#copy-link');
    if (copyBtn) copyBtn.addEventListener('click', () => { Sound.play('click'); copyLinkToClipboard(shareUrl, 'Replay link copied ✓ — share it anywhere.'); });
    const specBtn = $('#copy-spectate-link');
    if (specBtn) specBtn.addEventListener('click', () => { Sound.play('click'); copyLinkToClipboard(shareUrl, 'Spectator link copied ✓ — anyone can watch this match live.'); });

    // actions
    const actions = $('#game-actions');
    let ah = '';
    if (g.statusStr === 'open') {
      if (!wallet.connected) ah += '<p class="small">Connect Adena (top right) to join this table as White.</p>';
      else if (wallet.address === g.creator) ah += '<p class="small">This is your table — waiting for a challenger.</p><button class="btn btn-danger" id="act-cancel" type="button">Cancel table (stake refunded)</button>';
      else ah += '<button class="btn btn-gold" id="act-join" type="button" style="width:100%">Join as White' + (g.wager ? ' — stake ' + fmtGnot(g.wager) : ' — free') + '</button>';
    } else if (g.statusStr === 'active') {
      if (myTurn) {
        ah += '<p class="small"><strong>Your move.</strong> Tap a glowing square on the board. If you have no legal move, the realm passes automatically — but if the chain says you must pass, use the button:</p>' +
          '<button class="btn btn-dark" id="act-pass" type="button">Pass (only if you have no legal move)</button> ';
      } else if (myColor) {
        ah += '<p class="small">Not your turn yet — the board refreshes automatically.</p>';
      } else if (!wallet.connected) {
        ah += '<p class="small">This table is in progress. Connect Adena to play your own games.</p>';
      }
      if (myColor) ah += '<button class="btn btn-danger" id="act-resign" type="button">Resign</button>';
    }
    if (!wallet.connected) {
      ah += '<p class="small" style="margin-top:10px">No wallet? Play this table from gnoweb instead: <a href="' + gnowebBase + ':' + g.id + '" target="_blank" rel="noopener">open the Call tab ↗</a> and call <code>JoinGame</code> / <code>MakeMove</code> there.</p>';
    }
    actions.innerHTML = ah;
    const joinBtn = $('#act-join');
    if (joinBtn) joinBtn.addEventListener('click', () => requestTx({
      title: 'Join table #' + g.id + ' as White',
      func: 'JoinGame', args: [String(g.id)], sendUgnot: g.wager,
      summary: g.wager ? 'Your ' + fmtGnot(g.wager) + ' stake is escrowed; the winner takes the 2× pot.' : 'Free game — no stake, gas only.',
      onSent: () => { toast('Joined — refreshing…'); setTimeout(refreshGame, 6000); },
    }));
    const cancelBtn = $('#act-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', () => requestTx({
      title: 'Cancel table #' + g.id, func: 'CancelGame', args: [String(g.id)], sendUgnot: 0,
      summary: 'Only possible while the table is still open. Your stake is refunded in full.',
      onSent: () => { toast('Table cancelled.'); setTimeout(() => { location.hash = '#/'; }, 4000); },
    }));
    const passBtn = $('#act-pass');
    if (passBtn) passBtn.addEventListener('click', () => requestTx({
      title: 'Pass — table #' + g.id, func: 'Pass', args: [String(g.id)], sendUgnot: 0,
      summary: 'Only valid when you have no legal move; the chain rejects it otherwise (and the gas is still spent).',
      onSent: () => setTimeout(refreshGame, 6000),
    }));
    const resignBtn = $('#act-resign');
    if (resignBtn) resignBtn.addEventListener('click', () => requestTx({
      title: 'Resign — table #' + g.id, func: 'Resign', args: [String(g.id)], sendUgnot: 0,
      summary: 'Your opponent wins immediately and takes the pot. This cannot be undone.',
      onSent: () => setTimeout(refreshGame, 6000),
    }));

    renderHistory();
  }

  function gameOverHtml(g) {
    const winnerName = g.isDraw ? 'It’s a draw' : (g.winner === g.creator ? 'Black wins' : 'White wins');
    const winnerAddr = g.isDraw ? '' : g.winner;
    return '<div class="gameover"><h2>🍻 ' + esc(winnerName) + '!</h2>' +
      '<p class="final-score">Black ' + g.black + ' — ' + g.white + ' White</p>' +
      (g.isDraw ? '<p>The pot was split between both players.</p>'
        : '<p>' + esc(shortAddr(winnerAddr)) + ' takes the pot of ' + esc(fmtGnot(g.wager * 2)) + '.</p>') +
      '<p><a class="btn btn-gold btn-sm" href="#/">Find another table →</a></p></div>';
  }

  async function renderHistory() {
    const slot = $('#history-slot');
    if (!slot) return;
    // Full replay is available for v1 game 1 (reconstructed from its on-chain tx log).
    if (gameState.id === 1 && gameState.pkgpath === PKGPATH) {
      try {
        const res = await fetch('game1-moves.json');
        const data = await res.json();
        gameState.replayMoves = data.moves;
        if (gameState.replayIndex == null) gameState.replayIndex = data.moves.length;
        const idx = gameState.replayIndex;
        let items = '';
        data.moves.forEach((m, i) => {
          items += '<li class="' + (i === idx - 1 ? 'current' : '') + '"><span class="mv-n">' + m.n + '</span>' +
            '<span class="mv-dot ' + (m.color === 'black' ? 'b' : 'w') + '"></span><span>' + m.coord + '</span>' +
            '<span class="muted">+' + m.flips + '</span>' +
            '<a href="' + RPC_URL + '/tx?hash=0x' + b64ToHex(m.tx) + '" target="_blank" rel="noopener" title="Transaction on the RPC">tx ↗</a></li>';
        });
        slot.innerHTML = '<p class="small muted">Full 60-move record, reconstructed from the on-chain transaction log. Step through it — the board on the left follows.</p>' +
          '<div class="replay-controls"><button class="btn btn-dark btn-sm" id="rp-start" type="button">⏮ Start</button>' +
          '<button class="btn btn-dark btn-sm" id="rp-prev" type="button">◀ Prev</button>' +
          '<input id="rp-range" type="range" min="0" max="' + data.moves.length + '" value="' + idx + '" aria-label="Replay position">' +
          '<button class="btn btn-dark btn-sm" id="rp-next" type="button">Next ▶</button>' +
          '<button class="btn btn-dark btn-sm" id="rp-end" type="button">End ⏭</button>' +
          '<span class="small"><strong id="rp-label">' + idx + ' / ' + data.moves.length + '</strong></span></div>' +
          '<ul class="moves-list">' + items + '</ul>';
        const setIdx = v => { gameState.replayIndex = Math.max(0, Math.min(data.moves.length, v)); renderGame(); };
        $('#rp-start').addEventListener('click', () => setIdx(0));
        $('#rp-prev').addEventListener('click', () => setIdx(idx - 1));
        $('#rp-next').addEventListener('click', () => setIdx(idx + 1));
        $('#rp-end').addEventListener('click', () => setIdx(data.moves.length));
        $('#rp-range').addEventListener('input', e => setIdx(Number(e.target.value)));
        // Verify the replay reproduces the exact on-chain final board.
        const replayBoard = initialBoard();
        let turn = BLACK;
        for (const m of data.moves) { const r = applyMove(replayBoard, m.x, m.y, turn); if (!r) break; replayBoard.splice(0, 64, ...r.board); turn = turn === BLACK ? WHITE : BLACK; }
        const ok = boardToString(replayBoard) === gameState.data.boardStr;
        slot.insertAdjacentHTML('beforeend', '<p class="small" style="margin-top:10px">' + (ok
          ? '✓ Replay verified: stepping through all 60 moves reproduces the exact final board stored on-chain.'
          : '⚠ Replay mismatch: the reconstructed moves do not reproduce the on-chain final board — the record may be incomplete.') + '</p>');
      } catch (e) {
        slot.innerHTML = '<p class="muted">Move record unavailable (' + esc(e.message || 'load failed') + ').</p>';
      }
      return;
    }
    slot.innerHTML = '<p class="muted small">The realm stores the current board, the move count (' + gameState.data.moves + ') and the last move' +
      (gameState.data.lastMove ? ' (<strong>' + esc(gameState.data.lastMove) + '</strong>)' : '') +
      ' — but not a full move history, so earlier moves can’t be replayed for this table. (The v1 game #1 is the exception: its 60 moves were recorded from the live match log — <a href="#/game/1">replay it →</a>.)</p>';
  }
}
function b64ToHex(b64) {
  const bin = atob(b64);
  let hex = '';
  for (let i = 0; i < bin.length; i++) hex += bin.charCodeAt(i).toString(16).padStart(2, '0');
  return hex;
}

/* ================= leaderboard ================= */
async function renderLeaderboardView() {
  const view = $('#view');
  view.innerHTML = '<h1>Leaderboard</h1><p class="muted">Elo ratings, live from the realm. Everyone starts at 1000; K-factor 32; updated at the end of every finished game.</p><div id="lb-slot"><div class="panel empty">Loading the standings…</div></div>';
  try {
    const rows = await fetchLeaderboard(0);
    setRpcStatus(true);
    const slot = $('#lb-slot');
    if (!rows.length) { slot.innerHTML = '<div class="panel empty">No rated players yet — be the first to finish a game.</div>'; return; }
    const medals = ['🥇', '🥈', '🥉'];
    slot.innerHTML = '<div class="panel"><table class="board-table"><thead><tr><th>#</th><th>Player</th><th class="num">Elo</th><th class="num">W</th><th class="num">L</th><th class="num">D</th><th class="num">Games</th></tr></thead><tbody>' +
      rows.map(r => '<tr class="' + (wallet.address === r.addr ? 'me' : '') + '"><td class="rank-medal">' + (medals[r.rank - 1] || r.rank) + '</td>' +
        '<td><a href="#/profile/' + esc(r.addr) + '"><code>' + esc(shortAddr(r.addr)) + '</code></a>' + (wallet.address === r.addr ? ' (you)' : '') + '<br><span class="muted small">' + esc(r.addr) + '</span></td>' +
        '<td class="num"><strong>' + r.elo + '</strong></td><td class="num">' + r.wins + '</td><td class="num">' + r.losses + '</td><td class="num">' + r.draws + '</td><td class="num">' + (r.wins + r.losses + r.draws) + '</td></tr>').join('') +
      '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:12px">Live from the v2 realm — every finished game moves Elo (K=32). Click a player to see their full profile: match history, Elo curve and achievements. The original v1 leaderboard (game #1, winner 1000 → 1016) lives on at <a href="' + GNOWEB_BASE + '" target="_blank" rel="noopener">gnoweb ↗</a>.</p>';
  } catch (e) {
    setRpcStatus(false, e && e.message ? e.message : 'fetch failed');
    $('#lb-slot').innerHTML = '<div class="panel empty">Couldn’t load the leaderboard — the RPC may be slow. Retrying on next visit.</div>';
  }
}

/* ================= player profile ================= */
function eloSparkline(values) {
  if (!values || values.length === 0) return '<p class="muted small">No rated games yet — Elo starts at 1000.</p>';
  if (values.length === 1) return '<p class="small">Elo after 1 game: <strong>' + values[0] + '</strong> (started at 1000).</p>';
  const w = 260, h = 64, pad = 8;
  const min = Math.min(1000, ...values) - 10, max = Math.max(1000, ...values) + 10;
  const px = i => pad + (i * (w - 2 * pad)) / (values.length - 1);
  const py = v => h - pad - ((v - min) / (max - min)) * (h - 2 * pad);
  const pts = values.map((v, i) => px(i).toFixed(1) + ',' + py(v).toFixed(1)).join(' ');
  const y1000 = py(1000);
  return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Elo history: ' + values.join(', ') + '">' +
    '<line x1="' + pad + '" y1="' + y1000 + '" x2="' + (w - pad) + '" y2="' + y1000 + '" stroke="#b49b6b" stroke-dasharray="3 3" />' +
    '<polyline points="' + pts + '" fill="none" stroke="#a97b2f" stroke-width="2.5" />' +
    values.map((v, i) => '<circle cx="' + px(i) + '" cy="' + py(v) + '" r="3.5" fill="#d4a24e" stroke="#2b1d10" />').join('') +
    '</svg><p class="small muted">Elo after each finished game (dashed line = 1000 start). Latest: <strong>' + values[values.length - 1] + '</strong> · peak ' + Math.max(...values) + ' · low ' + Math.min(...values) + '</p>';
}
async function renderProfileView(addr) {
  const view = $('#view');
  view.innerHTML = '<h1>Player profile</h1>' +
    '<div class="panel"><label for="profile-addr">Gno address (g1…)</label>' +
    '<div class="profile-lookup"><input id="profile-addr" type="text" placeholder="g1…" value="' + esc(addr || '') + '" spellcheck="false">' +
    '<button id="profile-go" class="btn btn-gold" type="button">Look up</button></div>' +
    (wallet.connected ? '<p class="small">Your address: <a href="#/profile/' + esc(wallet.address) + '">' + esc(shortAddr(wallet.address)) + '</a> · <a href="#/leaderboard">back to the leaderboard →</a></p>' : '<p class="small muted">Connect Adena to jump straight to your own profile.</p>') +
    '</div><div id="profile-slot" style="margin-top:18px">' + (addr ? '<div class="panel empty">Loading the profile…</div>' : '<div class="panel empty">Enter an address above — or pick a player from the <a href="#/leaderboard">leaderboard</a>.</div>') + '</div>';
  $('#profile-go').addEventListener('click', () => {
    const a = $('#profile-addr').value.trim();
    if (!/^g1[0-9a-z]{38}$/.test(a)) { toast('That doesn’t look like a Gno address (g1 + 38 characters).'); return; }
    location.hash = '#/profile/' + a;
  });
  $('#profile-addr').addEventListener('keydown', e => { if (e.key === 'Enter') $('#profile-go').click(); });
  if (!addr) return;
  const slot = $('#profile-slot');
  try {
    const p = await fetchPlayerProfile(addr);
    setRpcStatus(true);
    const allIds = Object.keys(ACHIEVEMENTS);
    const achHtml = allIds.map(id => {
      const meta = ACHIEVEMENTS[id];
      const got = p.achievements.includes(id);
      return '<div class="ach ' + (got ? 'unlocked' : 'locked') + '" title="' + esc(meta.desc) + '">' +
        '<span class="ach-icon" aria-hidden="true">' + meta.icon + '</span>' +
        '<b>' + esc(meta.label) + '</b><small>' + esc(meta.desc) + '</small>' +
        (got ? '<span class="ach-got">✓ unlocked</span>' : '<span class="ach-got">locked</span>') + '</div>';
    }).join('');
    const matchRows = p.matches.length ? p.matches.slice().reverse().map(m => {
      const resCls = m.result === 'win' ? 'res-win' : m.result === 'loss' ? 'res-loss' : 'res-draw';
      return '<tr><td><a href="#/game/v2/' + m.gameID + '">#' + m.gameID + '</a></td>' +
        '<td><a href="#/profile/' + esc(m.opponent) + '"><code>' + esc(shortAddr(m.opponent)) + '</code></a></td>' +
        '<td><span class="badge ' + resCls + '">' + esc(m.result) + '</span></td>' +
        '<td class="num">' + m.myScore + '–' + m.oppScore + '</td>' +
        '<td class="num">' + (m.wager ? esc(fmtGnot(m.wager)) : 'free') + '</td>' +
        '<td class="num">' + m.eloAfter + '</td></tr>';
    }).join('') : '';
    slot.innerHTML = '<div class="grid-2-wide"><div>' +
      '<div class="panel"><h2 style="margin-top:0"><code>' + esc(shortAddr(p.addr)) + '</code>' + (wallet.address === p.addr ? ' <span class="badge active">you</span>' : '') + '</h2>' +
      '<p class="small muted" style="word-break:break-all">' + esc(p.addr) + '</p>' +
      '<div class="stat-row"><div class="stat"><b>' + p.elo + '</b><span>Elo</span></div>' +
      '<div class="stat"><b>' + p.wins + '–' + p.losses + '–' + p.draws + '</b><span>W–L–D</span></div>' +
      '<div class="stat"><b>' + p.games + '</b><span>games</span></div>' +
      '<div class="stat"><b>' + p.streak + '</b><span>win streak (best ' + p.bestStreak + ')</span></div></div>' +
      '<h3>Elo history</h3>' + eloSparkline(p.eloHistory) +
      '</div>' +
      '<div class="panel" style="margin-top:18px"><h3 style="margin-top:0">Match history</h3>' +
      (matchRows ? '<table class="board-table"><thead><tr><th>Game</th><th>Opponent</th><th>Result</th><th class="num">Score</th><th class="num">Wager</th><th class="num">Elo after</th></tr></thead><tbody>' + matchRows + '</tbody></table>'
        : '<p class="muted">No finished games yet — open a table in the <a href="#/">lobby</a> and the history starts here.</p>') +
      '</div></div>' +
      '<div><div class="panel"><h3 style="margin-top:0">Achievements · ' + p.achievements.length + ' of ' + allIds.length + '</h3>' +
      '<div class="ach-grid">' + achHtml + '</div>' +
      '<p class="small muted">Achievements are computed on-chain from the match record and streaks, so they can never drift out of sync with history. They live in the v2 realm — <a href="' + GNOWEB_V2 + '" target="_blank" rel="noopener">tavern_reversi_v2 on gnoweb ↗</a>.</p>' +
      '</div></div></div>';
  } catch (e) {
    setRpcStatus(false, e && e.message ? e.message : 'fetch failed');
    slot.innerHTML = '<div class="panel empty">Couldn’t load this profile (' + esc(e.message || 'RPC error') + ').</div>';
  }
}

/* ================= puzzle of the day ================= */
async function renderPuzzleView(id) {
  const view = $('#view');
  view.innerHTML = '<h1>🧩 Puzzle of the day</h1>' +
    '<p class="muted">One board, one best move. Find the move that flips the most discs — the realm verifies your answer on-chain. A new puzzle every day, rotating through the set automatically.</p>' +
    '<div id="puzzle-slot"><div class="panel empty">Fetching today’s puzzle…</div></div>' +
    '<div class="grid-2" style="margin-top:18px"><div class="panel"><h3 style="margin-top:0">Top solvers</h3><div id="puzzle-lb"><p class="muted small">Loading…</p></div></div>' +
    '<div class="panel"><h3 style="margin-top:0">All puzzles</h3><div id="puzzle-list"><p class="muted small">Loading…</p></div></div></div>';
  try {
    const todayId = id || await qeval(qep('TodayPuzzle()'));
    const pz = await fetchPuzzle(todayId);
    setRpcStatus(true);
    let solved = false, solution = '';
    if (wallet.connected) {
      try {
        solved = await qeval(qep('HasSolved("' + wallet.address + '",' + pz.id + ')'));
        if (solved) solution = await qeval(qep('PuzzleSolution(' + pz.id + ',"' + wallet.address + '")'));
      } catch (e) { /* treat as unsolved */ }
    }
    const board = boardFromString(pz.board) || initialBoard();
    const slot = $('#puzzle-slot');
    slot.innerHTML = '<div class="grid-2-wide"><div class="board-wrap">' +
      '<div class="scorebar">' +
      scoreHtml(pz.side, countDiscs(board)[pz.side === BLACK ? 'black' : 'white'], null, true, (pz.side === BLACK ? 'Black' : 'White') + ' to move') +
      '<div class="score"><div class="who"><b>🎯 ' + pz.expectedFlips + '</b><small>discs — the best move flips this many</small></div></div></div>' +
      '<p class="turn-line">Puzzle #' + pz.id + (id ? '' : ' · today’s puzzle') + ' — ' + esc(pz.sideStr) + ' to move · ' + pz.legal.length + ' legal moves</p>' +
      '<div class="board-frame"><div id="puzzle-board"></div></div>' +
      (solved
        ? '<div class="gameover"><h2>✅ Solved!</h2><p>You found it — the best move was <strong>' + esc(solution) + '</strong> (' + pz.expectedFlips + ' flips).</p><p><a href="#/puzzle">Try tomorrow’s puzzle →</a></p></div>'
        : wallet.connected
          ? '<p class="small muted" style="text-align:center">Tap a glowing square to submit that move on-chain. A legal but weaker move counts as an attempt — you can try again.</p>'
          : '<p class="small muted" style="text-align:center">Connect Adena (top right) to submit your answer on-chain. The board and hints are free to study without a wallet.</p>') +
      '</div><div><div class="panel"><h2 style="margin-top:0">Puzzle #' + pz.id + '</h2>' +
      '<dl class="kv"><dt>Side to move</dt><dd>' + esc(pz.sideStr) + '</dd>' +
      '<dt>Best move flips</dt><dd>' + pz.expectedFlips + ' discs (the target — the move itself is never shown before you solve it)</dd>' +
      '<dt>Legal moves</dt><dd>' + pz.legal.map(m => m.name).join(', ') + '</dd>' +
      '<dt>Solved by</dt><dd>' + pz.solvers + ' player(s) · ' + pz.attempts + ' attempt(s) so far</dd>' +
      '<dt>Realm</dt><dd><a href="' + GNOWEB_PZ + '" target="_blank" rel="noopener">tavern_puzzles on gnoweb ↗</a></dd></dl>' +
      '<p class="small muted">How solving works: <code>SolvePuzzle(id, x, y)</code> returns <code>true</code> when your move flips at least as many discs as the best move — the solve is recorded on-chain. A legal but weaker move returns <code>false</code> and still counts as an attempt. Illegal moves are rejected by the chain (and the gas is still spent — use the glowing squares).</p>' +
      '</div></div></div>';
    renderBoardInto($('#puzzle-board'), board, {
      legal: solved ? [] : pz.legal,
      turnColor: pz.sideStr,
      onLegal: (!solved && wallet.connected) ? (x, y) => {
        requestTx({
          title: 'Solve puzzle #' + pz.id + ' with ' + coordName(x, y),
          func: 'SolvePuzzle', args: [String(pz.id), String(x), String(y)], sendUgnot: 0,
          pkgpath: PKGPATH_PZ,
          summary: 'The best move flips ' + pz.expectedFlips + ' discs. If your move flips that many, the solve is recorded; a weaker legal move is recorded as an attempt and you can try again.',
          onSent: () => { toast('Solution sent — checking the chain…'); setTimeout(() => renderPuzzleView(pz.id), 6000); },
        });
      } : null,
    });
    // solvers leaderboard
    try {
      const lb = await fetchPuzzleLeaderboard(10);
      const lbEl = $('#puzzle-lb');
      if (lbEl) lbEl.innerHTML = lb.length
        ? '<table class="board-table"><thead><tr><th>#</th><th>Player</th><th class="num">Solved</th></tr></thead><tbody>' +
          lb.map(r => '<tr class="' + (wallet.address === r.addr ? 'me' : '') + '"><td class="rank-medal">' + r.rank + '</td><td><a href="#/profile/' + esc(r.addr) + '"><code>' + esc(shortAddr(r.addr)) + '</code></a></td><td class="num"><strong>' + r.solved + '</strong></td></tr>').join('') + '</tbody></table>'
        : '<p class="muted small">No solvers yet — be the first.</p>';
    } catch (e) { const lbEl = $('#puzzle-lb'); if (lbEl) lbEl.innerHTML = '<p class="muted small">Couldn’t load the solvers leaderboard.</p>'; }
    // all puzzles list
    try {
      const count = await qeval(qep('PuzzleCount()'));
      const rows = await Promise.all(Array.from({ length: count }, (_, i) => i + 1).map(async pid => {
        const [side, flips, solvers] = await Promise.all([
          qeval(qep('PuzzleSideString(' + pid + ')')),
          qeval(qep('PuzzleExpectedFlips(' + pid + ')')),
          qeval(qep('PuzzleSolvers(' + pid + ')')),
        ]);
        return { pid, side, flips, solvers };
      }));
      const listEl = $('#puzzle-list');
      if (listEl) listEl.innerHTML = '<table class="board-table"><thead><tr><th>#</th><th>To move</th><th class="num">Best flips</th><th class="num">Solvers</th></tr></thead><tbody>' +
        rows.map(r => '<tr' + (r.pid === pz.id ? ' class="me"' : '') + '><td><a href="#/puzzle/' + r.pid + '">#' + r.pid + '</a>' + (r.pid === todayId && !id ? ' ★ today' : '') + '</td><td>' + esc(r.side) + '</td><td class="num">' + r.flips + '</td><td class="num">' + r.solvers + '</td></tr>').join('') + '</tbody></table>';
    } catch (e) { const listEl = $('#puzzle-list'); if (listEl) listEl.innerHTML = '<p class="muted small">Couldn’t load the puzzle list.</p>'; }
  } catch (e) {
    setRpcStatus(false, e && e.message ? e.message : 'fetch failed');
    $('#puzzle-slot').innerHTML = '<div class="panel empty">Couldn’t load the puzzle (' + esc(e.message || 'RPC error') + ').</div>';
  }
}

/* ================= tournaments (registry only — no bracket engine) ================= */
async function renderTournamentsView() {
  const view = $('#view');
  view.innerHTML = '<h1>🏆 Tournaments</h1>' +
    '<p class="muted">Named events with a standings book. The creator records results round by round and declares a winner at the end. A tournament holds <strong>no funds</strong> and runs no games itself — play your matches at the tables in the <a href="#/">lobby</a>, then record the results here.</p>' +
    '<div class="panel"><h3 style="margin-top:0">Create a tournament</h3>' +
    '<label for="tourney-name">Name</label><input id="tourney-name" type="text" placeholder="e.g. Friday Night Tavern Cup" maxlength="80">' +
    '<label for="tourney-max">Max players (2–64)</label><input id="tourney-max" type="number" min="2" max="64" value="8">' +
    '<button id="tourney-create" class="btn btn-gold" type="button" style="margin-top:12px">Create tournament (sign with Adena)</button>' +
    '<p class="small muted">You’re auto-registered as player 1. Others join while it’s registering; you start it once at least 2 players have joined.</p></div>' +
    '<div id="tourney-list" style="margin-top:18px"><div class="panel empty">Loading tournaments…</div></div>';
  $('#tourney-create').addEventListener('click', () => {
    const name = $('#tourney-name').value.trim();
    const max = Number($('#tourney-max').value);
    if (!name) { toast('Give the tournament a name first.'); return; }
    if (!Number.isInteger(max) || max < 2 || max > 64) { toast('Max players must be between 2 and 64.'); return; }
    if (!wallet.connected && !adenaDetected()) { toast('Install Adena first — or join an existing tournament from gnoweb.'); return; }
    if (!wallet.connected) { connectWallet().then(ok => { if (ok) doCreate(); }); return; }
    doCreate();
    function doCreate() {
      requestTx({
        title: 'Create tournament "' + name + '"',
        func: 'CreateTournament', args: [name, String(max)], sendUgnot: 0,
        summary: 'Max ' + max + ' players. You are auto-registered as player 1; the tournament holds no funds.',
        onSent: () => { toast('Tournament created — refreshing…'); setTimeout(renderTournamentsView, 6000); },
      });
    }
  });
  try {
    const { count, tournaments } = await fetchTournamentList();
    setRpcStatus(true);
    const listEl = $('#tourney-list');
    if (!count) { listEl.innerHTML = '<div class="panel empty">No tournaments yet — create the first one above.</div>'; return; }
    listEl.innerHTML = tournaments.map(t => {
      const isCreator = wallet.connected && wallet.address === t.creator;
      const isPlayer = wallet.connected && t.players.includes(wallet.address);
      const standingsRows = t.standings.map(s => '<tr class="' + (wallet.address === s.addr ? 'me' : '') + '"><td><a href="#/profile/' + esc(s.addr) + '"><code>' + esc(shortAddr(s.addr)) + '</code></a></td><td class="num"><strong>' + s.wins + '</strong></td></tr>').join('');
      let actions = '';
      if (t.statusStr === 'registering' && wallet.connected && !isPlayer && t.playerCount < t.maxPlayers) {
        actions += '<button class="btn btn-gold btn-sm" data-join="' + t.id + '" type="button">Join tournament</button> ';
      }
      if (t.statusStr === 'registering' && isCreator && t.playerCount >= 2) {
        actions += '<button class="btn btn-dark btn-sm" data-start="' + t.id + '" type="button">Start tournament</button> ';
      }
      if (t.statusStr === 'registering' && wallet.connected && !isPlayer) {
        actions += '<span class="small muted">Registering — ' + t.playerCount + ' of ' + t.maxPlayers + ' players in.</span>';
      }
      if (t.statusStr === 'active' && isCreator) {
        actions += '<p class="small" style="margin-top:10px">Record a result: <select id="rec-a-' + t.id + '">' + t.players.map(p => '<option value="' + esc(p) + '">' + esc(shortAddr(p)) + '</option>').join('') + '</select> beat ' +
          '<select id="rec-b-' + t.id + '">' + t.players.map(p => '<option value="' + esc(p) + '">' + esc(shortAddr(p)) + '</option>').join('') + '</select> — winner ' +
          '<select id="rec-w-' + t.id + '">' + t.players.map(p => '<option value="' + esc(p) + '">' + esc(shortAddr(p)) + '</option>').join('') + '</select> ' +
          '<button class="btn btn-dark btn-sm" data-record="' + t.id + '" type="button">Record</button></p>' +
          '<p class="small">Finish: winner <select id="fin-w-' + t.id + '">' + t.players.map(p => '<option value="' + esc(p) + '">' + esc(shortAddr(p)) + '</option>').join('') + '</select> ' +
          '<button class="btn btn-gold btn-sm" data-finish="' + t.id + '" type="button">Declare winner &amp; finish</button></p>';
      }
      return '<div class="panel" style="margin-bottom:18px"><h2 style="margin-top:0">' + esc(t.name) + ' <span class="badge ' + (t.statusStr === 'finished' ? 'finished' : t.statusStr === 'active' ? 'active' : 'open') + '">' + t.statusStr + '</span></h2>' +
        '<p class="small muted">Tournament #' + t.id + ' · created by <a href="#/profile/' + esc(t.creator) + '"><code>' + esc(shortAddr(t.creator)) + '</code></a>' +
        (t.winner ? ' · 🏆 winner <a href="#/profile/' + esc(t.winner) + '"><code>' + esc(shortAddr(t.winner)) + '</code></a>' : '') + '</p>' +
        '<p class="small">Players (' + t.playerCount + '/' + t.maxPlayers + '): ' + t.players.map(p => '<a href="#/profile/' + esc(p) + '"><code>' + esc(shortAddr(p)) + '</code></a>').join(', ') + '</p>' +
        (standingsRows ? '<table class="board-table"><thead><tr><th>Player</th><th class="num">Wins</th></tr></thead><tbody>' + standingsRows + '</tbody></table>' : '<p class="muted small">No results recorded yet.</p>') +
        (actions ? '<div style="margin-top:12px">' + actions + '</div>' : '') +
        '</div>';
    }).join('');
    $$('#tourney-list [data-join]').forEach(b => b.addEventListener('click', () => requestTx({
      title: 'Join tournament #' + b.dataset.join, func: 'JoinTournament', args: [b.dataset.join], sendUgnot: 0,
      summary: 'Registers you as a player. No stake — tournaments hold no funds.',
      onSent: () => setTimeout(renderTournamentsView, 6000),
    })));
    $$('#tourney-list [data-start]').forEach(b => b.addEventListener('click', () => requestTx({
      title: 'Start tournament #' + b.dataset.start, func: 'StartTournament', args: [b.dataset.start], sendUgnot: 0,
      summary: 'Registering → active. Only the creator can start it.',
      onSent: () => setTimeout(renderTournamentsView, 6000),
    })));
    $$('#tourney-list [data-record]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.record;
      const a = $('#rec-a-' + id).value, bb = $('#rec-b-' + id).value, w = $('#rec-w-' + id).value;
      if (a === bb) { toast('A player can’t play themself.'); return; }
      if (w !== a && w !== bb) { toast('The winner must be one of the two players.'); return; }
      requestTx({
        title: 'Record result — tournament #' + id, func: 'RecordTournamentResult',
        args: [id, a, bb, w], sendUgnot: 0,
        summary: shortAddr(a) + ' vs ' + shortAddr(bb) + ', winner ' + shortAddr(w) + '. Only the creator records results.',
        onSent: () => setTimeout(renderTournamentsView, 6000),
      });
    }));
    $$('#tourney-list [data-finish]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.finish;
      const w = $('#fin-w-' + id).value;
      requestTx({
        title: 'Finish tournament #' + id, func: 'FinishTournament', args: [id, w], sendUgnot: 0,
        summary: 'Declares ' + shortAddr(w) + ' the winner and closes the tournament. Only the creator.',
        onSent: () => setTimeout(renderTournamentsView, 6000),
      });
    }));
  } catch (e) {
    setRpcStatus(false, e && e.message ? e.message : 'fetch failed');
    $('#tourney-list').innerHTML = '<div class="panel empty">Couldn’t load the tournaments (' + esc(e.message || 'RPC error') + ').</div>';
  }
}

/* ================= practice table (off-chain) ================= */
let practice = null;
function renderPracticeView() {
  const view = $('#view');
  practice = { board: initialBoard(), turn: BLACK, human: BLACK, vsAI: true, level: 'medium', over: false, last: null, prev: null, history: [] };
  view.innerHTML = '<h1>Practice table</h1>' +
    '<p class="muted">Off-chain, just for fun — nothing here touches the chain or your wallet. Learn the ropes, then take a seat at a real table in the <a href="#/">lobby</a>.</p>' +
    '<div class="grid-2-wide"><div class="board-wrap">' +
    '<div class="scorebar" id="pr-scores"></div>' +
    '<p class="turn-line" id="pr-turn"></p>' +
    '<div class="board-frame"><div id="pr-board"></div></div>' +
    '<div id="pr-over"></div></div>' +
    '<div><div class="panel"><h3 style="margin-top:0">Settings</h3>' +
    '<label><input type="radio" name="pr-mode" value="ai" checked> Play White vs the house (you are Black, first move)</label>' +
    '<label><input type="radio" name="pr-mode" value="ai-white"> Play Black vs the house (you are White)</label>' +
    '<label><input type="radio" name="pr-mode" value="2p"> Two players, same screen</label>' +
    '<label for="pr-level">House difficulty</label>' +
    '<div class="wager-chips" id="pr-level-chips" role="group" aria-label="Practice difficulty">' +
    '<button type="button" class="chip" data-level="easy">😊 Easy</button>' +
    '<button type="button" class="chip active" data-level="medium">🙂 Medium</button>' +
    '<button type="button" class="chip" data-level="hard">😤 Hard</button></div>' +
    '<p class="small muted" id="pr-level-desc">Medium — positional play: corners are gold, squares next to empty corners are traps.</p>' +
    '<button class="btn btn-gold" id="pr-new" type="button" style="margin-top:12px">New game</button>' +
    '<h3>How Reversi works</h3><ol class="steps">' +
    '<li>Black moves first. Place a disc on an empty square so that it traps one or more enemy discs in a straight line (any of the 8 directions) between your new disc and one you already own.</li>' +
    '<li>Every trapped disc flips to your colour. A move that flips nothing is illegal — glowing squares are your legal moves.</li>' +
    '<li>If you have no legal move, you pass. When neither side can move, the game ends and the most discs wins.</li>' +
    '<li>Corners can never be flipped — they’re the most valuable squares on the board.</li></ol>' +
    '<p class="small muted">On-chain, the same rules are enforced by the realm — an illegal move is rejected by the chain (and the gas is still spent, so check the glow first).</p>' +
    '</div></div></div>';
  const LEVEL_DESC = {
    easy: 'Easy — the house plays mostly at random with a slight positional nudge. A good first game.',
    medium: 'Medium — positional play: corners are gold, squares next to empty corners are traps.',
    hard: 'Hard — positional play plus a 1-ply search: it thinks about your best reply before moving, guards its corners, and counts discs in the endgame.',
  };
  $$('#pr-level-chips .chip').forEach(chip => chip.addEventListener('click', () => {
    $$('#pr-level-chips .chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    practice.level = chip.dataset.level;
    const d = $('#pr-level-desc'); if (d) d.textContent = LEVEL_DESC[practice.level];
    Sound.play('click');
    newPractice();
  }));
  $$('input[name="pr-mode"]').forEach(r => r.addEventListener('change', () => {
    if (r.value === 'ai') { practice.vsAI = true; practice.human = BLACK; }
    else if (r.value === 'ai-white') { practice.vsAI = true; practice.human = WHITE; }
    else { practice.vsAI = false; practice.human = null; }
    newPractice();
  }));
  $('#pr-new').addEventListener('click', newPractice);
  drawPractice();
  function newPractice() {
    practice = { board: initialBoard(), turn: BLACK, human: practice.human, vsAI: practice.vsAI, level: practice.level || 'medium', over: false, last: null, prev: null, history: [] };
    $('#pr-over').innerHTML = '';
    drawPractice();
    maybeAIMove();
  }
  function drawPractice() {
    const c = countDiscs(practice.board);
    const legal = practice.over ? [] : legalMoves(practice.board, practice.turn);
    $('#pr-scores').innerHTML =
      scoreHtml(BLACK, c.black, null, !practice.over && practice.turn === BLACK, 'Black' + (practice.vsAI ? (practice.human === BLACK ? ' (you)' : ' (house)') : '')) +
      scoreHtml(WHITE, c.white, null, !practice.over && practice.turn === WHITE, 'White' + (practice.vsAI ? (practice.human === WHITE ? ' (you)' : ' (house)') : ''));
    $('#pr-turn').innerHTML = practice.over
      ? (c.black === c.white ? 'Draw!' : (c.black > c.white ? 'Black wins' : 'White wins') + ' — ' + Math.max(c.black, c.white) + ' to ' + Math.min(c.black, c.white))
      : (practice.turn === BLACK ? 'Black' : 'White') + ' to move' + (legal.length ? ' · ' + legal.length + ' legal move' + (legal.length > 1 ? 's' : '') : ' · no legal move — passing…');
    renderBoardInto($('#pr-board'), practice.board, {
      legal: (practice.vsAI ? practice.turn === practice.human : true) ? legal : [],
      last: practice.last, prevBoard: practice.prev,
      turnColor: practice.turn === BLACK ? 'black' : 'white',
      onLegal: (x, y) => { if (practice.over) return; doPracticeMove(x, y); },
    });
    if (practice.over) {
      const winner = c.black === c.white ? 'Draw' : (c.black > c.white ? 'Black' : 'White');
      const humanWon = practice.vsAI && ((winner === 'Black' && practice.human === BLACK) || (winner === 'White' && practice.human === WHITE));
      if (practice.vsAI) Sound.play(c.black === c.white ? 'pass' : humanWon ? 'win' : 'lose');
      $('#pr-over').innerHTML = '<div class="gameover"><h2>' + (c.black === c.white ? '🤝 It’s a draw!' : '🏆 ' + winner + ' wins!') + '</h2><p class="final-score">Black ' + c.black + ' — ' + c.white + ' White</p><p>Ready for the real thing? <a href="#/">Take a seat in the lobby →</a></p></div>';
    } else if (!legal.length) {
      // Side to move has no legal move: pass automatically after a beat.
      const token = (practice._passToken = (practice._passToken || 0) + 1);
      setTimeout(() => {
        if (practice._passToken !== token || practice.over) return;
        Sound.play('pass');
        advanceTurn();
        drawPractice();
        maybeAIMove();
      }, 900);
    }
  }
  function doPracticeMove(x, y) {
    const r = applyMove(practice.board, x, y, practice.turn);
    if (!r) return;
    Sound.play(r.flips.length > 1 ? 'flip' : 'place');
    practice.prev = practice.board;
    practice.board = r.board;
    practice.last = { x, y };
    practice.history.push(coordName(x, y));
    advanceTurn();
    drawPractice();
    maybeAIMove();
  }
  function advanceTurn() {
    const next = practice.turn === BLACK ? WHITE : BLACK;
    if (legalMoves(practice.board, next).length) { practice.turn = next; return; }
    if (legalMoves(practice.board, practice.turn).length) { /* opponent passes, same side moves again */ return; }
    practice.over = true;
  }
  function maybeAIMove() {
    if (!practice.vsAI || practice.over || practice.turn === practice.human) return;
    setTimeout(() => {
      if (practice.over || practice.turn === practice.human) return;
      const m = aiPickMove(practice.board, practice.turn, practice.level || 'medium');
      if (m) doPracticeMove(m.x, m.y);
      else { advanceTurn(); drawPractice(); maybeAIMove(); }
    }, 450);
  }
  maybeAIMove();
}

/* ================= about / how to play ================= */
function renderAboutView() {
  $('#view').innerHTML = '<h1>How to play Tavern Reversi</h1>' +
    '<div class="grid-2"><div class="panel"><h2 style="margin-top:0">The game</h2>' +
    '<p>Reversi (Othello) on an 8×8 board. Black moves first. Trap enemy discs between your discs and they flip to your colour. Most discs when neither side can move wins.</p>' +
    '<ol class="steps"><li><strong>Open or join a table</strong> in the lobby. The creator plays Black; the joiner plays White and matches the wager.</li>' +
    '<li><strong>Play your disc</strong> on a glowing square. Only legal moves are offered — the realm enforces the rules on-chain.</li>' +
    '<li><strong>Win the pot.</strong> The winner takes 2× the wager from escrow; a draw splits it. Elo updates after every finished game.</li></ol>' +
    '<p>Beyond the tables: the <a href="#/puzzle">daily puzzle</a> gives you one board a day with a single best move to find, your <a href="#/profile">player profile</a> tracks your Elo curve, match history and achievements, and the <a href="#/tournaments">tournaments</a> page runs named events with a standings book.</p>' +
    '<p>Try the <a href="#/practice">practice table</a> first — it’s free, off-chain, and teaches the rules in a minute.</p></div>' +
    '<div class="panel"><h2 style="margin-top:0">Playing on-chain</h2>' +
    '<ol class="steps"><li>Install the <a href="' + ADENA_INSTALL_URL + '" target="_blank" rel="noopener">Adena wallet ↗</a> (Chrome extension) and create a wallet.</li>' +
    '<li>Switch Adena to the <strong>Onyx testnet</strong> and get testnet GNOT from the <a href="https://faucet.gno.land" target="_blank" rel="noopener">faucet ↗</a>.</li>' +
    '<li>Click <strong>Connect Adena</strong> at the top of this page, then join a table or open your own.</li>' +
    '<li>Every move opens a preview here first; Adena then asks you to approve the exact call. Nothing is ever signed without you seeing it.</li></ol>' +
    '<div class="note-box warn"><strong>Testnet only.</strong> GNOT here has no real value. Never send real funds anywhere for this game, and never paste a seed phrase or private key into any website — including this one. This page will never ask for one.</div>' +
    '<h3>No wallet?</h3><p>You can still play any table from <a href="' + GNOWEB_V2 + '" target="_blank" rel="noopener">gnoweb ↗</a>: open a table’s page, use the <strong>Call</strong> tab, and call <code>JoinGame</code> / <code>MakeMove</code> with your address. The v2 realm’s full API (profiles, achievements, tournaments, puzzles) is documented in the repo’s <code>REALM_V2_API.md</code>; the original v1 API is in <code>REALM_API.md</code>.</p>' +
    '<h3>Costs</h3><p>A move costs ~7.4M gas; this page asks Adena for 15M gas wanted and a 20,000 ugnot fee (≈ 0.02 GNOT). A full 60-move game costs each player roughly 1–3 GNOT in fees on testnet. Wagers are escrowed by the realm and paid out automatically at game end.</p>' +
    '</div></div>';
}

/* ================= boot ================= */
async function boot() {
  renderWalletUI();
  if (adenaDetected()) {
    try {
      const acc = await adena().GetAccount();
      if (acc.status === 'success' && acc.data && acc.data.address) {
        wallet.address = acc.data.address;
        wallet.chainId = acc.data.chainId;
        wallet.connected = true;
        renderWalletUI();
      }
    } catch (e) { /* not connected yet — fine */ }
  }
  // Liveness probe: cheap GameCount read on the v2 realm so the header pill is honest.
  try { await qeval(qe2('GameCount()')); setRpcStatus(true); }
  catch (e) { setRpcStatus(false, e && e.message ? e.message : 'fetch failed'); }
  route();
}
renderSoundUI();
$('#sound-btn').addEventListener('click', () => { Sound.toggle(); });
$('#wallet-btn').addEventListener('click', () => {
  if (!adenaDetected()) { window.open(ADENA_INSTALL_URL, '_blank', 'noopener'); return; }
  if (wallet.connected && wallet.chainId !== CHAIN_ID) { switchToOnyx(); return; }
  connectWallet();
});
boot();
