import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Color } from "../engine/types";

/** Default time per player. For testing, `?time=SECONDS` in the URL overrides it (e.g. ?time=15). */
export const INITIAL_CLOCK_MS = (() => {
  try {
    const t = Number(new URLSearchParams(window.location.search).get("time"));
    if (Number.isFinite(t) && t > 0) return t * 1000;
  } catch { /* ignore */ }
  return 10 * 60 * 1000;
})();

interface ClockState { w: number; b: number; runner: Color | null; since: number }

/** Read-only view of the clocks. Components subscribe to it, so ticking never re-renders the whole app. */
export interface ClockStore {
  subscribe: (listener: () => void) => () => void;
  remaining: (color: Color) => number;
}

/**
 * Two chess clocks. `running` is the colour whose clock is ticking (null = both stopped).
 * Time comes from timestamps, so background-tab timer throttling can't make it drift.
 * The ticking only notifies the clock displays (see useClockDisplay) - the caller re-renders
 * only when `running` changes.
 */
export function useChessClock(running: Color | null, onFlag: (color: Color) => void, initialMs = INITIAL_CLOCK_MS) {
  const state = useRef<ClockState>({ w: initialMs, b: initialMs, runner: null, since: 0 });
  const listeners = useRef(new Set<() => void>());
  const onFlagRef = useRef(onFlag);
  onFlagRef.current = onFlag;

  const store = useMemo<ClockStore>(() => ({
    subscribe: (listener) => {
      listeners.current.add(listener);
      return () => { listeners.current.delete(listener); };
    },
    remaining: (c) => {
      const s = state.current;
      return Math.max(0, s[c] - (s.runner === c ? performance.now() - s.since : 0));
    },
  }), []);
  const notify = useCallback(() => listeners.current.forEach((l) => l()), []);

  // Hand the clock over: charge the elapsed time to whoever was running.
  useLayoutEffect(() => {
    const s = state.current;
    const now = performance.now();
    if (s.runner) s[s.runner] = Math.max(0, s[s.runner] - (now - s.since));
    s.runner = running;
    s.since = now;
    notify();
  }, [running, notify]);

  // Tick while a clock is running; detect the flag falling.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const s = state.current;
      if (s.runner !== running) return;
      if (s[running] - (performance.now() - s.since) <= 0) {
        s[running] = 0;
        s.since = performance.now();
        window.clearInterval(id);
        notify();
        onFlagRef.current(running);
        return;
      }
      notify();
    }, 100);
    return () => window.clearInterval(id);
  }, [running, notify]);

  const reset = useCallback(() => {
    state.current = { w: initialMs, b: initialMs, runner: null, since: performance.now() };
    notify();
  }, [initialMs, notify]);

  return { store, reset };
}

/** 10:00, 0:42 ... and tenths in the last 10 seconds (9.4). */
export function formatClock(ms: number): string {
  if (ms < 10_000) return (Math.floor(ms / 100) / 10).toFixed(1);
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Text + warning flags for one clock. The snapshot is a string, so React re-renders the
 * display only when what's shown actually changes (once a second, or 10x/s in the last 10 s).
 */
export function useClockDisplay(store: ClockStore, color: Color): { text: string; low: boolean; flagged: boolean } {
  const snap = useSyncExternalStore(store.subscribe, () => {
    const ms = store.remaining(color);
    return `${formatClock(ms)}|${ms < 30_000 ? 1 : 0}|${ms <= 0 ? 1 : 0}`;
  });
  const [text, low, flagged] = snap.split("|");
  return { text, low: low === "1", flagged: flagged === "1" };
}
