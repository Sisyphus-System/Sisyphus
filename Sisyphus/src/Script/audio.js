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
    loadBlobUrl(source).catch((error) => console.error(error));
  }

  async function play(source, volume) {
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

  window.SisyphusAudio = { preload, play };
})();
