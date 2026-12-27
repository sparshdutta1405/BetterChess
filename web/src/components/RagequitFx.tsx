/*
 * Ragequit cut-scene (~3.5 s), played over the board before the "ragebaited" dialog:
 *   1. A fist slams the board: it shakes, cracks spread, every piece jumps and drops knocked over.
 *   2. A few pieces are thrown AT the screen - they grow huge, smack into the "glass" and crack it.
 *   3. The board breaks into shards along the cracks; shards and remaining pieces fall away.
 *   4. Two hands wipe the stuck pieces and glass cracks off the screen.
 * Click or press any key to skip.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import type { Board, Piece } from "../engine/types";
import type { FxRect } from "../lib/fx";
import { listenForSkip, mulberry32, timeline } from "../lib/fx";
import { pieceImage } from "../lib/pieces";
import { playSound } from "../lib/sound";

interface Props {
  board: Board;
  flipped: boolean;
  rect: FxRect;
  soundOn: boolean;
  onDone: () => void;
}

// Timeline in milliseconds.
const T = { slam: 280, land: 720, throw0: 800, throwGap: 150, flight: 420, brk: 1250, wipe1: 2250, wipe2: 2550, wipeDur: 900, end: 3650 };
const MAX_THROWS = 5;
const TARGETS: [number, number][] = [[0.24, 0.28], [0.74, 0.24], [0.5, 0.52], [0.2, 0.72], [0.8, 0.7]];

type Pt = [number, number];

/** Point on the board edge; t in [0, 4) walks clockwise from the top-left corner (units: %). */
function edgePoint(t: number): Pt {
  t = ((t % 4) + 4) % 4;
  if (t < 1) return [t * 100, 0];
  if (t < 2) return [100, (t - 1) * 100];
  if (t < 3) return [100 - (t - 2) * 100, 100];
  return [0, 100 - (t - 3) * 100];
}

/** Jagged cracks from the impact point to the edge, and the board shards between them. */
function buildBoardGeometry() {
  const rand = mulberry32(42);
  const center: Pt = [46 + rand() * 8, 42 + rand() * 8];
  const ts = [0.12, 0.5, 0.88, 1.35, 1.8, 2.25, 2.7, 3.15, 3.6].map((t) => t + (rand() - 0.5) * 0.12);
  const rays: Pt[][] = ts.map((t) => {
    const end = edgePoint(t);
    const pts: Pt[] = [center];
    for (const f of [0.3, 0.62]) {
      pts.push([center[0] + (end[0] - center[0]) * f + (rand() - 0.5) * 9, center[1] + (end[1] - center[1]) * f + (rand() - 0.5) * 9]);
    }
    pts.push(end);
    return pts;
  });
  const shards = ts.map((t, i) => {
    const next = i + 1 < ts.length ? ts[i + 1] : ts[0] + 4;
    const poly: Pt[] = [...rays[i]];
    for (let k = Math.floor(t) + 1; k < next; k++) poly.push(edgePoint(k)); // board corners inside this wedge
    poly.push(...[...rays[(i + 1) % ts.length]].reverse());
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    return { poly, cx, cy };
  });
  return { center, rays, shards };
}

/** Star-shaped "broken glass" crack, drawn in a 0..100 box. */
function glassCrackPath(seed: number): string {
  const rand = mulberry32(seed);
  let d = "";
  const spokes = 9;
  const rings: Pt[][] = [[], []];
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const len = 30 + rand() * 20;
    let [x, y] = [50, 50];
    d += `M50 50`;
    for (let s = 1; s <= 3; s++) {
      const r = (len * s) / 3;
      x = 50 + Math.cos(a + (rand() - 0.5) * 0.25) * r;
      y = 50 + Math.sin(a + (rand() - 0.5) * 0.25) * r;
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
      if (s <= 2) rings[s - 1].push([x, y]);
    }
  }
  for (const ring of rings) {
    ring.forEach((p, i) => {
      if (rand() < 0.75) {
        const q = ring[(i + 1) % ring.length];
        d += ` M${p[0].toFixed(1)} ${p[1].toFixed(1)} L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
      }
    });
  }
  return d;
}

export function RagequitFx({ board, flipped, rect, soundOn, onDone }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const doneRef = useRef(false);
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDoneRef.current();
  };

  const geo = useMemo(buildBoardGeometry, []);
  const pieces = useMemo(() => {
    const list: { type: Piece; dr: number; dc: number }[] = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p !== "--") list.push({ type: p, dr: flipped ? 7 - r : r, dc: flipped ? 7 - c : c });
    }
    return list;
  }, [board, flipped]);
  // Spread the thrown pieces over the board.
  const thrown = useMemo(() => {
    const n = pieces.length, count = Math.min(MAX_THROWS, n);
    return Array.from({ length: count }, (_, k) => Math.floor(((k + 0.5) * n) / count));
  }, [pieces]);

  const vw = window.innerWidth, vh = window.innerHeight;
  const crackSize = Math.min(vw, vh) * 0.42;
  const handSize = Math.min(vh * 0.5, vw * 0.45, 360);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    doneRef.current = false;
    const anims: Animation[] = [];
    const timers: number[] = [];
    const animate = (el: Element | null | undefined, frames: [number, Keyframe][], opts: KeyframeAnimationOptions = {}) => {
      if (!el) return;
      const [kf, duration] = timeline(frames);
      anims.push(el.animate(kf, { duration, fill: "both", ...opts }));
    };
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const sfx = (name: Parameters<typeof playSound>[0]) => playSound(name, soundOn);
    const rand = mulberry32(7);
    const sq = rect.width / 8;
    const fallY = vh - rect.top + 80;
    const gravity = "cubic-bezier(.45,0,.85,.45)";
    const HW = handSize / 2;
    const q = <E extends Element>(sel: string) => [...root.querySelectorAll<E>(sel)];

    // Rage vignette
    animate(root.querySelector(".rq-vignette"), [[0, { opacity: 0 }], [T.slam, { opacity: 0 }], [T.slam + 120, { opacity: 1 }], [T.brk + 400, { opacity: 0.7 }], [T.end, { opacity: 0 }]]);

    // 1. Fist slam, shockwave, board shake, cracks
    const fist = root.querySelector(".rq-fist");
    animate(fist, [
      [0, { transform: `translate(-50%, -50%) translateY(${-vh * 0.45}px) scale(2.8) rotate(-25deg)`, opacity: 0, easing: "cubic-bezier(.6,0,1,.6)" }],
      [T.slam, { transform: "translate(-50%, -50%) scale(1) rotate(0deg)", opacity: 1 }],
      [T.slam + 140, { transform: "translate(-50%, -50%) scale(1.08, .88)", opacity: 1, easing: "ease-in" }],
      [T.slam + 480, { transform: "translate(-50%, -50%) translateY(-90px) scale(1.25)", opacity: 0 }],
    ]);
    animate(root.querySelector(".rq-ring"), [
      [0, { transform: "translate(-50%, -50%) scale(0)", opacity: 0 }],
      [T.slam, { transform: "translate(-50%, -50%) scale(.2)", opacity: 0.9, easing: "ease-out" }],
      [T.slam + 520, { transform: "translate(-50%, -50%) scale(3.2)", opacity: 0 }],
    ]);
    const boardEl = root.querySelector(".rq-board");
    const shake = (start: number, power: number) => animate(boardEl, [
      [0, { transform: "none" }], [start, { transform: "none" }],
      [start + 60, { transform: `translate(${-14 * power}px, ${8 * power}px) rotate(${-1.4 * power}deg)` }],
      [start + 130, { transform: `translate(${12 * power}px, ${-7 * power}px) rotate(${1.1 * power}deg)` }],
      [start + 210, { transform: `translate(${-8 * power}px, ${5 * power}px) rotate(${-0.6 * power}deg)` }],
      [start + 300, { transform: `translate(${4 * power}px, ${-2 * power}px)` }],
      [start + 400, { transform: "none" }],
    ], { fill: "none", composite: "add" });
    shake(T.slam, 1);
    shake(T.brk, 0.6);
    q(".rq-cracks path").forEach((path, i) => {
      animate(path, [[0, { strokeDashoffset: 1 }], [T.slam + i * 25, { strokeDashoffset: 1, easing: "ease-out" }], [T.slam + i * 25 + 330, { strokeDashoffset: 0 }]]);
    });
    animate(root.querySelector(".rq-cracks"), [[0, { opacity: 1 }], [T.brk, { opacity: 1 }], [T.brk + 120, { opacity: 0 }]]);
    animate(root.querySelector(".rq-shadow"), [[0, { opacity: 1 }], [T.brk, { opacity: 1 }], [T.brk + 200, { opacity: 0 }]]);

    // 3. Board shards fall apart
    q(".rq-shard").forEach((el, i) => {
      const s = geo.shards[i];
      let dx = s.cx - geo.center[0], dy = s.cy - geo.center[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const start = T.brk + rand() * 160;
      animate(el, [
        [0, { transform: "none" }],
        [T.brk, { transform: "none", easing: "ease-out" }],
        [T.brk + 90, { transform: `translate(${dx * 7}px, ${dy * 7}px)` }],
        [start + 120, { transform: `translate(${dx * 12}px, ${dy * 12}px) rotate(${dx * 3}deg)`, easing: gravity }],
        [start + 1000 + rand() * 300, { transform: `translate(${dx * 90 + (rand() - 0.5) * 80}px, ${fallY}px) rotate(${(rand() - 0.5) * 140}deg)` }],
      ]);
    });

    // Pieces: everyone hops on the slam; thrown ones fly at the screen, the rest fall with the board.
    const flash = root.querySelector(".rq-flash");
    const glass = q(".rq-glass-crack");
    q(".rq-piece").forEach((el, i) => {
      const p = pieces[i];
      const hop = sq * (0.3 + rand() * 0.7);
      const landX = (rand() - 0.5) * sq * 0.35;
      const knocked = (rand() - 0.5) * 150;
      const base: [number, Keyframe][] = [
        [0, { transform: "none" }],
        [T.slam, { transform: "none", easing: "ease-out" }],
        [T.slam + 200, { transform: `translate(${landX / 2}px, ${-hop}px) rotate(${(rand() - 0.5) * 60}deg)`, easing: "cubic-bezier(.5,0,1,.6)" }],
        [T.land, { transform: `translate(${landX}px, 0px) rotate(${knocked}deg)` }],
      ];
      const j = thrown.indexOf(i);
      if (j >= 0) {
        // 2. Thrown at the screen
        const [fx, fy] = TARGETS[j];
        const tx = fx * vw, ty = fy * vh;
        const cx = rect.left + (p.dc + 0.5) * sq, cy = rect.top + (p.dr + 0.5) * sq;
        const dx = tx - cx, dy = ty - cy;
        const S = (Math.min(vw, vh) * 0.3) / sq;
        const R = (rand() < 0.5 ? -360 : 360) + (rand() - 0.5) * 30;
        const start = T.throw0 + j * T.throwGap;
        const impact = start + T.flight;
        const topHand = ty < vh / 2;
        const dir = topHand ? 1 : -1;
        const hit = topHand
          ? T.wipe1 + (T.wipeDur * (tx + HW)) / (vw + 2 * HW)
          : T.wipe2 + (T.wipeDur * (vw - tx + HW)) / (vw + 2 * HW);
        const drip = 40 + rand() * 70;
        const stuck = `translate(${dx}px, ${dy}px) rotate(${R}deg)`;
        animate(el, [
          ...base,
          [start, { transform: `translate(${landX}px, 0px) rotate(${knocked}deg)`, opacity: 1, easing: "cubic-bezier(.55,0,.95,.5)" }],
          [impact, { transform: `${stuck} scale(${S * 1.2}, ${S * 0.8})`, opacity: 1 }],
          [impact + 110, { transform: `${stuck} scale(${S})`, opacity: 1, easing: "cubic-bezier(.4,0,.9,.6)" }],
          [hit, { transform: `translate(${dx}px, ${dy + drip}px) rotate(${R}deg) scale(${S})`, opacity: 1, easing: "ease-in" }],
          [hit + 420, { transform: `translate(${dx + dir * vw * 0.8}px, ${dy + drip - 70}px) rotate(${R + dir * 220}deg) scale(${S * 0.85})`, opacity: 0 }],
        ]);
        animate(glass[j], [
          [0, { transform: "scale(.3)", opacity: 0 }],
          [impact, { transform: "scale(.3)", opacity: 0, easing: "ease-out" }],
          [impact + 130, { transform: "scale(1)", opacity: 1 }],
          [hit, { transform: "scale(1)", opacity: 1, easing: "ease-in" }],
          [hit + 260, { transform: `translateX(${dir * 140}px) scale(1)`, opacity: 0 }],
        ]);
        anims.push(flash!.animate([{ opacity: 0 }, { opacity: 0.55 }, { opacity: 0 }], { delay: impact, duration: 230 }));
        at(impact, () => sfx("splat"));
      } else {
        const fallStart = T.brk + 40 + rand() * 220;
        animate(el, [
          ...base,
          [fallStart, { transform: `translate(${landX}px, 0px) rotate(${knocked}deg)`, easing: gravity }],
          [fallStart + 800 + rand() * 400, { transform: `translate(${landX + (rand() - 0.5) * 260}px, ${fallY}px) rotate(${knocked + (rand() - 0.5) * 540}deg)` }],
        ]);
      }
    });

    // 4. Hands wipe the screen (top: left -> right, bottom: right -> left)
    const handFrames = (start: number, fromLeft: boolean): [number, Keyframe][] => {
      const flip = fromLeft ? "" : " scaleX(-1)";
      const x = (p: number) => (fromLeft ? -handSize + (vw + handSize) * p : vw - (vw + handSize) * p);
      return [
        [0, { transform: `translate(${x(0)}px, 0px) rotate(-18deg)${flip}` }],
        [start, { transform: `translate(${x(0)}px, 0px) rotate(-18deg)${flip}` }],
        [start + T.wipeDur * 0.25, { transform: `translate(${x(0.25)}px, 26px) rotate(8deg)${flip}` }],
        [start + T.wipeDur * 0.5, { transform: `translate(${x(0.5)}px, -18px) rotate(-12deg)${flip}` }],
        [start + T.wipeDur * 0.75, { transform: `translate(${x(0.75)}px, 22px) rotate(10deg)${flip}` }],
        [start + T.wipeDur, { transform: `translate(${x(1)}px, 0px) rotate(-6deg)${flip}` }],
      ];
    };
    animate(root.querySelector(".rq-hand.one"), handFrames(T.wipe1, true));
    animate(root.querySelector(".rq-hand.two"), handFrames(T.wipe2, false));
    animate(root.querySelector(".rq-skip"), [[0, { opacity: 0 }], [600, { opacity: 0 }], [900, { opacity: 0.8 }]]);

    // Sounds
    at(T.slam, () => sfx("slam"));
    at(T.brk, () => sfx("shatter"));
    at(T.wipe1, () => sfx("swoosh"));
    at(T.wipe2, () => sfx("swoosh"));
    at(T.end, finish);

    return () => {
      anims.forEach((a) => a.cancel());
      timers.forEach((t) => clearTimeout(t));
    };
  }, []); // runs once per cut-scene; its inputs are fixed when it starts

  useLayoutEffect(() => listenForSkip(finish));

  return (
    <div className="rq-root" ref={rootRef} onPointerDown={finish} role="presentation" aria-hidden="true">
      <div className="rq-vignette" />

      <div className="rq-board" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
        <div className="rq-shadow" />
        {geo.shards.map((s, i) => (
          <div
            key={i}
            className="rq-shard"
            style={{
              clipPath: `polygon(${s.poly.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(", ")})`,
              transformOrigin: `${s.cx}% ${s.cy}%`,
            }}
          />
        ))}
        <svg className="rq-cracks" viewBox="0 0 100 100" preserveAspectRatio="none">
          {geo.rays.map((ray, i) => (
            <path key={i} pathLength={1} d={"M" + ray.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(" L")} />
          ))}
        </svg>
        <div className="rq-ring" style={{ left: `${geo.center[0]}%`, top: `${geo.center[1]}%` }} />
        {pieces.map((p, i) => (
          <img
            key={i}
            className={"rq-piece" + (thrown.includes(i) ? " rq-thrown" : "")}
            src={pieceImage[p.type]}
            alt=""
            draggable={false}
            style={{ left: `${p.dc * 12.5}%`, top: `${p.dr * 12.5}%` }}
          />
        ))}
      </div>

      <div
        className="rq-fist"
        style={{
          left: rect.left + (geo.center[0] / 100) * rect.width,
          top: rect.top + (geo.center[1] / 100) * rect.height,
          fontSize: rect.width * 0.3,
        }}
      >👊</div>

      <div className="rq-glass">
        {thrown.map((_, j) => (
          <svg
            key={j}
            className="rq-glass-crack"
            viewBox="0 0 100 100"
            style={{ left: TARGETS[j][0] * vw - crackSize / 2, top: TARGETS[j][1] * vh - crackSize / 2, width: crackSize, height: crackSize }}
          >
            <path className="under" d={glassCrackPath(100 + j)} />
            <path d={glassCrackPath(100 + j)} />
          </svg>
        ))}
      </div>
      <div className="rq-flash" />

      <div className="rq-hand one" style={{ top: vh * 0.3 - handSize / 2, width: handSize, height: handSize, fontSize: handSize * 0.85 }}>🖐️</div>
      <div className="rq-hand two" style={{ top: vh * 0.7 - handSize / 2, width: handSize, height: handSize, fontSize: handSize * 0.85 }}>🖐️</div>

      <div className="rq-skip">Click or press any key to skip</div>
    </div>
  );
}
