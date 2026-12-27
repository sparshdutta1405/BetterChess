import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { Move } from "../engine/Move";
import type { Board as BoardType, Color, Piece, PromotionPiece, Square } from "../engine/types";
import { FILES } from "../engine/types";
import { pieceImage } from "../lib/pieces";

export interface PendingPromotion {
  to: Square;
  color: Color;
}

interface Props {
  board: BoardType;
  flipped: boolean;
  lastMove: Move | null;
  checkSquare: Square | null;
  legal: Move[];
  turn: Color;
  interactive: boolean;
  promotion: PendingPromotion | null;
  onMove: (from: Square, to: Square) => void;
  onPromote: (piece: PromotionPiece | null) => void;
  onIllegal: () => void;
  onWrongTurn: () => void;
  onInactiveClick: () => void;
}

// ---------------------------------------------------------------- piece sprites
interface Sprite {
  id: number;
  type: Piece;
  r: number;
  c: number;
  phase: "idle" | "enter" | "exit";
  lifted: boolean; // on top while sliding
}

/**
 * Matches the existing sprites to the new board so React keeps the same element (same key)
 * for a piece that moved - its CSS transform then transitions, giving the slide animation.
 */
function reconcile(prev: Sprite[], board: BoardType, nextId: () => number): Sprite[] {
  const kept: Sprite[] = [];
  let loose: Sprite[] = [];
  const filled = new Set<number>();
  for (const s of prev) {
    if (board[s.r][s.c] === s.type && !filled.has(s.r * 8 + s.c)) {
      kept.push({ ...s, phase: "idle", lifted: false });
      filled.add(s.r * 8 + s.c);
    } else {
      loose.push(s);
    }
  }
  const next = [...kept];
  const pending: [number, number, Piece][] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const type = board[r][c];
    if (type !== "--" && !filled.has(r * 8 + c)) pending.push([r, c, type]);
  }
  const claim = (match: (s: Sprite) => boolean, r: number, c: number) => {
    let best = -1, bestDist = Infinity;
    loose.forEach((s, i) => {
      if (!match(s)) return;
      const d = Math.hypot(s.r - r, s.c - c);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    if (best < 0) return null;
    const s = loose[best];
    loose = loose.filter((_, i) => i !== best);
    return s;
  };
  const unmatched: [number, number, Piece][] = [];
  for (const [r, c, type] of pending) {
    const s = claim((x) => x.type === type, r, c);
    if (s) next.push({ ...s, r, c, phase: "idle", lifted: true });
    else unmatched.push([r, c, type]);
  }
  for (const [r, c, type] of unmatched) {
    // Promotion: let the pawn slide to the last rank and turn into the new piece.
    const promo = (r === 0 || r === 7) && type[1] !== "P"
      ? claim((x) => x.type === `${type[0]}P` && Math.abs(x.r - r) === 1 && Math.abs(x.c - c) <= 1, r, c)
      : null;
    if (promo) next.push({ ...promo, type, r, c, phase: "idle", lifted: true });
    else next.push({ id: nextId(), type, r, c, phase: "enter", lifted: false });
  }
  for (const s of loose) if (s.phase !== "exit") next.push({ ...s, phase: "exit", lifted: false });
  return next;
}

// ---------------------------------------------------------------- component
/**
 * Pointer drag in progress. Kept in a ref, not state: the dragged piece is moved directly in the DOM
 * so pointer moves don't re-render the board (only drag start, hover-square changes and the drop do).
 */
interface DragState {
  from: Square;
  spriteId: number | null;
  el: HTMLElement | null;   // the dragged piece's element
  rect: DOMRect;            // board rect, measured once at drag start
  startX: number;
  startY: number;
  x: number;                // pointer position relative to the board
  y: number;
  started: boolean;
  wasSelected: boolean;
}
interface Arrow { from: number; to: number }

const sqKey = (r: number, c: number) => r * 8 + c;
const PROMO_PIECES: PromotionPiece[] = ["Q", "N", "R", "B"];

export const Board = memo(function Board(props: Props) {
  const { board, flipped, lastMove, checkSquare, legal, turn, interactive, promotion } = props;
  const boardRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);
  const nextId = useCallback(() => ++idRef.current, []);

  const [sprites, setSprites] = useState<Sprite[]>(() => reconcile([], board, nextId).map((s) => ({ ...s, phase: "idle" })));
  const [selected, setSelected] = useState<Square | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null); // sprite being dragged (after it moved 4px)
  const [pressedId, setPressedId] = useState<number | null>(null);   // sprite pressed but not yet dragged
  const [hoverKey, setHoverKey] = useState<number | null>(null);     // legal target square under the dragged piece
  const hoverRef = useRef<number | null>(null);
  const [marks, setMarks] = useState<Set<number>>(new Set());
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const rightStart = useRef<number | null>(null);
  const prevBoard = useRef(board);

  // Animate to every new board (moves, undo, new game, reviewing history, promotion preview).
  useLayoutEffect(() => {
    if (prevBoard.current === board) return;
    prevBoard.current = board;
    setSprites((prev) => reconcile(prev.filter((s) => s.phase !== "exit"), board, nextId));
    setSelected(null);
    setMarks(new Set());
    setArrows([]);
    const t = setTimeout(() => setSprites((prev) => prev.filter((s) => s.phase !== "exit")), 360);
    return () => clearTimeout(t);
  }, [board, nextId]);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    hoverRef.current = null;
    setDraggingId(null);
    setPressedId(null);
    setHoverKey(null);
  }, []);

  useEffect(() => {
    if (!interactive) { setSelected(null); endDrag(); }
  }, [interactive, endDrag]);

  // ---- geometry
  const toDisplay = useCallback((r: number, c: number): Square => (flipped ? [7 - r, 7 - c] : [r, c]), [flipped]);
  const squareAt = useCallback((x: number, y: number, knownRect?: DOMRect): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = knownRect ?? el.getBoundingClientRect();
    const dc = Math.floor(((x - rect.left) / rect.width) * 8);
    const dr = Math.floor(((y - rect.top) / rect.height) * 8);
    if (dr < 0 || dr > 7 || dc < 0 || dc > 7) return null;
    return flipped ? [7 - dr, 7 - dc] : [dr, dc];
  }, [flipped]);

  const isTarget = useCallback(
    (from: Square, to: Square) => legal.some((m) => m.startRow === from[0] && m.startCol === from[1] && m.endRow === to[0] && m.endCol === to[1]),
    [legal],
  );
  const targets = useMemo(() => {
    const map = new Map<number, boolean>(); // key -> is capture
    if (!selected) return map;
    for (const m of legal) {
      if (m.startRow === selected[0] && m.startCol === selected[1]) map.set(sqKey(m.endRow, m.endCol), m.isCapture);
    }
    return map;
  }, [legal, selected]);

  // ---- pointer input
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const sq = squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (e.button === 2) { rightStart.current = sqKey(...sq); return; }
    if (e.button !== 0) return;
    if (marks.size || arrows.length) { setMarks(new Set()); setArrows([]); }
    if (promotion) return;
    if (!interactive) { props.onInactiveClick(); return; }

    if (selected && isTarget(selected, sq)) {
      props.onMove(selected, sq);
      setSelected(null);
      return;
    }
    const piece = board[sq[0]][sq[1]];
    if (piece !== "--" && piece[0] === turn) {
      const wasSelected = !!selected && selected[0] === sq[0] && selected[1] === sq[1];
      setSelected(sq);
      const sprite = sprites.find((s) => s.phase !== "exit" && s.r === sq[0] && s.c === sq[1]);
      const rect = boardRef.current!.getBoundingClientRect();
      dragRef.current = {
        from: sq, spriteId: sprite?.id ?? null,
        el: sprite ? boardRef.current!.querySelector<HTMLElement>(`[data-sprite="${sprite.id}"]`) : null,
        rect, startX: e.clientX, startY: e.clientY,
        x: e.clientX - rect.left, y: e.clientY - rect.top, started: false, wasSelected,
      };
      setPressedId(sprite?.id ?? null);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (piece !== "--") {
      if (selected) props.onIllegal();
      else props.onWrongTurn();
    }
    setSelected(null);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) <= 4) return;
      d.started = true;
      setDraggingId(d.spriteId);
      setPressedId(null);
    }
    const { rect } = d;
    const size = rect.width / 8;
    d.x = Math.min(Math.max(e.clientX - rect.left, 0), rect.width);
    d.y = Math.min(Math.max(e.clientY - rect.top, 0), rect.height);
    // Move the piece directly - no React render per pointer move.
    if (d.el) d.el.style.transform = `translate(${d.x - size / 2}px, ${d.y - size / 2}px)`;
    // Re-render only when the highlighted target square changes.
    const dc = Math.min(7, Math.floor(d.x / size)), dr = Math.min(7, Math.floor(d.y / size));
    const [r, c] = flipped ? [7 - dr, 7 - dc] : [dr, dc];
    const key = isTarget(d.from, [r, c]) ? sqKey(r, c) : null;
    if (key !== hoverRef.current) {
      hoverRef.current = key;
      setHoverKey(key);
    }
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (e.button === 2 && rightStart.current !== null) {
      const sq = squareAt(e.clientX, e.clientY);
      const from = rightStart.current;
      rightStart.current = null;
      if (!sq || cancelled) return;
      const to = sqKey(...sq);
      if (to === from) {
        setMarks((prev) => { const n = new Set(prev); if (n.has(to)) n.delete(to); else n.add(to); return n; });
      } else {
        setArrows((prev) => prev.some((a) => a.from === from && a.to === to)
          ? prev.filter((a) => !(a.from === from && a.to === to))
          : [...prev, { from, to }]);
      }
      return;
    }
    const d = dragRef.current;
    if (!d) return;
    endDrag();
    if (d.started) {
      const sq = cancelled ? null : squareAt(e.clientX, e.clientY, d.rect);
      if (sq && isTarget(d.from, sq)) {
        props.onMove(d.from, sq);
        setSelected(null);
      } else if (sq && !(sq[0] === d.from[0] && sq[1] === d.from[1])) {
        props.onIllegal();
      }
      return;
    }
    if (d.wasSelected) setSelected(null);
  };

  // ---- rendering helpers
  const squares = [];
  for (let dr = 0; dr < 8; dr++) {
    for (let dc = 0; dc < 8; dc++) {
      const [r, c] = flipped ? [7 - dr, 7 - dc] : [dr, dc];
      const key = sqKey(r, c);
      const cls = ["sq", (dr + dc) % 2 ? "dark" : "light"];
      if (lastMove && ((lastMove.startRow === r && lastMove.startCol === c) || (lastMove.endRow === r && lastMove.endCol === c))) cls.push("last");
      if (selected && selected[0] === r && selected[1] === c) cls.push("selected");
      if (checkSquare && checkSquare[0] === r && checkSquare[1] === c) cls.push("check");
      if (targets.has(key)) cls.push("target");
      if (hoverKey === key) cls.push("hover");
      if (marks.has(key)) cls.push("marked");
      squares.push(
        <div key={key} className={cls.join(" ")}>
          {dc === 0 && <span className="coord rank">{8 - r}</span>}
          {dr === 7 && <span className="coord file">{FILES[c]}</span>}
          {targets.has(key) && <span className={"hint" + (targets.get(key) ? " capture" : "")} />}
        </div>,
      );
    }
  }

  const promoDisplay = promotion ? toDisplay(...promotion.to) : null;
  const promoFromTop = promoDisplay ? promoDisplay[0] === 0 : true;

  return (
    <div
      ref={boardRef}
      className={"board" + (interactive ? "" : " inactive")}
      aria-label="Chess board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="squares">{squares}</div>

      <div className="pieces">
        {sprites.map((s) => {
          const d = dragRef.current;
          const dragging = draggingId === s.id && d !== null;
          let transform: string;
          if (dragging) {
            // keep the piece where the pointer is if the board re-renders mid-drag
            const size = d.rect.width / 8;
            transform = `translate(${d.x - size / 2}px, ${d.y - size / 2}px)`;
          } else {
            const [dr, dc] = toDisplay(s.r, s.c);
            transform = `translate(${dc * 100}%, ${dr * 100}%)`;
          }
          const cls = ["piece", s.phase];
          if (s.lifted) cls.push("lifted");
          if (dragging) cls.push("dragging");
          else if (pressedId === s.id) cls.push("pressed");
          if (interactive && !promotion && s.type[0] === turn && s.phase !== "exit") cls.push("movable");
          return (
            <div key={s.id} className={cls.join(" ")} style={{ transform }} data-sprite={s.id} data-piece={s.type} data-square={FILES[s.c] + (8 - s.r)}>
              <img src={pieceImage[s.type]} alt="" draggable={false} />
            </div>
          );
        })}
      </div>

      {arrows.length > 0 && (
        <svg className="arrows" viewBox="0 0 800 800" aria-hidden="true">
          <defs>
            <marker id="arrowhead" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto">
              <path d="M0,0 L4,2 L0,4 z" />
            </marker>
          </defs>
          {arrows.map(({ from, to }) => {
            const [r1, c1] = toDisplay(Math.floor(from / 8), from % 8);
            const [r2, c2] = toDisplay(Math.floor(to / 8), to % 8);
            const x1 = c1 * 100 + 50, y1 = r1 * 100 + 50, x2 = c2 * 100 + 50, y2 = r2 * 100 + 50;
            const len = Math.hypot(x2 - x1, y2 - y1);
            const k = (len - 30) / len; // stop short so the head ends near the centre
            return <line key={`${from}-${to}`} x1={x1} y1={y1} x2={x1 + (x2 - x1) * k} y2={y1 + (y2 - y1) * k} markerEnd="url(#arrowhead)" />;
          })}
        </svg>
      )}

      {promotion && promoDisplay && (
        <div className="promo-backdrop" onPointerDown={(e) => { e.stopPropagation(); props.onPromote(null); }}>
          <div
            className="promo-picker"
            style={{
              left: `${promoDisplay[1] * 12.5}%`,
              ...(promoFromTop ? { top: 0 } : { bottom: 0 }),
              flexDirection: promoFromTop ? "column" : "column-reverse",
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {PROMO_PIECES.map((p, i) => (
              <button
                key={p}
                className="promo-option"
                style={{ animationDelay: `${i * 40}ms` }}
                onClick={() => props.onPromote(p)}
                aria-label={`Promote to ${({ Q: "queen", N: "knight", R: "rook", B: "bishop" } as const)[p]}`}
                autoFocus={i === 0}
              >
                <img src={pieceImage[`${promotion.color}${p}`]} alt="" draggable={false} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
