// sfx.ts — procedural WebAudio sound effects and room tone. No asset files.
// App-side only. Every call is a safe no-op until the browser allows audio
// (first key press) and when muted. Mute is shared with the music in audio.ts.

import { stingFor } from "./moments.js";
export type FloorKind = "stone" | "wood";

/** Checker pattern of floor tiles: the footstep timbre depends on the tile under the player. */
export function footstepKind(col: number, row: number): FloorKind {
  return (col + row) % 2 === 0 ? "stone" : "wood";
}

/** Stable hum frequency (48..72 Hz) for a room's ambient tone. */
export function roomToneFreq(roomId: string): number {
  let h = 0;
  for (let i = 0; i < roomId.length; i++) h = (h * 31 + roomId.charCodeAt(i)) >>> 0;
  return 48 + (h % 25);
}

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;
let tone: { hum: OscillatorNode; lp: BiquadFilterNode } | null = null;
let pendingRoom: string | null = null;

/** Create/resume the audio context. Must run from a user gesture. */
export function unlockSfx(): void {
  try {
    if (!ac) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ac = new Ctor();
      master = ac.createGain();
      master.gain.value = masterLevel();
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      startTone();
    }
    if (ac.state === "suspended") void ac.resume();
  } catch {
    ac = null;
  }
}

let volume = 1;
const masterLevel = (): number => (muted ? 0 : 0.8 * volume);
/** Sound-effects volume, 0..1 (the settings slider). */
export function setSfxVolume(v: number): void {
  volume = Math.min(1, Math.max(0, v));
  if (master && ac) master.gain.setTargetAtTime(masterLevel(), ac.currentTime, 0.02);
}

export function setSfxMuted(m: boolean): void {
  muted = m;
  if (master && ac) master.gain.setTargetAtTime(masterLevel(), ac.currentTime, 0.02);
}

function ready(): AudioContext | null {
  return ac && master && ac.state === "running" && !muted ? ac : null;
}

function noiseSource(c: AudioContext, loop = false): AudioBufferSourceNode {
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = loop;
  return s;
}

/** Attack/decay gain envelope into the master bus. */
function envGain(c: AudioContext, t: number, peak: number, attack: number, dur: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(master!);
  return g;
}

function safe(fn: (c: AudioContext) => void): void {
  const c = ready();
  if (!c) return;
  try {
    fn(c);
  } catch {
    // Audio is optional.
  }
}

export function footstep(kind: FloorKind): void {
  safe((c) => {
    const t = c.currentTime;
    const stone = kind === "stone";
    const n = noiseSource(c);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = (stone ? 1800 : 650) * (0.9 + Math.random() * 0.2);
    bp.Q.value = 1.2;
    n.connect(bp).connect(envGain(c, t, stone ? 0.22 : 0.16, 0.004, 0.09));
    n.start(t, Math.random(), 0.12);
    const o = c.createOscillator();
    o.frequency.setValueAtTime(stone ? 120 : 160, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.08);
    o.connect(envGain(c, t, 0.12, 0.003, 0.09));
    o.start(t);
    o.stop(t + 0.1);
  });
}

export function doorCreak(): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(90, t);
    o.frequency.linearRampToValueAtTime(150, t + 0.35);
    o.frequency.linearRampToValueAtTime(105, t + 0.8);
    const lfo = c.createOscillator();
    lfo.frequency.value = 9;
    const lfoGain = c.createGain();
    lfoGain.gain.value = 10;
    lfo.connect(lfoGain).connect(o.frequency);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.linearRampToValueAtTime(900, t + 0.4);
    bp.Q.value = 6;
    o.connect(bp).connect(envGain(c, t, 0.09, 0.08, 0.85));
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.9);
    lfo.stop(t + 0.9);
  });
}

export function paperRustle(): void {
  safe((c) => {
    const t = c.currentTime;
    for (let i = 0; i < 4; i++) {
      const at = t + i * 0.07 + Math.random() * 0.03;
      const n = noiseSource(c);
      const hp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 2800 + Math.random() * 1500;
      n.connect(hp).connect(envGain(c, at, 0.1, 0.005, 0.07));
      n.start(at, Math.random(), 0.1);
    }
  });
}

export function ghostWhisper(): void {
  safe((c) => {
    const t = c.currentTime;
    const n = noiseSource(c, true);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 5;
    bp.frequency.setValueAtTime(1200, t);
    bp.frequency.linearRampToValueAtTime(2600, t + 0.5);
    bp.frequency.linearRampToValueAtTime(1500, t + 1.0);
    const trem = c.createGain();
    trem.gain.value = 0.6;
    const lfo = c.createOscillator();
    lfo.frequency.value = 7;
    const lfoGain = c.createGain();
    lfoGain.gain.value = 0.4;
    lfo.connect(lfoGain).connect(trem.gain);
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(master!);
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.16, t + 0.25);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    n.connect(bp).connect(trem).connect(out).connect(pan);
    n.start(t);
    lfo.start(t);
    n.stop(t + 1.15);
    lfo.stop(t + 1.15);
  });
}

function note(c: AudioContext, t: number, freq: number, dur: number, type: OscillatorType, peak: number): void {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.connect(envGain(c, t, peak, 0.01, dur));
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function correctSting(): void {
  safe((c) => {
    const t = c.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => note(c, t + i * 0.09, f, 0.35, "triangle", 0.12));
  });
}

export function wrongSting(): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(95, t + 0.35);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    o.connect(lp).connect(envGain(c, t, 0.12, 0.01, 0.4));
    o.start(t);
    o.stop(t + 0.42);
  });
}

/** Short rising two-note ping when the Hall Monitor spots you. */
export function alertPing(): void {
  safe((c) => {
    const t = c.currentTime;
    note(c, t, 740, 0.12, "square", 0.07);
    note(c, t + 0.1, 1100, 0.2, "square", 0.07);
  });
}

/** Tiny typewriter blip; `pitch` shifts it so ghosts and notes can sound different. */
export function blip(pitch = 1): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "square";
    o.frequency.value = 480 * pitch * (0.95 + Math.random() * 0.1);
    o.connect(envGain(c, t, 0.025, 0.002, 0.03));
    o.start(t);
    o.stop(t + 0.04);
  });
}

function startTone(): void {
  if (!ac || !master || !noiseBuf || tone) return;
  const n = noiseSource(ac, true);
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 220;
  const nGain = ac.createGain();
  nGain.gain.value = 0.05;
  n.connect(lp).connect(nGain).connect(master);
  n.start();
  const hum = ac.createOscillator();
  hum.type = "sine";
  hum.frequency.value = 60;
  const hGain = ac.createGain();
  hGain.gain.value = 0.018;
  hum.connect(hGain).connect(master);
  hum.start();
  // Slow swell on the noise bed.
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ac.createGain();
  lfoGain.gain.value = 0.02;
  lfo.connect(lfoGain).connect(nGain.gain);
  lfo.start();
  tone = { hum, lp };
  if (pendingRoom) setRoomTone(pendingRoom);
}

/** Retune the ambient room tone (hum pitch and noise colour) for a room. */
export function setRoomTone(roomId: string): void {
  pendingRoom = roomId;
  if (!ac || !tone) return;
  const f = roomToneFreq(roomId);
  tone.hum.frequency.setTargetAtTime(f, ac.currentTime, 0.4);
  tone.lp.frequency.setTargetAtTime(160 + (f - 48) * 6, ac.currentTime, 0.4);
}

/** Quiet room-specific sting played when you walk into a room. */
export function roomSting(roomId: string): void {
  safe((c) => {
    const t = c.currentTime;
    for (const n of stingFor(roomId)) note(c, t + n.at, n.freq, n.dur, n.type, n.gain);
  });
}

/** Lock mechanism click: two short ticks. */
export function lockClick(): void {
  safe((c) => {
    const t = c.currentTime;
    const n = noiseSource(c);
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2200;
    n.connect(hp).connect(envGain(c, t, 0.25, 0.002, 0.04));
    n.start(t, Math.random(), 0.05);
    note(c, t + 0.07, 900, 0.05, "square", 0.08);
  });
}
// --- Intro cutscene sounds (soft, short) ---
/** Wall-clock tick; `tock` alternates the pitch. */
export function clockTick(tock = false): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "square";
    o.frequency.value = tock ? 1500 : 1900;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1700;
    o.connect(bp).connect(envGain(c, t, 0.05, 0.001, 0.05));
    o.start(t);
    o.stop(t + 0.06);
  });
}
/** Fluorescent tube stutter. */
export function lightsBuzz(): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = 100;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 600;
    const g = envGain(c, t, 0.07, 0.01, 0.5);
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 6; i++) g.gain.setValueAtTime(i % 2 ? 0.0001 : 0.06, t + i * 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(lp).connect(g);
    o.start(t);
    o.stop(t + 0.6);
  });
}
/** Heavy double door slam. */
export function doorSlam(): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    o.connect(envGain(c, t, 0.4, 0.005, 0.5));
    o.start(t);
    o.stop(t + 0.55);
    const n = noiseSource(c);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    n.connect(lp).connect(envGain(c, t, 0.2, 0.002, 0.25));
    n.start(t, 0, 0.3);
  });
}
/** Title-card impact. */
export function titleBoom(): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.8);
    o.connect(envGain(c, t, 0.45, 0.005, 1.1));
    o.start(t);
    o.stop(t + 1.2);
    const n = noiseSource(c);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 500;
    n.connect(lp).connect(envGain(c, t, 0.18, 0.002, 0.5));
    n.start(t, 0, 0.5);
  });
}

/** Heavy ink-stamp thump with a paper slap. */
export function stampThud(): void {
  safe((c) => {
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
    o.connect(envGain(c, t, 0.5, 0.003, 0.35));
    o.start(t);
    o.stop(t + 0.4);
    const n = noiseSource(c);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1800;
    n.connect(bp).connect(envGain(c, t, 0.25, 0.001, 0.12));
    n.start(t, 0, 0.15);
  });
}
