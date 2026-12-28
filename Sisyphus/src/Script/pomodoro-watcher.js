// Chargé sur les pages autres que pomodoro.html : fait avancer le Pomodoro en
// cours pour que l'alarme sonne aussi depuis la boutique, le chronomètre ou les
// paramètres. À charger après audio.js.
import {
  avancerEtSonner,
  chargerEtat,
  lancerHorloge,
  prechargerAlarme,
  sauverEtat,
} from "./pomodoro-common.js";

function surveiller(auChargement = false) {
  const etat = chargerEtat();
  if (!etat) return;

  const suivant = avancerEtSonner(etat, auChargement);
  if (suivant !== etat) sauverEtat(suivant);
}

const initial = chargerEtat();
if (initial?.status === "running" || initial?.status === "transition") prechargerAlarme();

surveiller(true);
lancerHorloge(() => surveiller());
// au retour sur la fenêtre, on rattrape tout de suite le temps écoulé
document.addEventListener("visibilitychange", () => surveiller());
