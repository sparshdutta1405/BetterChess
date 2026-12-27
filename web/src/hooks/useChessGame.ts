import { useCallback, useMemo, useReducer, useRef } from "react";
import { GameState } from "../engine/GameState";
import type { Move } from "../engine/Move";
import type { Board, Color, Ending, GameStatus, Square } from "../engine/types";

/** What the board looked like after each ply - used for animation and for reviewing old moves. */
export interface Ply {
  board: Board;
  checkSquare: Square | null;
}

export interface GameView {
  turn: Color;
  legal: Move[];
  status: GameStatus;
  history: Move[];
  plies: Ply[]; // plies[0] = start position, plies[i] = after history[i - 1]
}

export interface MoveResult {
  move: Move;
  before: string; // placement FEN before
  after: string;  // placement FEN after
  moveNumber: number;
  status: GameStatus;
}

function snapshot(gs: GameState): Ply {
  return {
    board: gs.board.map((row) => [...row]),
    checkSquare: gs.inCheck() ? (gs.whiteToMove ? gs.whiteKing : gs.blackKing) : null,
  };
}

/** React wrapper around the (mutable) GameState engine. */
export function useChessGame() {
  const gsRef = useRef<GameState | null>(null);
  const pliesRef = useRef<Ply[]>([]);
  if (!gsRef.current) {
    gsRef.current = new GameState();
    pliesRef.current = [snapshot(gsRef.current)];
  }
  const [version, bump] = useReducer((x: number) => x + 1, 0);

  const view = useMemo<GameView>(() => {
    const gs = gsRef.current!;
    const legal = gs.getValidMoves();
    return {
      turn: gs.turn,
      legal,
      status: gs.getStatus(legal),
      history: [...gs.moveLog],
      plies: [...pliesRef.current],
    };
  }, [version]); // the engine is mutable; `version` changes after every move/undo/reset

  const makeMove = useCallback((move: Move): MoveResult => {
    const gs = gsRef.current!;
    const before = gs.placementFen();
    gs.play(move);
    pliesRef.current.push(snapshot(gs));
    bump();
    return { move, before, after: gs.placementFen(), moveNumber: gs.moveLog.length, status: gs.getStatus() };
  }, []);

  /** Ends the game: the side to move gives up. Returns who quit, or null if the game was already over. */
  const ragequit = useCallback((): Color | null => {
    const gs = gsRef.current!;
    const quitter = gs.turn;
    if (!gs.ragequit(quitter)) return null;
    bump();
    return quitter;
  }, []);

  /** A player's clock ran out. */
  const timeout = useCallback((color: Color): boolean => {
    const ok = gsRef.current!.timeout(color);
    if (ok) bump();
    return ok;
  }, []);

  /** Both players agreed to a draw. */
  const agreeDraw = useCallback((): boolean => {
    const ok = gsRef.current!.agreeDraw();
    if (ok) bump();
    return ok;
  }, []);

  /**
   * Undo takes back a ragequit / agreed draw first (returns its Ending), otherwise the last move.
   * A timeout is final - time can't be given back - so undo does nothing then.
   */
  const undo = useCallback((): MoveResult | Ending | null => {
    const gs = gsRef.current!;
    if (gs.ending?.type === "timeout") return null;
    if (gs.ending) { const e = gs.undoEnding()!; bump(); return e; }
    if (!gs.moveLog.length) return null;
    const moveNumber = gs.moveLog.length;
    const before = gs.placementFen();
    const move = gs.undoMove()!;
    pliesRef.current.pop();
    bump();
    return { move, before, after: gs.placementFen(), moveNumber, status: gs.getStatus() };
  }, []);

  const reset = useCallback(() => {
    gsRef.current = new GameState();
    pliesRef.current = [snapshot(gsRef.current)];
    bump();
  }, []);

  return { view, makeMove, undo, reset, ragequit, timeout, agreeDraw };
}
