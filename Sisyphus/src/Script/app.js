const { invoke } = window.__TAURI__.core;
const { getCurrentWindow } = window.__TAURI__.window;

const translations = {
  fr: {
    "document.title.welcome": "Bienvenue — Sisyphus",
    "document.title.setup": "Votre prénom — Sisyphus",
    "document.title.timer": "Concentration — Sisyphus",
    "document.title.store": "Boutique — Sisyphus",
    "document.title.settings": "Paramètres — Sisyphus",
    "nav.main": "Navigation principale",
    "nav.store": "Boutique",
    "nav.pomodoro": "Pomodoro",
    "nav.pomodoroSoon": "Pomodoro — bientôt disponible",
    "nav.timer": "Concentration",
    "nav.settings": "Paramètres",
    "welcome.eyebrow": "Votre espace de concentration",
    "welcome.title": "Donnez du rythme à votre concentration",
    "welcome.description": "Avancez à votre rythme, une session après l’autre.",
    "welcome.button": "Commencer",
    "setup.eyebrow": "Pour commencer",
    "setup.title": "Comment souhaitez-vous être appelé·e?",
    "setup.label": "Votre prénom",
    "setup.placeholder": "Ex. Camille",
    "setup.continue": "Continuer",
    "setup.required": "Veuillez saisir votre prénom.",
    "setup.saveError": "Impossible de terminer la configuration :",
    "timer.kicker": "Prenez un instant pour vous",
    "timer.title": "Session de concentration",
    "timer.elapsed": "Temps écoulé",
    "timer.controls": "Commandes du chronomètre",
    "timer.start": "Démarrer",
    "timer.pause": "Pause",
    "timer.reset": "Réinitialiser",
    "timer.startLabel": "Démarrer le chronomètre",
    "timer.pauseLabel": "Mettre le chronomètre en pause",
    "timer.resetLabel": "Réinitialiser le chronomètre",
    "store.eyebrow": "Sisyphus",
    "store.title": "Boutique",
    "store.description": "Retrouvez ici les options de personnalisation de votre espace.",
    "store.soon": "Bientôt disponible",
    "store.comingSoon": "La boutique est en préparation. Vous pourrez bientôt y découvrir de nouvelles façons de personnaliser votre expérience.",
    "store.back": "Retour au chronomètre",
    "settings.eyebrow": "Personnalisation",
    "settings.title": "Paramètres",
    "settings.description": "Ajustez l’apparence de Sisyphus selon vos préférences.",
    "settings.appearance": "Apparence",
    "settings.theme": "Mode sombre",
    "settings.themeDescription": "Conserver le thème sombre dans toute l’application.",
    "settings.preferences": "Préférences",
    "settings.language": "Langue",
    "settings.languageDescription": "Choisissez la langue affichée dans l’application.",
    "settings.notifications": "Notifications de session",
    "settings.notificationsDescription": "Les alertes seront disponibles prochainement.",
    "settings.sound": "Volume sonore",
    "settings.soundDescription": "Le réglage du son sera disponible prochainement.",
  },
  en: {
    "document.title.welcome": "Welcome — Sisyphus",
    "document.title.setup": "Your name — Sisyphus",
    "document.title.timer": "Focus — Sisyphus",
    "document.title.store": "Store — Sisyphus",
    "document.title.settings": "Settings — Sisyphus",
    "nav.main": "Main navigation",
    "nav.store": "Store",
    "nav.pomodoro": "Pomodoro",
    "nav.pomodoroSoon": "Pomodoro — coming soon",
    "nav.timer": "Focus",
    "nav.settings": "Settings",
    "welcome.eyebrow": "Your focus space",
    "welcome.title": "Set the rhythm of your focus",
    "welcome.description": "Move at your own pace, one session at a time.",
    "welcome.button": "Get started",
    "setup.eyebrow": "To get started",
    "setup.title": "What would you like to be called?",
    "setup.label": "Your name",
    "setup.placeholder": "E.g. Camille",
    "setup.continue": "Continue",
    "setup.required": "Please enter your name.",
    "setup.saveError": "Unable to complete setup:",
    "timer.kicker": "Take a moment for yourself",
    "timer.title": "Focus session",
    "timer.elapsed": "Elapsed time",
    "timer.controls": "Timer controls",
    "timer.start": "Start",
    "timer.pause": "Pause",
    "timer.reset": "Reset",
    "timer.startLabel": "Start timer",
    "timer.pauseLabel": "Pause timer",
    "timer.resetLabel": "Reset timer",
    "store.eyebrow": "Sisyphus",
    "store.title": "Store",
    "store.description": "Find personalization options for your space here.",
    "store.soon": "Coming soon",
    "store.comingSoon": "The store is being prepared. New ways to personalize your experience will be available soon.",
    "store.back": "Back to timer",
    "settings.eyebrow": "Personalization",
    "settings.title": "Settings",
    "settings.description": "Adjust Sisyphus appearance to suit your preferences.",
    "settings.appearance": "Appearance",
    "settings.theme": "Dark mode",
    "settings.themeDescription": "Keep the dark theme throughout the application.",
    "settings.preferences": "Preferences",
    "settings.language": "Language",
    "settings.languageDescription": "Choose the language displayed in the application.",
    "settings.notifications": "Session notifications",
    "settings.notificationsDescription": "Alerts will be available soon.",
    "settings.sound": "Sound volume",
    "settings.soundDescription": "Sound settings will be available soon.",
  },
};

function getLanguage() {
  const savedLanguage = localStorage.getItem("sisyphus-language");
  return savedLanguage === "en" ? "en" : "fr";
}

function translatePage(language = getLanguage()) {
  const dictionary = translations[language];
  document.documentElement.lang = language;
  document.title = document.body.dataset.titleKey
    ? dictionary[document.body.dataset.titleKey]
    : document.title;

  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const translatedText = dictionary[element.dataset.i18n];
    if (translatedText) element.textContent = translatedText;
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
    const translatedText = dictionary[element.dataset.i18nPlaceholder];
    if (translatedText) element.placeholder = translatedText;
  });
  document.querySelectorAll("[data-i18n-title]").forEach((element) => {
    const translatedText = dictionary[element.dataset.i18nTitle];
    if (translatedText) element.title = translatedText;
  });
  document.querySelectorAll("[data-i18n-aria-label]").forEach((element) => {
    const translatedText = dictionary[element.dataset.i18nAriaLabel];
    if (translatedText) element.setAttribute("aria-label", translatedText);
  });
}

function initializeLanguage() {
  const language = getLanguage();
  translatePage(language);

  const languageSelect = document.getElementById("language-select");
  if (!languageSelect) return;

  languageSelect.value = language;
  languageSelect.addEventListener("change", () => {
    const selectedLanguage = languageSelect.value === "en" ? "en" : "fr";
    localStorage.setItem("sisyphus-language", selectedLanguage);
    translatePage(selectedLanguage);
    initializeWindowConfig();
  });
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
  const title = titleKey ? translations[language][titleKey] : dataset.title;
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
      input.setCustomValidity(translations[getLanguage()]["setup.required"]);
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
      errorMessage.textContent = `${translations[getLanguage()]["setup.saveError"]} ${String(error)}`;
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

initializeTheme();
initializeLanguage();
initializeWindowConfig();
initializeHomePage();
initializeUserCreationPage();
initializeTimer();
