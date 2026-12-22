const DUREE_TRAVAIL = 0.1 * 60; // remets 15 * 60 après tes tests
const DUREE_PAUSE = 0.1 * 60; // remets 5 * 60 après tes tests
const NB_SESSIONS = 3;
let sessionsTerminees = 0;

let temps = DUREE_TRAVAIL;
let intervalId = null;
let messageTimeout = null;
let enPause = false;

const timerElement = document.getElementById("pomoTimer");
const startBtn = document.getElementById("pomoStart");
const pauseBtn = document.getElementById("pomoPause");
const resetBtn = document.getElementById("pomoReset");
const kicker = document.getElementById("kicker");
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
  temps = enPause ? DUREE_PAUSE : DUREE_TRAVAIL;
  changerTextes();
  timerElement.innerText = "Temps écoulé !";

  messageTimeout = setTimeout(() => {
    afficherTemps();
    intervalId = setInterval(diminuerTemps, 1000);
    pauseBtn.disabled = false;
  }, 5000);
}
startBtn.addEventListener("click", () => {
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
  temps = DUREE_TRAVAIL;
  afficherTemps();
  changerTextes();

  startBtn.disabled = false;
  pauseBtn.disabled = true;
});

// état initial de la page
afficherTemps();
pauseBtn.disabled = true;
window.SisyphusAudio.preload(getAlarmSound());
