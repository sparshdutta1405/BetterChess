import { useEffect, useRef } from "react";
import type { GameStatus } from "../engine/types";

const DRAW_TEXT = {
  stalemate: "Stalemate - the side to move has no legal moves.",
  "fifty-move": "50 moves without a capture or pawn move.",
  repetition: "The same position occurred three times.",
  "insufficient-material": "Neither side has enough material to checkmate.",
  agreement: "Both players agreed to a draw.",
} as const;

interface Props {
  status: GameStatus;
  moves: number;
  open: boolean;
  onClose: () => void;
  onNewGame: () => void;
}

export function GameOverDialog({ status, moves, open, onClose, onNewGame }: Props) {
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) primary.current?.focus(); }, [open]);
  if (status.kind === "playing") return null;

  const name = (c: "w" | "b") => (c === "w" ? "White" : "Black");
  const mate = status.kind === "checkmate";
  const quit = status.kind === "ragequit";
  const cooked = status.kind === "timeout";
  let title: string, text: string, icon: string;
  let eyebrow: string | null = null;
  if (status.kind === "timeout") {
    eyebrow = name(status.loser);
    title = "YOU ARE COOKED!";
    text = `${name(status.loser)} ran out of time. ${name(status.winner)} wins.`;
    icon = "🧨";
  } else if (status.kind === "checkmate") {
    title = `${name(status.winner)} wins`;
    text = `Checkmate after ${Math.ceil(moves / 2)} moves.`;
    icon = status.winner === "w" ? "♔" : "♚";
  } else if (status.kind === "ragequit") {
    title = `${name(status.winner)} ragebaited ${name(status.quitter)}`;
    text = `${name(status.quitter)} quits.`;
    icon = "🏳️";
  } else {
    title = "Draw";
    text = DRAW_TEXT[status.reason];
    icon = status.reason === "agreement" ? "🤝" : "½";
  }

  return (
    <div className={"overlay" + (open ? "" : " hidden")} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={"result-card" + (quit ? " ragequit" : "") + (cooked ? " cooked" : "")} role="dialog" aria-modal="true" aria-labelledby="result-title">
        {mate && <Confetti />}
        <div className="result-icon">{icon}</div>
        {eyebrow && <div className="result-eyebrow">{eyebrow}</div>}
        <h2 id="result-title">{title}</h2>
        <p className="muted">{text}</p>
        <div className="result-actions">
          <button className="btn" onClick={onClose}>Review game</button>
          <button className="btn primary" ref={primary} onClick={onNewGame}>Play again</button>
        </div>
      </div>
    </div>
  );
}

function Confetti() {
  const colors = ["#e08a4f", "#f2c14e", "#5fb49c", "#6c8ae4", "#e86a92"];
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 7) * 60}ms`,
            animationDuration: `${1100 + ((i * 53) % 700)}ms`,
            transform: `rotate(${(i * 47) % 360}deg)`,
          }}
        />
      ))}
    </div>
  );
}
