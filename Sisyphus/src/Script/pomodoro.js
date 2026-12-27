const DEFAULT_WORK_MINUTES = 15;
const DEFAULT_BREAK_MINUTES = 5;
const MIN_WORK_MINUTES = 1;
const MAX_WORK_MINUTES = 180;
const MIN_BREAK_MINUTES = 1;
const MAX_BREAK_MINUTES = 60;
const NB_SESSIONS = 3;
let sessionsTerminees = 0;

function clampMinutes(value, fallback, min, max) {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

function readStoredMinutes(key, fallback, min, max) {
  const stored = localStorage.getItem(key);
  if (stored === null) return fallback;
  const parsed = Math.round(Number(stored));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

let dureeTravail = readStoredMinutes(
  "pomodoroWorkMinutes",
  DEFAULT_WORK_MINUTES,
  MIN_WORK_MINUTES,
  MAX_WORK_MINUTES,
) * 60;
let dureePause = readStoredMinutes(
  "pomodoroBreakMinutes",
  DEFAULT_BREAK_MINUTES,
  MIN_BREAK_MINUTES,
  MAX_BREAK_MINUTES,
) * 60;

let temps = dureeTravail;
let intervalId = null;
let messageTimeout = null;
let enPause = false;
let auRepos = true;

const timerElement = document.getElementById("pomoTimer");
const startBtn = document.getElementById("pomoStart");
const pauseBtn = document.getElementById("pomoPause");
const resetBtn = document.getElementById("pomoReset");
const workMinutesInput = document.getElementById("pomoWorkMinutes");
const breakMinutesInput = document.getElementById("pomoBreakMinutes");
// Seulement le texte : traduire tout le paragraphe effacerait le pseudo.
const kicker = document.querySelector("#kicker .timer-kicker-text");
const title = document.getElementById("timer-title");

function changerCle(element, cle) {
  element.dataset.i18n = cle;

  const config = JSON.parse(localStorage.getItem("sisyphus-i18n") ?? "null");
  if (!config) return;

  const langue =
    localStorage.getItem("sisyphus-language") ?? config.defaultLanguage;
  window.SisyphusI18n.translatePage(langue, config);
}

function changerTextes() {
  changerCle(kicker, enPause ? "pomodoro.kicker.pause" : "pomodoro.kicker");
  changerCle(title, enPause ? "pomodoro.title.pause" : "pomodoro.title");
}

function afficherTemps() {
  const minutes = String(Math.floor(temps / 60)).padStart(2, "0");
  const secondes = String(Math.floor(temps % 60)).padStart(2, "0");
  timerElement.innerText = minutes + ":" + secondes;
}

function diminuerTemps() {
  temps = temps - 1;
  afficherTemps();
  if (temps <= 0) tempsEcoule();
}

const DEFAULT_ALARM_SOUND = "/assets/alarm.wav";
const LEGACY_ALARM_SOUNDS = new Set(["assets/alarm.mp3", "/assets/alarm.mp3"]);

function getAlarmSound() {
  const saved = localStorage.getItem("alarmSound");
  // WAV se décode avec les plugins GStreamer de base, contrairement au MP3
  // qui peut manquer sur Linux.
  if (!saved || LEGACY_ALARM_SOUNDS.has(saved)) return DEFAULT_ALARM_SOUND;
  return saved;
}

function jouerAlarme() {
  const volume = Number(localStorage.getItem("alarmVolume") ?? 50) / 100;
  window.SisyphusAudio.play(getAlarmSound(), volume).catch((erreur) =>
    console.error(erreur),
  );
}

function tempsEcoule() {
  clearInterval(intervalId);
  jouerAlarme();

  startBtn.disabled = true;
  pauseBtn.disabled = true;

  // on compte seulement les sessions de travail, pas les pauses
  if (!enPause) sessionsTerminees++;

  if (sessionsTerminees >= NB_SESSIONS) {
    changerCle(kicker, "pomodoro.kicker.fin");
    changerCle(title, "pomodoro.title.fin");
    timerElement.innerText = "Terminé !";
    return; // aucune relance
  }

  enPause = !enPause;
  temps = enPause ? dureePause : dureeTravail;
  changerTextes();
  timerElement.innerText = "Temps écoulé !";

  messageTimeout = setTimeout(() => {
    afficherTemps();
    intervalId = setInterval(diminuerTemps, 1000);
    pauseBtn.disabled = false;
  }, 5000);
}
startBtn.addEventListener("click", () => {
  auRepos = false;
  intervalId = setInterval(diminuerTemps, 1000);
  startBtn.disabled = true;
  pauseBtn.disabled = false;
});

pauseBtn.addEventListener("click", () => {
  clearInterval(intervalId);
  startBtn.disabled = false;
  pauseBtn.disabled = true;
});

resetBtn.addEventListener("click", () => {
  clearInterval(intervalId);
  clearTimeout(messageTimeout);

  enPause = false;
  sessionsTerminees = 0;
  auRepos = true;
  temps = dureeTravail;
  afficherTemps();
  changerTextes();

  startBtn.disabled = false;
  pauseBtn.disabled = true;
});

// Durées choisies : enregistrées et appliquées au prochain cycle, ou tout de
// suite quand le minuteur est au repos (début / après réinitialisation).
function applyDurations() {
  dureeTravail =
    readStoredMinutes(
      "pomodoroWorkMinutes",
      DEFAULT_WORK_MINUTES,
      MIN_WORK_MINUTES,
      MAX_WORK_MINUTES,
    ) * 60;
  dureePause =
    readStoredMinutes(
      "pomodoroBreakMinutes",
      DEFAULT_BREAK_MINUTES,
      MIN_BREAK_MINUTES,
      MAX_BREAK_MINUTES,
    ) * 60;

  if (auRepos) {
    temps = dureeTravail;
    afficherTemps();
  }
}

function onDurationInput(input, key, fallback, min, max) {
  input.addEventListener("input", () => {
    const value = clampMinutes(input.value, null, min, max);
    if (value === null) return; // saisie incomplète, on attend la validation
    localStorage.setItem(key, String(value));
    applyDurations();
  });

  input.addEventListener("change", () => {
    const value = clampMinutes(input.value, fallback, min, max);
    input.value = String(value);
    localStorage.setItem(key, String(value));
    applyDurations();
  });
}

onDurationInput(
  workMinutesInput,
  "pomodoroWorkMinutes",
  DEFAULT_WORK_MINUTES,
  MIN_WORK_MINUTES,
  MAX_WORK_MINUTES,
);
onDurationInput(
  breakMinutesInput,
  "pomodoroBreakMinutes",
  DEFAULT_BREAK_MINUTES,
  MIN_BREAK_MINUTES,
  MAX_BREAK_MINUTES,
);

workMinutesInput.value = String(dureeTravail / 60);
breakMinutesInput.value = String(dureePause / 60);

// état initial de la page
afficherTemps();
pauseBtn.disabled = true;
window.SisyphusAudio.preload(getAlarmSound());
