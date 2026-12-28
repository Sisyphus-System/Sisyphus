import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  advancePomodoro,
  createPomodoro,
  endedJustNow,
  NB_SESSIONS,
  normalizePomodoro,
  pausePomodoro,
  remainingSeconds,
  setIdleDuration,
  startPomodoro,
  TRANSITION_MS,
} from "../src/Script/pomodoro-state.js";

const T0 = 1_700_000_000_000;
const DURATIONS = { work: 15 * 60, break: 5 * 60 };

describe("pomodoro state", () => {
  it("counts down from a deadline and freezes while paused", () => {
    const running = startPomodoro(createPomodoro(DURATIONS.work), T0);
    assert.equal(remainingSeconds(running, T0 + 60_000), DURATIONS.work - 60);

    const paused = pausePomodoro(running, T0 + 60_000);
    assert.equal(paused.status, "paused");
    assert.equal(remainingSeconds(paused, T0 + 3_600_000), DURATIONS.work - 60);

    const resumed = startPomodoro(paused, T0 + 120_000);
    assert.equal(remainingSeconds(resumed, T0 + 180_000), DURATIONS.work - 120);
  });

  it("does not freeze a finished phase at zero when pausing", () => {
    const running = startPomodoro(createPomodoro(DURATIONS.work), T0);
    const end = T0 + DURATIONS.work * 1000;

    assert.equal(pausePomodoro(running, end - 1).status, "paused");
    assert.equal(pausePomodoro(running, end), running);
    assert.equal(advancePomodoro(running, end, DURATIONS).state.status, "transition");
  });

  it("survives a round trip through storage", () => {
    const running = startPomodoro(createPomodoro(DURATIONS.work), T0);
    const restored = normalizePomodoro(JSON.parse(JSON.stringify(running)));

    assert.deepEqual(restored, running);
  });

  it("goes through the transition before the break", () => {
    const running = startPomodoro(createPomodoro(DURATIONS.work), T0);
    const end = T0 + DURATIONS.work * 1000;

    const { state, ended } = advancePomodoro(running, end, DURATIONS);
    assert.equal(ended, 1);
    assert.equal(state.status, "transition");
    assert.equal(state.phase, "break");
    assert.equal(state.completed, 1);

    const afterMessage = advancePomodoro(state, end + TRANSITION_MS, DURATIONS).state;
    assert.equal(afterMessage.status, "running");
    assert.equal(remainingSeconds(afterMessage, end + TRANSITION_MS), DURATIONS.break);
  });

  it("catches up the phases that ended while on another page", () => {
    const running = startPomodoro(createPomodoro(DURATIONS.work), T0);
    // travail (15 min) + transition + pause (5 min) + transition + 2 min de travail
    const now = T0 + (20 * 60 + 120) * 1000 + 2 * TRANSITION_MS;

    const { state, ended } = advancePomodoro(running, now, DURATIONS);
    assert.equal(ended, 2);
    assert.equal(state.status, "running");
    assert.equal(state.phase, "work");
    assert.equal(state.completed, 1);
    assert.equal(remainingSeconds(state, now), DURATIONS.work - 120);
  });

  it("only rings on load for a phase that ended during the navigation", () => {
    const running = startPomodoro(createPomodoro(DURATIONS.work), T0);
    const end = T0 + DURATIONS.work * 1000;
    const rings = (now) => endedJustNow(running, advancePomodoro(running, now, DURATIONS).ended, now);

    assert.equal(rings(end - 1), false);
    assert.equal(rings(end + 300), true);
    assert.equal(rings(end + TRANSITION_MS), false);
    assert.equal(rings(end + 3_600_000), false);
  });

  it("stops after the last work session", () => {
    const running = startPomodoro(createPomodoro(DURATIONS.work), T0);
    const { state } = advancePomodoro(running, T0 + 24 * 3_600_000, DURATIONS);

    assert.equal(state.status, "done");
    assert.equal(state.completed, NB_SESSIONS);
  });

  it("only applies a new duration while idle", () => {
    const idle = createPomodoro(DURATIONS.work);
    assert.equal(setIdleDuration(idle, 600).remaining, 600);

    const running = startPomodoro(idle, T0);
    assert.equal(setIdleDuration(running, 600), running);
  });

  it("rejects saved states whose deadline is missing", () => {
    const base = { phase: "work", completed: 0, remaining: 60, endsAt: null, resumeAt: null };
    assert.equal(normalizePomodoro({ ...base, status: "running" }), null);
    assert.equal(normalizePomodoro({ ...base, status: "transition" }), null);
    assert.equal(normalizePomodoro({ ...base, status: "paused" })?.status, "paused");
  });

  it("rejects corrupt saved states", () => {
    assert.equal(normalizePomodoro(null), null);
    assert.equal(normalizePomodoro({ status: "running", phase: "work" }), null);
    assert.equal(normalizePomodoro({ status: "nope", phase: "work", completed: 0, remaining: 1 }), null);
  });
});
