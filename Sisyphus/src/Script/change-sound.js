const { open } = window.__TAURI__.dialog;
const { convertFileSrc } = window.__TAURI__.core;

document
  .getElementById("buttonSelectSound")
  .addEventListener("click", async () => {
    const chemin = await open({ multiple: false, directory: false });

    if (chemin) {
      // null si l'utilisateur annule
      // convertFileSrc transforme le chemin absolu en URL asset:// (ou http://asset.localhost)
      // que la WebView peut lire. On garde aussi le chemin brut dans alarmSoundPath pour
      // pouvoir réafficher le nom du fichier si besoin.
      localStorage.setItem("alarmSound", convertFileSrc(chemin));
      localStorage.setItem("alarmSoundPath", chemin);
      console.log("Chemin enregistré :", chemin);
    }
  });
