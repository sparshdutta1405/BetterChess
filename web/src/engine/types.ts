export type Color = "w" | "b";
export type PieceType = "P" | "N" | "B" | "R" | "Q" | "K";
export type Piece = `${Color}${PieceType}`;
/** A board square: a piece code like "wP" / "bK", or "--" when empty (same as the Python engine). */
export type Cell = Piece | "--";
export type Board = Cell[][];
export type Square = readonly [row: number, col: number];
export type PromotionPiece = "Q" | "R" | "B" | "N";

export interface CastleRights {
  wks: boolean; // white king side
  wqs: boolean; // white queen side
  bks: boolean;
  bqs: boolean;
}

export type DrawReason = "stalemate" | "fifty-move" | "repetition" | "insufficient-material" | "agreement";

export type GameStatus =
  | { kind: "playing"; inCheck: boolean }
  | { kind: "checkmate"; winner: Color }
  | { kind: "ragequit"; quitter: Color; winner: Color }
  | { kind: "timeout"; loser: Color; winner: Color }
  | { kind: "draw"; reason: DrawReason };

/** A game ended by the players rather than by the position on the board. */
export type Ending =
  | { type: "ragequit"; color: Color }
  | { type: "timeout"; color: Color }
  | { type: "agreement" };

export const FILES = "abcdefgh";

export const opposite = (c: Color): Color => (c === "w" ? "b" : "w");
export const colorOf = (p: Piece): Color => p[0] as Color;
export const typeOf = (p: Piece): PieceType => p[1] as PieceType;

/** Board row/col -> algebraic square name, e.g. (6, 4) -> "e2". */
export const squareName = (row: number, col: number): string => FILES[col] + String(8 - row);
