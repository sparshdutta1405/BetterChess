# BetterChess – web

React + TypeScript chess website. Runs entirely in the browser (no backend).

## Run

```bash
cd web
npm install        # first time only
npm run dev        # development server with hot reload
npm run build      # creates dist/index.html – one self-contained file
```

`dist/index.html` works by simply double-clicking it, or on any static host
(GitHub Pages, Netlify, …). Piece images come from `../Assests` and are inlined into the build.

## Test

```bash
npm test           # engine tests: perft move-generation counts + rules
npm run typecheck
```

## Structure

- `src/engine/` – chess engine (TypeScript port of `Engine/ChessEngine.py`, plus check,
  checkmate, stalemate, castling, en passant, promotion and draw rules)
- `src/hooks/useChessGame.ts` – React wrapper around the engine
- `src/hooks/useMoveData.ts` – records moves in the same format as the desktop `MoveData.csv`
- `src/components/` – board (animations, drag-and-drop, arrows, promotion picker) and side panel
