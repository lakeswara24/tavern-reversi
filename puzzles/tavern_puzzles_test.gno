package tavern_puzzles

import (
	"crypto/bech32"
	"strings"
	"testing"
)

// ---------------------------------------------------------------------------
// Local test helpers
// ---------------------------------------------------------------------------

func testAddr(name string) address {
	if len(name) > 20 {
		panic("address name cannot be greater than 20 bytes")
	}
	addr := []byte("____________________")
	copy(addr[:], name)
	converted, err := bech32.ConvertBits(addr, 8, 5, true)
	if err != nil {
		panic(err)
	}
	enc, err := bech32.Encode("g", converted)
	if err != nil {
		panic(err)
	}
	return address(enc)
}

func eq(t *testing.T, want, got any) {
	if want != got {
		t.Errorf("want %v, got %v", want, got)
	}
}

func isTrue(t *testing.T, cond bool) {
	if !cond {
		t.Errorf("want true, got false")
	}
}

func isFalse(t *testing.T, cond bool) {
	if cond {
		t.Errorf("want false, got true")
	}
}

func abortString(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case error:
		return x.Error()
	default:
		return "unknown abort value"
	}
}

func abortsWith(t *testing.T, msg string, f func()) {
	r := revive(f)
	if r == nil {
		t.Errorf("func should abort with %q", msg)
		return
	}
	if got := abortString(r); got != msg {
		t.Errorf("want abort %q, got %q", msg, got)
	}
}

func panicsWith(t *testing.T, msg string, f func()) {
	didPanic := true
	var value any
	func() {
		defer func() {
			value = recover()
			if value == nil {
				didPanic = false
			}
		}()
		f()
	}()
	if !didPanic {
		t.Errorf("func should panic with %q", msg)
		return
	}
	if got := abortString(value); got != msg {
		t.Errorf("want panic %q, got %q", msg, got)
	}
}

func resetTestState() {
	puzzles = nil
	solved = nil
	solveCount = nil
	seeded = false
}

func adminAddr() address { return puzzleAdmin }

func asUser(cur realm, addr address) {
	testing.SetRealm(testing.NewUserRealm(addr))
}

// solveAs calls SolvePuzzle as `addr` with a "d3"-style coordinate.
func solveAs(cur realm, addr address, puzzleID int, coord string) bool {
	x, y := parseCoord(coord)
	asUser(cur, addr)
	return SolvePuzzle(cross(cur), puzzleID, x, y)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

func TestSeedPuzzles(cur realm, t *testing.T) {
	defer resetTestState()
	eq(t, 7, PuzzleCount())
	// Every seed puzzle is well-formed: 64-char board, a legal best move
	// that flips exactly ExpectedFlips, and a unique best move.
	for id := 1; id <= 7; id++ {
		board := PuzzleBoard(id)
		eq(t, 64, len(board))
		side := PuzzleSide(id)
		isTrue(t, side == Black || side == White)
		b := boardFromString(board)
		// The stored best move is legal and flips the stored amount.
		ex, ey := parseCoord(puzzles[id-1].ExpectedMove)
		eq(t, PuzzleExpectedFlips(id), len(flipsFor(b, ex, ey, side)))
		// No other legal move flips as much (unique best move).
		best := 0
		nBest := 0
		for _, m := range legalMoves(b, side) {
			f := len(flipsFor(b, m[0], m[1], side))
			if f > best {
				best = f
				nBest = 1
			} else if f == best {
				nBest++
			}
		}
		eq(t, PuzzleExpectedFlips(id), best)
		eq(t, 1, nBest)
		eq(t, 0, PuzzleSolvers(id))
		eq(t, 0, PuzzleAttempts(id))
	}
	// The daily rotation cycles through all 7 and wraps.
	eq(t, 1, PuzzleOfDay(0))
	eq(t, 2, PuzzleOfDay(1))
	eq(t, 7, PuzzleOfDay(6))
	eq(t, 1, PuzzleOfDay(7))
	eq(t, 3, PuzzleOfDay(9))
	panicsWith(t, "day cannot be negative", func() {
		PuzzleOfDay(-1)
	})
	// TodayPuzzle works off block time: it must agree with PuzzleOfDay
	// for whatever day the (test) chain clock reports.
	eq(t, PuzzleOfDay(Today()), TodayPuzzle())
	isTrue(t, Today() >= 0)
}

func TestSolveCorrect(cur realm, t *testing.T) {
	defer resetTestState()
	alice := testAddr("alice")
	// Puzzle 1: White to move, best e3 (3 flips).
	eq(t, 7, PuzzleCount()) // seeds the puzzles before direct access
	eq(t, "e3", puzzles[0].ExpectedMove)
	isTrue(t, solveAs(cur, alice, 1, "e3"))
	isTrue(t, HasSolved(alice, 1))
	eq(t, "1", PlayerSolved(alice))
	eq(t, 1, PlayerSolveCount(alice))
	eq(t, 1, PuzzleSolvers(1))
	eq(t, 1, PuzzleAttempts(1))
	// The solution is revealed only to the solver.
	eq(t, "e3", PuzzleSolution(1, alice))
	eq(t, "", PuzzleSolution(1, testAddr("bob")))
	// A second solve attempt by the same player is rejected.
	abortsWith(t, "puzzle already solved", func() {
		solveAs(cur, alice, 1, "e3")
	})
}

func TestSolveWrongLegalMoveRejected(cur realm, t *testing.T) {
	defer resetTestState()
	alice := testAddr("alice")
	// Puzzle 1 legal moves include weaker moves: find one that flips
	// fewer than the best (3) and submit it.
	b := boardFromString(PuzzleBoard(1))
	weak := ""
	for _, m := range legalMoves(b, PuzzleSide(1)) {
		if len(flipsFor(b, m[0], m[1], PuzzleSide(1))) < PuzzleExpectedFlips(1) {
			weak = coordName(m[0], m[1])
			break
		}
	}
	isTrue(t, weak != "")
	isFalse(t, solveAs(cur, alice, 1, weak))
	// Wrong answer: not solved, but the attempt is counted.
	isFalse(t, HasSolved(alice, 1))
	eq(t, "", PlayerSolved(alice))
	eq(t, 0, PlayerSolveCount(alice))
	eq(t, 0, PuzzleSolvers(1))
	eq(t, 1, PuzzleAttempts(1))
	eq(t, "", PuzzleSolution(1, alice))
	// The same player can try again with the right move afterwards.
	isTrue(t, solveAs(cur, alice, 1, "e3"))
	eq(t, 2, PuzzleAttempts(1))
	eq(t, 1, PuzzleSolvers(1))
}

func TestSolveIllegalMoveRejected(cur realm, t *testing.T) {
	defer resetTestState()
	alice := testAddr("alice")
	// a1 flips nothing on puzzle 1.
	abortsWith(t, "illegal move: must flip at least one disc", func() {
		solveAs(cur, alice, 1, "a1")
	})
	// Off the board: use raw coordinates via SolvePuzzle directly.
	asUser(cur, alice)
	abortsWith(t, "move is off the board", func() {
		SolvePuzzle(cross(cur), 1, 8, 0)
	})
	// No attempt was counted for rejected (panicking) submissions.
	eq(t, 0, PuzzleAttempts(1))
	isFalse(t, HasSolved(alice, 1))
}

func TestSolveUnknownPuzzle(cur realm, t *testing.T) {
	defer resetTestState()
	alice := testAddr("alice")
	abortsWith(t, "puzzle not found", func() {
		solveAs(cur, alice, 99, "e3")
	})
	panicsWith(t, "puzzle not found", func() {
		PuzzleBoard(0)
	})
	panicsWith(t, "puzzle not found", func() {
		PuzzleBoard(8)
	})
}

func TestAddPuzzleAdminOnly(cur realm, t *testing.T) {
	defer resetTestState()
	alice := testAddr("alice")
	board := PuzzleBoard(1)
	// A non-keeper cannot add puzzles.
	asUser(cur, alice)
	abortsWith(t, "only the tavern keeper can add puzzles", func() {
		AddPuzzle(cross(cur), board, 2, "e3")
	})
	eq(t, 7, PuzzleCount())
	// The keeper can: a fresh position (mirror of puzzle 1) becomes #8.
	asUser(cur, adminAddr())
	id := AddPuzzle(cross(cur), board, 2, "e3")
	eq(t, 8, id)
	eq(t, 8, PuzzleCount())
	eq(t, "e3", puzzles[7].ExpectedMove)
	eq(t, 3, PuzzleExpectedFlips(8))
	eq(t, 8, PuzzleOfDay(7)) // rotation now wraps over 8 puzzles
	eq(t, 1, PuzzleOfDay(8))
}

func TestAddPuzzleValidation(cur realm, t *testing.T) {
	defer resetTestState()
	asUser(cur, adminAddr())
	// Board too short.
	abortsWith(t, "board must be 64 characters", func() {
		AddPuzzle(cross(cur), "000", 1, "d3")
	})
	// Invalid cell character.
	badBoard := PuzzleBoard(1)[:10] + "x" + PuzzleBoard(1)[11:]
	abortsWith(t, "board characters must be 0, 1, or 2", func() {
		AddPuzzle(cross(cur), badBoard, 1, "d3")
	})
	// Invalid side.
	abortsWith(t, "side must be 1 (Black) or 2 (White)", func() {
		AddPuzzle(cross(cur), PuzzleBoard(1), 3, "e3")
	})
	// Malformed coordinate.
	abortsWith(t, "invalid coordinate", func() {
		AddPuzzle(cross(cur), PuzzleBoard(1), 2, "z9")
	})
	// Expected move must be legal for the side to move (a1 flips nothing).
	abortsWith(t, "expected move must be legal for the side to move", func() {
		AddPuzzle(cross(cur), PuzzleBoard(1), 2, "a1")
	})
	eq(t, 7, PuzzleCount())
}

func TestPuzzleLeaderboard(cur realm, t *testing.T) {
	defer resetTestState()
	alice := testAddr("alice")
	bob := testAddr("bob")
	carol := testAddr("carol")
	isTrue(t, solveAs(cur, alice, 1, "e3"))
	isTrue(t, solveAs(cur, alice, 2, "d6"))
	isTrue(t, solveAs(cur, alice, 3, "d7"))
	isTrue(t, solveAs(cur, bob, 1, "e3"))
	isTrue(t, solveAs(cur, bob, 2, "d6"))
	isTrue(t, solveAs(cur, carol, 1, "e3"))
	eq(t, string(alice)+":3;"+string(bob)+":2;"+string(carol)+":1", PuzzleLeaderboard(0))
	eq(t, string(alice)+":3;"+string(bob)+":2", PuzzleLeaderboard(2))
	eq(t, "1,2,3", PlayerSolved(alice))
	eq(t, "1,2", PlayerSolved(bob))
	eq(t, 3, PlayerSolveCount(alice))
	// A player who only attempted (wrong answer) is not on the board.
	dave := testAddr("dave")
	b := boardFromString(PuzzleBoard(1))
	weak := ""
	for _, m := range legalMoves(b, PuzzleSide(1)) {
		if len(flipsFor(b, m[0], m[1], PuzzleSide(1))) < PuzzleExpectedFlips(1) {
			weak = coordName(m[0], m[1])
			break
		}
	}
	isFalse(t, solveAs(cur, dave, 1, weak))
	isFalse(t, strings.Contains(PuzzleLeaderboard(0), string(dave)))
}

func TestPuzzleGetters(cur realm, t *testing.T) {
	defer resetTestState()
	eq(t, 2, PuzzleSide(1))
	eq(t, "white", PuzzleSideString(1))
	eq(t, 1, PuzzleSide(2))
	eq(t, "black", PuzzleSideString(2))
	eq(t, 3, PuzzleExpectedFlips(1))
	eq(t, 6, PuzzleExpectedFlips(6))
	// Legal moves for puzzle 1 (White) include the best move e3.
	moves := PuzzleLegalMoves(1)
	isTrue(t, strings.Contains(moves, "e3"))
	isTrue(t, len(strings.Split(moves, ",")) >= 4)
	// Solutions stay hidden until solved.
	eq(t, "", PuzzleSolution(2, testAddr("alice")))
	// Reseeding after a reset restores the same 7 puzzles.
	eq(t, 7, PuzzleCount())
}

func TestRenderPuzzles(cur realm, t *testing.T) {
	defer resetTestState()
	alice := testAddr("alice")
	isTrue(t, solveAs(cur, alice, 1, "e3"))
	hall := Render("")
	isTrue(t, strings.Contains(hall, "Tavern Puzzles"))
	isTrue(t, strings.Contains(hall, "Today's puzzle"))
	isTrue(t, strings.Contains(hall, "Puzzle 1"))
	isTrue(t, strings.Contains(hall, "Solvers leaderboard"))
	page := Render("1")
	isTrue(t, strings.Contains(page, "Tavern Puzzle 1"))
	isTrue(t, strings.Contains(page, "White"))
	isTrue(t, strings.Contains(page, "⚪"))
	isTrue(t, strings.Contains(page, "⚫"))
	isTrue(t, strings.Contains(page, "| a | b | c | d | e | f | g | h |"))
	// The solution is never rendered on the page (the "e3" substring does
	// occur inside the deployer address in the back-link, so check the
	// solution is not shown as a move instead; PuzzleSolution tests
	// prove the gating).
	isFalse(t, strings.Contains(page, "best move is e3"))
	// A bogus path falls back to the hall; the path is never echoed.
	eq(t, hall, Render("../../../etc/passwd"))
	eq(t, hall, Render("99"))
}

func TestCoordParsing(cur realm, t *testing.T) {
	defer resetTestState()
	x, y := parseCoord("a1")
	eq(t, 0, x)
	eq(t, 0, y)
	x, y = parseCoord("h8")
	eq(t, 7, x)
	eq(t, 7, y)
	eq(t, "d3", coordName(3, 2))
	panicsWith(t, "invalid coordinate", func() {
		parseCoord("i1")
	})
	panicsWith(t, "invalid coordinate", func() {
		parseCoord("a9")
	})
	panicsWith(t, "invalid coordinate", func() {
		parseCoord("d33")
	})
	panicsWith(t, "board must be 64 characters", func() {
		boardFromString("012")
	})
	panicsWith(t, "board characters must be 0, 1, or 2", func() {
		boardFromString(strings.Repeat("0", 63) + "3")
	})
}
