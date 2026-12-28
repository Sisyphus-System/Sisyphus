import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { lancerHorloge, TICK_MS } from "../src/Script/pomodoro-common.js";
import { createPomodoro, startPomodoro } from "../src/Script/pomodoro-state.js";
import { element, installPage, loadScript } from "./helpers/page.js";

const T0 = 1_700_000_000_000;
const KEY = "sisyphus-pomodoro";

console.warn = () => {}; // Node has no Worker global: the fallback clock warns

async function open(script, { local, state, now = T0 } = {}) {
  const rings = [];
  const page = installPage({
    now,
    local,
    session: state ? { [KEY]: JSON.stringify(state) } : {},
    elements: {
      pomoTimer: element(),
      pomoStart: element(),
      pomoPause: element(),
      pomoReset: element(),
      pomoWorkMinutes: element(),
      pomoBreakMinutes: element(),
      "timer-title": element(),
    },
    selectors: { "#kicker .timer-kicker-text": element() },
  });
  page.window.SisyphusAudio = {
    preload() {},
    play: async (...args) => {
      rings.push(args);
    },
  };

  await loadScript(script);
  return { page, rings, stored: () => JSON.parse(page.session.getItem(KEY)), ...page.elements };
}

const running = () => startPomodoro(createPomodoro(60), T0);

describe("pomodoro page", () => {
  it("rings once at the end of a phase, then starts the break", async () => {
    const { page, rings, stored, pomoStart, pomoTimer } = await open("pomodoro.js", {
      local: { pomodoroWorkMinutes: "1", pomodoroBreakMinutes: "2", alarmVolume: "30" },
    });
    assert.equal(pomoTimer.innerText, "01:00");

    await pomoStart.click();
    page.now += 60_000;
    await page.tick();
    await page.tick();
    assert.equal(stored().status, "transition");
    assert.deepEqual(rings, [["/assets/alarm.wav", 0.3, "/assets/alarm.wav"]]);

    page.now += 5_000;
    await page.tick();
    assert.equal(pomoTimer.innerText, "02:00");
    assert.equal(rings.length, 1);
  });

  it("finishes the phase when Pause is clicked right at the deadline", async () => {
    const { page, rings, stored, pomoPause } = await open("pomodoro.js", { state: running() });

    page.now = T0 + 60_000;
    await pomoPause.click();
    await page.tick();

    assert.equal(stored().status, "transition");
    assert.equal(rings.length, 1);
  });

  it("restores the previous duration when the field is left empty", async () => {
    const { page, stored, pomoWorkMinutes: input } = await open("pomodoro.js", {
      local: { pomodoroWorkMinutes: "45" },
    });

    await input.fire("focus");
    for (const typed of ["4", ""]) {
      input.value = typed;
      await input.fire("input");
    }
    await input.fire("change");

    assert.equal(input.value, "45");
    assert.equal(page.local.getItem("pomodoroWorkMinutes"), "45");
    assert.equal(stored().remaining, 45 * 60);
  });

  it("clamps a duration above the maximum", async () => {
    const { pomoWorkMinutes: input } = await open("pomodoro.js");
    await input.fire("focus");
    input.value = "999";
    await input.fire("change");
    assert.equal(input.value, "180");
  });

  it("stays silent once the page has been left", async () => {
    const { page, rings, stored } = await open("pomodoro.js", { state: running() });

    await page.window.fire("pagehide");
    page.now = T0 + 60_000;
    await page.document.fire("visibilitychange");
    await page.tick();

    assert.equal(rings.length, 0);
    assert.equal(stored().status, "running");
  });
});

describe("pomodoro watcher", () => {
  it("rings from another page", async () => {
    const { page, rings, stored } = await open("pomodoro-watcher.js", { state: running() });

    page.now = T0 + 60_000;
    await page.tick();
    await page.tick();

    assert.equal(rings.length, 1);
    assert.equal(stored().status, "transition");
  });

  it("does nothing when no pomodoro was started", async () => {
    const { page, rings } = await open("pomodoro-watcher.js");
    await page.tick();
    assert.equal(rings.length, 0);
    assert.equal(page.session.getItem(KEY), null);
  });
});

describe("pomodoro clock", () => {
  afterEach(() => delete globalThis.Worker);

  it("runs in a worker, and falls back once if the worker fails", () => {
    const page = installPage();
    const workers = [];
    globalThis.Worker = class {
      sent = [];
      constructor(url) {
        this.url = url;
        workers.push(this);
      }
      postMessage(data) {
        this.sent.push(data);
      }
    };

    let ticks = 0;
    lancerHorloge(() => ticks++);
    const [worker] = workers;
    assert.equal(worker.url, "/Script/pomodoro-worker.js");
    assert.deepEqual(worker.sent, [TICK_MS]);
    worker.onmessage({ data: null });
    assert.equal(ticks, 1);
    assert.equal(page.intervals.size, 0);

    worker.onerror(new Error("blocked"));
    worker.onerror(new Error("blocked"));
    assert.equal(page.intervals.size, 1);
  });
});
