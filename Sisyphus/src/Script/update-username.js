const usernameInput = document.getElementById("change-username-input");
const usernameButton = document.getElementById("change-username-button");
const { invoke } = window.__TAURI__.core;

usernameButton.addEventListener("click", async () => {
  const username = usernameInput.value.trim();
  if (!username) return;

  try {
    await invoke("update_username", { username });
    const savedUsername = await invoke("get_username");
    console.log(savedUsername);
  } catch (error) {
    console.error("Failed to update username", error);
  }

  window.location.reload();
});
