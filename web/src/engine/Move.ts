import type { Board, Cell, Piece, PromotionPiece, Square } from "./types";
import { squareName } from "./types";

export interface MoveOptions {
  enPassant?: boolean;
  castle?: boolean;
  promotion?: PromotionPiece;
}

/** One move. Port of the Python `Move` class, extended with castling, en passant and promotion. */
export class Move {
  readonly startRow: number;
  readonly startCol: number;
  readonly endRow: number;
  readonly endCol: number;
  readonly pieceMoved: Piece;
  readonly pieceCaptured: Cell;
  readonly isEnPassant: boolean;
  readonly isCastle: boolean;
  readonly promotion: PromotionPiece | null;
  /** Standard algebraic notation (e.g. "Nf3", "exd5", "O-O", "e8=Q#"). Filled in by GameState.play(). */
  san = "";

  constructor(start: Square, end: Square, board: Board, opts?: MoveOptions) {
    [this.startRow, this.startCol] = start;
    [this.endRow, this.endCol] = end;
    const moved = board[this.startRow][this.startCol];
    if (moved === "--") throw new Error(`No piece on ${squareName(this.startRow, this.startCol)}`);
    this.pieceMoved = moved;
    this.isEnPassant = !!opts?.enPassant;
    this.isCastle = !!opts?.castle;
    this.pieceCaptured = this.isEnPassant
      ? (moved[0] === "w" ? "bP" : "wP")
      : board[this.endRow][this.endCol];
    const reachesLastRank = moved[1] === "P" && (this.endRow === 0 || this.endRow === 7);
    this.promotion = reachesLastRank ? opts?.promotion ?? "Q" : null;
  }

  get isCapture(): boolean {
    return this.pieceCaptured !== "--";
  }

  /** Same idea as the Python move_ID, plus the promotion piece. */
  get id(): string {
    return `${this.startRow}${this.startCol}${this.endRow}${this.endCol}${this.promotion ?? ""}`;
  }

  equals(other: Move): boolean {
    return this.id === other.id;
  }

  /** Coordinate notation like the Python get_chess_notation(): "e2e4" (+ promotion letter, "e7e8q"). */
  get notation(): string {
    return (
      squareName(this.startRow, this.startCol) +
      squareName(this.endRow, this.endCol) +
      (this.promotion ? this.promotion.toLowerCase() : "")
    );
  }
}
