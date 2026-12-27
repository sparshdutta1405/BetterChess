import { useCallback, useEffect, useRef, useState } from "react";
import type { MoveResult } from "./useChessGame";
import type { MoveDataRow } from "../lib/moveData";
import { downloadText, newGameId, timestamp, toCsv } from "../lib/moveData";
import { readJson, removeKey, writeJson } from "../lib/storage";

const KEY = "betterchess.moveData";

/** Records every move/undo (for the future AI) and keeps it in the browser between visits. */
export function useMoveData() {
  const [rows, setRows] = useState<MoveDataRow[]>(() => readJson<MoveDataRow[]>(KEY, []));
  const gameId = useRef(newGameId());

  useEffect(() => {
    if (rows.length) writeJson(KEY, rows);
    else removeKey(KEY);
  }, [rows]);

  const record = useCallback((action: "move" | "undo", res: MoveResult) => {
    const m = res.move;
    const row: MoveDataRow = [
      gameId.current, timestamp(), res.moveNumber, action, m.pieceMoved[0], m.pieceMoved, m.pieceCaptured,
      m.startRow, m.startCol, m.endRow, m.endCol, m.notation, res.before, res.after,
    ];
    setRows((prev) => [...prev, row]);
  }, []);

  const startNewGame = useCallback(() => { gameId.current = newGameId(); }, []);
  const download = useCallback(() => downloadText("MoveData.csv", toCsv(rows)), [rows]);
  const clear = useCallback(() => setRows([]), []);

  return { count: rows.length, record, startNewGame, download, clear };
}
