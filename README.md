# Tavern Reversi

**On-chain Reversi duels on Gno.land — with Elo, wagers, profiles, achievements,
a daily puzzle, and tournaments.**

A Gnome Tavern Hackathon entry (DoraHacks, solo, free entry). The first
Reversi on Gno — no Reversi, chess, or other board game existed on Gno.land
when this was built (Battleship was already taken).

> 🎬 **Demo video:** _[LINK TO COME — to be recorded after the review, before
> the 17 Dec submission. See `VIDEO_PLAN.md` for the shot list + script.]_

## Live on the Onyx testnet (`onyx-1`)

| Piece | Realm | gnoweb |
|---|---|---|
| **v2 — the game** (primary) | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2` | https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi_v2 |
| **Puzzles** | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles` | https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_puzzles |
| **v1 — the original** (legacy) | `gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi` | https://onyx.testnets.gno.land/r/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4/tavern_reversi |

**Frontend:** static files in `web/` — run locally (below) or on GitHub Pages
(after the repo is pushed; see [Publish the frontend](#publish-the-frontend-on-github-pages)).

**Testnet only — no real funds.** All GNOT here is testnet GNOT from the
[faucet](https://faucet.gno.land). Never send real funds anywhere for this
game, and never paste a seed phrase or private key into any website —
including this one.

## How to play

Reversi (Othello) on an 8×8 board. Black moves first. Place a disc on an
empty square so it traps one or more enemy discs in a straight line (any of
the 8 directions) between your new disc and one you already own — every
trapped disc flips to your colour. A move that flips nothing is illegal.
If you have no legal move, you pass. When neither side can move, the game
ends and the most discs wins. Corners can never be flipped — they're the
most valuable squares on the board.

1. **Open a table** in the lobby (or join an open one). The creator plays
   Black and moves first; the joiner plays White and matches the wager.
2. **Play your disc** on a glowing square. Only legal moves are offered —
   the realm enforces the rules on-chain.
3. **Win the pot.** The winner takes 2× the wager from escrow; a draw
   splits it. Elo updates after every finished game (start 1000, K=32).

To play for real you need the [Adena wallet](https://adena.app) (Chrome
extension) on the **Onyx testnet**, funded with testnet GNOT from the
[faucet](https://faucet.gno.land). Every action first shows a preview of
the exact call, stake and gas; Adena asks you to approve it. **No wallet?**
You can still watch any game live, replay game #1, solve puzzles
(read-only), and play the practice table — and every table links to its
gnoweb page, where the Call tab can run `JoinGame` / `MakeMove` directly.

Costs (measured on-chain): a move costs ~7.4M gas; the frontend asks Adena
for 15M gas wanted and a 20,000 ugnot fee (≈ 0.02 GNOT). A full 60-move game
costs each player roughly 1–3 GNOT in fees on testnet. Wagers are escrowed
by the realm and paid out automatically at game end.

### Beyond the tables

- **Player profiles** (`#/profile/<address>`) — Elo, W/L/D, win streaks, an
  Elo-history sparkline (one point per finished game), a match-history table,
  and 7 achievements: 🏆 First Win, 🔥 Hot Streak (3 in a row), 🔥 On Fire
  (5 in a row), 🍻 Tavern Regular (10 games), 🎯 Shutout (win with the
  opponent on 0 discs), 💰 High Roller (win a wagered game), ⚔️ Giant Killer
  (beat a higher-rated opponent). Achievements are computed on-chain from
  the match record, so they can never drift out of sync.
- **Daily puzzle** (`#/puzzle`) — one board a day, one best move to find.
  The realm verifies your answer on-chain: a move that flips at least as
  many discs as the best move counts as a solve; a weaker legal move counts
  as an attempt and you can try again. The solution is never exposed before
  you solve it. Puzzles rotate automatically by block time; 7 seeded
  puzzles, each with a unique best move.
- **Tournaments** (`#/tournaments`) — named events with a standings book.
  Create one, others join while registering, the creator starts it (≥ 2
  players), records results round by round, and declares the winner.
  Tournaments hold **no funds** and run no games — they are a standings
  book for matches played at the lobby tables. No bracket engine, by design.
- **Practice table** (`#/practice`) — off-chain, no wallet: play the house
  AI at three levels (😊 Easy, 🙂 Medium, 😤 Hard) or two-player on one
  screen.

## How the pieces fit

```
                         ┌─────────────────────┐
                         │  web/ (static site) │
                         │  index.html/app.js/ │
                         │  styles.css         │
                         └──────┬──────┬───────┘
        reads via vm/qeval      │      │  writes via Adena
        (public Onyx RPC,       │      │  (window.adena DoContract,
         CORS open, no proxy)   │      │   /vm.m_call, preview first)
                                │      │
              ┌─────────────────┘      └─────────────────┐
              ▼                                          ▼
 ┌────────────────────────┐               ┌────────────────────────┐
 │ tavern_reversi_v2      │               │ tavern_puzzles         │
 │ (realm_v2/)            │               │ (puzzles/)             │
 │ - game engine: board,  │               │ - 7 seeded puzzles     │
 │   legal moves, flips,  │               │ - SolvePuzzle verifies │
 │   pass/end, Elo, wager │               │   a move on-chain      │
 │   escrow, payout       │               │ - daily rotation by    │
 │ - PlayerProfile /      │               │   block time           │
 │   PlayerHistory /      │               │ - solvers leaderboard  │
 │   PlayerAchievements   │               └────────────────────────┘
 │ - Tournaments registry │
 │   (create/join/start/  │
 │   record/finish)       │
 └────────────────────────┘
              │
              │ v1 (realm/) — the original, untouched:
              │ same engine, no profiles/puzzles/tournaments.
              │ Still live; game #1 (60 moves, White won 41–23,
              │ 1 GNOT a side) replays from web/game1-moves.json.
```

- **Frontend reads** chain state with `vm/qeval` POSTs to
  `https://rpc.onyx.testnets.gno.land:443` (the RPC sends
  `access-control-allow-origin: *`, so no proxy or backend is needed) and
  polls (8 s on a table, 15 s in the lobby). qeval returns Go-syntax
  values, parsed with small regexes — never `eval()`.
- **Frontend writes** go through Adena only. The page never asks for, and
  never touches, a seed phrase or private key.
- **Realm paths use underscores** (`tavern_reversi_v2`) because Gno
  requires the last path element to be a valid package name; hyphens are
  not allowed there.
- **Game links:** `#/game/1` is the v1 original (legacy link, kept
  working); `#/game/v2/<id>` is explicit v2; `#/game/<id>` with id > 1
  goes to v2. The v1 60-move replay renders only for v1 game 1.

## Repo layout

| Path | What it is |
|---|---|
| `realm/` | v1 realm source (`tavern_reversi.gno`, 30 tests). **Do not modify — live and frozen.** |
| `realm_v2/` | v2 realm source (`tavern_reversi_v2.gno`, 45 tests) + `deploy-pkg/` (realm + `gnomod.toml` only, as deployed). |
| `puzzles/` | Puzzles realm source (`tavern_puzzles.gno`, 11 tests) + `deploy-pkg/`. |
| `web/` | The frontend (static, zero dependencies). See `web/README.md`. |
| `REALM_API.md` | v1 realm API (functions, gas, deploy proof, game-1 record). |
| `REALM_V2_API.md` | v2 + puzzles API (profiles, achievements, tournaments, daily rotation, live verification). |
| `VIDEO_PLAN.md` | Shot list + narration script for the ~2–3 min demo video. |
| `deploy-pkg/` | v1 deploy package (realm + `gnomod.toml` only). |

The deployer key is a throwaway testnet key; no mnemonics or secrets are
stored anywhere in this repo.

## Run the frontend locally

```sh
cd web
python3 -m http.server 8123
# open http://127.0.0.1:8123/
```

Any static server works (`npx serve`, `python3 -m http.server`, …).
Opening `index.html` directly via `file://` also loads, but `fetch()` of
`game1-moves.json` may be blocked by some browsers — use a local server.

Without a wallet you can already: browse the lobby, open game #1 and replay
all 60 moves, read the leaderboard and any player profile, study the daily
puzzle, and play the practice table.

## Testing

```sh
# Realm unit tests (needs the gno toolchain, ../RESEARCH.md §2)
gno test ./realm_v2/... ./puzzles/... ./realm/...

# Frontend — all against the LIVE Onyx RPC (no browser needed)
cd web
node --check app.js        # syntax
node smoke-test.mjs        # 67 checks: v1 game 1 + 60-move replay,
                           # practice-AI levels, v2 games/profiles/
                           # achievements/tournaments, puzzles realm
node view-harness.mjs '#/' # every view renders without throwing
node view-harness.mjs '#/leaderboard'
node view-harness.mjs '#/profile/g14355sv6x5fe3q2c60ehpj2afc7et6g2l479lt4'
node view-harness.mjs '#/puzzle'
node view-harness.mjs '#/tournaments'
node view-harness.mjs '#/game/1'    # v1 game 1 + replay controls
node view-harness.mjs '#/game/v2/1' # v2 game 1, no v1 replay (asserted)
ACTIVE=1 node view-harness.mjs '#/'        # live feed with an active game
ACTIVE=1 node view-harness.mjs '#/game/1'  # spectator mode, no wallet
```

Live verification so far (7 Dec 2026): v1 game 1 played in full on Onyx
(60 moves, White won 41–23, pot paid out); a v2 wagered game finished by
resignation; a full 60-move v2 game (White won 47–17); a tournament created
→ joined → started → result recorded → finished; a puzzle solved correctly
*and* incorrectly (weak move returns `false`, attempt counted). See
`REALM_API.md`, `REALM_V2_API.md` and `verify-v2.log` for tx hashes.

## Publish the frontend on GitHub Pages

The repo is pushed from Riki's PC (the push itself is **not** part of this
work — do it there). After the push, publish the `web/` folder as the live
site. GitHub Pages can only serve a branch root (or `/docs`), not an
arbitrary subfolder, so the site goes on a dedicated `gh-pages` branch
whose root is the contents of `web/`. Run this from the repo root on the
PC, with `main` up to date:

```sh
# 1. Push main first (if not already pushed)
git push origin main

# 2. Build the gh-pages branch from web/ (contents at the branch root)
git checkout --orphan gh-pages
git rm -rf .
git checkout main -- web
mv web/* .
rmdir web
git add -A
git commit -m "Publish Tavern Reversi frontend (web/)"
git push origin gh-pages
git checkout main

# 3. In the GitHub web UI: repo → Settings → Pages
#    → Build and deployment → Source: "Deploy from a branch"
#    → Branch: gh-pages, Folder: / (root) → Save.
#    The site goes live at https://<username>.github.io/<repo>/
#    (give it a minute, then open the URL and check the lobby loads
#    and the header pill says "Onyx · live").
```

Notes:

- **No build step, no secrets, no env vars.** The site is plain static
  files; the only runtime dependency is the public Onyx RPC, which the
  browser calls directly (CORS is open). All links inside the site are
  relative, so it works under the `/<repo>/` subpath.
- **To update the live site later:** repeat step 2 from an up-to-date
  `main` (or `git checkout gh-pages`, copy the new `web/` contents over,
  commit, push). The `gh-pages` branch contains *only* the site files —
  never merge it back into `main`.
- **Alternative (GitHub Actions):** instead of the `gh-pages` branch, add
  a workflow using `actions/upload-pages-artifact` (path: `web`) +
  `actions/deploy-pages`. More moving parts; the branch method above is
  the simplest thing that works.
- **Don't forget the demo video link** at the top of this README once the
  video is recorded (see `VIDEO_PLAN.md`).

## What was deliberately cut

- **Full tournament brackets / elimination engine** — the registry
  (create / join / start / record / finish + standings) covers the
  tournament story without escrow or bracket logic that could risk the
  duel engine. Byes, seeding and progression are a follow-up, not a
  pre-deadline risk.
- **Puzzle move sequences** (multi-move solutions) — single best-move
  verification is the honest, testable core; sequences would need the
  realm to also play the opponent's replies (a second game engine).
- **Admin rotation of the daily puzzle** — rotation is automatic from
  block time, and `AddPuzzle` lets the keeper extend the set any time.

## Hackathon

- **Event:** Gnome Tavern | Gno.land, on DoraHacks. Deadline **Fri 18 Dec
  2026, 08:00 WIB**. Submit on **17 Dec** (buffer day), only on Riki's
  "kirim".
- **Prizes:** $10,000 upfront in GNOT across 16 projects (1st $2,000,
  2nd $1,000, 14× Builder Award $500); up to $30,000 further retention
  prizes at month 3/6 with heavy conditions (not the target).
- **Judging:** technical quality 40%, user appeal 20%, creativity 20%,
  docs/demo 20%. Requirements: live deployment on the Gno.land testnet,
  public code repo, README, demo video, short description. Genuine Gno
  component (realm) required. Project names must NOT use the "Gno" prefix.
- **Why Reversi:** first Reversi on Gno (verified — none existed;
  Battleship was already taken and done well). Turn-based async play fits
  blockchain UX; the rules are compact and fully verifiable on-chain;
  leaderboard + Elo + wagers give real reasons to play; the "Tavern"
  theme fits the hackathon name.
