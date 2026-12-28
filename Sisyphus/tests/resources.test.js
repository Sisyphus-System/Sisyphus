import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const read = (...path) => readFileSync(join(root, ...path), "utf8");
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);

const pages = readdirSync(root).filter((file) => file.endsWith(".html"));
const scripts = readdirSync(join(root, "Script"));
const { defaultLanguage, languages } = JSON.parse(read("lang.json"));
const reference = languages[defaultLanguage].translations;
const placeholders = (text) => all(text, /\{(\w+)\}/g).sort();

describe("translations", () => {
  it("define the same keys and placeholders in every language", () => {
    for (const [code, { translations }] of Object.entries(languages)) {
      assert.deepEqual(Object.keys(translations).sort(), Object.keys(reference).sort(), code);
      for (const [key, text] of Object.entries(translations)) {
        assert.ok(text.trim(), `${code}: ${key} is empty`);
        assert.deepEqual(placeholders(text), placeholders(reference[key]), `${code}: ${key}`);
      }
    }
  });

  it("cover every key used by the pages and scripts", () => {
    const used = [
      ...pages.flatMap((page) =>
        all(read(page), /data-(?:i18n(?:-placeholder|-title|-aria-label)?|title-key)="([^"]+)"/g),
      ),
      ...scripts.flatMap((script) =>
        all(read("Script", script), /"((?:settings|setup|timer|pomodoro)\.[\w.-]+)"/g),
      ),
    ];
    assert.ok(used.length > 50);
    assert.deepEqual([...new Set(used)].filter((key) => !(key in reference)), []);
  });
});

describe("pages", () => {
  for (const page of pages) {
    it(`${page} only references existing files and ids`, () => {
      const html = read(page);
      const ids = all(html, /\sid="([^"]+)"/g);
      assert.equal(new Set(ids).size, ids.length, "duplicate id");

      for (const path of all(html, /\s(?:src|href)="\/([^"]+)"/g)) {
        assert.ok(existsSync(join(root, path)), path);
      }
      const targets = all(html, /\s(?:for|aria-labelledby|aria-describedby)="([^"]+)"/g);
      for (const id of targets.flatMap((value) => value.split(/\s+/))) {
        assert.ok(ids.includes(id), `#${id}`);
      }
    });
  }
});

describe("normalize-artifact-names", () => {
  it("renames the architectures and keeps the signatures next to their files", () => {
    const directory = mkdtempSync(join(tmpdir(), "sisyphus-artifacts-"));
    try {
      for (const file of [
        "Sisyphus_1.0.0_x64-setup.exe",
        "Sisyphus_1.0.0_x64-setup.exe.sig",
        "Sisyphus_1.0.0_aarch64.AppImage",
        "Sisyphus_1.0.0_amd64.AppImage",
      ]) {
        writeFileSync(join(directory, file), "");
      }
      const script = fileURLToPath(
        new URL("../scripts/normalize-artifact-names.mjs", import.meta.url),
      );
      const result = spawnSync(process.execPath, [script, directory], { encoding: "utf8" });

      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(readdirSync(directory).sort(), [
        "Sisyphus_1.0.0_amd64-setup.exe",
        "Sisyphus_1.0.0_amd64-setup.exe.sig",
        "Sisyphus_1.0.0_amd64.AppImage",
        "Sisyphus_1.0.0_arm64.AppImage",
      ]);
    } finally {
      rmSync(directory, { recursive: true });
    }
  });
});
