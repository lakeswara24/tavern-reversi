# Tavern Reversi — web frontend

Static frontend for the **Tavern Reversi** realms on the Gno.land Onyx testnet
(a Gnome Tavern Hackathon entry). No build step, no backend, no dependencies —
plain HTML/CSS/JS that reads chain state straight from the public RPC and
signs moves through the Adena browser wallet.

**Realms (all live on Onyx testnet, `onyx-1`):**

| Realm | Path | Role |
|---|---|---|
| v2 (primary) | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2` | All new games, profiles, achievements, tournaments |
| Puzzles | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles` | Daily puzzle, solving, solvers leaderboard |
| v1 (legacy) | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi` | Untouched; still serves the game-#1 replay |

(The paths use underscores because Gno package names cannot contain hyphens;
the display name stays "Tavern Reversi".)

## Run locally

```sh
cd web
python3 -m http.server 8123
# open http://127.0.0.1:8123/
```

Any static server works (`npx serve`, `python3 -m http.server`, …).
Opening `index.html` directly via `file://` also loads, but `fetch()` of
`game1-moves.json` may be blocked by some browsers — use a local server.

## Deploy statically

Copy the contents of this directory to any static host (Vercel, Netlify,
GitHub Pages, …). No build command, no environment variables. The only
runtime dependency is the public Onyx RPC, which the browser calls directly.

## What it does

- **Lobby** (`#/`): open tables, recent tables, live stats, create-a-table
  form (free or wagered in GNOT), and your own tables once Adena is connected.
  New: a **🔴 Live at the tavern** feed lists matches in progress with a
  pulsing live dot and a **Watch live** link (spectator mode — no wallet
  needed), and wager **preset chips** (Free / 1 / 5 / 10 GNOT) above the
  wager input. All tables are **v2** tables now; the original v1 game #1 is
  linked from the "first match" panel and still replays at `#/game/1`.
- **Table** (`#/game/v2/<id>`, legacy `#/game/<id>` for id > 1, `#/game/1` for
  the v1 original): playable board with legal-move hints, last-move
  highlight, disc counts, turn indicator, pass/resign/cancel, game-over
  screen. Game #1 replays all 60 moves from its on-chain transaction log,
  with a board that is verified to reproduce the exact on-chain final board.
  New: a prominent **pot banner** (🏆 Pot — 2× wager, winner takes all),
  a **🔗 Copy replay link** button (the URL is itself the
  shareable replay/spectator link), and a **spectator badge** when you watch
  someone else's live match — the board polls and refreshes as they play.
- **Leaderboard** (`#/leaderboard`): Elo + W/L/D, live from the **v2** realm.
  New: the #1 row is highlighted in gold; every player links to their
  profile.
- **Player profile** (`#/profile/<address>`, or `#/profile` for your own):
  Elo + W/L/D + win streaks, an **Elo-history sparkline** (one point per
  finished game), a **match-history table** (opponent, result, score, wager,
  Elo after — each game links back to its table), and all **7 achievements**
  with icons, labels and descriptions, unlocked ones highlighted
  (🏆 First Win, 🔥 Hot Streak / On Fire, 🍻 Tavern Regular, 🎯 Shutout,
  💰 High Roller, ⚔️ Giant Killer). Achievements are computed on-chain from
  the match record, so they can never drift out of sync.
- **Daily puzzle** (`#/puzzle`, or `#/puzzle/<id>`): today's puzzle from the
  puzzles realm — board, side to move, the flip target (best move flips N
  discs), legal moves highlighted. Tap a glowing square to submit that move
  on-chain via Adena (`SolvePuzzle`); a legal but weaker move counts as an
  attempt and you can try again. Solved status + the best move are shown
  once you've solved it (the solution is never exposed before that). Also a
  **top solvers leaderboard** and the full list of all 7 puzzles.
- **Tournaments** (`#/tournaments`): the minimal tournament registry — list
  tournaments with status / players / standings, **create** one (name +
  max players 2–64, you're auto-registered as player 1), **join** while
  registering, **start** it (creator, ≥ 2 players), **record results**
  (creator, active) and **declare the winner** (creator). Tournaments hold
  no funds and run no games — they are a standings book for matches played
  at the lobby tables. No bracket engine (deliberately cut; see
  `REALM_V2_API.md`).
- **Practice table** (`#/practice`): off-chain play vs a simple house AI or
  two-player on one screen — no wallet needed. New: **three difficulty
  levels** — 😊 Easy (mostly random with a slight positional nudge),
  🙂 Medium (positional play: corners good, X/C squares bad, mobility),
  😤 Hard (positional + a 1-ply search that scores the opponent's best
  reply, never gifts a corner, and counts discs in the endgame).
- **How to play** (`#/about`): rules, wallet setup, costs, and the gnoweb
  fallback for playing without a wallet.
- **Sound** (everywhere): optional WebAudio sound effects — synthesized in
  the browser, no audio files — for placing, flipping, passing, joining,
  winning and losing. Toggle with the **♪ Sound on/off** button in the
  header; the choice persists in `localStorage`. Audio starts only after a
  user gesture (browser rule).

## How state is read

`fetch()` POSTs JSON-RPC `abci_query` (`vm/qeval`) to
`https://rpc.onyx.testnets.gno.land:443`. The RPC returns
`access-control-allow-origin: *`, so browsers can call it directly — no
proxy, no indexer needed. qeval returns Go-syntax values
(`(17 int)`, `("finished" string)`, `("g1..." .uverse.address)`), parsed with
small regexes in `app.js` (never `eval()`). The lobby polls every 15 s, an
open table every 8 s.

## How moves are signed (Adena)

Writes go through the Adena extension (`window.adena`, per the official
`@adena-wallet/sdk` 0.0.14 types): `AddEstablish` → `GetAccount` →
`DoContract` with a `/vm.m_call` message
(`{caller, send, max_deposit, pkg_path, func, args}`), gas wanted 15,000,000,
fee 20,000 ugnot. Every action first shows a preview of the exact call, stake
and gas, and Adena asks the user to approve it. The page never asks for a
seed phrase or private key. **The tx preview names the target realm** (v2 or
puzzles) so a puzzle solve can never be mistaken for a game move, and vice
versa.

**Not yet verified end-to-end in a real browser:** this VM has no browser and
no Adena extension, so the signing flow is implemented from the official SDK
types but has not been clicked through live. See `FRONTEND_NOTES.md` for the
exact status and what to check in the first browser playtest.

## Verify

```sh
node --check app.js        # syntax
node smoke-test.mjs        # 67 checks against the LIVE Onyx RPC:
                           # v1 game 1 board/counts/winner/leaderboard +
                           # replay of all 60 moves with the app's own
                           # engine, asserting the final board equals the
                           # on-chain board string; plus the three practice-AI
                           # levels; plus v2 games/profiles/achievements/
                           # tournaments and the puzzles realm (daily rotation,
                           # seeded boards, solving state, hidden solution)
node view-harness.mjs '#/'         # every view renders without throwing
node view-harness.mjs '#/leaderboard'
node view-harness.mjs '#/profile/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4'
node view-harness.mjs '#/puzzle'   # (stubbed DOM + canned chain answers)
node view-harness.mjs '#/tournaments'
node view-harness.mjs '#/game/1'   # v1 game 1 + replay controls
node view-harness.mjs '#/game/v2/1' # v2 game 1, no v1 replay (checked)
ACTIVE=1 node view-harness.mjs '#/'        # live feed with an active game
ACTIVE=1 node view-harness.mjs '#/game/1'  # spectator mode, no wallet
```

## Files

| File | What it is |
|---|---|
| `index.html` | Shell, header/wallet bar, tx-confirm modal |
| `styles.css` | Tavern theme (wood/leather/brass, responsive) |
| `app.js` | RPC client, Reversi engine, views, Adena wallet |
| `game1-moves.json` | Game #1's 60 moves, extracted from `../testnet-match/testnet-match.log` |
| `smoke-test.mjs` | Live-chain verification (see above) |
| `view-harness.mjs` | DOM-stub harness: runs the real `app.js` in Node against canned chain answers and asserts every view renders (see above). Not loaded by the page. |
| `README.md` | This file |
| `FRONTEND_NOTES.md` | What works / what doesn't / how to preview |

## Visual identity (elevation pass, 7 Dec 2026)

Riki's direction was "buat lebih bagus menarik tanpa batasan lagi, jangan
yang simple" — better and more attractive, without limits, not simple. What
changed, and why (all pure CSS, still zero external assets):

- **Candlelit room:** the page background now has two warm lantern glows at
  the top corners that slowly breathe (`candle` keyframes, 7 s), faint
  wood-plank streaks, and a vignette. The brand and hero titles use a gold
  gradient text treatment.
- **The board:** thicker-feeling brass-inlaid frame with a top highlight and
  a faint candle glow around it; the felt has an inner shadow and a radial
  light pool at the centre of each square.
- **Discs:** deeper 3D — gloss highlight, rim light, long drop shadow. The
  flip animation is now a true 3D `rotateY` turn (with a scale dip at the
  midpoint) instead of a flat `scaleX` squash; placements use a bouncy
  overshoot `pop`.
- **Ghost disc preview:** hovering a legal square now shows a translucent
  disc of the colour you would place (`.board-turn-black/white` on the
  board element), instead of just a dot. The last move keeps a brass ring
  plus a soft glow.
- **Turn transitions:** the side-to-move score card pulses gently in gold
  (`turnPulse`, 2.2 s) so the turn change is visible at a glance.
- **Game cards:** lift on hover with a brass rule sweeping across the top.
- **Game-over:** golden glow + a spring-in entrance animation.
- **Leaderboard:** the #1 row is highlighted in gold.
- **Sound:** synthesized WebAudio (oscillators only, no files) — wooden
  knock on place, a two-blip cascade on flips, low blip on pass, chime on
  join, ascending arpeggio on win, descending notes on loss. Mute toggle in
  the header persists via `localStorage`; audio is created lazily on the
  first user gesture, per browser rules.

What was deliberately **not** done: no external fonts/images/audio (the
zero-dependency, static-files-only constraint stays); no confetti or canvas
particle layer (kept the page light and the board readable); no chat or
emoji reactions in spectator mode (no backend, and the realm has no such
function); no move-by-move "timeline scrubber" for games other than #1
(the realm stores no per-move history, so there is nothing to scrub).
