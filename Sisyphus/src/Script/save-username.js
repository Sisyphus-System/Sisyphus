import { createMoneyVariable } from "./create-money-variable.js";

const { invoke } = window.__TAURI__.core;

async function saveUsername(event) {
  event.preventDefault();
  const input = document.getElementById("username-input");
  const username = input.value.trim();
  if (!username) {
    input.setCustomValidity("Please enter a username.");
    input.focus();
    input.reportValidity();
    return;
  }

  input.setCustomValidity("");

  try {
    await createMoneyVariable();
    await invoke("save_username", { username });
    window.location.href = "compteur.html";
  } catch (error) {
    const errorMessage = document.getElementById("save-error");
    errorMessage.textContent = `Could not complete setup: ${String(error)}`;
    errorMessage.hidden = false;
    console.error("Failed to complete setup", error);
  }
}

document.getElementById("username-input").addEventListener("input", (event) => {
  event.currentTarget.setCustomValidity("");
});

document
  .getElementById("user-creation-form")
  .addEventListener("submit", saveUsername);
