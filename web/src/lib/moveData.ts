// Move data for the future AI - same columns as MoveData.csv written by the desktop game (main.py).
export const CSV_HEADER = [
  "game_id", "timestamp", "move_number", "action", "player", "piece_moved", "piece_captured",
  "start_row", "start_col", "end_row", "end_col", "notation", "board_before", "board_after",
] as const;

export type MoveDataRow = [
  gameId: string, timestamp: string, moveNumber: number, action: "move" | "undo", player: string,
  pieceMoved: string, pieceCaptured: string, startRow: number, startCol: number, endRow: number,
  endCol: number, notation: string, boardBefore: string, boardAfter: string,
];

export function newGameId(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Local time in the same shape as Python's datetime.now().isoformat(timespec="seconds"). */
export function timestamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function toCsv(rows: MoveDataRow[]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [CSV_HEADER as readonly (string | number)[], ...rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

export function downloadText(filename: string, text: string, type = "text/csv"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
