/*
 * Timeout cut-scene (~5 s), played when a clock runs out:
 *   1. A bundle of red dynamite with a timer on it drops onto the board, fuse fizzing.
 *   2. The timer counts down 0:03 -> 0:00 with beeps while the dynamite trembles harder.
 *   3. BOOM: flash, fireball, shockwave, smoke, embers; every piece is blasted off the board
 *      and the board is left scorched.
 *   4. "<COLOUR> - YOU ARE COOKED!" slams onto the screen.
 * Click or press any key to skip.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import type { Board, Color, Piece } from "../engine/types";
import type { FxRect } from "../lib/fx";
import { createFxRunner, listenForSkip, mulberry32 } from "../lib/fx";
import { pieceImage } from "../lib/pieces";
import { playSound } from "../lib/sound";

interface Props {
  board: Board;
  flipped: boolean;
  rect: FxRect;
  loser: Color;
  soundOn: boolean;
  onDone: () => void;
}

const T = { drop: 450, count: [500, 1100, 1700, 2300], boom: 2350, cooked: 2850, end: 4900 };
const SMOKE = 12;
const EMBERS = 18;

export function TimeoutFx({ board, flipped, rect, loser, soundOn, onDone }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const ledRef = useRef<SVGTextElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const doneRef = useRef(false);
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDoneRef.current();
  };

  const pieces = useMemo(() => {
    const list: { type: Piece; dr: number; dc: number }[] = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p !== "--") list.push({ type: p, dr: flipped ? 7 - r : r, dc: flipped ? 7 - c : c });
    }
    return list;
  }, [board, flipped]);

  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dynaW = rect.width * 0.46;

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    doneRef.current = false;
    const fx = createFxRunner();
    const rand = mulberry32(11);
    const vw = window.innerWidth, vh = window.innerHeight;
    const sq = rect.width / 8;
    const sfx = (n: Parameters<typeof playSound>[0]) => playSound(n, soundOn);
    const q = (sel: string) => [...root.querySelectorAll(sel)];

    // 1. Dynamite drops in and bounces
    const dyn = root.querySelector(".tx-dynamite");
    fx.animate(dyn, [
      [0, { transform: `translate(-50%, -50%) translateY(${-vh * 0.6}px) rotate(-30deg)`, opacity: 1, easing: "cubic-bezier(.55,0,1,.45)" }],
      [T.drop * 0.7, { transform: "translate(-50%, -50%) rotate(4deg) scale(1.1, .88)", opacity: 1, easing: "ease-out" }],
      [T.drop, { transform: "translate(-50%, -50%) translateY(-18px) rotate(-2deg)", opacity: 1, easing: "ease-in" }],
      [T.drop + 160, { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1 }],
      // 2. trembles more and more
      [T.count[2], { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1 }],
      ...Array.from({ length: 10 }, (_, i): [number, Keyframe] => {
        const p = (i + 1) / 10;
        const a = 2 + p * 7;
        return [T.count[2] + (T.boom - T.count[2]) * p, { transform: `translate(-50%, -50%) translate(${i % 2 ? a : -a}px, ${i % 3 ? -a / 2 : a / 2}px) rotate(${i % 2 ? a / 2 : -a / 2}deg) scale(${1 + p * 0.08})`, opacity: 1 }];
      }),
      // 3. pops
      [T.boom + 90, { transform: "translate(-50%, -50%) scale(1.4)", opacity: 0 }],
    ]);
    fx.at(T.drop * 0.7, () => sfx("slam"));
    fx.at(T.drop, () => sfx("fuse"));

    // Countdown on the timer
    const led = ledRef.current;
    T.count.forEach((t, i) => {
      fx.at(t, () => {
        if (led) led.textContent = `0:0${3 - i}`;
        if (i < 3) sfx("beep");
      });
      fx.raw(led, [{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { delay: t, duration: 220 });
    });

    // 3. BOOM
    fx.at(T.boom, () => sfx("boom"));
    fx.animate(root.querySelector(".tx-flash"), [[0, { opacity: 0 }], [T.boom, { opacity: 0 }], [T.boom + 40, { opacity: 0.95, easing: "ease-out" }], [T.boom + 500, { opacity: 0 }]]);
    q(".tx-fireball").forEach((el, i) => {
      const scale = [5.5, 4.2, 3][i];
      const life = [1100, 900, 650][i];
      fx.animate(el, [
        [0, { transform: "translate(-50%, -50%) scale(0)", opacity: 0 }],
        [T.boom, { transform: "translate(-50%, -50%) scale(.1)", opacity: 1, easing: "cubic-bezier(.1,.8,.3,1)" }],
        [T.boom + life * 0.45, { transform: `translate(-50%, -50%) scale(${scale})`, opacity: 1, easing: "ease-in" }],
        [T.boom + life, { transform: `translate(-50%, -50%) scale(${scale * 1.15})`, opacity: 0 }],
      ]);
    });
    fx.animate(root.querySelector(".tx-shock"), [
      [0, { transform: "translate(-50%, -50%) scale(0)", opacity: 0 }],
      [T.boom, { transform: "translate(-50%, -50%) scale(.2)", opacity: 0.9, easing: "ease-out" }],
      [T.boom + 650, { transform: "translate(-50%, -50%) scale(7)", opacity: 0 }],
    ]);
    q(".tx-smoke").forEach((el, i) => {
      const a = (i / SMOKE) * Math.PI * 2 + rand() * 0.5;
      const d = rect.width * (0.35 + rand() * 0.5);
      const start = T.boom + 120 + rand() * 200;
      fx.animate(el, [
        [0, { transform: "translate(-50%, -50%) scale(.2)", opacity: 0 }],
        [start, { transform: "translate(-50%, -50%) scale(.3)", opacity: 0, easing: "ease-out" }],
        [start + 300, { transform: `translate(-50%, -50%) translate(${Math.cos(a) * d * 0.5}px, ${Math.sin(a) * d * 0.5 - 20}px) scale(1.4)`, opacity: 0.85, easing: "ease-out" }],
        [start + 1900, { transform: `translate(-50%, -50%) translate(${Math.cos(a) * d}px, ${Math.sin(a) * d - 90}px) scale(2.6)`, opacity: 0 }],
      ]);
    });
    q(".tx-ember").forEach((el) => {
      const a = rand() * Math.PI * 2;
      const d = Math.max(vw, vh) * (0.25 + rand() * 0.45);
      fx.animate(el, [
        [0, { transform: "translate(-50%, -50%)", opacity: 0 }],
        [T.boom, { transform: "translate(-50%, -50%)", opacity: 1, easing: "cubic-bezier(.1,.7,.3,1)" }],
        [T.boom + 500 + rand() * 500, { transform: `translate(-50%, -50%) translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + 60}px) scale(.3)`, opacity: 0 }],
      ]);
    });

    // Pieces are blasted outwards from the centre of the board
    q(".tx-piece").forEach((el, i) => {
      const p = pieces[i];
      const px = rect.left + (p.dc + 0.5) * sq, py = rect.top + (p.dr + 0.5) * sq;
      let dx = px - cx + (rand() - 0.5) * 30, dy = py - cy + (rand() - 0.5) * 30;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const dist = Math.max(vw, vh) * (0.7 + rand() * 0.5);
      const spin = (rand() - 0.5) * 1440;
      const start = T.boom + len * 0.15;
      fx.animate(el, [
        [0, { transform: "none", opacity: 1 }],
        [T.count[2], { transform: "none", opacity: 1 }],
        [T.count[2] + 120, { transform: `translateY(${-sq * 0.08}px)`, opacity: 1 }], // jittery nerves
        [T.count[2] + 240, { transform: "none", opacity: 1 }],
        [start, { transform: "none", opacity: 1, easing: "cubic-bezier(.12,.75,.3,1)" }],
        [start + 900 + rand() * 500, { transform: `translate(${dx * dist}px, ${dy * dist - 80}px) rotate(${spin}deg) scale(1.5)`, opacity: 0 }],
      ]);
    });

    // Board gets scorched and shaken; the whole screen shakes
    fx.animate(root.querySelector(".tx-scorch"), [[0, { opacity: 0 }], [T.boom, { opacity: 0 }], [T.boom + 250, { opacity: 0.92 }]]);
    const shake = (el: Element | null, power: number) => fx.animate(el, [
      [0, { transform: "none" }], [T.boom, { transform: "none" }],
      ...Array.from({ length: 9 }, (_, i): [number, Keyframe] => {
        const a = power * (1 - i / 9);
        return [T.boom + 50 + i * 55, { transform: `translate(${i % 2 ? a : -a}px, ${i % 3 ? -a * 0.7 : a * 0.6}px)` }];
      }),
      [T.boom + 600, { transform: "none" }],
    ], { composite: "add" });
    shake(root.querySelector(".tx-shake"), 22);

    // 4. YOU ARE COOKED!
    fx.animate(root.querySelector(".tx-cooked"), [
      [0, { transform: "translate(-50%, -50%) scale(3) rotate(8deg)", opacity: 0 }],
      [T.cooked, { transform: "translate(-50%, -50%) scale(3) rotate(8deg)", opacity: 0, easing: "cubic-bezier(.2,1.4,.4,1)" }],
      [T.cooked + 380, { transform: "translate(-50%, -50%) scale(1) rotate(-5deg)", opacity: 1 }],
      [T.end, { transform: "translate(-50%, -50%) scale(1.06) rotate(-5deg)", opacity: 1 }],
    ]);
    fx.at(T.cooked + 120, () => sfx("slam"));
    fx.animate(root.querySelector(".tx-vignette"), [[0, { opacity: 0 }], [T.boom, { opacity: 0 }], [T.boom + 200, { opacity: 1 }], [T.end, { opacity: 0.8 }]]);
    fx.animate(root.querySelector(".fx-skip"), [[0, { opacity: 0 }], [600, { opacity: 0 }], [900, { opacity: 0.8 }]]);
    fx.at(T.end, finish);
    return () => fx.cancel();
  }, []); // runs once per cut-scene; its inputs are fixed when it starts

  useLayoutEffect(() => listenForSkip(finish));

  const name = loser === "w" ? "White" : "Black";
  return (
    <div className="tx-root" ref={rootRef} onPointerDown={finish} role="presentation" aria-hidden="true">
      <div className="tx-shake">
        <div className="tx-board" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
          <div className="tx-squares" />
          <div className="tx-scorch" />
          {pieces.map((p, i) => (
            <img key={i} className="tx-piece" src={pieceImage[p.type]} alt="" draggable={false}
              style={{ left: `${p.dc * 12.5}%`, top: `${p.dr * 12.5}%` }} />
          ))}
        </div>

        <svg className="tx-dynamite" viewBox="0 0 220 200" style={{ left: cx, top: cy, width: dynaW, height: dynaW * (200 / 220) }}>
          <defs>
            <linearGradient id="tx-stick" x1="0" x2="1">
              <stop offset="0" stopColor="#8f0d08" />
              <stop offset=".35" stopColor="#e3281d" />
              <stop offset=".7" stopColor="#c11a12" />
              <stop offset="1" stopColor="#7a0905" />
            </linearGradient>
            <radialGradient id="tx-spark">
              <stop offset="0" stopColor="#fff" />
              <stop offset=".35" stopColor="#ffe066" />
              <stop offset="1" stopColor="#ff7a00" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path d="M110 64 C108 40 126 36 140 16" className="tx-fuse" />
          <g className="tx-spark" style={{ transformOrigin: "140px 16px" }}>
            <circle cx="140" cy="16" r="16" fill="url(#tx-spark)" />
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <line key={a} x1="140" y1="16" x2={140 + Math.cos((a * Math.PI) / 180) * 20} y2={16 + Math.sin((a * Math.PI) / 180) * 20} />
            ))}
          </g>
          {[28, 70, 112, 154].map((x) => (
            <g key={x}>
              <rect x={x} y={60} width={38} height={132} rx={10} fill="url(#tx-stick)" />
              <rect x={x + 7} y={66} width={6} height={120} rx={3} fill="#fff" opacity={0.22} />
              <ellipse cx={x + 19} cy={63} rx={16} ry={4} fill="#5a0603" opacity={0.6} />
            </g>
          ))}
          <rect x={22} y={82} width={176} height={12} rx={3} fill="#2a2a2a" />
          <rect x={22} y={168} width={176} height={12} rx={3} fill="#2a2a2a" />
          <path d="M50 124 C26 124 26 100 44 96" className="tx-wire blue" />
          <path d="M170 124 C194 124 194 100 176 96" className="tx-wire yellow" />
          <rect x={48} y={102} width={124} height={52} rx={7} fill="#0d0d0d" stroke="#4a4a4a" strokeWidth={3} />
          <rect x={56} y={110} width={108} height={36} rx={3} fill="#200303" />
          <text ref={ledRef} x={110} y={138} textAnchor="middle" className="tx-led">0:03</text>
          <circle cx={160} cy={108} r={3} className="tx-blink" />
        </svg>

        <div className="tx-shock" style={{ left: cx, top: cy, width: rect.width * 0.4, height: rect.width * 0.4 }} />
        {[0, 1, 2].map((i) => (
          <div key={i} className={`tx-fireball f${i}`} style={{ left: cx, top: cy, width: rect.width * 0.4, height: rect.width * 0.4 }} />
        ))}
        {Array.from({ length: SMOKE }, (_, i) => (
          <div key={i} className="tx-smoke" style={{ left: cx, top: cy, width: rect.width * 0.28, height: rect.width * 0.28 }} />
        ))}
        {Array.from({ length: EMBERS }, (_, i) => (
          <div key={i} className="tx-ember" style={{ left: cx, top: cy }} />
        ))}
      </div>

      <div className="tx-vignette" />
      <div className="tx-flash" />
      <div className="tx-cooked">
        <div className="tx-cooked-who">{name}</div>
        <div className="tx-cooked-text">YOU ARE COOKED!</div>
      </div>
      <div className="fx-skip">Click or press any key to skip</div>
    </div>
  );
}
