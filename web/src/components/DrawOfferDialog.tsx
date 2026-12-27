import { useEffect, useRef } from "react";
import type { Color } from "../engine/types";

interface Props {
  from: Color | null; // who offered the draw (null = no offer open)
  onAccept: () => void;
  onDecline: () => void;
}

/** Shown to the opponent when a player offers a draw. */
export function DrawOfferDialog({ from, onAccept, onDecline }: Props) {
  const acceptRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (from) acceptRef.current?.focus(); }, [from]);
  if (!from) return null;
  const offerer = from === "w" ? "White" : "Black";
  const opponent = from === "w" ? "Black" : "White";
  return (
    <div className="overlay offer-overlay">
      <div className="result-card offer-card" role="alertdialog" aria-modal="true" aria-labelledby="offer-title" aria-describedby="offer-text">
        <div className="offer-icon" aria-hidden="true">🤝</div>
        <h2 id="offer-title">{offerer} offers a draw</h2>
        <p className="muted" id="offer-text">{opponent}, do you accept?</p>
        <div className="result-actions">
          <button className="btn" onClick={onDecline}>Decline</button>
          <button className="btn primary" ref={acceptRef} onClick={onAccept}>Accept draw</button>
        </div>
      </div>
    </div>
  );
}
