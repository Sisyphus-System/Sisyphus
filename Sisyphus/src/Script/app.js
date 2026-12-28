import {
  createSession,
  elapsedMs,
  foldSession,
  formatDuration,
  normalizeSession,
  pauseSession,
  resetSession,
  SESSION_HEARTBEAT_MS,
  settleSession,
  SLEEP_GAP_MS,
  startSession,
} from "./session.js";

const { invoke } = window.__TAURI__.core;
const { getCurrentWindow } = window.__TAURI__.window;

let languageConfig = null;
let refreshUpdaterStatus = null;

function getLanguage() {
  const savedLanguage = localStorage.getItem("sisyphus-language");
  if (savedLanguage && languageConfig.languages[savedLanguage]) {
    return savedLanguage;
  }
  return languageConfig.defaultLanguage;
}

function getTranslation(key, values = null) {
  const language = getLanguage();
  const template =
    languageConfig.languages[language].translations[key] ??
    languageConfig.languages[languageConfig.defaultLanguage].translations[key] ??
    key;

  if (!values) return template;

  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    template,
  );
}

async function loadLanguageConfig() {
  const response = await fetch("/lang.json");
  if (!response.ok) {
    throw new Error(`Failed to load language data: ${response.status}`);
  }

  const config = await response.json();
  if (
    typeof config.defaultLanguage !== "string" ||
    !config.languages ||
    typeof config.languages !== "object" ||
    !config.languages[config.defaultLanguage]
  ) {
    throw new Error("Language data must define a valid defaultLanguage and languages.");
  }

  for (const [code, language] of Object.entries(config.languages)) {
    if (
      typeof language.name !== "string" ||
      !language.translations ||
      typeof language.translations !== "object"
    ) {
      throw new Error(`Language "${code}" must define a name and translations object.`);
    }
  }

  languageConfig = config;
  window.SisyphusI18n.cache(config);
}

function translatePage(language = getLanguage()) {
  window.SisyphusI18n.translatePage(language, languageConfig);
}

function initializeLanguage() {
  const language = getLanguage();
  const languageSelect = document.getElementById("language-select");
  if (languageSelect) {
    languageSelect.replaceChildren(
      ...Object.entries(languageConfig.languages).map(([code, languageInfo]) => {
        const option = document.createElement("option");
        option.value = code;
        option.textContent = languageInfo.name;
        return option;
      }),
    );
    languageSelect.value = language;

    languageSelect.addEventListener("change", () => {
      const selectedLanguage = languageConfig.languages[languageSelect.value]
        ? languageSelect.value
        : languageConfig.defaultLanguage;
      localStorage.setItem("sisyphus-language", selectedLanguage);
      translatePage(selectedLanguage);
      window.SisyphusI18n.ready();
      initializeWindowConfig().catch(reportWindowConfigError);
      refreshUpdaterStatus?.();
    });
  }

  translatePage(language);
  window.SisyphusI18n.ready();
}

function initializeTheme() {
  const themeToggle = document.getElementById("dark-mode-toggle");
  const initialTheme =
    localStorage.getItem("sisyphus-theme") === "dark" ? "dark" : "light";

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

async function initializeUpdater() {
  const checkButton = document.getElementById("check-updates-button");
  const status = document.getElementById("update-status");
  const versionLabel = document.getElementById("update-version");
  const { app, process, updater } = window.__TAURI__ ?? {};
  if (!checkButton || !status || !updater) return;

  let installedVersion = "";
  try {
    installedVersion = await app.getVersion();
    if (versionLabel) versionLabel.textContent = `Sisyphus v${installedVersion}`;
  } catch (error) {
    console.error("Failed to read the installed version", error);
  }

  let pendingUpdate = null;
  let busy = false;
  let statusKey = "settings.updatesDescription";
  let statusValues = {};

  function setStatus(key, values = {}) {
    statusKey = key;
    statusValues = values;
    status.textContent = getTranslation(key, values);
  }

  function render() {
    checkButton.disabled = busy;
    checkButton.textContent = getTranslation(
      pendingUpdate ? "settings.updatesInstall" : "settings.updatesCheck",
    );
  }

  async function checkForUpdate() {
    busy = true;
    setStatus("settings.updatesChecking");
    render();

    try {
      pendingUpdate = await updater.check();
      if (pendingUpdate) {
        setStatus("settings.updatesAvailable", { version: pendingUpdate.version });
      } else {
        setStatus("settings.updatesUpToDate", { version: installedVersion });
      }
    } catch (error) {
      console.error("Failed to check for updates", error);
      setStatus("settings.updatesError", { error: String(error) });
    } finally {
      busy = false;
      render();
    }
  }

  async function installUpdate() {
    busy = true;
    setStatus("settings.updatesInstalling", { version: pendingUpdate.version });
    render();

    let downloaded = 0;
    let total = 0;

    try {
      await pendingUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          setStatus("settings.updatesDownloading", {
            version: pendingUpdate.version,
            progress: 0,
          });
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setStatus("settings.updatesDownloading", {
            version: pendingUpdate.version,
            progress: total > 0 ? Math.floor((downloaded / total) * 100) : 0,
          });
        } else if (event.event === "Finished") {
          setStatus("settings.updatesInstalling", { version: pendingUpdate.version });
        }
      });

      await process.relaunch();
    } catch (error) {
      console.error("Failed to install the update", error);
      setStatus("settings.updatesInstallError", { error: String(error) });
      busy = false;
      render();
    }
  }

  checkButton.addEventListener("click", () => {
    if (busy) return;
    if (pendingUpdate) return installUpdate();
    return checkForUpdate();
  });

  refreshUpdaterStatus = () => {
    status.textContent = getTranslation(statusKey, statusValues);
    render();
  };
}

// Cosmetic settings only: a failure here must never prevent the timer or the
// setup form from being initialized.
function reportWindowConfigError(error) {
  console.error("Failed to configure the window", error);
}

async function initializeWindowConfig() {
  const { dataset } = document.body;
  const currentWindow = getCurrentWindow();
  const isEnabled = (value) => value !== "false";

  const titleKey = document.documentElement.dataset.titleKey;
  const title = titleKey ? getTranslation(titleKey) : document.title;
  await currentWindow.setTitle(title || "Sisyphus");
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
    console.error("Failed to check the saved username from the local database", error);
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
      input.setCustomValidity(getTranslation("setup.required"));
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
      errorMessage.textContent = `${getTranslation("setup.saveError")} ${String(error)}`;
      errorMessage.hidden = false;
      console.error("Failed to complete setup", error);
    }
  });
}

const SESSION_LIVE_KEY = "sisyphus-session-live";

let currentSession = createSession();
let heartbeatId = null;
let sessionLoaded = false;

async function loadSession() {
  try {
    return normalizeSession(await invoke("get_session"));
  } catch (error) {
    console.error("Failed to load the saved session", error);
    // Not an empty session: the next save would overwrite the stored time.
    return null;
  }
}

function saveSession(session) {
  return invoke("save_session", { session }).catch((error) =>
    console.error("Failed to save the session", error),
  );
}

function startHeartbeat() {
  if (heartbeatId !== null) return;

  heartbeatId = setInterval(() => {
    if (!currentSession.running) return;

    currentSession = foldSession(currentSession, Date.now(), SLEEP_GAP_MS);
    saveSession(currentSession);
  }, SESSION_HEARTBEAT_MS);
}

// After a wake-up the display ticker can run before the heartbeat: settle the
// sleep gap first so the timer never shows the hours spent asleep.
function settleSleepGap(now = Date.now()) {
  if (!currentSession.running) return;
  if (now - currentSession.startedAt <= SLEEP_GAP_MS) return;

  currentSession = foldSession(currentSession, now, SLEEP_GAP_MS);
  saveSession(currentSession);
}

function stopHeartbeat() {
  if (heartbeatId === null) return;

  clearInterval(heartbeatId);
  heartbeatId = null;
}

function applySession(next, persist = true) {
  currentSession = next;
  if (persist) saveSession(next);
  if (next.running) startHeartbeat();
  else stopHeartbeat();
}

// Every page keeps the checkpoint alive, not just the timer page, so closing the
// app from the store or the settings cannot turn active minutes into an offline
// gap that `settleSession` then clamps away.
async function initializeSession() {
  const stored = await loadSession();
  if (!stored) return;

  sessionLoaded = true;
  let next = stored;

  if (sessionStorage.getItem(SESSION_LIVE_KEY) !== "1") {
    sessionStorage.setItem(SESSION_LIVE_KEY, "1");
    next = settleSession(stored);
  }

  applySession(next, next !== stored);
}

function initializeTimer() {
  const timerDisplay = document.getElementById("timer");
  const startButton = document.getElementById("startBtn");
  const pauseButton = document.getElementById("pauseBtn");
  const resetButton = document.getElementById("resetBtn");
  if (!timerDisplay || !startButton || !pauseButton || !resetButton) return;

  if (!sessionLoaded) {
    timerDisplay.textContent = "--:--:--";
    for (const button of [startButton, pauseButton, resetButton]) button.disabled = true;
    const sessionError = document.getElementById("session-error");
    if (sessionError) sessionError.hidden = false;
    return;
  }

  let tickerId = null;

  function render() {
    settleSleepGap();
    timerDisplay.textContent = formatDuration(elapsedMs(currentSession));
  }

  function syncControls() {
    startButton.disabled = currentSession.running;
    pauseButton.disabled = !currentSession.running;
  }

  function stopTicker() {
    if (tickerId === null) return;

    clearInterval(tickerId);
    tickerId = null;
  }

  function startTicker() {
    stopTicker();
    tickerId = setInterval(render, 250);
  }

  startButton.addEventListener("click", () => {
    applySession(startSession(currentSession));
    render();
    syncControls();
    startTicker();
  });

  pauseButton.addEventListener("click", () => {
    applySession(pauseSession(currentSession, Date.now(), SLEEP_GAP_MS));
    stopTicker();
    render();
    syncControls();
  });

  resetButton.addEventListener("click", () => {
    applySession(resetSession());
    stopTicker();
    render();
    syncControls();
  });

  document.addEventListener("visibilitychange", render);

  render();
  syncControls();
  if (currentSession.running) {
    startTicker();
  }
}

// Going back can restore a page frozen with an outdated session. Forget it when
// leaving, so it can never overwrite the stored time, then reload on return.
window.addEventListener("pagehide", () => {
  stopHeartbeat();
  currentSession = createSession();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) window.location.reload();
});

async function initializeApp() {
  await loadLanguageConfig();
  initializeTheme();
  initializeLanguage();
  await initializeSession();
  await initializeWindowConfig().catch(reportWindowConfigError);
  initializeHomePage();
  initializeUserCreationPage();
  initializeTimer();
  await initializeUpdater();
}

initializeApp().catch((error) => {
  console.error("Failed to initialize the application", error);
});
