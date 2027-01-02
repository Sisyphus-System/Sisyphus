import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

// i18n.js is a classic script that runs at the end of <body> so translations
// land before the first paint; it is exercised here against stub DOM globals.
const source = readFileSync(
  new URL("../src/Script/i18n.js", import.meta.url),
  "utf8",
);

const config = {
  defaultLanguage: "en",
  languages: {
    en: {
      name: "English",
      translations: {
        "document.title.store": "Store — Sisyphus",
        "nav.store": "Store",
        "settings.language": "Language",
      },
    },
    fr: {
      name: "Français",
      translations: {
        "document.title.store": "Boutique — Sisyphus",
        "nav.store": "Boutique",
        "settings.language": "Langue",
      },
    },
  },
};

function element(dataset) {
  return {
    dataset,
    textContent: "",
    placeholder: "",
    title: "",
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
}

function boot({
  language = null,
  theme = null,
  cached = JSON.stringify(config),
  titleKey = "document.title.store",
} = {}) {
  const values = new Map();
  if (cached !== null) values.set("sisyphus-i18n", cached);
  if (language !== null) values.set("sisyphus-language", language);
  if (theme !== null) values.set("sisyphus-theme", theme);

  const nodes = {
    "[data-i18n]": [
      element({ i18n: "nav.store" }),
      element({ i18n: "missing.key" }),
    ],
    "[data-i18n-placeholder]": [element({ i18nPlaceholder: "nav.store" })],
    "[data-i18n-title]": [element({ i18nTitle: "nav.store" })],
    "[data-i18n-aria-label]": [element({ i18nAriaLabel: "settings.language" })],
  };

  const documentElement = {
    lang: "fr",
    pending: true,
    dataset: titleKey === null ? {} : { titleKey },
    removeAttribute() {
      this.pending = false;
    },
  };

  const document = {
    body: {},
    title: "Sisyphus",
    documentElement,
    querySelectorAll: (selector) => nodes[selector] ?? [],
  };

  const timers = [];
  const sandbox = {
    document,
    console,
    setTimeout: (fn, ms) => timers.push(ms),
    localStorage: {
      getItem: (key) => (values.has(key) ? values.get(key) : null),
      setItem: (key, value) => values.set(key, String(value)),
    },
  };
  sandbox.window = sandbox;

  vm.runInNewContext(source, sandbox);

  return { document, nodes, sandbox, values, timers };
}

describe("i18n.js", () => {
  it("paints the stored language before app.js runs", () => {
    const { document, nodes } = boot({ language: "en" });

    assert.equal(document.documentElement.lang, "en");
    assert.equal(document.title, "Store — Sisyphus");
    assert.equal(nodes["[data-i18n]"][0].textContent, "Store");
    assert.equal(nodes["[data-i18n-placeholder]"][0].placeholder, "Store");
    assert.equal(nodes["[data-i18n-title]"][0].title, "Store");
    assert.equal(
      nodes["[data-i18n-aria-label]"][0].attributes["aria-label"],
      "Language",
    );
  });

  it("falls back to the default language when none is stored", () => {
    const { document, nodes } = boot();

    assert.equal(document.documentElement.lang, "en");
    assert.equal(nodes["[data-i18n]"][0].textContent, "Store");
  });

  it("uses the stored language", () => {
    const { document, nodes } = boot({ language: "fr" });

    assert.equal(document.documentElement.lang, "fr");
    assert.equal(document.title, "Boutique — Sisyphus");
    assert.equal(nodes["[data-i18n]"][0].textContent, "Boutique");
  });

  it("ignores an unknown stored language", () => {
    assert.equal(boot({ language: "de" }).document.documentElement.lang, "en");
  });

  it("leaves the page untouched when nothing is cached yet", () => {
    const { document, nodes } = boot({ cached: null, language: "fr" });

    assert.equal(document.title, "Sisyphus");
    assert.equal(document.documentElement.lang, "fr");
    assert.equal(nodes["[data-i18n]"][0].textContent, "");
  });

  it("survives a corrupt cache", () => {
    assert.equal(boot({ cached: "{not json" }).document.title, "Sisyphus");
  });

  it("applies the stored theme before paint, with or without a cache", () => {
    assert.equal(
      boot({ theme: "light" }).document.documentElement.dataset.theme,
      "light",
    );
    assert.equal(
      boot({ theme: "dark" }).document.documentElement.dataset.theme,
      "dark",
    );
    assert.equal(
      boot({ cached: null }).document.documentElement.dataset.theme,
      "light",
    );
  });

  it("skips keys missing from both dictionaries", () => {
    assert.equal(
      boot({ language: "en" }).nodes["[data-i18n]"][1].textContent,
      "",
    );
  });

  it("caches a freshly loaded config for the next navigation", () => {
    const { sandbox, values } = boot({ cached: null });

    sandbox.window.SisyphusI18n.cache(config);

    assert.deepEqual(JSON.parse(values.get("sisyphus-i18n")), config);
  });
});

describe("i18n.js window title", () => {
  it("hands the translated title to the window before app.js fetches", () => {
    const calls = [];
    const { sandbox } = boot({ language: "fr" });
    sandbox.__TAURI__ = {
      window: {
        getCurrentWindow: () => ({
          setTitle: (title) => {
            calls.push(title);
            return Promise.resolve();
          },
        }),
      },
    };

    vm.runInNewContext(source, sandbox);

    assert.deepEqual(calls, ["Boutique — Sisyphus"]);
  });
});

describe("i18n.js reveal flag", () => {
  it("reveals the page once the cached language is applied", () => {
    const { document } = boot({ language: "en" });

    assert.equal(document.documentElement.pending, false);
  });

  it("keeps the page hidden and schedules a reveal when the cache is cold", () => {
    const timers = [];
    const html = {
      lang: "fr",
      pending: true,
      dataset: { titleKey: "document.title.store" },
      removeAttribute() {
        this.pending = false;
      },
    };
    const document = {
      body: {},
      title: "Sisyphus",
      documentElement: html,
      querySelectorAll: () => [],
    };
    const sandbox = {
      document,
      console,
      setTimeout: (fn, ms) => timers.push(ms),
      localStorage: { getItem: () => null, setItem: () => {} },
    };
    sandbox.window = sandbox;

    vm.runInNewContext(source, sandbox);

    assert.deepEqual(timers, [1500]);
    assert.equal(document.documentElement.pending, true);
    timers.forEach((ms) => assert.equal(ms, 1500));
  });
});
