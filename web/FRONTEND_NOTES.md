# Tavern Reversi frontend — notes

Date: Mon 7 Dec 2026. Work dir: `~/workspace/tools/gnome-tavern/tavern-reversi/web/`
(plain static files: `index.html`, `styles.css`, `app.js`, `game1-moves.json`,
plus `smoke-test.mjs`, `README.md`, this file).

## What works (verified)

- **Live state reading — VERIFIED against the real realm.** The frontend
  reads via direct browser-style `fetch()` POSTs to the Onyx RPC
  (`https://rpc.onyx.testnets.gno.land:443`, `abci_query` / `vm/qeval`).
  The RPC answers `access-control-allow-origin: *` (verified with an
  explicit `Origin` preflight + POST on 7 Dec 2026), so **no CORS proxy,
  indexer, or backend is needed** — the indexer GraphQL fallback was not
  required. `node smoke-test.mjs` runs the app's exact qeval + parse logic
  against the live chain: **26/26 checks pass** (15 original + 11 added
  in the Dec 2026 elevation pass: new realm reads + AI levels), including:
  - `GameCount()` = 1; `GameBoard(1)` =
    `2211111112112222112221221222211212122222122122221212222211222222`
    (byte-identical to `REALM_API.md`); disc counts 23/41; status
    `finished`; winner `g1hzf54cldu53nuj7rw4kcdnuxwfgx3x9rrgtsn3`;
    60 moves; last move `h2`; wager 1,000,000 ugnot; leaderboard
    `g1hzf54…:1016:1-0-0;g14355…:984:0-1-0`; `OpenGames()` empty;
    `FinishedGames()` = `1`.
  - **Game 1 replay verified:** all 60 moves from `game1-moves.json`
    (extracted from `../testnet-match/testnet-match.log`) are legal under
    the app's own Reversi engine with flip counts matching the tx log, and
    replaying them reproduces the exact on-chain final board string.
- **Lobby / table / leaderboard views** render from the live data above
  (verified in Node via the same code paths; see "not verified" for the
  browser-render caveat).
- **Practice table:** off-chain game vs a positional house AI (or 2-player
  pass-and-play). Verified in Node: AI-vs-AI plays a complete 60-move game
  to a full 64-disc board. Auto-pass when a side has no legal move.
- **Static serving:** `python3 -m http.server` serves all four files with
  HTTP 200; zero external JS/CSS/font dependencies (only outbound links are
  to gnoweb, the faucet, the Adena install page, and the Onyx RPC).
- **REALM_API.md accuracy:** everything the frontend relies on checked out
  exactly — function names, return formats, board encoding, status codes,
  wager units, gas figures, and the game-1 record. No corrections needed.

## Elevation pass — 7 Dec 2026 (Riki: "buat lebih bagus menarik tanpa batasan lagi, jangan yang simple")

What was added on top of the above, all inside `web/` (the realm was not
touched):

- **Visual identity:** candlelit tavern atmosphere (breathing lantern
  glows, wood-plank streaks, gold-gradient titles), brass-inlaid board
  frame with candle glow, 3D `rotateY` flip animation, bouncy placement
  pop, ghost-disc hover preview of the disc you would place, pulsing
  gold turn indicator, game cards that lift on hover, golden game-over
  entrance, gold #1 leaderboard row. Full rationale + the exact effects
  are in `README.md` ("Visual identity"). Still zero external assets —
  every effect is pure CSS gradients/animations.
- **Sound:** WebAudio-synthesized effects (place/flip/pass/join/win/lose/
  click/error/turn), no audio files; header toggle persists in
  `localStorage`; created lazily on first user gesture.
- **Spectator mode + live feed:** the lobby has a "🔴 Live at the tavern"
  section listing active matches (from the existing `ActiveGames()` read)
  with a pulsing live dot, `● live` badge and **Watch live** link. The
  table view detects a non-player watching an active match and shows a
  spectator badge ("read-only, no wallet needed") plus a copy link; the
  existing 8 s poll already refreshes the board as the players move, and
  a flip sound plays on each new move.
- **Practice AI levels:** Easy (70% random / 30% positional), Medium (the
  old positional AI, now via a shared `aiScorePositional` scorer), Hard
  (positional + mobility + corner priority + 1-ply search subtracting the
  opponent's best reply, disc-count weighting in the endgame). The old
  `aiPickMove(board, color)` call still works — it defaults to medium.
- **Wager tiers + pot + replay links:** preset chips (Free / 1 / 5 / 10
  GNOT) above the wager input (the numeric input still accepts any
  amount); a prominent 🏆 pot banner (2× wager) in the table view and the
  pot on every game card; a **🔗 Copy replay link** button (clipboard API
  with a textarea fallback) — the URL `#/game/<id>` is itself the
  shareable replay/spectator link.
- **Verification (all done 7 Dec 2026):** `node --check app.js` clean;
  `node smoke-test.mjs` now **26/26 PASS** (was 15/15 — added
  `ActiveGames()`, `PlayerCount()`, `GameIsDraw(1)`, `GamePassCount(1)`
  plus 7 AI checks, incl. hard taking an open corner and hard-vs-hard
  completing a game); a new `view-harness.mjs` runs the real `app.js`
  under a stub DOM with canned chain answers and asserts all five views
  render (lobby, leaderboard, practice, about, game #1 — incl. board +
  replay controls) plus, with `ACTIVE=1`, the live feed with a `Watch
  live` card and spectator mode; `python3 -m http.server` serves all
  seven files with HTTP 200.
- **Still not visually verified:** this VM has no browser/Chromium, so no
  screenshot exists. The CSS decisions are documented in `README.md` for
  the human playtest to judge; the first browser check should confirm the
  candle glow isn't too bright on mobile, the ghost disc reads clearly,
  and the pot banner doesn't crowd the board on a narrow screen.

## What does NOT work / is NOT yet verified

- **Adena signing is implemented but NOT tested end-to-end in a real
  browser.** This VM has no browser and no Adena extension, so no
  `window.adena` call has ever run. The implementation follows the official
  types I read directly from the published SDK:
  - `@adena-wallet/sdk` 0.0.14 (`cdn.jsdelivr.net/npm/@adena-wallet/sdk@0.0.14/bin/index.d.mts`):
    `window.adena.AddEstablish(name)`, `GetAccount()`, `GetNetwork()`,
    `SwitchNetwork(chainId)`, `AddNetwork({chainId, chainName, rpcUrl})`,
    `DoContract({messages, gasFee, gasWanted, memo?})` returning
    `BroadcastTxCommitResult`, and the `On('changedAccount'|'changedNetwork')` events.
  - `@gnolang/gno-js-client` 1.4.5 (`bin/proto/gno/vm.d.ts`): `MsgCall` =
    `{caller, send, max_deposit, pkg_path, func, args}` where `send` is a
    string like `"1000000ugnot"` (or `""`), `max_deposit` is a string.
  - The page sends `gasFee: 20000`, `gasWanted: 15000000`, memo
    `Tavern Reversi: <Func>`, and always shows a human-readable preview of
    the exact call + stake + gas before calling `DoContract`.
  - **First browser playtest must check:** (1) Adena is detected on a page
    served over plain HTTP(S) (not `file://`); (2) `AddEstablish` +
    `GetAccount` return the address; (3) `SwitchNetwork('onyx-1')` works or
    the AddNetwork fallback adds Onyx; (4) a **free** `CreateGame(0)` signs
    and lands on-chain (cheapest possible test); (5) a `MakeMove` lands and
    the board refresh shows it. If `DoContract` rejects the message shape,
    the error text from Adena is the next clue — paste it back, do not guess.
- **No in-browser visual check was possible.** No Chromium/Firefox exists on
  this VM, so the CSS/board layout has not been screenshotted. The layout is
  responsive by construction (board `aspect-ratio: 1`, `max-width: 580px`,
  single-column below 860px), but Riki's browser playtest is the real check.
- **Move history for games other than #1:** the realm stores only the board,
  move count, and last move — not a per-move history — so the detail view
  says so explicitly. Game #1 is the exception because its moves were
  recorded in the match log.
- **Tx-hash links** in the game-1 replay point at the RPC's
  `/tx?hash=0x<hex>` JSON endpoint (hex derived from the base64 hash in the
  log). That is a raw JSON-RPC view, not a pretty explorer page — there is
  no verified Onyx tx-explorer URL to link instead.

## v2 + puzzles integration — 7 Dec 2026 (phase 2)

The v2 realm (`tavern_reversi_v2`) and the puzzles realm (`tavern_puzzles`)
are now wired into the same frontend; v1 is untouched and still serves the
game-#1 replay. Full API in `../REALM_V2_API.md`.

- **v2 is primary for new games.** `fetchGame` / `fetchGameList` /
  `fetchLeaderboard` / `fetchPlayerStats` all read v2; the lobby, "Your
  tables", leaderboard and boot liveness probe use v2. `qeval` gained
  `qevalPkg(pkgpath, expr)` plus `qe2()` / `qep()` helpers; `qe()` is v1-only
  now. `requestTx` / `buildMsgCall` take a `pkgpath` (default v2; puzzles
  pass `PKGPATH_PZ`) and the tx preview names the target realm.
- **Game links:** `#/game/1` still opens the v1 original (legacy link, must
  keep working); `#/game/v1/<id>` and `#/game/v2/<id>` are explicit;
  `#/game/<id>` with id > 1 goes to v2 (v1 only ever had game 1). The v1
  60-move replay renders **only** for v1 game 1 — the harness asserts
  `#/game/v2/1` has no replay controls. Share/replay links use the same
  rule (`#/game/1` for the v1 original, `#/game/v2/<id>` otherwise).
- **New views:** `#/profile/<addr>` (Elo-history sparkline, match history,
  7 achievements with icons/labels), `#/puzzle[/<id>]` (today's puzzle,
  submit via Adena, solved status + solution only after solving, solvers
  leaderboard, all-7 list), `#/tournaments` (registry: create/join/start/
  record/finish + standings). Nav + footer list all three realms.
- **Verification:** `node smoke-test.mjs` now **67/67 PASS** (was 26/26 —
  added 41 live reads: v2 games 2–4, profiles, Elo history, achievements,
  tournaments 1–2, puzzle rotation/boards/solving state). Counts that can
  grow (`GameCount`, `TournamentCount`) are asserted as lower bounds;
  finished games and seeded puzzles are pinned exactly. `view-harness.mjs`
  covers all ten routes incl. the three new views plus the v2-game-1
  no-replay assertion; `python3 -m http.server` serves all nine files
  with HTTP 200.
- **Harness gotcha worth remembering:** `canned()` matches on substrings,
  and `PuzzleLegalMoves(` contains `LegalMoves(`, `PuzzleLeaderboard(`
  contains `Leaderboard(` — the game branches must use the dotted form
  (`.LegalMoves(`, `.Leaderboard(`) or the puzzle reads get the game's
  canned answer. (This actually bit once: the puzzle showed "0 legal
  moves" until the dotted form was used.)
- **Live state keeps moving** (a second builder/agent is also playing on
  v2 — game 4 finished during the smoke-test run, leaderboard went 2–2).
  The smoke test is written to tolerate that; the view harness is canned
  and deterministic.
- **Still not verified in a real browser:** same as before — no Chromium on
  this VM, so the new views have never been screenshotted and no Adena call
  (incl. `SolvePuzzle` / `CreateTournament`) has ever run. First browser
  playtest should also check: profile sparkline renders, puzzle legal
  squares glow, tournament create/join flow previews the right realm.

## How to preview (Riki)

1. Serve the folder (any static host works — no build step):
   `cd ~/workspace/tools/gnome-tavern/tavern-reversi/web && python3 -m http.server 8123`
   then open `http://127.0.0.1:8123/` — or deploy the folder to Vercel /
   Netlify / GitHub Pages as-is.
2. Without a wallet you can already: browse the lobby, open game #1 and
   replay all 60 moves, read the leaderboard, and play the practice table.
3. To play for real: install the Adena extension, switch it to the Onyx
   testnet, fund it from https://faucet.gno.land, click **Connect Adena**,
   then join an open table or create one. Every action previews the exact
   call first; Adena asks you to approve it. **Never paste a seed phrase or
   private key anywhere — this page will never ask for one.**
4. No wallet? Every table links to its gnoweb page, where the Call tab can
   run `JoinGame` / `MakeMove` directly.

## Design decisions

- Vanilla JS, zero dependencies: the page must survive as plain static files
  and load fast on a phone. Fonts are system stacks (Georgia serif for the
  tavern feel).
- Reads are direct RPC, not the indexer: simpler, and CORS allows it.
- Polling (8 s on a table, 15 s in the lobby) because Gno exposes no
  subscriptions; the header pill shows live/unreachable RPC state, and a
  banner appears with a gnoweb fallback when the RPC is down.
- The practice table is deliberately off-chain and labelled as such — it
  teaches the rules and lets the feel be judged without a wallet or gas.
