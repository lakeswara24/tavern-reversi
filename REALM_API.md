# Tavern Reversi — Realm API

Realm: `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi`
(display name "Tavern Reversi"; the path uses an underscore because Gno
requires the last path element to be a valid package name — hyphens are not
allowed there, so `tavern-reversi` is not a deployable path).

Chain: Onyx testnet (`onyx-1`). Explorer/gnoweb:
`https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi`

Source: `realm/` in this repo (`tavern_reversi.gno`, `tavern_reversi_test.gno`).
30 unit tests, `gno fmt` / `gno lint` / `gno test` all pass.

## Concepts

- **Board**: 8×8, row-major, index `y*8+x`, `x` = file 0–7 (a–h),
  `y` = rank 0–7 (1–8). Cell values: `0` = empty, `1` = Black, `2` = White.
  Standard initial position: White d4/e5, Black d5/e4.
- **Players**: the creator plays Black and moves first; the joiner plays White.
- **Game IDs** are sequential integers starting at 1.
- **Statuses**: `0` = open (waiting for opponent), `1` = active,
  `2` = finished, `3` = cancelled.
- **Elo**: every player starts at 1000, K-factor 32, updated at game end
  (win/loss/draw). Standard formula `E = 1 / (1 + 10^((Rb-Ra)/400))`,
  change rounded half-up.
- **Wager**: stake in `ugnot` per player (`0` = free game). The creator stakes
  on `CreateGame`, the joiner matches exactly on `JoinGame`. The pot
  (2× wager) is held by the realm until the game ends.

## State-changing functions (via `gnokey maketx call` / gnoweb Call tab)

All of these are crossing functions: the first (hidden) argument is the
realm, so the CLI passes only the listed arguments. **Repeat `-args` once
per argument** — gnokey does NOT split `-args "1,2,3"` on commas; it passes
one argument `"1,2,3"`. Correct: `-args 1 -args 2 -args 3`.

| Function | Arguments | `--send` | Behavior / rules |
|---|---|---|---|
| `CreateGame` | `wager int64` | exactly `wager` ugnot when wager > 0; nothing when 0 | Opens a game, returns the new game ID. Rejects negative wager, wrong stake, or coins on a free game. Caller must be a direct user call. |
| `JoinGame` | `gameID int` | exactly the game's wager (or nothing if free) | Joins an open game as White. Game becomes active, Black to move. Rejects joining own game, non-open games, wrong stake. |
| `MakeMove` | `gameID, x, y int` | — | Plays a disc. Only the player whose turn it is; the move must flip ≥ 1 opponent disc in any of the 8 directions; all flipped discs change color. Returns the number of discs flipped. After the move, a player with no legal move passes automatically; if neither can move, the game ends. |
| `Pass` | `gameID int` | — | Passes the turn. **Only allowed when the player to move has no legal moves** — otherwise rejected. |
| `Resign` | `gameID int` | — | Forfeits; the opponent wins immediately. |
| `CancelGame` | `gameID int` | — | Cancels an **open** (unjoined) game. Only the creator. A wagered stake is refunded in full. |

**Gas (measured on-chain, dev chain):** a move costs ~7.4M gas
(`Pass` ~6.7M, `CreateGame` ~3.9M). Use `-gas-wanted 15000000
-gas-fee 20000ugnot` per call to be safe (block gas price 1ugnot/1000gas).
A full ~60-move game costs each player roughly 1–3 GNOT in fees
(mostly the 100ugnot/byte storage fee for rewriting the board each move).

**Endgame & payout**

- The game ends when the board is full or neither player has a legal move.
- Most discs wins; equal discs = draw.
- Winner takes the whole pot (2 × wager). A draw splits the pot 50/50;
  if the pot were odd, the 1 ugnot remainder goes to the creator
  (with matched stakes the pot is always even, so this is defensive —
  `splitPot` is unit-tested with odd pots).
- Free games pay nothing. Elo updates on every finished game.
- Only the two players in a game can move/pass/resign in it; only the
  exact stake can join; no function moves pot funds except the game-end
  payout and the `CancelGame` refund, always for exactly the escrowed amount.

## Read-only functions (via `vm/qeval`, see below)

| Function | Returns | Notes |
|---|---|---|
| `GameCount()` | `int` | number of games ever created |
| `PlayerCount()` | `int` | number of distinct players |
| `GameCreator(id)` / `GameOpponent(id)` | `address` | empty address (`""`) while open |
| `GameWager(id)` | `int64` | ugnot per player |
| `GameStatus(id)` | `int` | 0 open, 1 active, 2 finished, 3 cancelled |
| `GameStatusString(id)` | `string` | `"open"` / `"active"` / `"finished"` / `"cancelled"` |
| `GameTurn(id)` | `int` | `1` Black, `2` White |
| `GameTurnColor(id)` | `string` | `"black"` / `"white"` |
| `GameWinner(id)` | `address` | empty address on a draw |
| `GameIsDraw(id)` | `bool` | |
| `GameMoves(id)` | `int` | moves played |
| `GamePassCount(id)` | `int` | consecutive passes (resets on a move) |
| `GameLastPass(id)` | `address` | who passed most recently |
| `GameLastMove(id)` | `string` | e.g. `"d3"` |
| `GameBoard(id)` | `string` | 64 chars `'0'`/`'1'`/`'2'`, row-major, a1 first, h8 last |
| `GameDiscCount(id, color)` | `int` | discs of color (`1` Black, `2` White) |
| `LegalMoves(id, color)` | `string` | comma-separated coords (`"d3,c4,f5,e6"`), `""` if none |
| `PlayerElo(addr)` | `int` | 1000 for an address that never played |
| `PlayerWins/Losses/Draws/Games(addr)` | `int` | `0` for an address that never played |
| `PlayerExists(addr)` | `bool` | |
| `Leaderboard(top)` | `string` | `"addr:elo:wins-losses-draws;..."`, Elo desc; `top=0` = all |
| `OpenGames()` / `ActiveGames()` / `FinishedGames()` | `string` | comma-separated game IDs, `""` if none |
| `GamesOf(addr)` | `string` | comma-separated IDs involving `addr` |

Invalid game IDs panic (`"game not found"`) — qeval returns an error,
which the frontend should treat as "no such game".

## Reading state from the frontend

### Option A — `vm/qeval` (recommended, machine-readable)

`POST {rpc}/` with JSON-RPC `abci_query`:

```json
{
  "jsonrpc": "2.0", "id": 1, "method": "abci_query",
  "params": {
    "path": "vm/qeval",
    "data": "<base64 of \"<pkgpath>.<Expression>\">",
    "height": "0", "prove": false
  }
}
```

- `rpc` = `https://rpc.onyx.testnets.gno.land:443`.
- `data` is the **base64** of the literal string
  `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi.GameBoard(4)`
  (Go `[]byte` JSON encoding — plain text does NOT work).
- The result is in
  `result.response.ResponseBase.Data` (base64). Decode it: qeval returns
  Go-syntax values, e.g. `(17 int)`, `("finished" string)`,
  `("g1..." .uverse.address)`, `("21112222..." string)`.
  Parse with a small regex per type; do not `eval()` it.
- Address arguments are passed as bech32 strings inside the expression,
  e.g. `PlayerElo("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")`
  (quotes included). Integer/string args are plain literals.
- qeval is read-only and free. Poll `GameCount()` / `GameBoard(id)` /
  `GameStatus(id)` to refresh the UI; poll `Leaderboard(10)` for the
  leaderboard panel. A sensible poll interval is 5–10 s (blocks are ~5 s).

### Option B — Render / gnoweb (human-readable)

- Overview: `GET https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi`
- One game: append `:<id>`, e.g. `.../tavern_reversi:4`
  (the `:` args syntax — a `/4` suffix is treated as a subpackage and 404s).
- `Render(path)` returns markdown: title, players + disc counts, status,
  wager/pot, moves played, last move, pass notices, a Unicode board
  (`⚫` Black, `⚪` White, `•` legal move for the player to move, `·` empty),
  open challenges, active games, and a top-10 leaderboard.
- The HTML page embeds the markdown; the frontend should prefer Option A
  and use Render only as a fallback / for link-outs.

## Submitting a move from the frontend

The frontend needs a Gno wallet (Adena / gnokey). The transaction is a
standard `MsgCall`:

- `pkgpath`: `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi`
- `func`: `CreateGame` / `JoinGame` / `MakeMove` / `Pass` / `Resign` / `CancelGame`
- `args`: strings, e.g. `MakeMove`: `["4", "3", "2"]`
  (game 4, x=3 (file d), y=2 (rank 3)).
- `send`: for `CreateGame`/`JoinGame` only — exactly `"<wager>ugnot"`.
- `gas`: `gas-wanted 15000000`, `gas-fee 20000ugnot` (see above).
- Coordinates: the UI should show files a–h and ranks 1–8, and send
  `x = fileIndex (a=0)`, `y = rank-1`. Use `LegalMoves(id, turnColor)`
  to highlight legal squares — never let the user submit an illegal move
  (the chain rejects it, but the tx still costs gas).

## Deploy proof

Deployed to Onyx testnet (`onyx-1`) on 7 Dec 2026 and **live** (verified
via `vm/qeval` and gnoweb, both returning 200 / correct data).

- Realm: https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi
- Deploy tx (parked the package): `HH6/hAPlHOWswp1FTLkiHWiRRZKRdSWuhgU35YQoUJQ=`
  (height 1689722) — **failed, out of gas**: 66,540,953 gas used vs
  50,000,000 wanted, during `AddInertPackagePreprocess`. Lesson: a ~50 KB
  deploy (realm + test file) needs far more than the 5M gas in the
  counter-realm example.
- Deploy tx (successful): `jIzfwUoFoJPjAQH8OWM+s+OOxu1NMNYysZUfV+l8e7k=`
  (height 1689728), gas wanted 150,000,000, gas used 37,558,393.
  Deployed from `deploy-pkg/` (realm + `gnomod.toml` only, no test file —
  that cut gas from 66.5M+ to 37.6M; the chain filters `_test.gno` files
  anyway, but they still cost gas to transport/preprocess).
- **Inert policy / approval:** Onyx runs the `inert` code-submission
  policy (`code_submission_policy: "inert"` in genesis). `MsgAddPackage`
  only *parks* the package; it becomes callable when the chain's
  automatic package approver (GPAS/gpao, approver
  `g1yaee4f2qt8yyzse54wq7r897ndupnvxcyl6adz`) sends `MsgEnablePackage`
  after off-chain typecheck + preprocess review. Our package was enabled
  ~2 minutes after the successful deploy (live by height ~1689752) —
  no manual step was needed. Note for realm authors: package-level
  initialization runs inside the **approver's** transaction, not the
  deployer's — never capture `unsafe.OriginCaller()` at package init
  (this realm doesn't).
- Testnet match: full game played on Onyx, see `testnet-match/`
  (`play_testnet.py` driver, `testnet-match.log` tx log):
  game 1, seed 11, wager 1,000,000 ugnot per player.
  `CreateGame` tx `2nN6IhW2OPATUfiNddJTCoyPArFxfS0bydWYnnLxzUU=` (height
  1689767), `JoinGame` tx `NvCUTUA5vZUEqoROz5z2lMI8WsY8LxiIhVqb4xs5/h0=`
  (height 1689773), then 60 moves (0 passes), **White wins 41–23**
  (last move h2, tx `UpYYl7vhuyn83Yok61nd5FAfiDiHCsBNlBLpGd2bPOQ=`).
  Verified on-chain via `vm/qeval`: status `finished`, winner
  `g1hzf54cldu53nuj7rw4kcdnuxwfgx3x9rrgtsn3`, board
  `2211111112112222112221221222211212122222122122221212222211222222`
  (exactly matches the Python model), Elo Black 984 / White 1016,
  leaderboard `g1hzf54...:1016:1-0-0;g14355...:984:0-1-0`. Pot payout
  confirmed by balances: winner 10,239,000 ugnot
  (10M funded − 1M stake + 2M pot − 761,000 fees),
  creator 80,155,200 ugnot. Game page renders at
  `.../tavern_reversi:1` (HTTP 200).
- On-chain gas (Onyx, measured): `CreateGame` 4,048,254 gas used
  (incl. a 603,300 ugnot storage deposit for the new game state);
  a full 60-move game cost ~2M ugnot in fees across both players.
- Opponent test key (throwaway, testnet only):
  `tavern-opponent-testnet`, `g1hzf54cldu53nuj7rw4kcdnuxwfgx3x9rrgtsn3`,
  funded with 10,000,000 ugnot from gnome-dev (2 × 5,000,000ugnot sends).
- Deployer balance after deploy + funding: 87,383,600 ugnot
  (started 100,000,000; ~12.6M spent — mostly storage fees for the two
  parked blobs and the enable deposit).

## Notes / deviations from the brief

- **Realm path is `tavern_reversi`, not `tavern-reversi`.** Gno requires
  the last path element to be a valid package name (`[a-z][a-z0-9_]+`);
  hyphens are allowed only in intermediate elements. `tavern-reversi`
  cannot be deployed at all (the VM rejects it in `ValidatePkgNameMatchesPath`).
  Display name stays "Tavern Reversi".
- **Odd-pot remainder rule is vacuous in practice**: the pot is always
  `2 × wager` (even). The rule is still implemented (`splitPot`) and
  unit-tested with odd pots.
- **Extra function: `CancelGame`.** Not in the brief — lets the creator
  cancel an open (unjoined) game and get a wagered stake refunded, so
  funds can never be locked forever in an unjoined challenge.
- **Gas is high (~7.4M per move).** See the gas note above. It is
  affordable on testnet (100 GNOT faucet) and does not block play.
