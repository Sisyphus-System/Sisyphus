// Partagé entre la page Pomodoro et la surveillance chargée sur les autres
// pages : durées, sauvegarde de l'état et alarme.
import {
  advancePomodoro,
  endedJustNow,
  normalizePomodoro,
  POMODORO_STORAGE_KEY,
} from "./pomodoro-state.js";

export const DEFAULT_WORK_MINUTES = 15;
export const DEFAULT_BREAK_MINUTES = 5;
export const MIN_WORK_MINUTES = 1;
export const MAX_WORK_MINUTES = 180;
export const MIN_BREAK_MINUTES = 1;
export const MAX_BREAK_MINUTES = 60;
export const TICK_MS = 250;

const DEFAULT_ALARM_SOUND = "/assets/alarm.wav";
const LEGACY_ALARM_SOUNDS = new Set(["assets/alarm.mp3", "/assets/alarm.mp3"]);

function readStoredMinutes(key, fallback, min, max) {
  const stored = localStorage.getItem(key);
  if (stored === null) return fallback;
  const parsed = Math.round(Number(stored));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function durees() {
  return {
    work:
      readStoredMinutes(
        "pomodoroWorkMinutes",
        DEFAULT_WORK_MINUTES,
        MIN_WORK_MINUTES,
        MAX_WORK_MINUTES,
      ) * 60,
    break:
      readStoredMinutes(
        "pomodoroBreakMinutes",
        DEFAULT_BREAK_MINUTES,
        MIN_BREAK_MINUTES,
        MAX_BREAK_MINUTES,
      ) * 60,
  };
}

// L'état est gardé dans sessionStorage : il survit aux changements de page,
// mais un nouveau lancement de l'application repart d'un Pomodoro neuf.
export function chargerEtat() {
  try {
    return normalizePomodoro(JSON.parse(sessionStorage.getItem(POMODORO_STORAGE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function sauverEtat(etat) {
  try {
    sessionStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(etat));
  } catch (erreur) {
    console.warn("Impossible de sauvegarder le pomodoro", erreur);
  }
}

// Appelle `rappel` toutes les TICK_MS depuis un worker (voir pomodoro-worker.js),
// ou avec une minuterie classique si le worker est indisponible.
export function lancerHorloge(rappel) {
  let secours = null;
  const utiliserSecours = (erreur) => {
    console.warn("Horloge du pomodoro : worker indisponible", erreur);
    secours ??= setInterval(() => rappel(), TICK_MS);
  };

  try {
    const worker = new Worker("/Script/pomodoro-worker.js");
    worker.onmessage = () => rappel();
    worker.onerror = utiliserSecours;
    worker.postMessage(TICK_MS);
  } catch (erreur) {
    utiliserSecours(erreur);
  }
}

function getAlarmSound() {
  const saved = localStorage.getItem("alarmSound");
  // WAV se décode avec les plugins GStreamer de base, contrairement au MP3
  // qui peut manquer sur Linux.
  if (!saved || LEGACY_ALARM_SOUNDS.has(saved)) return DEFAULT_ALARM_SOUND;
  return saved;
}

export function prechargerAlarme() {
  window.SisyphusAudio.preload(getAlarmSound());
}

function jouerAlarme() {
  const volume = Number(localStorage.getItem("alarmVolume") ?? 50) / 100;
  // si le son personnalisé est illisible, on joue l'alarme par défaut
  window.SisyphusAudio.play(getAlarmSound(), volume, DEFAULT_ALARM_SOUND).catch((erreur) =>
    console.error(erreur),
  );
}

// Fait avancer l'état et sonne si une phase vient de finir. Au chargement d'une
// page, seule une fin toute récente (pendant la navigation) fait sonner.
export function avancerEtSonner(etat, auChargement = false) {
  const now = Date.now();
  const { state, ended } = advancePomodoro(etat, now, durees());
  if (ended > 0 && (!auChargement || endedJustNow(etat, ended, now))) jouerAlarme();
  return state;
}
