import { BattleMusic, type MusicCue } from "./battle-music.ts";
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
  seenOpening: false,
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
  if (effect !== "impact" && effect !== "contact") score?.contact();
  weaponAudio?.play(
    effect,
    pan,
    (distanceGain * prefs.volume[0] * prefs.volume[1]) / 10000,
  );
}
let score: BattleMusic | undefined;
let cue: MusicCue | undefined = "menu";
let planning = false;
const musicLevel = () =>
  document.hidden ? 0 : (prefs.volume[0] * prefs.volume[2]) / 10000;

export function updateMusicVolume() {
  if (!audio) return;
  const level = musicLevel();
  score?.setVolume(level, planning);
}

export function setMusic(next?: MusicCue, paused = false) {
  if (cue !== next) {
    score?.end();
    score = undefined;
    cue = next;
  }
  planning = paused;
  updateMusicVolume();
}

function queueMusic() {
  if (cue === undefined || !musicLevel() || audio.state !== "running") return;
  if (!score) {
    score = new BattleMusic(audio, cue);
    updateMusicVolume();
  }
  score.schedule();
}
document.addEventListener("visibilitychange", updateMusicVolume);

let audio: AudioContext,
  n = 0;
export function sound(freq: number, duration = 0.09, pan = 0, volume = 0.12) {
  if (!audio || n >= 16) return;
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    stereo = audio.createStereoPanner(),
    t = audio.currentTime;
  stereo.pan.value = Math.min(1, Math.max(-1, pan));
  osc.type = "triangle";
  osc.frequency.value = freq;
  osc.frequency.exponentialRampToValueAtTime(freq * 0.35, t + duration);
  gain.gain.value = (volume * prefs.volume[0] * prefs.volume[1]) / 10000;
  gain.gain.linearRampToValueAtTime(0, t + duration);
  osc.connect(gain).connect(stereo).connect(audio.destination);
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
      setInterval(queueMusic, 100);
    }
    if (audio.state === "suspended") void audio.resume();
  },
  true,
);
