import { burstInterval, profiles } from "./weapon-effects.ts";

// Bake each burst once. A five-round burst uses the same number of audio
// nodes as a single round, even in a large battle.
const rate = 24000;
type Voice = { hz: number; tail: number; crack: number; level: number };
const voices: Record<string, Voice> = {
  rifle: { hz: 195, tail: 0.22, crack: 1.15, level: 0.18 },
  lightMG: { hz: 158, tail: 0.17, crack: 0.97, level: 0.16 },
  heavyMG: { hz: 112, tail: 0.24, crack: 0.83, level: 0.2 },
  autocannon: { hz: 90, tail: 0.32, crack: 0.74, level: 0.26 },
  airCannon: { hz: 130, tail: 0.21, crack: 0.9, level: 0.2 },
  navalAA: { hz: 146, tail: 0.24, crack: 0.79, level: 0.17 },
  flak: { hz: 102, tail: 0.2, crack: 0.93, level: 0.18 },
  tank: { hz: 51, tail: 0.87, crack: 0.87, level: 0.46 },
  naval: { hz: 64, tail: 0.7, crack: 0.75, level: 0.39 },
  mortar: { hz: 98, tail: 0.53, crack: 0.18, level: 0.34 },
  missile: { hz: 74, tail: 0.79, crack: 0.43, level: 0.28 },
  interceptor: { hz: 120, tail: 0.63, crack: 0.58, level: 0.26 },
  impact: { hz: 83, tail: 0.19, crack: 0.31, level: 0.13 },
};

export function renderWeaponSound(effect: string) {
  const voice = voices[effect];
  if (!voice) return; // Contact drones have no muzzle report.
  const { hz, tail, crack } = voice;
  const rocket = effect === "missile" || effect === "interceptor";
  const count = profiles[effect]?.count ?? 1;
  const gap = burstInterval(effect);
  const samples = new Float32Array(
    Math.ceil(rate * (tail + (count - 1) * gap)),
  );
  // Local noise generator: sound must never consume a combat hit roll.
  let seed = hz;
  for (let round = 0; round < count; round++) {
    const offset = Math.round(rate * round * gap);
    let low = 0,
      mid = 0,
      phase = 0;
    for (let i = 0; i < tail * rate; i++) {
      const t = i / rate,
        age = t / tail;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      // A sharp pressure crack, a lower resonant thump and diffuse reflections.
      low += 0.055 * (noise - low);
      mid += (rocket ? 0.64 - 0.5 * age : 0.38) * (noise - mid);
      phase += (2 * Math.PI * hz * (1 + 1.9 * Math.exp(-95 * t))) / rate;
      const snap = crack * (noise - mid) * Math.exp(-115 * t);
      const body =
        (Math.sin(phase) + 0.42 * Math.sin(phase * 2.13)) *
        Math.exp(-age * (rocket ? 23 : 10)) *
        (effect === "mortar" ? 0.85 : 0.52);
      const rumble = (2.4 * low + crack * mid) * Math.exp(-5.8 * age);
      const jet = rocket
        ? (mid - low) * (1 - Math.exp(-60 * t)) * (1 - age) ** 2 * 1.65
        : 0;
      const envelope =
        Math.min(1, i / 14, (tail - t) * 120) * (1 - round * 0.055);
      samples[offset + i] += (snap + body + rumble + jet) * envelope;
    }
  }
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(samples[i]);
  return samples;
}

export class WeaponAudio {
  private buffers = new Map<string, AudioBuffer>();
  private recent = new Map<string, number>();
  private active = 0;
  private bus: DynamicsCompressorNode;
  private audio: AudioContext;
  constructor(audio: AudioContext) {
    this.audio = audio;
    this.bus = audio.createDynamicsCompressor();
    this.bus.threshold.value = -13;
    this.bus.ratio.value = 5;
    this.bus.attack.value = 0.003;
    this.bus.release.value = 0.16;
    this.bus.connect(audio.destination);
  }
  play(effect: string, pan: number, volume: number) {
    const audio = this.audio;
    if (volume <= 0 || !voices[effect] || this.active >= 20) return;
    const side = effect + Math.round(Math.max(-1, Math.min(1, pan)) * 2);
    // Suppress coincident volleys from the same direction, never the opposite flank.
    if (audio.currentTime - (this.recent.get(side) ?? -1) < 0.04) return;
    this.recent.set(side, audio.currentTime);
    let buffer = this.buffers.get(effect);
    if (!buffer) {
      const samples = renderWeaponSound(effect)!;
      buffer = audio.createBuffer(1, samples.length, rate);
      buffer.copyToChannel(samples, 0);
      this.buffers.set(effect, buffer);
    }
    const source = audio.createBufferSource(),
      gain = audio.createGain(),
      stereo = audio.createStereoPanner();
    source.buffer = buffer;
    source.playbackRate.value =
      1 + 0.035 * Math.sin(137 * audio.currentTime + pan);
    gain.gain.value = voices[effect].level * volume;
    stereo.pan.value = Math.max(-1, Math.min(1, pan));
    source.connect(gain).connect(stereo).connect(this.bus);
    this.active++;
    source.onended = () => this.active--;
    source.start();
  }
}
