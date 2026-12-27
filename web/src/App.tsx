import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "./components/Board";
import type { PendingPromotion } from "./components/Board";
import { DrawFx } from "./components/DrawFx";
import { DrawOfferDialog } from "./components/DrawOfferDialog";
import { GameOverDialog } from "./components/GameOverDialog";
import { IconDownload, IconFlag, IconFlip, IconHandshake, IconPlus, IconSound, IconUndo } from "./components/Icons";
import { MoveList } from "./components/MoveList";
import { PlayerBar } from "./components/PlayerBar";
import { RagequitFx } from "./components/RagequitFx";
import { TimeoutFx } from "./components/TimeoutFx";
import type { Move } from "./engine/Move";
import type { Board as BoardType, Color, Piece, PromotionPiece, Square } from "./engine/types";
import { opposite } from "./engine/types";
import { useChessClock } from "./hooks/useChessClock";
import { useChessGame } from "./hooks/useChessGame";
import type { MoveResult } from "./hooks/useChessGame";
import { useMoveData } from "./hooks/useMoveData";
import type { FxRect } from "./lib/fx";
import { playSound } from "./lib/sound";
import { readJson, writeJson } from "./lib/storage";

const VALUES: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const DRAW_LABEL = {
  stalemate: "Draw by stalemate",
  "fifty-move": "Draw by 50-move rule",
  repetition: "Draw by repetition",
  "insufficient-material": "Draw · insufficient material",
  agreement: "Draw by agreement",
} as const;
const colorName = (c: Color) => (c === "w" ? "White" : "Black");
const NO_MOVES: Move[] = []; // shared empty list, so props stay referentially stable

type FxKind = "ragequit" | "timeout" | "draw";
interface FxState { kind: FxKind; color: Color; board: BoardType; flipped: boolean; rect: FxRect }

export default function App() {
  const { view, makeMove, undo, reset, ragequit, timeout, agreeDraw } = useChessGame();
  const moveData = useMoveData();
  const [flipped, setFlipped] = useState(false);
  const [viewPly, setViewPly] = useState<number | null>(null); // null = following the live game
  const [pending, setPending] = useState<{ from: Square; to: Square } | null>(null);
  const [soundOn, setSoundOn] = useState(() => readJson("betterchess.sound", true));
  const [dialogClosedAt, setDialogClosedAt] = useState<number | null>(null);
  const [dialogReady, setDialogReady] = useState(false);
  const [toast, setToast] = useState<{ text: string; show: boolean }>({ text: "", show: false });
  const toastTimer = useRef<number>();
  const boardWrapRef = useRef<HTMLElement>(null);
  const [fx, setFx] = useState<FxState | null>(null);   // cut-scene currently playing
  const [boardReturn, setBoardReturn] = useState(false); // board fading back in after a cut-scene
  const [drawOffer, setDrawOffer] = useState<Color | null>(null); // who offered a draw

  const total = view.history.length;
  const ply = viewPly === null ? total : Math.min(viewPly, total);
  const live = ply === total;
  const shown = view.plies[ply];
  const gameOver = view.status.kind !== "playing";
  const interactive = live && !gameOver && !drawOffer;
  const lastMove = ply > 0 ? view.history[ply - 1] : null;

  const showToast = useCallback((text: string) => {
    setToast({ text, show: true });
    window.clearTimeout(toastTimer.current);
    // keep the text while it fades out, so an empty pill never flashes
    toastTimer.current = window.setTimeout(() => setToast((t) => ({ ...t, show: false })), 1700);
  }, []);
  const sfx = useCallback((name: Parameters<typeof playSound>[0]) => playSound(name, soundOn), [soundOn]);

  useEffect(() => writeJson("betterchess.sound", soundOn), [soundOn]);

  // While choosing a promotion piece, show the pawn already standing on the last rank.
  const displayBoard = useMemo<BoardType>(() => {
    if (!pending || !live) return shown.board;
    const b = shown.board.map((row) => [...row]);
    b[pending.to[0]][pending.to[1]] = b[pending.from[0]][pending.from[1]];
    b[pending.from[0]][pending.from[1]] = "--";
    return b;
  }, [pending, live, shown.board]);

  // Stable object so the memoized Board doesn't re-render for nothing.
  const promotion = useMemo<PendingPromotion | null>(
    () => (pending && live ? { to: pending.to, color: view.turn } : null),
    [pending, live, view.turn],
  );

  // ---- cut-scenes (ragequit / timeout explosion / draw handshake)
  const startFx = useCallback((kind: FxKind, color: Color) => {
    const boardEl = boardWrapRef.current?.querySelector(".board");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion || !boardEl) { sfx(kind === "draw" ? "draw" : "ragequit"); return; }
    const r = boardEl.getBoundingClientRect();
    setFx({
      kind, color, flipped,
      board: view.plies[view.plies.length - 1].board,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    });
  }, [sfx, flipped, view.plies]);

  // Cut-scene finished (or skipped): bring the board back, then the result dialog opens.
  const finishFx = useCallback(() => {
    const kind = fx?.kind;
    setFx(null);
    if (kind !== "draw") { setBoardReturn(true); sfx("ragequit"); }
  }, [fx, sfx]);
  useEffect(() => {
    if (!boardReturn) return;
    const t = setTimeout(() => setBoardReturn(false), 700);
    return () => clearTimeout(t);
  }, [boardReturn]);

  // ---- clocks: 10 minutes each, start after White's first move
  const handleFlag = useCallback((color: Color) => {
    setPending(null);
    setDrawOffer(null);
    if (!timeout(color)) return;
    setViewPly(null);
    setDialogClosedAt(null);
    startFx("timeout", color);
  }, [timeout, startFx]);
  const clockRunner: Color | null = view.status.kind === "playing" && total > 0 ? view.turn : null;
  const { store: clockStore, reset: resetClock } = useChessClock(clockRunner, handleFlag);

  // ---- moves
  const commit = useCallback((move: Move) => {
    const res: MoveResult = makeMove(move);
    moveData.record("move", res);
    setPending(null);
    setViewPly(null);
    const s = res.status;
    if (s.kind === "checkmate") { sfx("check"); setTimeout(() => sfx("win"), 450); }
    else if (s.kind === "draw") sfx("draw");
    else if (s.kind === "playing" && s.inCheck) sfx("check");
    else if (move.promotion) sfx("promote");
    else if (move.isCastle) sfx("castle");
    else if (move.isCapture) sfx("capture");
    else sfx("move");
  }, [makeMove, moveData, sfx]);

  const handleMove = useCallback((from: Square, to: Square) => {
    const candidates = view.legal.filter((m) => m.startRow === from[0] && m.startCol === from[1] && m.endRow === to[0] && m.endCol === to[1]);
    if (candidates.length === 0) return;
    if (candidates.length > 1) { setPending({ from, to }); sfx("move"); return; } // promotion: ask which piece
    commit(candidates[0]);
  }, [view.legal, commit, sfx]);

  const handlePromote = useCallback((piece: PromotionPiece | null) => {
    if (!pending) return;
    if (!piece) { setPending(null); return; }
    const move = view.legal.find((m) => m.startRow === pending.from[0] && m.startCol === pending.from[1] &&
      m.endRow === pending.to[0] && m.endCol === pending.to[1] && m.promotion === piece);
    if (move) commit(move);
  }, [pending, view.legal, commit]);

  const handleUndo = useCallback(() => {
    setPending(null);
    const res = undo();
    if (!res) {
      showToast(view.status.kind === "timeout" ? "Time's up - start a new game" : "Nothing to undo");
      return;
    }
    setViewPly(null);
    setDialogClosedAt(null);
    sfx("undo");
    if ("type" in res) {
      showToast(res.type === "ragequit" ? "Ragequit taken back - play on" : "Draw taken back - play on");
      return;
    }
    moveData.record("undo", res);
  }, [undo, moveData, showToast, sfx, view.status.kind]);

  const handleNewGame = useCallback(() => {
    reset();
    resetClock();
    moveData.startNewGame();
    setPending(null);
    setViewPly(null);
    setDialogClosedAt(null);
    setDrawOffer(null);
    sfx("move");
    showToast("New game");
  }, [reset, resetClock, moveData, showToast, sfx]);

  // ---- ending the game early
  const handleRagequit = useCallback(() => {
    setPending(null);
    setDrawOffer(null);
    const quitter = ragequit();
    if (!quitter) return;
    setViewPly(null);
    setDialogClosedAt(null);
    startFx("ragequit", quitter);
  }, [ragequit, startFx]);

  const handleOfferDraw = useCallback(() => {
    if (gameOver) return;
    setPending(null);
    setDrawOffer(view.turn);
    sfx("offer");
  }, [gameOver, view.turn, sfx]);

  const handleAcceptDraw = useCallback(() => {
    const from = drawOffer;
    setDrawOffer(null);
    if (!from || !agreeDraw()) return;
    setViewPly(null);
    setDialogClosedAt(null);
    startFx("draw", from);
  }, [drawOffer, agreeDraw, startFx]);

  const handleDeclineDraw = useCallback(() => {
    if (!drawOffer) return;
    showToast(`${colorName(opposite(drawOffer))} declined the draw`);
    setDrawOffer(null);
    sfx("illegal");
  }, [drawOffer, showToast, sfx]);

  const goToPly = useCallback((p: number) => {
    setPending(null);
    const clamped = Math.max(0, Math.min(p, total));
    setViewPly(clamped === total ? null : clamped);
  }, [total]);

  // Board callbacks (stable, so the memoized Board only re-renders when the game changes)
  const handleIllegal = useCallback(() => sfx("illegal"), [sfx]);
  const handleWrongTurn = useCallback(() => showToast(`${colorName(view.turn)} to move`), [showToast, view.turn]);
  const handleInactiveClick = useCallback(() => {
    if (!live) { goToPly(total); showToast("Back to the current position"); }
    else if (gameOver) showToast("Game over - start a new game or undo");
  }, [live, gameOver, total, goToPly, showToast]);

  const flip = useCallback(() => setFlipped((f) => !f), []);
  const toggleSound = useCallback(() => {
    setSoundOn(!soundOn);
    showToast(soundOn ? "Sound off" : "Sound on");
  }, [soundOn, showToast]);

  // ---- game over dialog (shown after the final move / cut-scene has finished)
  const dialogOpen = gameOver && live && dialogClosedAt !== total && dialogReady && !fx && !drawOffer;
  useEffect(() => {
    setDialogReady(false);
    if (!gameOver) return;
    const t = setTimeout(() => setDialogReady(true), 650);
    return () => clearTimeout(t);
  }, [gameOver, total]);

  // ---- keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
      const k = e.key.toLowerCase();
      if (drawOffer) { if (k === "escape") handleDeclineDraw(); return; }
      if (k === "z" && !e.altKey && !e.shiftKey) { e.preventDefault(); handleUndo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "f") flip();
      else if (k === "n") handleNewGame();
      else if (k === "m") toggleSound();
      else if (k === "arrowleft") { e.preventDefault(); goToPly(ply - 1); }
      else if (k === "arrowright") { e.preventDefault(); goToPly(ply + 1); }
      else if (k === "home") { e.preventDefault(); goToPly(0); }
      else if (k === "end") { e.preventDefault(); goToPly(total); }
      else if (k === "escape") {
        if (pending) setPending(null);
        else if (dialogOpen) setDialogClosedAt(total);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleUndo, flip, handleNewGame, toggleSound, goToPly, ply, total, pending, dialogOpen, drawOffer, handleDeclineDraw]);

  // ---- captured pieces & material for the shown position
  const { captured, lead } = useMemo(() => {
    const cap: Record<Color, Piece[]> = { w: [], b: [] };
    for (const m of view.history.slice(0, ply)) {
      if (m.pieceCaptured !== "--") cap[m.pieceMoved[0] as Color].push(m.pieceCaptured);
    }
    let material = 0;
    for (const row of shown.board) for (const p of row) {
      if (p !== "--") material += (p[0] === "w" ? 1 : -1) * VALUES[p[1]];
    }
    return { captured: cap, lead: { w: Math.max(material, 0), b: Math.max(-material, 0) } };
  }, [view.history, ply, shown.board]);

  const topColor: Color = flipped ? "w" : "b";
  const bottomColor = opposite(topColor);
  const shownTurn: Color = ply % 2 === 0 ? "w" : "b";
  const activeColor = gameOver && live ? null : shownTurn;

  // ---- status text
  const st = view.status;
  let statusText: string;
  let statusDot: Color | "draw" = view.turn;
  if (st.kind === "checkmate") { statusText = `Checkmate · ${colorName(st.winner)} wins`; statusDot = st.winner; }
  else if (st.kind === "ragequit") { statusText = `${colorName(st.quitter)} quits · ${colorName(st.winner)} wins`; statusDot = st.winner; }
  else if (st.kind === "timeout") { statusText = `${colorName(st.loser)} ran out of time · ${colorName(st.winner)} wins`; statusDot = st.winner; }
  else if (st.kind === "draw") { statusText = DRAW_LABEL[st.reason]; statusDot = "draw"; }
  else statusText = `${colorName(view.turn)} to move`;
  const inCheck = st.kind === "playing" && st.inCheck;
  const endingUndoable = st.kind === "ragequit" || (st.kind === "draw" && st.reason === "agreement");

  const playerBar = (color: Color) => (
    <PlayerBar
      color={color}
      active={activeColor === color}
      captured={captured[color]}
      lead={lead[color]}
      clock={clockStore}
      clockRunning={clockRunner === color}
    />
  );

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">♞</span>
          <h1>BetterChess</h1>
        </div>
        <span className="engine-tag">In House Chess Engine</span>
      </header>

      <main className="layout">
        <section
          className={"board-wrap" + (fx && fx.kind !== "draw" ? " rq-fx" : "") + (boardReturn ? " rq-return" : "")}
          ref={boardWrapRef}
        >
          {playerBar(topColor)}
          <Board
            board={displayBoard}
            flipped={flipped}
            lastMove={lastMove}
            checkSquare={shown.checkSquare}
            legal={interactive ? view.legal : NO_MOVES}
            turn={view.turn}
            interactive={interactive}
            promotion={promotion}
            onMove={handleMove}
            onPromote={handlePromote}
            onIllegal={handleIllegal}
            onWrongTurn={handleWrongTurn}
            onInactiveClick={handleInactiveClick}
          />
          {playerBar(bottomColor)}
        </section>

        <aside className="panel">
          <div className="card status-card">
            <div className="turn" key={statusText}>
              <span className={`turn-dot ${statusDot}`} />
              <span>{statusText}</span>
            </div>
            {inCheck && <span className="check-badge" key={total}>Check!</span>}
          </div>

          {!live && (
            <div className="review-banner">
              <span>Reviewing move {ply} of {total}</span>
              <button className="btn small" onClick={() => goToPly(total)}>Back to game</button>
            </div>
          )}

          <div className="controls">
            <button className="btn" onClick={handleNewGame} title="New game (N)"><IconPlus />New game</button>
            <button
              className="btn"
              onClick={handleUndo}
              disabled={(total === 0 && !endingUndoable) || st.kind === "timeout"}
              title="Undo (Z)"
            ><IconUndo />Undo</button>
            <button className="btn" onClick={flip} title="Flip board (F)"><IconFlip />Flip</button>
            <button className="btn icon-only" onClick={toggleSound} aria-pressed={soundOn} title="Sound (M)" aria-label="Toggle sound">
              <IconSound on={soundOn} />
            </button>
          </div>

          <div className="end-actions">
            <button
              className="btn draw-btn"
              onClick={handleOfferDraw}
              disabled={gameOver || !!drawOffer}
              title={`${colorName(view.turn)} offers a draw - ${colorName(opposite(view.turn))} can accept or decline`}
            >
              <IconHandshake />Offer draw
            </button>
            <button
              className="btn danger ragequit-btn"
              onClick={handleRagequit}
              disabled={gameOver}
              title={`Give up - ${colorName(view.turn)} quits and the game ends`}
            >
              <IconFlag />Ragequit as {colorName(view.turn)}
            </button>
          </div>

          <MoveList history={view.history} ply={ply} onSelect={goToPly} />

          <div className="card data-card">
            <div className="card-head">
              <h2>Move data</h2>
              <span className="muted">{moveData.count} {moveData.count === 1 ? "row" : "rows"}</span>
            </div>
            <p className="muted small">
              Every move is recorded in the same format as <code>MoveData.csv</code> from the desktop game, ready for the AI.
            </p>
            <div className="data-actions">
              <button className="btn primary" onClick={moveData.download} disabled={moveData.count === 0}>
                <IconDownload />Download MoveData.csv
              </button>
              <button
                className="btn ghost"
                disabled={moveData.count === 0}
                onClick={() => {
                  if (window.confirm("Delete all recorded move data from this browser?")) { moveData.clear(); showToast("Move data cleared"); }
                }}
              >Clear</button>
            </div>
          </div>

          <p className="keys muted small">
            <kbd>Z</kbd> undo · <kbd>F</kbd> flip · <kbd>N</kbd> new · <kbd>M</kbd> sound · <kbd>←</kbd><kbd>→</kbd> review
          </p>
        </aside>
      </main>

      {fx?.kind === "ragequit" && (
        <RagequitFx board={fx.board} flipped={fx.flipped} rect={fx.rect} soundOn={soundOn} onDone={finishFx} />
      )}
      {fx?.kind === "timeout" && (
        <TimeoutFx board={fx.board} flipped={fx.flipped} rect={fx.rect} loser={fx.color} soundOn={soundOn} onDone={finishFx} />
      )}
      {fx?.kind === "draw" && <DrawFx soundOn={soundOn} onDone={finishFx} />}

      <DrawOfferDialog from={drawOffer} onAccept={handleAcceptDraw} onDecline={handleDeclineDraw} />

      <GameOverDialog
        status={view.status}
        moves={total}
        open={dialogOpen}
        onClose={() => setDialogClosedAt(total)}
        onNewGame={handleNewGame}
      />

      <div className={"toast" + (toast.show ? " show" : "")} role="status" aria-live="polite">{toast.text}</div>
    </>
  );
}
