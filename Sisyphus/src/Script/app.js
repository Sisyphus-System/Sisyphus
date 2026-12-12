const { invoke } = window.__TAURI__.core;
const { getCurrentWindow } = window.__TAURI__.window;

function initializeTheme() {
  const themeToggle = document.getElementById("dark-mode-toggle");
  const initialTheme =
    localStorage.getItem("sisyphus-theme") === "light" ? "light" : "dark";

  document.documentElement.dataset.theme = initialTheme;
  if (!themeToggle) return;

  themeToggle.checked = initialTheme === "dark";
  themeToggle.addEventListener("change", () => {
    const theme = themeToggle.checked ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("sisyphus-theme", theme);
  });
}

async function initializeMoneyVariable() {
  await invoke("initialize_money_variable");
}

async function initializeWindowConfig() {
  const { dataset } = document.body;
  const currentWindow = getCurrentWindow();
  const isEnabled = (value) => value !== "false";

  await currentWindow.setTitle(dataset.title || "Mon app");
  await currentWindow.setMinimizable(isEnabled(dataset.minimizable));
  await currentWindow.setMaximizable(isEnabled(dataset.maximizable));
  await currentWindow.setClosable(isEnabled(dataset.closable));
}

function initializeHomePage() {
  const getStartedButton = document.getElementById("get-started-button");
  if (!getStartedButton) return;

  initializeMoneyVariable()
    .then(() => console.info("Money variable initialized on app launch"))
    .catch((error) =>
      console.error("Failed to initialize money variable on app launch", error),
    );

  redirectIfUsernameExists();
}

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

function initializeUserCreationPage() {
  const form = document.getElementById("user-creation-form");
  const input = document.getElementById("username-input");
  if (!form || !input) return;

  input.addEventListener("input", (event) => {
    event.currentTarget.setCustomValidity("");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const username = input.value.trim();
    if (!username) {
      input.setCustomValidity("Veuillez saisir votre prénom.");
      input.focus();
      input.reportValidity();
      return;
    }

    input.setCustomValidity("");

    try {
      await initializeMoneyVariable();
      await invoke("save_username", { username });
      window.location.href = "compteur.html";
    } catch (error) {
      const errorMessage = document.getElementById("save-error");
      errorMessage.textContent = `Impossible de terminer la configuration : ${String(error)}`;
      errorMessage.hidden = false;
      console.error("Failed to complete setup", error);
    }
  });
}

function initializeTimer() {
  const timerDisplay = document.getElementById("timer");
  const startButton = document.getElementById("startBtn");
  const pauseButton = document.getElementById("pauseBtn");
  const resetButton = document.getElementById("resetBtn");
  if (!timerDisplay || !startButton || !pauseButton || !resetButton) return;

  let intervalId = null;
  let seconds = 0;

  function update() {
    const hours = Math.floor(seconds / 3600)
      .toString()
      .padStart(2, "0");
    const minutes = Math.floor((seconds % 3600) / 60)
      .toString()
      .padStart(2, "0");
    const remainingSeconds = (seconds % 60).toString().padStart(2, "0");
    timerDisplay.textContent = `${hours}:${minutes}:${remainingSeconds}`;
  }

  startButton.addEventListener("click", () => {
    if (intervalId !== null) return;

    intervalId = setInterval(() => {
      seconds++;
      update();
    }, 1000);
    startButton.disabled = true;
    pauseButton.disabled = false;
  });

  pauseButton.addEventListener("click", () => {
    if (intervalId === null) return;

    clearInterval(intervalId);
    intervalId = null;
    startButton.disabled = false;
    pauseButton.disabled = true;
  });

  resetButton.addEventListener("click", () => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }

    seconds = 0;
    update();
    startButton.disabled = false;
    pauseButton.disabled = true;
  });
}

function sendNotification(title, body) {
  if (Notification.permission === "granted") {
    new Notification(title, { body });
  } else if (Notification.permission !== "denied") {
    Notification.requestPermission().then((permission) => {
      if (permission === "granted") {
        new Notification(title, { body });
      }
    });
  }
}

initializeTheme();
initializeWindowConfig();
initializeHomePage();
initializeUserCreationPage();
initializeTimer();
