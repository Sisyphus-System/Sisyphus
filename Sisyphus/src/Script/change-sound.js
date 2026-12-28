const { invoke, convertFileSrc } = window.__TAURI__.core;

document
  .getElementById("buttonSelectSound")
  .addEventListener("click", async () => {
    const messageErreur = document.getElementById("select-sound-error");
    messageErreur.hidden = true;
    try {
      // Le dialogue s'ouvre côté Rust, qui copie le son choisi dans le dossier
      // de données de l'app ($APPDATA/sounds) : c'est le seul dossier que la
      // WebView a le droit de lire via le protocole asset.
      const chemin = await invoke("pick_alarm_sound");
      if (!chemin) return; // l'utilisateur a annulé

      localStorage.setItem("alarmSound", convertFileSrc(chemin));
      localStorage.removeItem("alarmSoundPath"); // ancienne clé, plus utilisée
    } catch (erreur) {
      console.error("Impossible d'importer le son", erreur);
      messageErreur.hidden = false;
    }
  });
