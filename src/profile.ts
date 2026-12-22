import { BattleMusic } from "./battle-music.ts";
import { WeaponAudio } from "./weapon-audio.ts";
import type { Ending } from "./ending.ts";
export const prefs = {
  edgeScroll: true,
  scrollSpeed: 100,
  resolution: 1,
  meter: false,
  campaignStars: Array<number>(20).fill(0),
  secondaryWins: [] as string[],
  seenEndings: [] as Ending[],
  volume: [55, 65, 20],
};
let legacyScores = {};
let db: IDBDatabase | undefined;
export const ready = new Promise<void>((resolve) => {
  let r: IDBOpenDBRequest;
  try {
    r = indexedDB.open("ridgeline", 1);
  } catch {
    resolve();
    return;
  }
  r.onupgradeneeded = () => r.result.createObjectStore("data");
  r.onerror = () => resolve();
  r.onsuccess = () => {
    db = r.result;
    const q = db.transaction("data").objectStore("data").get("profile");
    q.onsuccess = () => {
      const { trialStars, stars, ...settings } = q.result ?? {};
      legacyScores = { stars, trialStars };
      Object.assign(prefs, settings);
      prefs.campaignStars = Array.from(
        { length: 20 },
        (_, i) => prefs.campaignStars[i] ?? 0,
      );
      resolve();
    };
    q.onerror = () => resolve();
  };
});
export function save() {
  if (!db) return false;
  db.transaction("data", "readwrite")
    .objectStore("data")
    .put({ ...prefs, ...legacyScores }, "profile");
  return true;
}
let weaponAudio: WeaponAudio | undefined;
export function playWeapon(effect: string, pan: number, distanceGain: number) {
  if (effect !== "impact" && effect !== "contact") battleMusic?.contact();
  weaponAudio?.play(
    effect,
    pan,
    (distanceGain * prefs.volume[0] * prefs.volume[1]) / 10000,
  );
}
let battleMusic: BattleMusic | undefined;
let battleStage: number | undefined;
let planning = false;
let menuBus: GainNode;
const musicLevel = () =>
  document.hidden ? 0 : (prefs.volume[0] * prefs.volume[2]) / 10000;

export function updateMusicVolume() {
  if (!audio) return;
  const level = musicLevel();
  menuBus.gain.setTargetAtTime(
    battleStage === undefined ? level : 0,
    audio.currentTime,
    level ? 0.16 : 0.018,
  );
  battleMusic?.setVolume(level, planning);
}

export function setBattleMusic(stage?: number, paused = false) {
  if (battleStage !== stage) {
    battleMusic?.end();
    battleMusic = undefined;
    battleStage = stage;
  }
  planning = paused;
  updateMusicVolume();
}

function queueBattleMusic() {
  if (battleStage === undefined || !musicLevel() || audio.state !== "running")
    return;
  if (!battleMusic) {
    battleMusic = new BattleMusic(audio, battleStage);
    updateMusicVolume();
  }
  battleMusic.schedule();
}
document.addEventListener("visibilitychange", updateMusicVolume);

let audio: AudioContext,
  n = 0,
  beat = 0;
export function sound(
  freq: number,
  duration = 0.09,
  pan = 0,
  volume = 0.12,
  music = false,
) {
  if (!audio || n >= 16) return;
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    stereo = audio.createStereoPanner(),
    t = audio.currentTime;
  stereo.pan.value = Math.min(1, Math.max(-1, pan));
  osc.type = music ? "sine" : "triangle";
  osc.frequency.value = freq;
  if (!music)
    osc.frequency.exponentialRampToValueAtTime(freq * 0.35, t + duration);
  gain.gain.value = music
    ? volume
    : (volume * prefs.volume[0] * prefs.volume[1]) / 10000;
  gain.gain.linearRampToValueAtTime(0, t + duration);
  osc
    .connect(gain)
    .connect(stereo)
    .connect(music ? menuBus : audio.destination);
  n++;
  osc.onended = () => n--;
  osc.start();
  osc.stop(t + duration);
}
// A sustained, slightly detuned railway horn, on the effects volume bus.
export function whistle() {
  if (!audio) return;
  const t = audio.currentTime;
  for (const hz of [294, 370, 442, 590]) {
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(hz * 0.958, t);
    osc.frequency.linearRampToValueAtTime(hz, t + 0.12);
    osc.frequency.linearRampToValueAtTime(hz * 0.989, t + 1.48);
    const peak = (0.112 * prefs.volume[0] * prefs.volume[1]) / 10000;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.12);
    gain.gain.linearRampToValueAtTime(0.8 * peak, t + 1.08);
    gain.gain.linearRampToValueAtTime(0, t + 1.68);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 1.7);
  }
}
document.addEventListener(
  "click",
  () => {
    if (!audio) {
      audio = new AudioContext();
      weaponAudio = new WeaponAudio(audio);
      menuBus = audio.createGain();
      menuBus.gain.value = 0;
      menuBus.connect(audio.destination);
      updateMusicVolume();
      setInterval(queueBattleMusic, 100);
      setInterval(() => {
        if (battleStage === undefined && musicLevel()) {
          const bar = Math.floor(beat / 8) % 4,
            base = [110, 98, 82.407, 92.499][bar];
          if (beat % 4 === 0) {
            sound(base / 2, 2.92, -0.15, 0.14, true);
            sound(base * 1.5, 2.88, 0.18, 0.07, true);
          }
          sound(
            base * [1, 1.5, 2, 2.25, 2.667, 2, 1.5, 1.334][beat++ % 8],
            1.5,
            0,
            0.13,
            true,
          );
        }
      }, 750);
    }
    if (audio.state === "suspended") void audio.resume();
  },
  true,
);
