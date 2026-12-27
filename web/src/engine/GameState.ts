/*
 * Chess engine - TypeScript port of Engine/ChessEngine.py, completed with the full rules:
 * legal moves only (no moving into check), castling, en passant, promotion,
 * checkmate, stalemate, 50-move rule, threefold repetition and insufficient material.
 */
import { Move } from "./Move";
import type { Board, CastleRights, Cell, Color, Ending, GameStatus, Piece, PromotionPiece, Square } from "./types";
import { FILES, opposite } from "./types";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const ROOK_DIRS = [[-1, 0], [0, -1], [1, 0], [0, 1]] as const;
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;
const KNIGHT_JUMPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as const;
const KING_STEPS = [...ROOK_DIRS, ...BISHOP_DIRS];
const PROMOTIONS: PromotionPiece[] = ["Q", "R", "B", "N"];
const PIECE_CODES = {
  w: { P: "wP", N: "wN", B: "wB", R: "wR", Q: "wQ", K: "wK" },
  b: { P: "bP", N: "bN", B: "bB", R: "bR", Q: "bQ", K: "bK" },
} as const;

const onBoard = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

interface Undo {
  enPassant: Square | null;
  castle: CastleRights;
  halfmoveClock: number;
  positionKey: string | null; // key added to the repetition table by this move (null = not tracked)
}

export class GameState {
  board: Board = [];
  whiteToMove = true;
  moveLog: Move[] = [];
  whiteKing: Square = [7, 4];
  blackKing: Square = [0, 4];
  /** Square a pawn can capture onto en passant (the square it passes over), if any. */
  enPassant: Square | null = null;
  castle: CastleRights = { wks: true, wqs: true, bks: true, bqs: true };
  halfmoveClock = 0;
  fullmoveNumber = 1;
  /** Set when the game was ended by a ragequit, a flag fall (timeout) or an agreed draw. */
  ending: Ending | null = null;
  private undoStack: Undo[] = [];
  private legalCache: Move[] | null = null; // legal moves of the current position
  private positionCounts = new Map<string, number>();

  constructor(fen: string = START_FEN) {
    this.loadFen(fen);
  }

  get turn(): Color {
    return this.whiteToMove ? "w" : "b";
  }

  // ------------------------------------------------------------------ FEN

  loadFen(fen: string): void {
    const [placement, side = "w", castling = "-", ep = "-", half = "0", full = "1"] = fen.trim().split(/\s+/);
    const rows = placement.split("/");
    if (rows.length !== 8) throw new Error("Invalid FEN: " + fen);
    this.board = rows.map((row) => {
      const out: Cell[] = [];
      for (const ch of row) {
        if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push("--");
        else out.push(((ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase()) as Piece);
      }
      if (out.length !== 8) throw new Error("Invalid FEN row: " + row);
      return out;
    });
    this.whiteToMove = side === "w";
    this.castle = {
      wks: castling.includes("K"), wqs: castling.includes("Q"),
      bks: castling.includes("k"), bqs: castling.includes("q"),
    };
    this.enPassant = ep === "-" ? null : [8 - Number(ep[1]), FILES.indexOf(ep[0])];
    this.halfmoveClock = Number(half);
    this.fullmoveNumber = Number(full);
    this.moveLog = [];
    this.undoStack = [];
    this.legalCache = null;
    this.ending = null;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (this.board[r][c] === "wK") this.whiteKing = [r, c];
      if (this.board[r][c] === "bK") this.blackKing = [r, c];
    }
    this.positionCounts = new Map([[this.positionKey(), 1]]);
  }

  /** Piece placement part of FEN - same output as board_to_fen() in main.py. */
  placementFen(): string {
    return this.board
      .map((row) => {
        let s = "", empty = 0;
        for (const sq of row) {
          if (sq === "--") { empty++; continue; }
          if (empty) { s += empty; empty = 0; }
          s += sq[0] === "w" ? sq[1] : sq[1].toLowerCase();
        }
        return empty ? s + empty : s;
      })
      .join("/");
  }

  toFen(): string {
    const c = this.castle;
    const castling = (c.wks ? "K" : "") + (c.wqs ? "Q" : "") + (c.bks ? "k" : "") + (c.bqs ? "q" : "") || "-";
    const ep = this.enPassant ? FILES[this.enPassant[1]] + (8 - this.enPassant[0]) : "-";
    return `${this.placementFen()} ${this.turn} ${castling} ${ep} ${this.halfmoveClock} ${this.fullmoveNumber}`;
  }

  /** Position identity for threefold repetition (en passant only counts if a capture is really possible). */
  private positionKey(): string {
    const c = this.castle;
    const ep = this.enPassant && this.hasLegalEnPassant() ? `${this.enPassant[0]}${this.enPassant[1]}` : "-";
    return `${this.placementFen()} ${this.turn} ${+c.wks}${+c.wqs}${+c.bks}${+c.bqs} ${ep}`;
  }

  private hasLegalEnPassant(): boolean {
    return this.getValidMoves().some((m) => m.isEnPassant);
  }

  // ------------------------------------------------------------ make / undo

  /** Executes a move (assumed legal). `track` controls repetition bookkeeping (off for internal search). */
  makeMove(move: Move, track = true): void {
    this.legalCache = null;
    const { startRow: sr, startCol: sc, endRow: er, endCol: ec, pieceMoved } = move;
    const color = pieceMoved[0] as Color;
    const undo: Undo = { enPassant: this.enPassant, castle: { ...this.castle }, halfmoveClock: this.halfmoveClock, positionKey: null };

    this.board[sr][sc] = "--";
    this.board[er][ec] = move.promotion ? (`${color}${move.promotion}` as Piece) : pieceMoved;
    if (move.isEnPassant) this.board[sr][ec] = "--";
    if (move.isCastle) {
      if (ec - sc === 2) { this.board[er][ec - 1] = this.board[er][7]; this.board[er][7] = "--"; }
      else { this.board[er][ec + 1] = this.board[er][0]; this.board[er][0] = "--"; }
    }
    if (pieceMoved === "wK") this.whiteKing = [er, ec];
    if (pieceMoved === "bK") this.blackKing = [er, ec];

    this.enPassant = pieceMoved[1] === "P" && Math.abs(er - sr) === 2 ? [(sr + er) / 2, sc] : null;
    this.updateCastleRights(move);
    this.halfmoveClock = pieceMoved[1] === "P" || move.isCapture ? 0 : this.halfmoveClock + 1;
    if (color === "b") this.fullmoveNumber++;
    this.whiteToMove = !this.whiteToMove;
    this.moveLog.push(move);

    if (track) {
      undo.positionKey = this.positionKey();
      this.positionCounts.set(undo.positionKey, (this.positionCounts.get(undo.positionKey) ?? 0) + 1);
    }
    this.undoStack.push(undo);
  }

  undoMove(): Move | null {
    const move = this.moveLog.pop();
    const undo = this.undoStack.pop();
    if (!move || !undo) return null;
    this.legalCache = null;
    if (undo.positionKey) {
      const n = (this.positionCounts.get(undo.positionKey) ?? 1) - 1;
      if (n > 0) this.positionCounts.set(undo.positionKey, n);
      else this.positionCounts.delete(undo.positionKey);
    }
    const { startRow: sr, startCol: sc, endRow: er, endCol: ec, pieceMoved, pieceCaptured } = move;
    this.board[sr][sc] = pieceMoved;
    this.board[er][ec] = pieceCaptured;
    if (move.isEnPassant) {
      this.board[er][ec] = "--";
      this.board[sr][ec] = pieceCaptured;
    }
    if (move.isCastle) {
      if (ec - sc === 2) { this.board[er][7] = this.board[er][ec - 1]; this.board[er][ec - 1] = "--"; }
      else { this.board[er][0] = this.board[er][ec + 1]; this.board[er][ec + 1] = "--"; }
    }
    if (pieceMoved === "wK") this.whiteKing = [sr, sc];
    if (pieceMoved === "bK") this.blackKing = [sr, sc];
    this.enPassant = undo.enPassant;
    this.castle = undo.castle;
    this.halfmoveClock = undo.halfmoveClock;
    if (pieceMoved[0] === "b") this.fullmoveNumber--;
    this.whiteToMove = !this.whiteToMove;
    return move;
  }

  private updateCastleRights(move: Move): void {
    const c = this.castle;
    if (move.pieceMoved === "wK") { c.wks = false; c.wqs = false; }
    if (move.pieceMoved === "bK") { c.bks = false; c.bqs = false; }
    // A rook leaving its corner, or anything landing on a corner (capturing the rook), removes that right.
    this.clearCornerRight(move.startRow, move.startCol);
    this.clearCornerRight(move.endRow, move.endCol);
  }

  private clearCornerRight(r: number, col: number): void {
    if (r === 7) { if (col === 0) this.castle.wqs = false; else if (col === 7) this.castle.wks = false; }
    else if (r === 0) { if (col === 0) this.castle.bqs = false; else if (col === 7) this.castle.bks = false; }
  }

  // ------------------------------------------------------------ attacks

  /** Is square (r, c) attacked by any piece of color `by`? (Hot path: no allocations.) */
  squareAttacked(r: number, c: number, by: Color): boolean {
    const b = this.board;
    const P = PIECE_CODES[by];
    const pawnRow = by === "w" ? r + 1 : r - 1; // white pawns attack upwards (towards row 0)
    if (pawnRow >= 0 && pawnRow < 8) {
      const row = b[pawnRow];
      if ((c > 0 && row[c - 1] === P.P) || (c < 7 && row[c + 1] === P.P)) return true;
    }
    for (const [dr, dc] of KNIGHT_JUMPS) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr][cc] === P.N) return true;
    }
    for (const [dr, dc] of KING_STEPS) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr][cc] === P.K) return true;
    }
    for (const [dr, dc] of ROOK_DIRS) {
      for (let rr = r + dr, cc = c + dc; rr >= 0 && rr < 8 && cc >= 0 && cc < 8; rr += dr, cc += dc) {
        const p = b[rr][cc];
        if (p === "--") continue;
        if (p === P.R || p === P.Q) return true;
        break;
      }
    }
    for (const [dr, dc] of BISHOP_DIRS) {
      for (let rr = r + dr, cc = c + dc; rr >= 0 && rr < 8 && cc >= 0 && cc < 8; rr += dr, cc += dc) {
        const p = b[rr][cc];
        if (p === "--") continue;
        if (p === P.B || p === P.Q) return true;
        break;
      }
    }
    return false;
  }

  inCheck(color: Color = this.turn): boolean {
    const [r, c] = color === "w" ? this.whiteKing : this.blackKing;
    return this.squareAttacked(r, c, opposite(color));
  }

  // ------------------------------------------------------------ move generation

  /**
   * All legal moves for the side to move. Cached until the position changes, so the UI can ask
   * repeatedly for free - treat the returned array as read-only.
   */
  getValidMoves(): Move[] {
    if (this.legalCache) return this.legalCache;
    const color = this.turn;
    const enemy = opposite(color);
    const b = this.board;
    const king = color === "w" ? this.whiteKing : this.blackKing;
    const legal: Move[] = [];
    // Legality check without a full make/undo: lift the piece, see if our king is attacked, put it back.
    for (const m of this.getAllPossibleMoves()) {
      const { startRow: sr, startCol: sc, endRow: er, endCol: ec, pieceMoved } = m;
      const target = b[er][ec];
      b[er][ec] = pieceMoved;
      b[sr][sc] = "--";
      let epVictim: Cell = "--";
      if (m.isEnPassant) { epVictim = b[sr][ec]; b[sr][ec] = "--"; }
      const safe = pieceMoved[1] === "K"
        ? !this.squareAttacked(er, ec, enemy)
        : !this.squareAttacked(king[0], king[1], enemy);
      b[sr][sc] = pieceMoved;
      b[er][ec] = target;
      if (m.isEnPassant) b[sr][ec] = epVictim;
      if (safe) legal.push(m);
    }
    for (const m of this.getCastleMoves(color)) legal.push(m);
    this.legalCache = legal;
    return legal;
  }

  /** Pseudo-legal moves (may leave own king in check), castling excluded. */
  getAllPossibleMoves(): Move[] {
    const moves: Move[] = [];
    const color = this.turn;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p === "--" || p[0] !== color) continue;
        switch (p[1]) {
          case "P": this.pawnMoves(r, c, color, moves); break;
          case "N": this.stepMoves(r, c, color, KNIGHT_JUMPS, moves); break;
          case "B": this.slideMoves(r, c, color, BISHOP_DIRS, moves); break;
          case "R": this.slideMoves(r, c, color, ROOK_DIRS, moves); break;
          case "Q": this.slideMoves(r, c, color, KING_STEPS, moves); break;
          case "K": this.stepMoves(r, c, color, KING_STEPS, moves); break;
        }
      }
    }
    return moves;
  }

  private pawnMoves(r: number, c: number, color: Color, moves: Move[]): void {
    const dir = color === "w" ? -1 : 1;
    const startRow = color === "w" ? 6 : 1;
    const enemy = opposite(color);
    const push = (er: number, ec: number, enPassant = false) => {
      if (er === 0 || er === 7) {
        for (const promotion of PROMOTIONS) moves.push(new Move([r, c], [er, ec], this.board, { promotion }));
      } else {
        moves.push(new Move([r, c], [er, ec], this.board, { enPassant }));
      }
    };
    const one = r + dir;
    if (!onBoard(one, c)) return;
    if (this.board[one][c] === "--") {
      push(one, c);
      if (r === startRow && this.board[r + 2 * dir][c] === "--") push(r + 2 * dir, c);
    }
    for (const dc of [-1, 1]) {
      const ec = c + dc;
      if (!onBoard(one, ec)) continue;
      const target = this.board[one][ec];
      if (target !== "--" && target[0] === enemy) push(one, ec);
      else if (this.enPassant && this.enPassant[0] === one && this.enPassant[1] === ec) push(one, ec, true);
    }
  }

  private stepMoves(r: number, c: number, color: Color, steps: readonly (readonly [number, number])[], moves: Move[]): void {
    for (const [dr, dc] of steps) {
      const er = r + dr, ec = c + dc;
      if (!onBoard(er, ec)) continue;
      const target = this.board[er][ec];
      if (target === "--" || target[0] !== color) moves.push(new Move([r, c], [er, ec], this.board));
    }
  }

  private slideMoves(r: number, c: number, color: Color, dirs: readonly (readonly [number, number])[], moves: Move[]): void {
    for (const [dr, dc] of dirs) {
      for (let i = 1; i < 8; i++) {
        const er = r + dr * i, ec = c + dc * i;
        if (!onBoard(er, ec)) break;
        const target = this.board[er][ec];
        if (target === "--") { moves.push(new Move([r, c], [er, ec], this.board)); continue; }
        if (target[0] !== color) moves.push(new Move([r, c], [er, ec], this.board));
        break;
      }
    }
  }

  private getCastleMoves(color: Color): Move[] {
    const row = color === "w" ? 7 : 0;
    const king = `${color}K` as Piece, rook = `${color}R` as Piece;
    const enemy = opposite(color);
    const b = this.board;
    const out: Move[] = [];
    if (b[row][4] !== king || this.inCheck(color)) return out;
    const ks = color === "w" ? this.castle.wks : this.castle.bks;
    const qs = color === "w" ? this.castle.wqs : this.castle.bqs;
    if (ks && b[row][7] === rook && b[row][5] === "--" && b[row][6] === "--" &&
        !this.squareAttacked(row, 5, enemy) && !this.squareAttacked(row, 6, enemy)) {
      out.push(new Move([row, 4], [row, 6], b, { castle: true }));
    }
    if (qs && b[row][0] === rook && b[row][1] === "--" && b[row][2] === "--" && b[row][3] === "--" &&
        !this.squareAttacked(row, 3, enemy) && !this.squareAttacked(row, 2, enemy)) {
      out.push(new Move([row, 4], [row, 2], b, { castle: true }));
    }
    return out;
  }

  // ------------------------------------------------------------ game status

  /** Ends a game that is still in progress (returns false if it was already over). */
  private end(ending: Ending): boolean {
    if (this.getStatus().kind !== "playing") return false;
    this.ending = ending;
    return true;
  }

  /** The given player gives up - the game ends immediately and the opponent wins. */
  ragequit(color: Color = this.turn): boolean {
    return this.end({ type: "ragequit", color });
  }

  /** The given player's clock ran out - they lose. */
  timeout(color: Color): boolean {
    return this.end({ type: "timeout", color });
  }

  /** Both players agreed to a draw. */
  agreeDraw(): boolean {
    return this.end({ type: "agreement" });
  }

  /** Takes back a ragequit / timeout / agreed draw. Returns what was undone, or null. */
  undoEnding(): Ending | null {
    const e = this.ending;
    this.ending = null;
    return e;
  }

  getStatus(legalMoves: Move[] = this.getValidMoves()): GameStatus {
    const e = this.ending;
    if (e?.type === "ragequit") return { kind: "ragequit", quitter: e.color, winner: opposite(e.color) };
    if (e?.type === "timeout") return { kind: "timeout", loser: e.color, winner: opposite(e.color) };
    if (e?.type === "agreement") return { kind: "draw", reason: "agreement" };
    const inCheck = this.inCheck();
    if (legalMoves.length === 0) {
      return inCheck ? { kind: "checkmate", winner: opposite(this.turn) } : { kind: "draw", reason: "stalemate" };
    }
    if (this.halfmoveClock >= 100) return { kind: "draw", reason: "fifty-move" };
    if ((this.positionCounts.get(this.positionKey()) ?? 0) >= 3) return { kind: "draw", reason: "repetition" };
    if (this.insufficientMaterial()) return { kind: "draw", reason: "insufficient-material" };
    return { kind: "playing", inCheck };
  }

  /** K v K, K+minor v K, or only same-coloured bishops left. */
  insufficientMaterial(): boolean {
    const minors: { piece: Piece; squareColor: number }[] = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = this.board[r][c];
      if (p === "--" || p[1] === "K") continue;
      if (p[1] === "P" || p[1] === "R" || p[1] === "Q") return false;
      minors.push({ piece: p, squareColor: (r + c) % 2 });
    }
    if (minors.length <= 1) return true;
    return minors.every((m) => m.piece[1] === "B" && m.squareColor === minors[0].squareColor);
  }

  // ------------------------------------------------------------ play with SAN

  /** Makes a legal move and fills in its SAN ("Nbd7", "exd6", "O-O", "e8=Q+", "Qxf7#"). */
  play(move: Move, legalMoves: Move[] = this.getValidMoves()): Move {
    move.san = this.sanWithoutSuffix(move, legalMoves);
    this.makeMove(move);
    if (this.inCheck()) move.san += this.getValidMoves().length === 0 ? "#" : "+";
    return move;
  }

  private sanWithoutSuffix(move: Move, legalMoves: Move[]): string {
    if (move.isCastle) return move.endCol === 6 ? "O-O" : "O-O-O";
    const type = move.pieceMoved[1];
    const dest = FILES[move.endCol] + (8 - move.endRow);
    if (type === "P") {
      const from = move.isCapture ? FILES[move.startCol] + "x" : "";
      return from + dest + (move.promotion ? "=" + move.promotion : "");
    }
    const rivals = legalMoves.filter((m) =>
      m.pieceMoved === move.pieceMoved && m.endRow === move.endRow && m.endCol === move.endCol &&
      !(m.startRow === move.startRow && m.startCol === move.startCol));
    let dis = "";
    if (rivals.length) {
      const sameFile = rivals.some((m) => m.startCol === move.startCol);
      const sameRank = rivals.some((m) => m.startRow === move.startRow);
      if (!sameFile) dis = FILES[move.startCol];
      else if (!sameRank) dis = String(8 - move.startRow);
      else dis = FILES[move.startCol] + (8 - move.startRow);
    }
    return type + dis + (move.isCapture ? "x" : "") + dest;
  }
}
