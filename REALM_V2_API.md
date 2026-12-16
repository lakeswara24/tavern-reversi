# Tavern Reversi v2 + Tavern Puzzles — Realm API

Two NEW realms deployed to the Onyx testnet (`onyx-1`) on 7 Dec 2026.
The v1 realm (`tavern_reversi`) is untouched and keeps working exactly as
before — v2 is a separate realm at a separate path, and the puzzles live in
their own realm.

| Realm | Path | gnoweb |
|---|---|---|
| Tavern Reversi v2 | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2` | https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2 |
| Tavern Puzzles | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles` | https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles |

Source: `realm_v2/` (`tavern_reversi_v2.gno`, `tavern_reversi_v2_test.gno`,
45 unit tests) and `puzzles/` (`tavern_puzzles.gno`,
`tavern_puzzles_test.gno`, 11 unit tests). `gno fmt` / `gno lint` /
`gno test` all pass for both. Deploy packages (realm + `gnomod.toml` only)
in `realm_v2/deploy-pkg/` and `puzzles/deploy-pkg/`.

## Deploy proof

- v2 deploy tx `FSuhZCHYTZ0TQhKgUXE8DNKscmmtcC/wqiBLQKAT3G4=` (height
  1690590), gas used 57,882,091, `success:true`.
- Puzzles deploy tx `F3ZVkEQ6tA5a54NrEvm9I38JawP0jNq0WwlUab0BNw0=`
  (height 1690592), `success:true`.
- Both auto-approved by the chain's package approver (GPAS) ~2 minutes
  after parking, as with v1. First successful broadcast used
  `--gas-fee 200000ugnot --gas-wanted 150000000 --max-deposit 20000000ugnot`.
  NOTE: `--gas-fee 5000ugnot` FAILS with `InsufficientFeeError` — the block
  gas price is 1 ugnot / 1000 gas, so 150M gas wanted needs a fee of at
  least 150,000 ugnot.
- Live verification on testnet (driver `verify_v2.py`; its log file
  `verify-v2.log` holds the last run step, the puzzles step — all tx
  hashes are also listed in this doc): a wagered game finished by
  resignation, a tournament created → joined → started → result recorded
  → finished, a full 60-move game played to a disc-count finish, and a
  puzzle solved correctly AND incorrectly. Details per feature below.
- Full game on v2 (game 2, seed 7, free): 60 moves, **White won 47–17**,
  last move tx `mYJem8N787fHn8e56pLbX6Omn/rci3ckedEaat7tLUY=`.
  Histories read back: dev
  `"1:…:win:2-2:100000:1016;2:…:loss:17-47:0:999"`, opponent
  `"1:…:loss:2-2:100000:984;2:…:win:47-17:0:1001"`;
  dev Elo history `"1016,999"`; opponent earned `giant_killer` for beating
  the higher-rated dev. Wagered resign game (game 1): create
  `g4eAVP5potcEtsHTAnJI6QU48er9rrSSD4tkfuo1+I8=`, join
  `D62JXWnVOimhPWoElj4bViWudbTctfVjFiyaOktQoj0=`, resign
  `ZrGIqBavhpx5qLgBa3UPHJBe5hugeosOyErFlvccvFQ=`; dev profile
  `"…:1016:1-0-0:1:1:1"`, achievements `"first_win,wager_win"`.

## Reading state

Same `vm/qeval` mechanism as v1 (see `REALM_API.md`): POST
`https://rpc.onyx.testnets.gno.land:443` with `abci_query`, path
`vm/qeval`, data = base64 of `"<pkgpath>.<Expression>"`. The result is
Go-syntax values, e.g. `(2 int)`, `("finished" string)`,
`("g1..." .uverse.address)`, `("1:g1...:win:2-2:100000:1016" string)`.

---

# Part 1 — Tavern Reversi v2

**Everything in v1 works unchanged.** All v1 functions (`CreateGame`,
`JoinGame`, `MakeMove`, `Pass`, `Resign`, `CancelGame`, `GameBoard`,
`LegalMoves`, `PlayerElo`, `Leaderboard`, `OpenGames`, …) exist with the
same names, arguments, and behaviour — including the wager escrow rules
(winner takes the pot, a draw splits it 50/50) and Elo (start 1000, K=32).
The 30 v1 tests were copied verbatim and still pass against the v2 code.

## What's new

### Player profiles

Every finished game stores a per-player **match record** (opponent,
result, both disc counts, wager, Elo before/after, whether it ended by
resignation) and updates the player's win streaks.

| Function | Returns | Example (live, game 1) |
|---|---|---|
| `PlayerProfile(addr)` | `"address:elo:wins-losses-draws:games:currentStreak:bestStreak"` | `"g14355…:1016:1-0-0:1:1:1"` |
| `PlayerStreak(addr)` | `int` — current consecutive wins (a loss or draw resets it) | `1` |
| `PlayerBestStreak(addr)` | `int` — best consecutive-win streak ever | `1` |
| `PlayerHistory(addr)` | `"gameID:opponent:result:myScore-oppScore:wager:eloAfter;..."`, oldest first | `"1:g1hzf54…:win:2-2:100000:1016"` |
| `PlayerHistoryCount(addr)` | `int` — finished games recorded | `1` |
| `PlayerEloHistory(addr)` | `"eloAfter,eloAfter,..."`, oldest first | `"1016"` |
| `PlayerMatchResult(addr, gameID)` | `"win"` / `"loss"` / `"draw"`, or `""` when no record | `"win"` |

An address that never played gets the default profile
(`"<addr>:1000:0-0-0:0:0:0"`) and empty history strings.

### Achievements

Computed from the stored match records and streaks — nothing extra is
stored per achievement, so they can never drift out of sync with history.

| ID | Unlocked when |
|---|---|
| `first_win` | won at least one game |
| `win_streak_3` | best win streak ≥ 3 |
| `win_streak_5` | best win streak ≥ 5 |
| `tavern_regular` | finished at least 10 games |
| `shutout` | won a game with the opponent on 0 discs |
| `wager_win` | won a wagered game |
| `giant_killer` | beat an opponent rated higher than themself at match time |

| Function | Returns | Example (live, game 1) |
|---|---|---|
| `PlayerAchievements(addr)` | comma-separated unlocked IDs, display order, or `""` | `"first_win,wager_win"` |
| `PlayerAchievementCount(addr)` | `int` | `2` |
| `HasAchievement(addr, id)` | `bool` (unknown IDs → `false`) | `true` for `first_win` |
| `AllAchievements()` | all 7 IDs in display order | `"first_win,win_streak_3,win_streak_5,tavern_regular,shutout,wager_win,giant_killer"` |

### Tournaments (minimal registry)

A named event players join; the creator records results round by round
and declares a winner at the end. **It holds no funds and runs no games
itself** — it is a standings book for games played in this realm (or
anywhere in the tavern). Deliberately minimal: no escrow, no bracket
engine, so it cannot risk the duel logic or lock funds.

Statuses: `0` registering, `1` active, `2` finished.

| Function | Arguments | Behaviour / rules |
|---|---|---|
| `CreateTournament` | `name string, maxPlayers int` | Returns the new tournament ID. Name must be non-empty; `maxPlayers` 2–64. The creator is auto-registered as player 1. |
| `JoinTournament` | `tourneyID int` | Registers the caller. Only while registering, not already registered, not full. |
| `StartTournament` | `tourneyID int` | Creator only; needs ≥ 2 players; registering → active. |
| `RecordTournamentResult` | `tourneyID, playerA, playerB, winner address` | Creator only; tournament must be active; both players registered; winner must be one of the two; a player cannot play themself. Increments the winner's tally. |
| `FinishTournament` | `tourneyID int, winner address` | Creator only; tournament must be active; winner must be registered; active → finished. |

| Function | Returns | Example (live, tournament 1 "Tavern Cup") |
|---|---|---|
| `TournamentCount()` | `int` | `1` |
| `TournamentName(id)` / `TournamentCreator(id)` / `TournamentWinner(id)` | `string` / `address` / `address` | `"Tavern Cup"`, creator addr, winner addr |
| `TournamentStatus(id)` / `TournamentStatusString(id)` | `int` / `"registering"` / `"active"` / `"finished"` | `"finished"` |
| `TournamentMaxPlayers(id)` / `TournamentPlayerCount(id)` | `int` | `4` / `2` |
| `TournamentPlayers(id)` | comma-separated addresses | `"g14355…;g1hzf54…"` (comma-separated) |
| `TournamentWins(id, addr)` | `int` | `1` for the winner |
| `TournamentStandings(id)` | `"address:wins;..."`, wins desc, address asc on ties | `"g14355…:1;g1hzf54…:0"` |
| `Tournaments()` | comma-separated tournament IDs | `"1"` |

Live check (tournament 1): create tx `6JjPiTVf8SkGCtV3llZhrvJ+OAJo/JjNfS2XdpJwgp0=`,
join `cxoT9xzlouXCj22HRlukNna4y/tPDgwKKSh4R5TUpKA=`, start
`8ptpEGLCs36fdlqqTnWzRXLAsFKYOsUwzmFklt173jk=`, record result
`8Q10a0izy8cM91ZhOCZaBZihoNA3wDqdu4uxX5HtyHc=`, finish
`QPdE7lTak8kn0TajCv08j2yS0joIvjfIGKbnzsehVX0=`. Standings after the one
recorded match: `"g14355…:1;g1hzf54…:0"`, status `"finished"`, winner the
creator address.

### Render (gnoweb)

The home page is now titled **Tavern Reversi v2**, notes the new
`PlayerProfile` / `PlayerHistory` / `PlayerAchievements` getters, and adds
a **Tournaments** section listing every tournament with its status,
player count, and (when finished) its winner. Per-game pages are
unchanged.

---

# Part 2 — Tavern Puzzles

A daily Reversi puzzle realm. Each puzzle is a board position + a side to
move. The realm verifies solutions on-chain with the same legal-move /
flip logic as the duel realm.

## How solving works

- `SolvePuzzle(puzzleID, x, y)` submits a move (file `x` 0=a…7=h, rank `y`
  0=1…7=8) for the puzzle's side to move.
- It **panics** when the puzzle does not exist, the caller already solved
  it, or the move is illegal (flips no discs) or off the board.
- It **returns `true`** when the move flips at least as many discs as the
  puzzle's best move — the solve is recorded — and **`false`** when the
  move is legal but weaker. A wrong answer still counts as an attempt, and
  the player may try again.
- The expected move is **never exposed** before solving: no getter returns
  it, and the Render pages never show it. `PuzzleSolution` reveals it only
  to a player who already solved that puzzle.

## Daily rotation

Puzzles rotate by block time (`time.Now()` in a realm is the block
timestamp): the puzzle of Unix day N is puzzle `(N % count) + 1`. No admin
action is needed for the daily change; adding puzzles changes the
rotation automatically.

## Seeded puzzles (7, one per day for a week)

Each position was reached in a real random game and verified offline to
have a **unique** best move (it flips strictly more discs than any other
legal move). Best-move flip counts are 3–6 discs; sides and game phases
are mixed.

| # | Side to move | Best move | Flips | Position (after N moves) |
|---|---|---|---|---|
| 1 | White | e3 | 3 | after 7 moves |
| 2 | Black | d6 | 3 | after 8 moves |
| 3 | Black | d7 | 4 | after 16 moves |
| 4 | White | c1 | 4 | after 17 moves |
| 5 | Black | a5 | 3 | after 24 moves |
| 6 | White | g5 | 6 | after 29 moves |
| 7 | Black | h4 | 5 | after 34 moves |

(The board strings live in `seedPuzzles` in `tavern_puzzles.gno`.)

## Functions

### State-changing

| Function | Arguments | Behaviour / rules |
|---|---|---|
| `SolvePuzzle` | `puzzleID, x, y int` | See "How solving works" above. Returns `bool`. |
| `AddPuzzle` | `board string, side int, expectedMove string` | Keeper only (the deployer address `g14355…`). Validates: board exactly 64 chars of `0`/`1`/`2`; side `1` (Black) or `2` (White); `expectedMove` a coordinate like `"d3"` that is legal for the side to move. Returns the new puzzle ID. The stored `ExpectedFlips` is computed from the board, not trusted from the caller. |

### Read-only

| Function | Returns | Example (live) |
|---|---|---|
| `PuzzleCount()` | `int` — puzzles (7 at launch) | `7` |
| `PuzzleBoard(id)` | `string` — 64 chars `'0'`/`'1'`/`'2'`, row-major | `"0000…"` |
| `PuzzleSide(id)` / `PuzzleSideString(id)` | `int` / `"black"` / `"white"` | `2` / `"white"` (puzzle 1) |
| `PuzzleExpectedFlips(id)` | `int` — discs the best move flips (a hint, not the move) | `3` (puzzle 1) |
| `PuzzleLegalMoves(id)` | comma-separated legal coords for the side to move | includes `"e3"` (puzzle 1) |
| `PuzzleSolvers(id)` / `PuzzleAttempts(id)` | `int` / `int` | see live check below |
| `TodayPuzzle()` | `int` — today's puzzle ID | (varies by day) |
| `Today()` | `int64` — today's Unix day number | |
| `PuzzleOfDay(day)` | `int` — puzzle ID for Unix day `day` | `PuzzleOfDay(0)` → `1`, `PuzzleOfDay(7)` → `1` |
| `HasSolved(addr, id)` | `bool` | |
| `PlayerSolved(addr)` | comma-separated solved puzzle IDs, ascending | `"1"` after solving puzzle 1 |
| `PlayerSolveCount(addr)` | `int` | `1` |
| `PuzzleSolution(id, addr)` | best move (`"e3"`) if `addr` solved it, else `""` | |
| `PuzzleLeaderboard(top)` | `"address:solved;..."`, solves desc, address asc; `top=0` = all | |

### Render (gnoweb)

The hall page shows **today's puzzle** (starred), the full puzzle list
with side / best-flip count / solver count, and a top-10 solvers
leaderboard. A per-puzzle page (`:id`) shows the board with legal moves
marked `•`, the side to move, the flip target, and solve/attempt counts —
never the solution.

## Live check (7 Dec 2026, today's puzzle = #5)

Verified live with `verify_v2.py` (step `puzzles`): today was puzzle 5
(Black to move, best move **a5**, 3 flips; legal moves
`"h1,e2,d3,h3,a4,h4,a5,f5,a6,b6"`). The opponent submitted the legal but
weaker **h4** (2 flips) → tx `Os7CVUM4VLJtFfxorNXMgk+69XKDRKLuWPqaEjtbQPw=`,
returned `false`, `HasSolved` stayed `false`, `PuzzleAttempts` became 1.
The deployer then submitted **a5** → tx
`fte7qIfe3M4MiL0/vqsUk0iBn6oCYThuhMdQwVxIBK0=`, returned `true`,
`HasSolved` `true`, `PlayerSolved` `"5"`, `PuzzleSolution` `"a5"` for the
solver and `""` for the opponent, `PuzzleSolvers` 1, leaderboard
`"g14355…:1"`.

## What was cut, and why

- **Full tournament brackets / elimination engine**: cut. The registry
  (create / join / start / record / finish + standings) covers the
  tournament story for the demo without any escrow or bracket logic that
  could break the duel engine. A bracket would need byes, seeding, and
  progression rules — real scope for a follow-up, not for the remaining
  days before the deadline.
- **Puzzle move sequences** (multi-move solutions): cut. Single best-move
  verification is the honest, testable core; sequences would need the
  realm to also play the opponent's replies, which is a second game engine.
- **Admin rotation of the daily puzzle**: not needed — rotation is
  automatic from block time, and `AddPuzzle` lets the keeper extend the
  set at any time.
