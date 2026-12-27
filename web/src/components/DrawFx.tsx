/*
 * Agreed-draw cut-scene (~3 s): two hands come in from either side, meet in a handshake,
 * shake on it, and a big "DRAW" stamp lands over them. Click or press any key to skip.
 */
import { useLayoutEffect, useRef } from "react";
import { createFxRunner, listenForSkip, mulberry32 } from "../lib/fx";
import { playSound } from "../lib/sound";

interface Props {
  soundOn: boolean;
  onDone: () => void;
}

const T = { in: 150, meet: 650, shake: 700, shakeEnd: 1500, stamp: 1300, score: 1700, end: 3000 };
const SPARKS = 14;

export function DrawFx({ soundOn, onDone }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const doneRef = useRef(false);
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDoneRef.current();
  };

  const size = Math.min(window.innerWidth * 0.55, window.innerHeight * 0.42, 340);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    doneRef.current = false;
    const fx = createFxRunner();
    const rand = mulberry32(5);
    const vw = window.innerWidth;
    const sfx = (n: Parameters<typeof playSound>[0]) => playSound(n, soundOn);

    fx.animate(root.querySelector(".dx-backdrop"), [[0, { opacity: 0 }], [300, { opacity: 1 }], [T.end - 250, { opacity: 1 }], [T.end, { opacity: 0.6 }]]);

    // Hands slide in from each side and meet
    const slide = (sel: string, from: number) => fx.animate(root.querySelector(sel), [
      [0, { transform: `translateX(${from}px) rotate(${from < 0 ? -25 : 25}deg)`, opacity: 0 }],
      [T.in, { transform: `translateX(${from}px) rotate(${from < 0 ? -25 : 25}deg)`, opacity: 1, easing: "cubic-bezier(.2,.9,.3,1.15)" }],
      [T.meet, { transform: "translateX(0) rotate(0deg)", opacity: 1 }],
    ]);
    slide(".dx-half.left", -vw * 0.6);
    slide(".dx-half.right", vw * 0.6);
    fx.at(T.meet - 40, () => sfx("clap"));

    // Shake on it
    const amp = size * 0.09;
    fx.animate(root.querySelector(".dx-hands"), [
      [0, { transform: "none" }],
      [T.shake, { transform: "none" }],
      ...Array.from({ length: 6 }, (_, i): [number, Keyframe] => [
        T.shake + ((T.shakeEnd - T.shake) * (i + 1)) / 7,
        { transform: `translateY(${i % 2 ? amp : -amp}px) rotate(${i % 2 ? 3 : -3}deg)`, easing: "ease-in-out" },
      ]),
      [T.shakeEnd, { transform: "none" }],
    ]);
    fx.animate(root.querySelector(".dx-burst"), [
      [0, { transform: "translate(-50%, -50%) scale(0)", opacity: 0 }],
      [T.meet, { transform: "translate(-50%, -50%) scale(.3)", opacity: 0.9, easing: "ease-out" }],
      [T.meet + 600, { transform: "translate(-50%, -50%) scale(2.4)", opacity: 0 }],
    ]);
    root.querySelectorAll(".dx-spark").forEach((el, i) => {
      const a = (i / SPARKS) * Math.PI * 2 + rand() * 0.3;
      const d = size * (0.55 + rand() * 0.4);
      fx.animate(el, [
        [0, { transform: "translate(-50%, -50%) scale(0)", opacity: 0 }],
        [T.meet, { transform: "translate(-50%, -50%) scale(1)", opacity: 1, easing: "cubic-bezier(.1,.7,.3,1)" }],
        [T.meet + 700, { transform: `translate(-50%, -50%) translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(.2) rotate(180deg)`, opacity: 0 }],
      ]);
    });

    // DRAW stamp
    fx.animate(root.querySelector(".dx-stamp"), [
      [0, { transform: "translate(-50%, -50%) scale(2.8) rotate(4deg)", opacity: 0 }],
      [T.stamp, { transform: "translate(-50%, -50%) scale(2.8) rotate(4deg)", opacity: 0, easing: "cubic-bezier(.5,0,.9,.5)" }],
      [T.stamp + 180, { transform: "translate(-50%, -50%) scale(.94) rotate(-10deg)", opacity: 1, easing: "ease-out" }],
      [T.stamp + 320, { transform: "translate(-50%, -50%) scale(1) rotate(-10deg)", opacity: 1 }],
    ]);
    fx.at(T.stamp + 170, () => sfx("draw"));
    fx.animate(root.querySelector(".dx-score"), [[0, { opacity: 0, transform: "translate(-50%, 10px)" }], [T.score, { opacity: 0, transform: "translate(-50%, 10px)", easing: "ease-out" }], [T.score + 350, { opacity: 1, transform: "translate(-50%, 0)" }]]);
    fx.animate(root.querySelector(".fx-skip"), [[0, { opacity: 0 }], [600, { opacity: 0 }], [900, { opacity: 0.8 }]]);
    fx.at(T.end, finish);
    return () => fx.cancel();
  }, []); // runs once per cut-scene

  useLayoutEffect(() => listenForSkip(finish));

  return (
    <div className="dx-root" ref={rootRef} onPointerDown={finish} role="presentation" aria-hidden="true">
      <div className="dx-backdrop" />
      <div className="dx-stage" style={{ width: size * 1.25, height: size * 1.25 }}>
        <div className="dx-burst" style={{ width: size, height: size }} />
        {Array.from({ length: SPARKS }, (_, i) => <span key={i} className="dx-spark">{i % 2 ? "✦" : "★"}</span>)}
        <div className="dx-hands" style={{ fontSize: size }}>
          <span className="dx-half left">🤝</span>
          <span className="dx-half right">🤝</span>
        </div>
        <div className="dx-stamp" style={{ fontSize: size * 0.36 }}>DRAW</div>
        <div className="dx-score" style={{ fontSize: size * 0.13 }}>½ – ½</div>
      </div>
      <div className="fx-skip">Click or press any key to skip</div>
    </div>
  );
}
