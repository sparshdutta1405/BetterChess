// Tiny Web Audio synth - no sound files needed.
let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.18, delay = 0): void {
  try {
    const ac = audio();
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch {
    /* audio unavailable - ignore */
  }
}

/** Filtered white noise - used for smashes, shattering glass and swooshes. */
function noise(dur: number, gain: number, filter: BiquadFilterType, freq: number, delay = 0, freqEnd = freq): void {
  try {
    const ac = audio();
    if (!noiseBuffer) {
      noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(ac.destination);
    src.start(t);
    src.stop(t + dur + 0.05);
  } catch {
    /* audio unavailable - ignore */
  }
}

export type SoundName =
  | "move" | "capture" | "castle" | "promote" | "check" | "illegal" | "undo" | "win" | "draw" | "ragequit"
  | "slam" | "shatter" | "splat" | "swoosh"
  | "beep" | "fuse" | "boom" | "clap" | "offer";

const SOUNDS: Record<SoundName, () => void> = {
  move: () => tone(420, 0.09, "triangle", 0.2),
  capture: () => { tone(220, 0.14, "square", 0.08); tone(520, 0.08, "triangle", 0.15, 0.02); },
  castle: () => { tone(420, 0.08, "triangle", 0.18); tone(470, 0.08, "triangle", 0.18, 0.09); },
  promote: () => [523, 784, 1047].forEach((f, i) => tone(f, 0.16, "triangle", 0.14, i * 0.06)),
  check: () => { tone(660, 0.12, "triangle", 0.15); tone(880, 0.16, "triangle", 0.13, 0.11); },
  illegal: () => tone(140, 0.12, "sawtooth", 0.05),
  undo: () => tone(330, 0.08, "triangle", 0.14),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, "triangle", 0.14, i * 0.11)),
  draw: () => [523, 494, 523].forEach((f, i) => tone(f, 0.25, "triangle", 0.12, i * 0.12)),
  // "sad trombone": three falling notes and a long wobbly one
  ragequit: () => [392, 370, 349, 330].forEach((f, i) => tone(f, i === 3 ? 0.7 : 0.28, "sawtooth", 0.07, i * 0.3)),
  // ragequit cut-scene effects
  slam: () => { tone(75, 0.4, "sine", 0.6); noise(0.3, 0.35, "lowpass", 900, 0, 200); },
  shatter: () => {
    noise(0.7, 0.28, "highpass", 2200, 0, 5000);
    [3100, 4200, 2600, 3700, 4800].forEach((f, i) => tone(f, 0.12, "triangle", 0.05, 0.03 + i * 0.07));
  },
  splat: () => { tone(160, 0.14, "square", 0.09); noise(0.16, 0.25, "bandpass", 1400, 0, 500); },
  swoosh: () => noise(0.55, 0.18, "bandpass", 350, 0, 2600),
  // timeout cut-scene
  beep: () => tone(1250, 0.12, "square", 0.07),
  fuse: () => noise(1.8, 0.06, "highpass", 4000, 0, 6000),
  boom: () => {
    tone(55, 1.2, "sine", 0.8);
    noise(1.4, 0.5, "lowpass", 1800, 0, 120);
    noise(0.25, 0.35, "highpass", 1500, 0, 3000);
  },
  // draw offer / handshake
  clap: () => { noise(0.09, 0.3, "bandpass", 1600); noise(0.09, 0.25, "bandpass", 1300, 0.11); },
  offer: () => { tone(587, 0.14, "triangle", 0.13); tone(784, 0.2, "triangle", 0.13, 0.12); },
};

export function playSound(name: SoundName, enabled: boolean): void {
  if (enabled) SOUNDS[name]();
}
