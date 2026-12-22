const volumeRange = document.getElementById("sound-toggle");
const soundSelect = document.getElementById("soundSelect"); // facultatif

let apercu = null;
let apercuTimeout = null;

// reprend les derniers choix
volumeRange.value = localStorage.getItem("alarmVolume") ?? "50";

if (soundSelect) {
  soundSelect.value = localStorage.getItem("alarmSound") ?? "assets/alarm.mp3";
}

// joue un court extrait pour tester
function jouerApercu() {
  if (apercu) apercu.pause();
  clearTimeout(apercuTimeout);

  apercu = new Audio(localStorage.getItem("alarmSound") ?? "assets/test.mp3");
  apercu.volume = volumeRange.value / 100;
  apercu.play().catch((erreur) => console.error(erreur));

  apercuTimeout = setTimeout(() => apercu.pause(), 700);
}

// enregistre le volume pendant le déplacement du curseur
volumeRange.addEventListener("input", () => {
  localStorage.setItem("alarmVolume", volumeRange.value);
});

// bip de test quand on relâche le curseur
volumeRange.addEventListener("change", jouerApercu);
