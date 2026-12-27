import { describe, expect, it } from "vitest";
import { GameState } from "./GameState";
import { Move } from "./Move";

/** Counts leaf positions at `depth` - compared against published reference values. */
function perft(gs: GameState, depth: number): number {
  if (depth === 0) return 1;
  const moves = gs.getValidMoves();
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const m of moves) {
    gs.makeMove(m, false);
    nodes += perft(gs, depth - 1);
    gs.undoMove();
  }
  return nodes;
}

/** Plays coordinate moves like "e2e4" or "e7e8q". */
function playAll(gs: GameState, moves: string[]): void {
  for (const n of moves) {
    const legal = gs.getValidMoves();
    const m = legal.find((x) => x.notation === n);
    if (!m) throw new Error(`illegal move ${n} in ${gs.toFen()}`);
    gs.play(m, legal);
  }
}

describe("perft (move generation correctness)", () => {
  // Reference numbers: https://www.chessprogramming.org/Perft_Results
  const cases: [string, string, number[]][] = [
    ["start position", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", [20, 400, 8902, 197281]],
    ["kiwipete (castling, pins, en passant)", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
    ["position 3 (en passant discovered checks)", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
    ["position 4 (promotions, castling through check)", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
    ["position 5", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379]],
  ];
  for (const [name, fen, expected] of cases) {
    it(name, () => {
      const gs = new GameState(fen);
      expected.forEach((n, i) => expect(perft(gs, i + 1)).toBe(n));
      expect(gs.toFen()).toBe(fen); // make/undo restored everything
    });
  }
});

describe("rules", () => {
  it("detects checkmate (fool's mate)", () => {
    const gs = new GameState();
    playAll(gs, ["f2f3", "e7e5", "g2g4", "d8h4"]);
    expect(gs.getStatus()).toEqual({ kind: "checkmate", winner: "b" });
    expect(gs.moveLog.at(-1)!.san).toBe("Qh4#");
  });

  it("detects stalemate", () => {
    const gs = new GameState("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    expect(gs.getStatus()).toEqual({ kind: "draw", reason: "stalemate" });
  });

  it("detects threefold repetition", () => {
    const gs = new GameState();
    playAll(gs, ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]);
    expect(gs.getStatus()).toEqual({ kind: "draw", reason: "repetition" });
    gs.undoMove();
    expect(gs.getStatus().kind).toBe("playing");
  });

  it("detects the fifty-move rule", () => {
    const gs = new GameState("4k3/8/8/8/8/8/8/R3K3 w - - 99 80");
    playAll(gs, ["a1a2"]);
    expect(gs.getStatus()).toEqual({ kind: "draw", reason: "fifty-move" });
  });

  it("detects insufficient material", () => {
    expect(new GameState("4k3/8/8/8/8/8/8/4KB2 w - - 0 1").getStatus()).toEqual({ kind: "draw", reason: "insufficient-material" });
    expect(new GameState("4k3/8/8/8/8/8/8/3QK3 w - - 0 1").getStatus().kind).toBe("playing");
  });

  it("castles and undoes castling", () => {
    const fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    const gs = new GameState(fen);
    playAll(gs, ["e1g1"]);
    expect(gs.board[7][5]).toBe("wR");
    expect(gs.board[7][6]).toBe("wK");
    expect(gs.moveLog.at(-1)!.san).toBe("O-O");
    gs.undoMove();
    expect(gs.toFen()).toBe(fen);
  });

  it("captures en passant", () => {
    const gs = new GameState();
    playAll(gs, ["e2e4", "a7a6", "e4e5", "d7d5", "e5d6"]);
    expect(gs.board[3][3]).toBe("--"); // black pawn on d5 removed
    expect(gs.moveLog.at(-1)!.san).toBe("exd6");
    expect(gs.moveLog.at(-1)!.pieceCaptured).toBe("bP");
  });

  it("promotes to the chosen piece", () => {
    const gs = new GameState("8/P6k/8/8/8/8/8/K7 w - - 0 1");
    const moves = gs.getValidMoves().filter((m) => m.startRow === 1);
    expect(moves.map((m) => m.promotion).sort()).toEqual(["B", "N", "Q", "R"]);
    gs.play(moves.find((m) => m.promotion === "N")!);
    expect(gs.board[0][0]).toBe("wN");
    expect(gs.moveLog.at(-1)!.san).toBe("a8=N");
  });

  it("disambiguates SAN", () => {
    const gs = new GameState("4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1");
    const legal = gs.getValidMoves();
    gs.play(legal.find((m) => m.notation === "b1d2")!, legal);
    expect(gs.moveLog.at(-1)!.san).toBe("Nbd2");
  });

  it("does not allow moving a pinned piece", () => {
    const gs = new GameState("4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1");
    expect(gs.getValidMoves().some((m) => m.pieceMoved === "wB")).toBe(false);
  });

  it("ragequit ends the game for the quitter and can be taken back", () => {
    const gs = new GameState();
    playAll(gs, ["e2e4"]);
    expect(gs.ragequit()).toBe(true); // black (to move) quits
    expect(gs.getStatus()).toEqual({ kind: "ragequit", quitter: "b", winner: "w" });
    expect(gs.ragequit("w")).toBe(false); // a second quit doesn't change who quit
    expect(gs.getStatus()).toMatchObject({ quitter: "b" });
    expect(gs.undoEnding()).toEqual({ type: "ragequit", color: "b" });
    expect(gs.getStatus().kind).toBe("playing");
    expect(gs.undoEnding()).toBe(null);
  });

  it("timeout: the flagged player loses", () => {
    const gs = new GameState();
    playAll(gs, ["e2e4"]);
    expect(gs.timeout("b")).toBe(true);
    expect(gs.getStatus()).toEqual({ kind: "timeout", loser: "b", winner: "w" });
    expect(gs.agreeDraw()).toBe(false); // game already over
  });

  it("draw by agreement", () => {
    const gs = new GameState();
    expect(gs.agreeDraw()).toBe(true);
    expect(gs.getStatus()).toEqual({ kind: "draw", reason: "agreement" });
  });

  it("can't end a game that is already over", () => {
    const gs = new GameState();
    playAll(gs, ["f2f3", "e7e5", "g2g4", "d8h4"]); // checkmate
    expect(gs.ragequit()).toBe(false);
    expect(gs.timeout("w")).toBe(false);
    expect(gs.getStatus().kind).toBe("checkmate");
  });

  it("keeps the Python coordinate notation", () => {
    const gs = new GameState();
    expect(new Move([6, 4], [4, 4], gs.board).notation).toBe("e2e4");
    expect(gs.placementFen()).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR");
  });
});
