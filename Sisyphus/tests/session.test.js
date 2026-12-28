import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  createSession,
  elapsedMs,
  foldSession,
  formatDuration,
  normalizeSession,
  pauseSession,
  RESUME_GRACE_MS,
  resetSession,
  SESSION_HEARTBEAT_MS,
  settleSession,
  SLEEP_GAP_MS,
  startSession,
} from "../src/Script/session.js";

const T0 = 1_700_000_000_000;

describe("elapsedMs", () => {
  it("is zero for a fresh session", () => {
    assert.equal(elapsedMs(createSession(), T0), 0);
  });

  it("derives elapsed time from the wall clock instead of ticks", () => {
    const session = startSession(createSession(), T0);

    assert.equal(elapsedMs(session, T0), 0);
    assert.equal(elapsedMs(session, T0 + 5_000), 5_000);
    assert.equal(elapsedMs(session, T0 + 600_000), 600_000);
  });

  it("freezes while paused and resumes from the banked time", () => {
    const paused = pauseSession(startSession(createSession(), T0), T0 + 600_000);

    assert.equal(paused.running, false);
    assert.equal(elapsedMs(paused, T0 + 900_000), 600_000);
    assert.equal(elapsedMs(startSession(paused, T0 + 900_000), T0 + 900_500), 600_500);
  });

  it("never reports negative time when the clock jumps backwards", () => {
    assert.equal(elapsedMs({ accumulatedMs: 0, startedAt: T0 + 10_000, running: true }, T0), 0);
  });
});

describe("session transitions", () => {
  it("keeps start and pause idempotent", () => {
    const running = startSession(createSession(), T0);
    assert.equal(startSession(running, T0 + 1_000).startedAt, running.startedAt);
    assert.deepEqual(pauseSession(createSession(), T0), createSession());
  });

  it("clears everything on reset", () => {
    const session = resetSession();

    assert.deepEqual(session, { accumulatedMs: 0, startedAt: null, running: false });
    assert.equal(elapsedMs(session, T0 + 5_000), 0);
  });
});

describe("navigation and restart lifecycle", () => {
  it("round-trips through the store without losing time", () => {
    const running = startSession(createSession(), T0);
    const restored = normalizeSession(JSON.parse(JSON.stringify(running)));

    assert.deepEqual(restored, running);
    assert.equal(elapsedMs(restored, T0 + 1_000), 1_000);
  });

  it("continues exactly across an in-process navigation", () => {
    const restored = normalizeSession({ accumulatedMs: 1_000, startedAt: T0, running: true });

    // a navigation inside the same process never settles, so a long stretch on
    // another page keeps counting
    assert.equal(elapsedMs(restored, T0 + 901_000), 902_000);
    assert.equal(settleSession(restored, T0 + 30_000), restored);
  });

  it("banks progress on every heartbeat, including from another page", () => {
    const beat = foldSession(startSession(createSession(), T0), T0 + SESSION_HEARTBEAT_MS);

    assert.deepEqual(beat, {
      accumulatedMs: SESSION_HEARTBEAT_MS,
      startedAt: T0 + SESSION_HEARTBEAT_MS,
      running: true,
    });

    // ten minutes of work checkpointed from a page that has no timer DOM still
    // survives the restart intact
    const checkpoint = foldSession(beat, T0 + 9 * 60_000 + 45_000);
    const afterRestart = settleSession(checkpoint, T0 + 10 * 60_000);

    assert.equal(afterRestart, checkpoint);
    assert.equal(elapsedMs(afterRestart, T0 + 10 * 60_000), 600_000);
  });

  it("caps the unknown gap of a restart at the resume grace", () => {
    const overnight = startSession(createSession(), T0);
    const settled = settleSession(overnight, T0 + 8 * 3_600_000);

    assert.equal(settled.running, true);
    assert.equal(settled.accumulatedMs, RESUME_GRACE_MS);
    assert.equal(elapsedMs(settled, T0 + 8 * 3_600_000 + 1_000), RESUME_GRACE_MS + 1_000);
  });

  it("does not bill a sleep gap detected by the heartbeat", () => {
    const running = startSession(createSession(), T0);
    const afterSleep = foldSession(running, T0 + 8 * 3_600_000, SLEEP_GAP_MS);

    assert.equal(afterSleep.accumulatedMs, RESUME_GRACE_MS);
    assert.equal(afterSleep.startedAt, T0 + 8 * 3_600_000);
    assert.equal(afterSleep.running, true);

    // a normal (even throttled) heartbeat is still credited in full
    const throttled = foldSession(running, T0 + 70_000, SLEEP_GAP_MS);
    assert.equal(throttled.accumulatedMs, 70_000);
  });

  it("does not bill a sleep gap when pausing right after a wake-up", () => {
    const running = startSession(createSession(), T0);

    assert.deepEqual(pauseSession(running, T0 + 8 * 3_600_000, SLEEP_GAP_MS), {
      accumulatedMs: RESUME_GRACE_MS,
      startedAt: null,
      running: false,
    });
    assert.equal(pauseSession(running, T0 + 70_000, SLEEP_GAP_MS).accumulatedMs, 70_000);
  });

  it("leaves paused sessions alone", () => {
    const paused = pauseSession(startSession(createSession(), T0), T0 + 1_000);

    assert.equal(settleSession(paused, T0 + 9_999_999), paused);
    assert.equal(foldSession(paused, T0), paused);
  });
});

describe("normalizeSession", () => {
  it("rejects corrupt payloads from the store", () => {
    assert.deepEqual(normalizeSession(null), createSession());
    assert.deepEqual(normalizeSession({ accumulatedMs: -5, startedAt: "nope", running: true }), {
      accumulatedMs: 0,
      startedAt: null,
      running: false,
    });
  });

  it("does not treat a missing start date as 1970", () => {
    for (const startedAt of [null, undefined]) {
      assert.deepEqual(normalizeSession({ accumulatedMs: 5_000, startedAt, running: true }), {
        accumulatedMs: 5_000,
        startedAt: null,
        running: false,
      });
    }
  });

  it("floors fractional values", () => {
    assert.deepEqual(normalizeSession({ accumulatedMs: 12.7, startedAt: T0, running: true }), {
      accumulatedMs: 12,
      startedAt: T0,
      running: true,
    });
  });
});

describe("formatDuration", () => {
  it("renders zero padded hours, minutes and seconds", () => {
    assert.equal(formatDuration(0), "00:00:00");
    assert.equal(formatDuration(3_661_000), "01:01:01");
    assert.equal(formatDuration(24 * 3_600_000), "24:00:00");
  });
});
