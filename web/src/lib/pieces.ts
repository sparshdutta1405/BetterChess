import type { Piece } from "../engine/types";

// Piece images are shared with the desktop game (../Assests). Vite inlines them into the build.
const files = import.meta.glob("../../../Assests/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export const pieceImage = {} as Record<Piece, string>;
for (const [path, url] of Object.entries(files)) {
  const code = path.match(/([wb][PNBRQK])\.png$/)?.[1];
  if (code) pieceImage[code as Piece] = url;
}

export const PIECE_NAMES: Record<string, string> = {
  P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king",
};
