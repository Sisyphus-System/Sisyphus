const { invoke } = window.__TAURI__.core;

async function redirectIfUsernameExists() {
  try {
    const username = await invoke("get_username");
    if (typeof username === "string" && username.trim()) {
      window.location.href = "compteur.html";
    }
  } catch (error) {
    console.error("Failed to check the saved username with Tauri Store", error);
  }
}

redirectIfUsernameExists();
