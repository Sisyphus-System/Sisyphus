// Classic script loaded at the end of <body>: the DOM already exists here.
(function () {
  const { invoke } = window.__TAURI__.core;

  async function getUsername() {
    try {
      const username = await invoke("get_username");
      const trimmedUsername =
        typeof username === "string" ? username.trim() : "";
      const usernamePlaceholder = document.getElementById("username");
      if (trimmedUsername && usernamePlaceholder) {
        usernamePlaceholder.textContent = trimmedUsername;
      }
    } catch (error) {
      console.error("Failed to load the saved username", error);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", getUsername);
  } else {
    getUsername();
  }
})();
