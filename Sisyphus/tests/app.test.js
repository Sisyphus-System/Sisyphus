import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { RESUME_GRACE_MS } from "../src/Script/session.js";
import { element, installPage, loadScript } from "./helpers/page.js";

const languages = JSON.parse(readFileSync(new URL("../src/lang.json", import.meta.url), "utf8"));
const T0 = 1_700_000_000_000;
const HOUR = 3_600_000;
const LIVE = { "sisyphus-session-live": "1" };

console.error = () => {}; // the failed load logs its error on purpose

async function openTimer({ stored, session = LIVE, now = T0, failLoad = false }) {
  const saved = [];
  const appWindow = new Proxy({}, { get: () => async () => {} });
  const page = installPage({
    now,
    session,
    elements: {
      timer: element(),
      startBtn: element(),
      pauseBtn: element(),
      resetBtn: element(),
      "session-error": element({ hidden: true }),
    },
    tauri: {
      core: {
        async invoke(command, args) {
          if (command === "get_session") {
     if (failLoad) throw new Error("database is locked");
     return stored;
          }
          if (command === "save_session") saved.push(args.session);
          return null;
        },
      },
      window: { getCurrentWindow: () => appWindow },
    },
  });
  page.window.SisyphusI18n = { cache() {}, translatePage() {}, ready() {} };
  globalThis.fetch = async () => ({ ok: true, json: async () => languages });

  await loadScript("app.js");
  return { page, saved, ...page.elements };
}

describe("timer page", () => {
  it("starts, counts, pauses and resets", async () => {
    const { page, saved, timer, startBtn, pauseBtn, resetBtn } = await openTimer({
      stored: { accumulatedMs: 0, startedAt: null, running: false },
    });
    assert.equal(timer.textContent, "00:00:00");
    assert.equal(pauseBtn.disabled, true);

    await startBtn.click();
    page.now += 61_000;
    await page.tick();
    assert.equal(timer.textContent, "00:01:01");
    assert.equal(startBtn.disabled, true);

    await pauseBtn.click();
    assert.deepEqual(saved.at(-1), { accumulatedMs: 61_000, startedAt: null, running: false });
    assert.equal(page.intervals.size, 0);

    await resetBtn.click();
    assert.equal(timer.textContent, "00:00:00");
    assert.equal(saved.at(-1).accumulatedMs, 0);
  });

  it("does not bill the night when Pause is the first click after a wake-up", async () => {
    const { page, saved, pauseBtn } = await openTimer({
      stored: { accumulatedMs: 0, startedAt: T0, running: true },
    });

    page.now = T0 + 8 * HOUR;
    await pauseBtn.click();

    assert.deepEqual(saved.at(-1), {
      accumulatedMs: RESUME_GRACE_MS,
      startedAt: null,
      running: false,
    });
  });

  it("caps the time spent closed on the first page of a new launch", async () => {
    const { saved } = await openTimer({
      stored: { accumulatedMs: 5_000, startedAt: T0, running: true },
      session: {},
      now: T0 + 8 * HOUR,
    });

    assert.equal(saved[0].accumulatedMs, 5_000 + RESUME_GRACE_MS);
  });

  it("never overwrites the stored time when it could not be read", async () => {
    const page = await openTimer({ failLoad: true });

    assert.equal(page.timer.textContent, "--:--:--");
    assert.equal(page.startBtn.disabled, true);
    assert.equal(page["session-error"].hidden, false);
    assert.deepEqual(page.saved, []);
  });

  it("reloads a page restored by Back without saving its outdated session", async () => {
    const { page, saved } = await openTimer({
      stored: { accumulatedMs: 0, startedAt: T0, running: true },
    });

    await page.window.fire("pagehide", { persisted: true });
    page.now = T0 + HOUR;
    await page.document.fire("visibilitychange");
    await page.tick();
    await page.window.fire("pageshow", { persisted: true });

    assert.deepEqual(saved, []);
    assert.equal(page.reloads, 1);
  });

  it("does not reload on a normal page load", async () => {
    const { page } = await openTimer({ stored: null });
    await page.window.fire("pageshow", { persisted: false });
    assert.equal(page.reloads, 0);
  });
});
