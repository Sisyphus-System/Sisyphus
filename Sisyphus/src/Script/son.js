const volumeRange = document.getElementById("sound-toggle");
const soundInput = document.getElementById("soundInput"); // facultatif

const DEFAULT_ALARM_SOUND = "/assets/alarm.wav";
const PREVIEW_SOUND = "/assets/test.wav";
const LEGACY_ALARM_SOUNDS = new Set(["assets/alarm.mp3", "/assets/alarm.mp3"]);

let apercu = null;
let apercuTimeout = null;
let apercuId = 0;

function getSelectedSound() {
  const saved = localStorage.getItem("alarmSound");
  if (!saved || LEGACY_ALARM_SOUNDS.has(saved)) return null;
  return saved;
}

// reprend les derniers choix
volumeRange.value = localStorage.getItem("alarmVolume") ?? "50";

if (soundInput) {
  soundInput.value = getSelectedSound() ?? DEFAULT_ALARM_SOUND;
}

window.SisyphusAudio.preload(getSelectedSound() ?? PREVIEW_SOUND);

// joue un court extrait pour tester
async function jouerApercu() {
  const id = ++apercuId;
  if (apercu) apercu.pause();
  clearTimeout(apercuTimeout);

  try {
    // WAV se décode avec les plugins GStreamer de base, contrairement au MP3
    // qui peut manquer sur Linux.
    const audio = await window.SisyphusAudio.play(
      getSelectedSound() ?? PREVIEW_SOUND,
      volumeRange.value / 100,
      PREVIEW_SOUND,
    );
    if (id !== apercuId) {
      // un autre aperçu a été lancé entre-temps
      audio.pause();
      return;
    }
    apercu = audio;
    apercuTimeout = setTimeout(() => apercu.pause(), 700);
  } catch (erreur) {
    console.error(erreur);
  }
}

// enregistre le volume pendant le déplacement du curseur
volumeRange.addEventListener("input", () => {
  localStorage.setItem("alarmVolume", volumeRange.value);
});

// bip de test quand on relâche le curseur
volumeRange.addEventListener("change", jouerApercu);
