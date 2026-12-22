// Original score in D minor. One chord per bar, melody on an eighth-note grid.
// Upper voices move independently of the bass, including the A pedal at cadences.
const chords = {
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
const score: Bar[] = [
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

// The same theme has a slower, low register in the evacuation chapter and a
// more urgent tempo on the northern offensive. The clock is always real time.
function arrangement(stage: number) {
  if (stage < 3) return { bpm: 84, transpose: 0 };
  if (stage < 6) return { bpm: 80, transpose: -2 };
  if (stage < 10) return { bpm: 96, transpose: 2 };
  return stage < 15 ? { bpm: 90, transpose: -1 } : { bpm: 100, transpose: 3 };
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
  private drums: Record<"deep" | "rim" | "snare", AudioBuffer>;
  private waves: Record<"strings" | "piano" | "bass" | "bow", PeriodicWave>;

  constructor(ctx: BaseAudioContext, stage: number) {
    this.ctx = ctx;
    const { bpm, transpose } = arrangement(stage);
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
      bass: wave([1, 0.48, 0.24, 0.11, 0.08]),
      bow: wave([1, 0.76, 0.49, 0.32, 0.22, 0.16, 0.07, 0.04]),
    };
    this.drums = {
      deep: drum(ctx, "deep"),
      rim: drum(ctx, "rim"),
      snare: drum(ctx, "snare"),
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
  ) {
    const ctx = this.ctx,
      osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      pos = ctx.createStereoPanner();
    const sustain = instrument === "strings" || instrument === "bass";
    const end =
      time +
      (sustain ? this.step * 8 + 0.55 : instrument === "bow" ? 0.32 : 1.85);
    const attack = sustain ? 0.42 : instrument === "bow" ? 0.038 : 0.009;
    osc.setPeriodicWave(this.waves[instrument]);
    osc.frequency.value = 440 * 2 ** ((midi + this.transpose - 69) / 12);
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
    sample.buffer = this.drums[key];
    sample.playbackRate.value = rate;
    gain.gain.value = volume;
    sample.connect(gain).connect(this.percussion);
    sample.start(time);
  }

  private playStep(time: number, index: number) {
    const bar = Math.floor(index / 8) % score.length,
      i = index % 8;
    const [name, ...melody] = score[bar];
    const [root, low, mid, high] = chords[name];
    const reprise = Math.floor(index / (8 * score.length)) % 2 === 1;
    if (!i) {
      this.note("bass", root, time, 0.21, 0);
      for (const [j, pitch] of [low, mid, high].entries()) {
        this.note(
          "strings",
          pitch,
          time + 0.023 * j,
          0.055,
          -0.62 + 0.16 * j,
          -6,
        );
        this.note(
          "strings",
          pitch,
          time + 0.051 - 0.015 * j,
          0.05,
          0.37 + 0.14 * j,
          7,
        );
      }
    }
    const key = melody.find(([beat]) => beat === i);
    if (key) {
      const accent = i === 0 ? 0.17 : i % 2 ? 0.116 : 0.14;
      this.note("piano", key[1], time + 0.012, accent, -0.21);
      if (bar >= 16 !== reprise)
        this.note("piano", key[1] - 12, time + 0.035, 0.068, 0.26);
    }
    if (reprise && bar % 8 < 6 && (i === 2 || i === 5))
      this.note("piano", i === 2 ? mid : high, time, 0.058, 0.46);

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
    if (i === 4) {
      this.hit("rim", time, 0.21);
      this.hit("snare", time + 0.012, 0.12);
    }
    if (i === 6 && bar % 2 === 1) this.hit("rim", time, 0.16, 0.82);
    if (i === 7 && bar % 4 === 2) {
      this.hit("snare", time, 0.065);
      this.hit("snare", time + this.step * 0.5, 0.095, 1.08);
    }
  }
}
