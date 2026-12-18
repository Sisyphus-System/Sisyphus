// Classic script loaded at the end of <body>: it runs before the browser paints
// anything, so the page never flashes the source language of its HTML while
// lang.json is still being fetched by app.js.
(() => {
  const CONFIG_KEY = "sisyphus-i18n";
  const LANGUAGE_KEY = "sisyphus-language";
  const THEME_KEY = "sisyphus-theme";
  const REVEAL_TIMEOUT_MS = 1500;

  const bindings = [
    ["[data-i18n]", "i18n", "textContent"],
    ["[data-i18n-placeholder]", "i18nPlaceholder", "placeholder"],
    ["[data-i18n-title]", "i18nTitle", "title"],
    ["[data-i18n-aria-label]", "i18nAriaLabel", "aria-label"],
  ];

  function storedTheme() {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  }

  function translatePage(language, config) {
    const languages = config.languages;
    const current = languages[language] ?? languages[config.defaultLanguage];
    const fallback = languages[config.defaultLanguage].translations;
    const translate = (key) => current.translations[key] ?? fallback[key];

    document.documentElement.lang = language;
    document.documentElement.dataset.theme = storedTheme();

    for (const [selector, datasetKey, property] of bindings) {
      document.querySelectorAll(selector).forEach((element) => {
        const value = translate(element.dataset[datasetKey]);
        if (!value) return;

        if (property === "aria-label") element.setAttribute(property, value);
        else element[property] = value;
      });
    }

    const titleKey = document.documentElement.dataset.titleKey;
    const title = titleKey ? translate(titleKey) : document.title;
    if (title) document.title = title;

    return language;
  }

  function cache(config) {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch (error) {
      console.warn("Failed to cache the language data", error);
    }
  }

  function ready() {
    document.documentElement.removeAttribute("data-i18n-pending");
  }

  // app.js only reaches setTitle after its lang.json fetch, so the OS title bar
  // would keep the previous page name for that whole gap. The correct title is
  // already known here, so hand it over as early as possible.
  function applyWindowTitle() {
    try {
      window.__TAURI__?.window
        .getCurrentWindow()
        .setTitle(document.title)
        .catch((error) => console.warn("Failed to set the window title", error));
    } catch (error) {
      console.warn("Failed to set the window title", error);
    }
  }

  function boot() {
    try {
      let config = null;
      try {
        config = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "null");
      } catch {
        config = null;
      }

      if (!config?.languages?.[config.defaultLanguage]) return;

      const stored = localStorage.getItem(LANGUAGE_KEY);
      const language = stored && config.languages[stored] ? stored : config.defaultLanguage;
      translatePage(language, config);
      ready();
      applyWindowTitle();
    } finally {
      // never leave a blank window behind, whatever happened above
      setTimeout(ready, REVEAL_TIMEOUT_MS);
    }
  }

  window.SisyphusI18n = { translatePage, cache, ready };

  document.documentElement.dataset.theme = storedTheme();
  if (document.body) boot();
})();
