// Original themes in D major and minor. One chord per bar, melody on an eighth-note grid.
// Upper voices move independently of the bass, including the A pedal at cadences.
const chords = {
  Dmaj: [38, 50, 57, 66],
  DoverF: [42, 50, 57, 62],
  G: [31, 50, 59, 67],
  Em: [40, 52, 59, 67],
  Bm: [35, 50, 59, 66],
  A: [33, 52, 61, 69],
  d: [38, 50, 57, 65],
  b: [34, 50, 57, 65],
  f: [33, 48, 57, 65],
  c: [36, 48, 55, 64],
  g: [31, 50, 58, 65],
  a: [33, 52, 57, 61],
  s: [33, 52, 57, 62],
  e: [40, 48, 55, 62],
  F: [41, 48, 57, 64],
  B: [34, 53, 58, 62],
  D: [38, 53, 57, 64],
};
type Bar = [keyof typeof chords, ...[number, number][]];
const minor: Bar[] = [
  ["d", [0, 69], [3, 74], [6, 76]],
  ["b", [0, 77], [5, 72]],
  ["f", [1, 69], [4, 67], [6, 65]],
  ["c", [2, 64], [5, 67]],
  ["g", [0, 70], [3, 74], [6, 72]],
  ["b", [0, 69], [4, 65]],
  ["s", [0, 64], [3, 62]],
  ["a", [4, 61], [7, 64]],

  ["d", [0, 65], [3, 69], [5, 72], [7, 74]],
  ["e", [0, 76], [4, 72]],
  ["F", [0, 69], [4, 67], [7, 69]],
  ["B", [0, 70], [5, 65]],
  ["g", [2, 62], [5, 65]],
  ["d", [0, 69], [4, 64], [6, 65]],
  ["c", [0, 67], [3, 72], [6, 71]],
  ["s", [0, 69]],

  ["B", [0, 74], [6, 77]],
  ["c", [0, 76], [3, 72], [6, 67]],
  ["D", [0, 69], [5, 65]],
  ["d", [4, 62], [7, 64]],
  ["B", [0, 65], [4, 69], [7, 70]],
  ["F", [0, 72], [5, 69]],
  ["g", [0, 67], [3, 65], [6, 62]],
  ["a", [2, 64], [6, 61]],

  ["d", [0, 62], [3, 69], [6, 74]],
  ["b", [0, 77], [4, 76], [6, 74]],
  ["f", [0, 72], [3, 69]],
  ["c", [0, 67], [5, 64]],
  ["g", [0, 62], [4, 65], [6, 69]],
  ["B", [0, 70], [5, 65]],
  ["s", [0, 64], [3, 62]],
  ["a", [0, 61], [6, 64]],
];

// The rising fifth returns on the map, during the advance and at the verdict.
// A phrase carries its own articulation, so a quiet bridge can interrupt a march.
type Style = "reflective" | "open" | "march" | "drive" | "fanfare";
type Phrase = { style: Style; bars: Bar[] };
const horizon: Phrase = {
  style: "open",
  bars: [
    ["Dmaj", [0, 62], [3, 69], [6, 73]],
    ["G", [0, 74], [5, 71]],
    ["DoverF", [0, 69], [4, 66], [7, 69]],
    ["A", [0, 76], [4, 73]],
    ["Bm", [1, 74], [3, 69], [6, 66]],
    ["G", [0, 67], [4, 71], [6, 74]],
    ["s", [0, 69], [5, 64]],
    ["A", [2, 61], [4, 64], [7, 69]],
  ],
};
const advance: Phrase = {
  style: "march",
  bars: [
    ["Dmaj", [0, 62], [2, 69], [3, 69], [4, 74], [7, 73]],
    ["G", [0, 71], [3, 67], [6, 71]],
    ["DoverF", [0, 69], [3, 66], [4, 62], [6, 66]],
    ["A", [0, 64], [4, 69], [6, 73]],
    ["Bm", [0, 74], [3, 73], [4, 71], [6, 69]],
    ["G", [0, 67], [2, 69], [3, 71], [6, 74]],
    ["Em", [0, 76], [4, 71], [6, 67]],
    ["A", [0, 69], [6, 64], [7, 61]],
  ],
};
const drive: Phrase = {
  style: "drive",
  bars: [
    ["d", [0, 62], [3, 69], [4, 74], [6, 69]],
    ["c", [0, 72], [3, 67], [6, 64]],
    ["G", [0, 67], [2, 71], [3, 74], [6, 79]],
    ["d", [0, 77], [3, 76], [4, 74]],
    ["B", [0, 70], [3, 74], [6, 77]],
    ["c", [0, 76], [3, 72], [4, 67], [7, 72]],
    ["s", [0, 74], [2, 69], [3, 74], [6, 76]],
    ["A", [0, 73], [4, 69], [6, 64], [7, 69]],
  ],
};
const rally: Phrase = {
  style: "fanfare",
  bars: [
    ["Dmaj", [0, 74], [3, 69], [4, 74], [6, 78]],
    ["c", [0, 79], [3, 76], [6, 72]],
    ["G", [0, 71], [3, 74], [4, 79], [7, 78]],
    ["Dmaj", [0, 78], [4, 74], [7, 69]],
    ["Bm", [0, 71], [2, 74], [3, 78], [6, 81]],
    ["G", [0, 79], [3, 78], [4, 76], [6, 74]],
    ["s", [0, 76], [3, 74], [6, 69]],
    ["A", [0, 73], [4, 69]],
  ],
};
const relief: Phrase = {
  style: "open",
  bars: [
    ["F", [0, 65], [3, 72], [6, 76]],
    ["B", [0, 77], [4, 74]],
    ["c", [0, 76], [2, 72], [6, 67]],
    ["f", [0, 69], [5, 72]],
    ["B", [0, 74], [5, 70]],
    ["c", [0, 72], [4, 76], [7, 72]],
    ["s", [0, 69], [4, 62]],
    ["a", [0, 64]],
  ],
};
const victory: Phrase = {
  style: "open",
  bars: [
    ["Dmaj", [0, 62], [2, 69], [4, 74], [6, 78]],
    ["G", [0, 79], [4, 74], [6, 71]],
    ["A", [0, 73], [3, 76], [6, 69]],
    ["Dmaj", [0, 74]],
  ],
};
const salute: Phrase = {
  style: "fanfare",
  bars: [
    ["Dmaj", [0, 69], [1, 69], [2, 74], [5, 78], [6, 81]],
    ["G", [0, 79], [3, 74], [4, 71], [6, 74]],
    ["c", [0, 76], [2, 76], [3, 79], [6, 84]],
    ["A", [0, 81], [4, 76], [6, 73]],
    ["DoverF", [0, 74], [3, 69], [4, 74], [6, 78]],
    ["G", [0, 79], [3, 78], [4, 76], [6, 74]],
    ["A", [0, 76], [3, 73], [4, 69], [7, 73]],
    ["Dmaj", [0, 74]],
  ],
};
const loss: Phrase = {
  style: "reflective",
  bars: [
    ["g", [0, 70], [5, 69]],
    ["s", [0, 64], [4, 62]],
    ["d", [0, 57]],
  ],
};

export type MusicCue =
  number | "menu" | "ending" | "victory" | "triumph" | "defeat";
function arrangement(cue: MusicCue) {
  const piece = (bpm: number, transpose: number, ...phrases: Phrase[]) => ({
    bpm,
    transpose,
    loop: typeof cue === "number" || cue === "menu" || cue === "ending",
    score: phrases.flatMap(({ style, bars }) =>
      bars.map((bar) => ({ style, bar })),
    ),
  });
  if (cue === "ending")
    return piece(
      76,
      0,
      relief,
      horizon,
      { ...advance, style: "open" },
      victory,
    );
  if (cue === "menu") return piece(88, 0, horizon, relief, horizon, victory);
  if (cue === "triumph") return piece(116, 0, salute);
  if (cue === "victory") return piece(96, 0, victory);
  if (cue === "defeat") return piece(76, -2, loss);
  const quiet = (start: number): Phrase => ({
    style: "reflective",
    bars: minor.slice(start, start + 8),
  });
  // Let the train mission open quietly, and the two bridge assault open in full.
  if (cue === 1) return piece(94, 0, horizon, drive, relief, advance);
  if (cue < 3) return piece(104, 0, advance, horizon, drive, rally);
  if (cue === 4) return piece(86, -2, quiet(8), drive, quiet(0), relief);
  if (cue < 6) return piece(80, -2, quiet(0), quiet(8), relief, quiet(24));
  if (cue === 7) return piece(110, 2, advance, drive, quiet(16), rally);
  if (cue === 9) return piece(120, 2, rally, drive, advance, horizon);
  if (cue < 10) return piece(116, 2, drive, rally, quiet(16), advance);
  if (cue === 11 || cue === 13)
    return piece(106, -1, drive, advance, quiet(24), rally);
  if (cue < 15) return piece(98, -1, quiet(24), drive, relief, rally);
  if (cue === 16 || cue === 18)
    return piece(114, 0, advance, drive, rally, horizon);
  return piece(120, 0, rally, drive, horizon, advance);
}

function drum(ctx: BaseAudioContext, kind: "deep" | "rim" | "snare") {
  const buffer = ctx.createBuffer(1, kind === "deep" ? 20400 : 9600, 24000);
  const data = buffer.getChannelData(0);
  let phase = 0,
    low = 0,
    seed = 427;
  const hz = kind === "deep" ? 57 : kind === "rim" ? 107 : 181;
  for (let i = 0; i < data.length; i++) {
    const t = i / 24000;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += 0.19 * (noise - low);
    phase += (2 * Math.PI * hz * (1 + 1.4 * Math.exp(-56 * t))) / 24000;
    const skin =
      Math.sin(phase) +
      0.4 * Math.sin(phase * 1.59) +
      0.19 * Math.sin(phase * 2.27);
    const decay = Math.exp((-7 * i) / data.length);
    data[i] =
      Math.min(1, i / 32) *
      decay *
      (kind === "snare"
        ? 0.45 * (low + noise) + 0.2 * skin * Math.exp(-32 * t)
        : 0.57 * skin + low * 1.4 * Math.exp(-34 * t));
  }
  return buffer;
}

function room(ctx: BaseAudioContext) {
  // Short stereo reflections. Dampen the high end as the room decays.
  const ir = ctx.createBuffer(
    2,
    Math.floor(ctx.sampleRate * 1.15),
    ctx.sampleRate,
  );
  let seed = 19;
  for (let side = 0; side < 2; side++) {
    const samples = ir.getChannelData(side);
    let low = 0;
    for (let i = Math.floor(ctx.sampleRate * 0.023); i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const t = i / samples.length;
      low += (0.42 - 0.32 * t) * (seed / 2147483648 - 1 - low);
      samples[i] = low * (1 - t) ** 4;
    }
  }
  const space = ctx.createConvolver();
  space.buffer = ir;
  return space;
}

export class BattleMusic {
  private ctx: BaseAudioContext;
  private piece: ReturnType<typeof arrangement>;
  private step: number;
  private transpose: number;
  private next: number;
  private count = 0;
  private lastShot = -Infinity;
  private paused = false;
  private pressure = 0;
  private output: GainNode;
  private bed: GainNode;
  private pulse: GainNode;
  private percussion: GainNode;
  private drums: Partial<Record<"deep" | "rim" | "snare", AudioBuffer>> = {};
  private waves: Record<
    "strings" | "piano" | "bass" | "bow" | "horn" | "pluck",
    PeriodicWave
  >;

  constructor(ctx: BaseAudioContext, cue: MusicCue) {
    this.ctx = ctx;
    this.piece = arrangement(cue);
    const { bpm, transpose } = this.piece;
    this.step = 30 / bpm;
    this.transpose = transpose;
    this.output = ctx.createGain();
    this.output.gain.value = 0;
    this.output.connect(ctx.destination);
    this.bed = ctx.createGain();
    this.pulse = ctx.createGain();
    this.percussion = ctx.createGain();
    this.pulse.gain.value = this.percussion.gain.value = 0;
    const space = room(ctx),
      wet = ctx.createGain();
    wet.gain.value = 0.37;
    this.bed.connect(space).connect(wet).connect(this.output);
    this.bed.connect(this.output);
    this.pulse.connect(this.bed);
    this.percussion.connect(this.output);
    const wave = (partials: number[]) =>
      ctx.createPeriodicWave(
        new Float32Array(partials.length + 1),
        new Float32Array([0, ...partials]),
      );
    this.waves = {
      strings: wave([
        1, 0.57, 0.35, 0.14, 0.2, 0.07, 0.11, 0.04, 0.03, 0.05, 0.02,
      ]),
      piano: wave([1, 0.42, 0.13, 0.07, 0.025, 0.035]),
      horn: wave([1, 0.88, 0.51, 0.31, 0.17, 0.09, 0.043, 0.021]),
      pluck: wave([1, 0.37, 0.4, 0.095, 0.063, 0.033]),
      bass: wave([1, 0.48, 0.24, 0.11, 0.08]),
      bow: wave([1, 0.76, 0.49, 0.32, 0.22, 0.16, 0.07, 0.04]),
    };
    this.next = ctx.currentTime + 0.04;
  }

  setVolume(volume: number, paused: boolean) {
    this.paused = paused;
    this.output.gain.setTargetAtTime(
      volume * (paused ? 0.26 : 1),
      this.ctx.currentTime,
      volume ? 0.24 : 0.018,
    );
  }

  end() {
    this.output.gain.setTargetAtTime(0, this.ctx.currentTime, 0.18);
    // Let the final chord decay, then release the reverb even on quick retries.
    const output = this.output;
    setTimeout(() => output.disconnect(), 1300);
  }

  contact() {
    this.lastShot = this.ctx.currentTime;
  }

  // Queue against the audio clock so frame drops and 4x simulation speed
  // never accelerate a phrase or cause a backlog of notes.
  schedule() {
    const now = this.ctx.currentTime;
    const pressure = this.paused
      ? 0
      : Math.max(0, Math.min(1, (this.lastShot + 12 - now) / 6));
    if (pressure !== this.pressure) {
      this.pressure = pressure;
      this.pulse.gain.setTargetAtTime(pressure, now, 0.48);
      this.percussion.gain.setTargetAtTime(pressure, now, 0.84);
    }
    if (this.next < now) this.next = now + 0.025;
    while (this.next < now + 0.55) {
      if (!this.piece.loop && this.count >= this.piece.score.length * 8) return;
      this.playStep(this.next, this.count++);
      this.next += this.step;
    }
  }

  private note(
    instrument: keyof BattleMusic["waves"],
    midi: number,
    time: number,
    level: number,
    pan: number,
    cents = 0,
    beats = 2,
  ) {
    const ctx = this.ctx,
      osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      pos = ctx.createStereoPanner();
    const sustain = instrument === "strings" || instrument === "bass";
    const horn = instrument === "horn";
    const duration = sustain
      ? this.step * 8 + 0.55
      : horn
        ? this.step * beats + 0.12
        : instrument === "bow"
          ? 0.32
          : instrument === "pluck"
            ? 0.64
            : 1.85;
    const end = time + duration;
    const attack = sustain
      ? 0.42
      : horn
        ? 0.085
        : instrument === "bow"
          ? 0.038
          : 0.009;
    osc.setPeriodicWave(this.waves[instrument]);
    osc.frequency.value = 440 * 2 ** ((midi + this.transpose - 69) / 12);
    if (horn) {
      osc.detune.setValueAtTime(-13, time);
      osc.detune.linearRampToValueAtTime(2, time + 0.095);
      osc.detune.linearRampToValueAtTime(-3, end);
    }
    if (instrument === "strings") {
      // Independent, shallow vibrato across the two sides of the section.
      const rate = cents < 0 ? 4.8 : 5.25;
      const drift = Float32Array.from({ length: 96 }, (_, i) => {
        const age = ((end - time) * i) / 95;
        return (
          cents +
          4 * Math.min(1, age) * Math.sin(2 * Math.PI * age * rate + midi)
        );
      });
      osc.detune.setValueCurveAtTime(drift, time, end - time);
    }
    pos.pan.value = pan;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + attack);
    if (sustain) {
      gain.gain.linearRampToValueAtTime(level * 0.76, end - 0.82);
      gain.gain.linearRampToValueAtTime(0, end);
    } else if (horn) {
      gain.gain.linearRampToValueAtTime(level * 0.68, end - 0.19);
      gain.gain.linearRampToValueAtTime(0, end);
    } else gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc
      .connect(gain)
      .connect(pos)
      .connect(instrument === "bow" ? this.pulse : this.bed);
    osc.start(time);
    osc.stop(end);
  }

  private hit(
    key: keyof BattleMusic["drums"],
    time: number,
    volume: number,
    rate = 1,
  ) {
    const sample = this.ctx.createBufferSource(),
      gain = this.ctx.createGain();
    sample.buffer = this.drums[key] ??= drum(this.ctx, key);
    sample.playbackRate.value = rate;
    gain.gain.value = volume;
    sample.connect(gain).connect(this.piece.loop ? this.percussion : this.bed);
    sample.start(time);
  }

  private playStep(time: number, index: number) {
    const { score, loop } = this.piece;
    const bar = Math.floor(index / 8) % score.length,
      i = index % 8;
    const {
      style,
      bar: [name, ...melody],
    } = score[bar];
    const finalBar = !loop && bar === score.length - 1;
    const bright = style === "march" || style === "fanfare";
    const driving = style === "drive";
    const [root, low, mid, high] = chords[name];
    const reprise = Math.floor(index / (8 * score.length)) % 2 === 1;
    if (!i) {
      const weight =
        style === "open" ? 0.72 : style === "reflective" ? 0.84 : 1;
      this.note("bass", root, time, 0.21 * weight, 0);
      for (const [j, pitch] of [low, mid, high].entries()) {
        this.note(
          "strings",
          pitch,
          time + 0.023 * j,
          0.055 * weight,
          -0.62 + 0.16 * j,
          -6,
        );
        this.note(
          "strings",
          pitch,
          time + 0.051 - 0.015 * j,
          0.05 * weight,
          0.37 + 0.14 * j,
          7,
        );
      }
    }
    const noteIndex = melody.findIndex(([beat]) => beat === i);
    if (noteIndex !== -1) {
      const pitch = melody[noteIndex][1];
      const accent = i === 0 ? 0.17 : i % 2 ? 0.116 : 0.14;
      // Leave a little breath between horn calls. The piano supplies the attack.
      if (bright || driving) {
        const gap = (melody[noteIndex + 1]?.[0] ?? 8) - i;
        const length = finalBar ? 7 : Math.min(gap, driving ? 1.5 : 3.5);
        this.note(
          "horn",
          pitch - 12,
          time,
          accent * (driving ? 0.7 : 0.96),
          0.18,
          0,
          length,
        );
      }
      this.note(
        "piano",
        pitch,
        time + 0.012,
        bright ? accent * 0.76 : accent,
        -0.21,
      );
      if (!bright && !driving && (bar < 16 ? reprise : !reprise))
        this.note("piano", pitch - 12, time + 0.035, 0.068, 0.26);
    }
    if (!finalBar && !this.paused) {
      if (driving || bright) {
        // 3+3+2 against the straight march. Drop the pickup at phrase ends.
        const pulse = driving ? [0, 3, 6] : [0, 4];
        if (pulse.includes(i))
          this.note("pluck", i === 0 ? root + 12 : low, time, 0.14, -0.32);
        if (
          (driving ? i === 2 || i === 5 : i === 2 || i === 6) &&
          bar % 8 !== 7
        )
          this.note("pluck", mid, time, 0.084, 0.35);
      } else if (
        (style === "open" || reprise) &&
        bar % 8 < 6 &&
        (i === 2 || i === 5)
      )
        this.note("piano", i === 2 ? mid : high, time, 0.058, 0.46);
    }

    // The salute has its own downbeats and a short roll into the last chord.
    if (!loop) {
      if (style === "fanfare") {
        if (i === 0) this.hit("deep", time, finalBar ? 0.39 : 0.27);
        if (bar === score.length - 2 && i >= 6) {
          this.hit("snare", time, 0.07);
          this.hit("snare", time + this.step * 0.5, 0.11, 1.05);
        }
      }
      return;
    }
    // Do not allocate silent percussion sources during reconnaissance.
    if (this.paused || time - this.lastShot > 14 || (bar % 8 === 7 && i > 3))
      return;
    const accent = i === 0 || i === 3 || i === 6;
    const pattern =
      bar % 4 < 2
        ? [root + 12, low, mid, root + 12, low, mid, low, mid]
        : [root + 12, mid, low, low, mid, low, root + 12, low];
    this.note(
      "bow",
      pattern[i],
      time,
      accent ? 0.165 : 0.091,
      i % 2 ? 0.32 : -0.34,
    );
    if (i === 0 || (i === 3 && bar % 2 === 0))
      this.hit("deep", time, i ? 0.24 : 0.39, i ? 1.23 : 1);
    if (driving && (i === 2 || i === 6)) this.hit("snare", time, 0.118, 1.08);
    if (bright && i === 7 && bar % 2 === 0) {
      this.hit("snare", time, 0.068, 0.92);
      this.hit("snare", time + this.step * 0.5, 0.092);
    }
    if (i === 4) {
      this.hit("rim", time, 0.21);
      this.hit("snare", time + 0.012, 0.12);
    }
    if (i === 6 && bar % 2 === 1) this.hit("rim", time, 0.16, 0.82);
    if (!bright && i === 7 && bar % 4 === 2) {
      this.hit("snare", time, 0.065);
      this.hit("snare", time + this.step * 0.5, 0.095, 1.08);
    }
  }
}
