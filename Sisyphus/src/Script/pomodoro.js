import {
  avancerEtSonner,
  chargerEtat,
  DEFAULT_BREAK_MINUTES,
  DEFAULT_WORK_MINUTES,
  durees,
  lancerHorloge,
  MAX_BREAK_MINUTES,
  MAX_WORK_MINUTES,
  MIN_BREAK_MINUTES,
  MIN_WORK_MINUTES,
  prechargerAlarme,
  sauverEtat,
} from "./pomodoro-common.js";
import {
  createPomodoro,
  pausePomodoro,
  remainingSeconds,
  setIdleDuration,
  startPomodoro,
} from "./pomodoro-state.js";

function clampMinutes(value, fallback, min, max) {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

const timerElement = document.getElementById("pomoTimer");
const startBtn = document.getElementById("pomoStart");
const pauseBtn = document.getElementById("pomoPause");
const resetBtn = document.getElementById("pomoReset");
const workMinutesInput = document.getElementById("pomoWorkMinutes");
const breakMinutesInput = document.getElementById("pomoBreakMinutes");
// Seulement le texte : traduire tout le paragraphe effacerait le pseudo.
const kicker = document.querySelector("#kicker .timer-kicker-text");
const title = document.getElementById("timer-title");

function lireConfigLangue() {
  try {
    const config = JSON.parse(localStorage.getItem("sisyphus-i18n") ?? "null");
    if (!config?.languages?.[config.defaultLanguage]) return null;
    const stockee = localStorage.getItem("sisyphus-language");
    const langue = stockee && config.languages[stockee] ? stockee : config.defaultLanguage;
    return { config, langue };
  } catch {
    return null;
  }
}

function traduire(cle, defaut) {
  const lu = lireConfigLangue();
  if (!lu) return defaut;
  const { config, langue } = lu;
  return (
    config.languages[langue].translations?.[cle] ??
    config.languages[config.defaultLanguage].translations?.[cle] ??
    defaut
  );
}

// Ne relance la traduction de la page que si les clés ont changé.
function changerTextes(cleKicker, cleTitre) {
  if (kicker.dataset.i18n === cleKicker && title.dataset.i18n === cleTitre) return;

  kicker.dataset.i18n = cleKicker;
  title.dataset.i18n = cleTitre;

  const lu = lireConfigLangue();
  if (lu) window.SisyphusI18n.translatePage(lu.langue, lu.config);
}

function formater(secondes) {
  const minutes = String(Math.floor(secondes / 60)).padStart(2, "0");
  const reste = String(Math.floor(secondes % 60)).padStart(2, "0");
  return minutes + ":" + reste;
}

function afficher() {
  if (etat.status === "done") {
    changerTextes("pomodoro.kicker.fin", "pomodoro.title.fin");
    timerElement.innerText = traduire("pomodoro.done", "Terminé !");
  } else if (etat.phase === "break") {
    changerTextes("pomodoro.kicker.pause", "pomodoro.title.pause");
  } else {
    changerTextes("pomodoro.kicker", "pomodoro.title");
  }

  if (etat.status === "transition") {
    timerElement.innerText = traduire("pomodoro.timeUp", "Temps écoulé !");
  } else if (etat.status !== "done") {
    timerElement.innerText = formater(remainingSeconds(etat));
  }

  startBtn.disabled = etat.status !== "idle" && etat.status !== "paused";
  pauseBtn.disabled = etat.status !== "running";
}

function changerEtat(suivant) {
  if (suivant === etat) return;
  etat = suivant;
  sauverEtat(etat);
  afficher();
}

// Une page quittée peut revenir du cache de navigation avec un état périmé :
// elle ne doit plus sonner ni sauvegarder (app.js la recharge).
let quittee = false;
window.addEventListener("pagehide", () => {
  quittee = true;
});

function tick() {
  if (quittee) return;
  changerEtat(avancerEtSonner(etat));
  if (etat.status === "running") afficher(); // met à jour les secondes
}

// Au chargement de la page : on reprend l'état sauvegardé et on rattrape le
// temps écoulé, sans faire sonner une alarme déjà passée. Sur les autres pages,
// c'est pomodoro-watcher.js qui fait avancer l'état.
let etat = avancerEtSonner(chargerEtat() ?? createPomodoro(durees().work), true);
sauverEtat(etat);

startBtn.addEventListener("click", () => {
  changerEtat(startPomodoro(etat));
});

pauseBtn.addEventListener("click", () => {
  changerEtat(pausePomodoro(etat));
});

resetBtn.addEventListener("click", () => {
  changerEtat(createPomodoro(durees().work));
});

// au retour sur la fenêtre, on rattrape tout de suite le temps écoulé
document.addEventListener("visibilitychange", tick);

function onDurationInput(input, key, fallback, min, max) {
  // Valeur d'avant la saisie, rétablie si le champ est laissé vide ou invalide.
  let precedente = fallback;
  input.addEventListener("focus", () => {
    precedente = clampMinutes(input.value, fallback, min, max);
  });

  input.addEventListener("input", () => {
    const value = clampMinutes(input.value, null, min, max);
    if (value === null) return; // saisie incomplète, on attend la validation
    localStorage.setItem(key, String(value));
    changerEtat(setIdleDuration(etat, durees().work));
  });

  input.addEventListener("change", () => {
    const value = clampMinutes(input.value, precedente, min, max);
    precedente = value;
    input.value = String(value);
    localStorage.setItem(key, String(value));
    changerEtat(setIdleDuration(etat, durees().work));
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

const dureesInitiales = durees();
workMinutesInput.value = String(dureesInitiales.work / 60);
breakMinutesInput.value = String(dureesInitiales.break / 60);

// état initial de la page
afficher();
lancerHorloge(tick);
prechargerAlarme();
