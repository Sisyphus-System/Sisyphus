import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

// title.js is a classic script that runs in <head>, so it is exercised here
// against stub DOM globals rather than imported as a module.
const source = readFileSync(new URL("../src/Script/title.js", import.meta.url), "utf8");
const TITLE_KEY = "document.title.store";

function bootTitle({ titleKey = TITLE_KEY, cache, language = null } = {}) {
  const values = new Map();
  if (cache !== undefined) values.set("sisyphus-titles", cache);
  if (language !== null) values.set("sisyphus-language", language);

  const document = {
    title: "Sisyphus",
    documentElement: { dataset: titleKey === null ? {} : { titleKey } },
  };

  vm.runInNewContext(source, {
    document,
    localStorage: {
      getItem: (key) => (values.has(key) ? values.get(key) : null),
      setItem: (key, value) => values.set(key, String(value)),
    },
  });

  return document.title;
}

const englishCache = JSON.stringify({
  [TITLE_KEY]: { language: "en", title: "Store — Sisyphus" },
});
const frenchCache = JSON.stringify({
  [TITLE_KEY]: { language: "fr", title: "Boutique — Sisyphus" },
});

describe("title.js", () => {
  it("applies the cached title for the selected language before first paint", () => {
    assert.equal(bootTitle({ cache: englishCache, language: "en" }), "Store — Sisyphus");
  });

  it("applies the cached title when no language has been chosen yet", () => {
    assert.equal(bootTitle({ cache: frenchCache }), "Boutique — Sisyphus");
  });

  it("ignores a cache written for another language", () => {
    assert.equal(bootTitle({ cache: frenchCache, language: "en" }), "Sisyphus");
  });

  it("leaves the neutral title when there is no cache entry", () => {
    assert.equal(bootTitle({ cache: JSON.stringify({}), language: "en" }), "Sisyphus");
  });

  it("survives a corrupt cache", () => {
    assert.equal(bootTitle({ cache: "{not json", language: "en" }), "Sisyphus");
  });

  it("does nothing on a page without a title key", () => {
    assert.equal(bootTitle({ titleKey: null, cache: englishCache, language: "en" }), "Sisyphus");
  });
});
