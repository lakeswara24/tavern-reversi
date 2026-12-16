# Tavern Reversi — demo video plan

**Target:** one polished video, **~2–3 minutes**, for the Gnome Tavern
Hackathon submission (DoraHacks). Shows a real match played live on the
Onyx testnet, plus the profile, puzzle and tournament features — all on
the real frontend, no mocks, no staged screenshots.

> **Recording is NOT done on this VM** — there is no browser or screen
> recorder here. Record later via the **device browser** (Riki's PC
> Chrome), following the pre-flight checklist below. This file is the
> complete shoot + edit plan so the recording session takes one pass.

## The story (one sentence)

*You walk into the tavern, open a table for 1 GNOT, play a real match
move by move on-chain, watch the pot pay out — and on the way out you
solve the daily puzzle and check where you stand.*

## Pre-flight checklist (before pressing record)

- [ ] **Two funded wallets.** The match needs two players. Player A =
  Riki's Adena wallet (Onyx testnet, funded from the faucet). Player B =
  a second Adena profile / second browser profile with its own testnet
  wallet, also funded. Each side needs ~2–3 GNOT: 1 GNOT wager + ~1–2
  GNOT gas for a full game. (Testnet only — never real funds.)
- [ ] **Frontend up.** Open the published site (GitHub Pages URL from
  `README.md`, or `http://127.0.0.1:8123/` served from `web/`). Confirm
  the header pill says **"Onyx · live"** and the lobby lists tables.
- [ ] **A fresh table.** Don't reuse an old game — the video opens a new
  one on camera (Shot 2). If an open table is already waiting, join that
  instead and adjust the narration ("joining an open table").
- [ ] **Puzzle not yet solved by the recording wallet.** Today's puzzle
  is shown in Shot 6; if Riki's wallet already solved it, open a
  different one (`#/puzzle/<id>`, any of 1–7) and say so on camera.
  (Puzzle #5 was already solved by the deployer test key on 7 Dec — that
  doesn't matter, solving is per-address.)
- [ ] **Sound on, quiet room.** The frontend has synthesized sound
  effects (place/flip/win) — leave them on; they sell the tavern feel.
  Mute desktop notifications. Close unrelated tabs.
- [ ] **Record at 1920×1080**, Chrome, full window (not fullscreen —
  keep the browser chrome visible so the URL bar proves it's the real
  site). Capture system audio + microphone for narration. Record the
  narration live if comfortable; otherwise record the screen silent and
  voice it over in the edit using the script below.
- [ ] **Rehearse the match once.** Play a throwaway practice game
  (`#/practice`, off-chain) to warm up — the recorded match should look
  confident, not hesitant. A real 60-move match takes ~10–15 minutes
  with two wallets; the edit cuts it to ~60 seconds (see Shot 4).

## Shot list + narration script

Total narration ≈ 380 words ≈ 2:30 at a relaxed pace. Timings are for the
*edited* video. "On screen" is what the viewer sees; "Do" is the action.

### Shot 1 — The tavern door (0:00–0:15)

- **On screen:** Lobby (`#/`). Hero line, live stats, "Live at the
  tavern" feed, open tables.
- **Do:** Slow scroll down the lobby, pause on the live feed.
- **Narration:** *"Tavern Reversi is Reversi played for real on Gno.land.
  Every disc you place is a transaction on the Onyx testnet. Every win
  moves your Elo. And every wagered table pays the winner from escrow —
  no house, no middleman, just the realm."*

### Shot 2 — Open a table, 1 GNOT (0:15–0:35)

- **On screen:** Lobby → wager chips → click **1 GNOT** → **Create
  table** → Adena preview modal (call `CreateGame`, stake 1 GNOT, gas)
  → approve in Adena → table opens, "Waiting for a challenger".
- **Do:** Narrate over the clicks; hold the Adena preview on screen for
  a beat — it proves nothing is signed blind.
- **Narration:** *"One GNOT a side. The stake goes straight into the
  realm's escrow — the frontend shows you the exact call before Adena
  signs anything. Now we wait for a challenger."*

### Shot 3 — The challenger joins (0:35–0:50)

- **On screen:** Switch to Player B's browser (second profile) → lobby
  → the open table → **Join as White** → Adena preview (`JoinGame`,
  matching 1 GNOT stake) → approve → board appears, Black to move, pot
  banner reads **2 GNOT**.
- **Do:** Cut between the two browsers; linger on the pot banner.
- **Narration:** *"White joins and matches the stake. The pot is two
  GNOT now, held by the realm. Black moves first — that's us."*

### Shot 4 — The match (0:50–1:50, the heart of the video)

- **On screen:** The board, played live. Opening moves at normal speed
  (3–4 moves, disc flips visible + flip sound), then a **jump cut** with
  the move counter climbing (on-screen caption: *"moves 5–45, sped up"*),
  then back to normal speed for the endgame (last ~5 moves), the final
  board, and the game-over banner.
- **Do:** Play the whole match for real across both browsers. In the
  edit: keep the opening and the ending, speed-ramp the middle (4–8×),
  cut on flips. Show one **legal-move glow** close-up and one corner
  take. If a pass happens, keep it — the realm auto-passes and the UI
  says so.
- **Narration:** *"The realm enforces the rules — only legal moves glow,
  and an illegal move is rejected on-chain. Corners can't be flipped, so
  the whole endgame is a fight for them. Sixty moves later…"*
  *(pause for the final board)* *"…Black takes it, 38 to 26."*
  *(Use the real final score — don't script a number in advance.)*

### Shot 5 — Game over + the pot (1:50–2:10)

- **On screen:** Game-over banner (winner + final score + "takes the
  pot of 2 GNOT") → click the winner's name → **player profile**:
  Elo sparkline moving, match history row for this game, an achievement
  unlocking (e.g. 🏆 First Win / 💰 High Roller) → back to the
  **leaderboard** showing the new Elo.
- **Do:** One continuous flow: banner → profile → leaderboard. Pause on
  the achievement card.
- **Narration:** *"Game over — and the pot pays out automatically, no
  claim button, no admin. The win is already on the profile: Elo up,
  match history logged, and a High Roller achievement for winning a
  wagered game."*

### Shot 6 — The daily puzzle (2:10–2:35)

- **On screen:** `#/puzzle` — today's board, "Black to move · best move
  flips 3 discs" → hover the legal squares → click the best move →
  Adena preview (`SolvePuzzle`) → approve → **"✅ Solved!"** + the best
  move revealed → solvers leaderboard with the new entry.
- **Do:** Solve it in one take if possible; if the first pick is wrong
  (a legal but weaker move), keep it in — the realm returns `false`,
  counts the attempt, and you try again. That *is* the feature.
- **Narration:** *"One more thing before last orders: the daily puzzle.
  One board, one best move — the realm checks your answer on-chain, and
  it never shows the solution until you've earned it."*

### Shot 7 — The sign-off (2:35–2:50)

- **On screen:** `#/tournaments` — the Tavern Cup card, standings
  table, "Create a tournament" button → cut back to the lobby hero.
- **Do:** Slow scroll, end on the hero line.
- **Narration:** *"Tables, profiles, puzzles, tournaments — all of it
  on-chain, all of it playable right now on the Onyx testnet. Pull up a
  chair. Tavern Reversi."*
- **End card (3 s, static):** Title + the live site URL + the three
  realm links (v2, puzzles, v1) + "Gnome Tavern Hackathon · Gno.land ·
  Onyx testnet".

## Editing notes

- **Honesty rules:** every board, score, Elo number and tx in the video
  must be the real on-chain state at record time. Never fake a balance,
  a pot, or a win. If the recorded match ends in a draw, say so — the
  draw split is also a feature (Shot 5 narration: "a draw splits the
  pot").
- **Speed ramps, not fake moves:** the middle of the match is sped up,
  never simulated. Keep the move counter visible during the ramp so the
  viewer can see it's one continuous game.
- **Captions:** burn in the key facts as lower-thirds: *"1 GNOT wager"*,
  *"pot 2 GNOT · escrowed by the realm"*, *"Elo 1000 → 1016"*,
  *"solved on-chain"*. Judges watch muted more often than you'd think.
- **Music:** the frontend's own sound effects carry the tavern feel;
  add a quiet acoustic bed under the narration only if it doesn't fight
  the flip sounds. No copyrighted music.
- **Length discipline:** if the cut runs past 3:00, trim Shot 4's middle
  first, then Shot 1. Never cut Shots 5–6 — the payout and the puzzle
  are the proof.

## After the recording

1. Upload the video (YouTube, unlisted is fine) and paste the link into
   the **🎬 Demo video** placeholder at the top of `README.md`.
2. Watch it once through on mute: every caption and end-card link must
   be readable; the site URL must be exact.
3. The video + the live site + this repo are the submission package for
   17 Dec (only on Riki's "kirim").
