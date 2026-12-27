// Sur Linux, WebKitGTK lit les médias via GStreamer, qui ne sait pas ouvrir
// les URLs du protocole custom de Tauri (tauri://) : les sons embarqués
// jouent en dev (http://localhost) mais restent muets dans l'AppImage.
// On récupère donc le fichier avec fetch puis on le joue via un blob URL,
// que GStreamer sait lire sur toutes les plateformes.
(() => {
  const blobUrls = new Map();

  function loadBlobUrl(source) {
    if (!blobUrls.has(source)) {
      const pending = fetch(source)
        .then((response) => {
          if (!response.ok) {
            throw new Error(`Impossible de charger ${source} (${response.status})`);
          }
          return response.blob();
        })
        .then((blob) => URL.createObjectURL(blob))
        .catch((error) => {
          blobUrls.delete(source);
          throw error;
        });
      blobUrls.set(source, pending);
    }
    return blobUrls.get(source);
  }

  function preload(source) {
    loadBlobUrl(toPlayableUrl(source)).catch((error) => console.error(error));
  }

  // `fallback` : son joué à la place si `rawSource` est illisible (fichier
  // supprimé, déplacé ou hors du dossier autorisé), pour qu'une alarme ne reste
  // jamais muette.
  async function play(rawSource, volume, fallback) {
    try {
      return await playSource(rawSource, volume);
    } catch (error) {
      if (!fallback || fallback === rawSource) throw error;
      console.error(error);
      return playSource(fallback, volume);
    }
  }

  async function playSource(rawSource, volume) {
    const source = toPlayableUrl(rawSource);
    let url = source;
    try {
      url = await loadBlobUrl(source);
    } catch (error) {
      // On retente l'URL d'origine : ça marche encore sur les plateformes où
      // le protocole de Tauri est lisible directement.
      console.error(error);
    }

    const audio = new Audio(url);
    const level = Number(volume);
    audio.volume = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 1;
    await audio.play();
    return audio;
  }

  // Une version précédente enregistrait directement le chemin absolu choisi dans
  // le dialogue (ex. C:\Users\...\alarm.mp3). La WebView ne sait pas lire un
  // chemin brut : on le convertit une fois en URL asset:// pour que l'alarme
  // fonctionne aussi pour les utilisateurs qui ont déjà un son choisi.
  function isBarePath(source) {
    if (typeof source !== "string") return false;
    // Chemin Windows absolu (C:\... ou C:/...) : le "C:" ressemble à un schéma
    // d'URL, il faut le reconnaître avant la vérification des schémas.
    if (/^[a-zA-Z]:[\\/]/.test(source)) return true;
    // URLs (asset://, http://, blob:, data:...) : rien à convertir.
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(source)) return false;
    // Chemins embarqués de l'application (ex. /assets/alarm.wav) : déjà servis
    // par le protocole tauri:// de la WebView.
    if (source.startsWith("/assets/") || source.startsWith("assets/")) {
      return false;
    }
    return true;
  }

  function toPlayableUrl(source) {
    if (!isBarePath(source)) return source;
    const convertFileSrc = window.__TAURI__?.core?.convertFileSrc;
    return typeof convertFileSrc === "function"
      ? convertFileSrc(source)
      : source;
  }

  window.SisyphusAudio = { preload, play, toPlayableUrl };
})();
