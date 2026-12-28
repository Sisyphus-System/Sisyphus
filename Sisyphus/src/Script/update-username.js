(() => {
  const usernameInput = document.getElementById("change-username-input");
  const usernameButton = document.getElementById("change-username-button");
  const usernameError = document.getElementById("change-username-error");
  const { invoke } = window.__TAURI__.core;

  usernameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) usernameButton.click();
  });

  usernameButton.addEventListener("click", async () => {
    const username = usernameInput.value.trim();
    if (!username) return;

    usernameError.hidden = true;
    try {
      await invoke("save_username", { username });
    } catch (error) {
      // pas de rechargement : l'erreur doit rester visible
      console.error("Failed to update username", error);
      usernameError.hidden = false;
      return;
    }

    window.location.reload();
  });
})();
