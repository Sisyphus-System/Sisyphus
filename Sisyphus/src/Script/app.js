const { invoke } = window.__TAURI__.core;
const { getCurrentWindow } = window.__TAURI__.window;

let languageConfig = null;

function getLanguage() {
  const savedLanguage = localStorage.getItem("sisyphus-language");
  if (savedLanguage && languageConfig.languages[savedLanguage]) {
    return savedLanguage;
  }
  return languageConfig.defaultLanguage;
}

function getTranslation(key) {
  const language = getLanguage();
  return (
    languageConfig.languages[language].translations[key] ??
    languageConfig.languages[languageConfig.defaultLanguage].translations[key] ??
    key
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
}

function translatePage(language = getLanguage()) {
  const dictionary = languageConfig.languages[language].translations;
  const fallback = languageConfig.languages[languageConfig.defaultLanguage].translations;
  const translate = (key) => dictionary[key] ?? fallback[key];
  document.documentElement.lang = language;
  document.title = document.body.dataset.titleKey
    ? translate(document.body.dataset.titleKey)
    : document.title;

  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const translatedText = translate(element.dataset.i18n);
    if (translatedText) element.textContent = translatedText;
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    const translatedText = translate(element.dataset.i18nPlaceholder);
    if (translatedText) element.placeholder = translatedText;
  });
  document.querySelectorAll("[data-i18n-title]").forEach((element) => {
    const translatedText = translate(element.dataset.i18nTitle);
    if (translatedText) element.title = translatedText;
  });
  document.querySelectorAll("[data-i18n-aria-label]").forEach((element) => {
    const translatedText = translate(element.dataset.i18nAriaLabel);
    if (translatedText) element.setAttribute("aria-label", translatedText);
  });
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
      initializeWindowConfig();
    });
  }

  translatePage(language);
}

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

  const language = getLanguage();
  const titleKey = dataset.titleKey;
  const title = titleKey ? getTranslation(titleKey) : dataset.title;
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

async function initializeApp() {
  await loadLanguageConfig();
  initializeTheme();
  initializeLanguage();
  await initializeWindowConfig();
  initializeHomePage();
  initializeUserCreationPage();
  initializeTimer();
}

initializeApp().catch((error) => {
  console.error("Failed to initialize the application", error);
});
