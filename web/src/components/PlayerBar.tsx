import { memo, useEffect, useRef } from "react";
import type { Color, Piece } from "../engine/types";
import type { ClockStore } from "../hooks/useChessClock";
import { useClockDisplay } from "../hooks/useChessClock";
import { pieceImage } from "../lib/pieces";

const ORDER = "QRBNP";

interface Props {
  color: Color;
  active: boolean;
  captured: Piece[]; // enemy pieces this player has taken
  lead: number;      // material advantage (0 if behind or equal)
  clock: ClockStore;
  clockRunning: boolean;
}

export const PlayerBar = memo(function PlayerBar({ color, active, captured, lead, clock, clockRunning }: Props) {
  const prevCount = useRef(captured.length);
  const grew = captured.length > prevCount.current;
  useEffect(() => { prevCount.current = captured.length; });
  const newest = captured[captured.length - 1];
  const sorted = [...captured].sort((a, b) => ORDER.indexOf(a[1]) - ORDER.indexOf(b[1]));
  let freshMarked = false;

  return (
    <div className={"player-bar" + (active ? " active" : "")}>
      <span className="player-name">
        <span className={"player-dot " + color} />
        {color === "w" ? "White" : "Black"}
      </span>
      <div className="tray" aria-label={`Pieces captured by ${color === "w" ? "White" : "Black"}`}>
        {sorted.map((p, i) => {
          const fresh = grew && !freshMarked && p === newest;
          if (fresh) freshMarked = true;
          return <img key={`${p}-${i}`} className={fresh ? "fresh" : undefined} src={pieceImage[p]} alt={p} />;
        })}
        {lead > 0 && <span className="lead">+{lead}</span>}
      </div>
      <Clock store={clock} color={color} running={clockRunning} />
    </div>
  );
});

/** Only this tiny component re-renders while a clock ticks. */
function Clock({ store, color, running }: { store: ClockStore; color: Color; running: boolean }) {
  const { text, low, flagged } = useClockDisplay(store, color);
  const cls = ["clock"];
  if (running) cls.push("running");
  if (low) cls.push("low");
  if (flagged) cls.push("flagged");
  return (
    <div className={cls.join(" ")} role="timer" aria-label={`${color === "w" ? "White" : "Black"} clock`}>
      {text}
    </div>
  );
}
