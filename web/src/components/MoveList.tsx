import { memo, useLayoutEffect, useRef } from "react";
import type { Move } from "../engine/Move";
import { pieceImage } from "../lib/pieces";
import { IconFirst, IconLast, IconNext, IconPrev } from "./Icons";

interface Props {
  history: Move[];
  ply: number; // currently shown ply (0 = start)
  onSelect: (ply: number) => void;
}

/** Re-renders only when the history, the shown move or onSelect change. */
export const MoveList = memo(MoveListImpl);

function MoveListImpl({ history, ply, onSelect }: Props) {
  const listRef = useRef<HTMLOListElement>(null);
  const prevLen = useRef(history.length);
  const grew = history.length > prevLen.current;

  useLayoutEffect(() => {
    prevLen.current = history.length;
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>(".mv.current");
    if (!list) return;
    if (!active) { list.scrollTop = 0; return; }
    const lr = list.getBoundingClientRect(), ar = active.getBoundingClientRect();
    if (ar.top < lr.top) list.scrollTop -= lr.top - ar.top + 4;
    else if (ar.bottom > lr.bottom) list.scrollTop += ar.bottom - lr.bottom + 4;
  });

  const rows = [];
  for (let i = 0; i < history.length; i += 2) {
    rows.push(
      <li key={i}>
        <span className="num">{i / 2 + 1}.</span>
        <MoveCell move={history[i]} index={i} ply={ply} fresh={grew && i === history.length - 1} onSelect={onSelect} />
        {history[i + 1] ? (
          <MoveCell move={history[i + 1]} index={i + 1} ply={ply} fresh={grew && i + 1 === history.length - 1} onSelect={onSelect} />
        ) : <span />}
      </li>,
    );
  }

  const last = history.length;
  return (
    <div className="card history-card">
      <div className="card-head">
        <h2>Moves</h2>
        <span className="muted">{last ? `${last} ${last === 1 ? "move" : "moves"}` : ""}</span>
      </div>
      {last === 0 ? (
        <p className="empty">Drag a piece or click it to see where it can go. Right-click to draw arrows.</p>
      ) : (
        <ol className="history" ref={listRef}>{rows}</ol>
      )}
      <div className="nav">
        <button className="btn icon-only" onClick={() => onSelect(0)} disabled={ply === 0} title="First position (Home)" aria-label="First position"><IconFirst /></button>
        <button className="btn icon-only" onClick={() => onSelect(ply - 1)} disabled={ply === 0} title="Previous move (←)" aria-label="Previous move"><IconPrev /></button>
        <button className="btn icon-only" onClick={() => onSelect(ply + 1)} disabled={ply >= last} title="Next move (→)" aria-label="Next move"><IconNext /></button>
        <button className="btn icon-only" onClick={() => onSelect(last)} disabled={ply >= last} title="Latest position (End)" aria-label="Latest position"><IconLast /></button>
      </div>
    </div>
  );
}

function MoveCell({ move, index, ply, fresh, onSelect }: { move: Move; index: number; ply: number; fresh: boolean; onSelect: (p: number) => void }) {
  const cls = ["mv"];
  if (index + 1 === ply) cls.push("current");
  if (fresh) cls.push("fresh");
  if (move.isCapture) cls.push("capture");
  return (
    <button className={cls.join(" ")} onClick={() => onSelect(index + 1)} title={move.notation}>
      <img src={pieceImage[move.pieceMoved]} alt="" />
      {move.san}
    </button>
  );
}
