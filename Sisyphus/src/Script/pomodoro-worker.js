// Horloge du Pomodoro. Fenêtre réduite, la WebView limite les minuteries de la
// page (jusqu'à une par minute), pas celles d'un worker : l'alarme sonne à l'heure.
// Reçoit l'intervalle en millisecondes, renvoie un message à chaque battement.
self.onmessage = (event) => {
  setInterval(() => self.postMessage(null), event.data);
};
