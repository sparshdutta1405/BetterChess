// Shared helpers for the cut-scene animations (ragequit, timeout explosion, draw handshake).

export interface FxRect { left: number; top: number; width: number; height: number }

/** Small deterministic random generator (same seed = same "random" animation every time). */
export function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turns [time in ms, keyframe] pairs into Web Animations keyframes + total duration. */
export function timeline(frames: [number, Keyframe][]): [Keyframe[], number] {
  const total = frames[frames.length - 1][0];
  return [frames.map(([t, k]) => ({ ...k, offset: total ? t / total : 1 })), total];
}

/** Collects animations/timers for one cut-scene so they can all be cancelled together. */
export function createFxRunner() {
  const anims: Animation[] = [];
  const timers: number[] = [];
  return {
    animate(el: Element | null | undefined, frames: [number, Keyframe][], opts: KeyframeAnimationOptions = {}) {
      if (!el) return;
      const [kf, duration] = timeline(frames);
      anims.push(el.animate(kf, { duration, fill: "both", ...opts }));
    },
    raw(el: Element | null | undefined, kf: Keyframe[], opts: KeyframeAnimationOptions) {
      if (el) anims.push(el.animate(kf, opts));
    },
    at(ms: number, fn: () => void) {
      timers.push(window.setTimeout(fn, ms));
    },
    cancel() {
      anims.forEach((a) => a.cancel());
      timers.forEach((t) => clearTimeout(t));
    },
  };
}

/** Lets any key skip a cut-scene (captured before the app's own shortcuts). */
export function listenForSkip(onSkip: () => void): () => void {
  const handler = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); onSkip(); };
  window.addEventListener("keydown", handler, true);
  return () => window.removeEventListener("keydown", handler, true);
}
