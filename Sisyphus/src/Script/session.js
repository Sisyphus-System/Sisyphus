// Focus session state. A session is { accumulatedMs, startedAt, running } where
// elapsed time is always derived from timestamps so ticks can never drift or be
// lost while the webview throttles timers in the background.

export const RESUME_GRACE_MS = 60_000;
export const SESSION_HEARTBEAT_MS = 15_000;
// A gap this long between two heartbeats means the computer was asleep (or the
// app frozen): background throttling alone delays timers by about a minute.
export const SLEEP_GAP_MS = 5 * 60_000;

export function createSession() {
  return { accumulatedMs: 0, startedAt: null, running: false };
}

export function normalizeSession(value) {
  const accumulatedMs = Math.max(0, Math.floor(Number(value?.accumulatedMs) || 0));
  // Number(null) is 0, which would turn a missing date into January 1970.
  const rawStartedAt = Number(value?.startedAt ?? NaN);
  const startedAt = Number.isFinite(rawStartedAt) ? Math.floor(rawStartedAt) : null;

  if (value?.running === true && startedAt !== null) {
    return { accumulatedMs, startedAt, running: true };
  }

  return { accumulatedMs, startedAt: null, running: false };
}

export function elapsedMs(session, now = Date.now()) {
  if (!session.running || session.startedAt === null) {
    return session.accumulatedMs;
  }

  return session.accumulatedMs + Math.max(0, now - session.startedAt);
}

export function startSession(session, now = Date.now()) {
  if (session.running) {
    return session;
  }

  return { accumulatedMs: session.accumulatedMs, startedAt: now, running: true };
}

// `maxGap` works as in `foldSession`: pausing right after a wake-up, before any
// timer had a chance to run, must not bill the hours spent asleep.
export function pauseSession(session, now = Date.now(), maxGap = Infinity) {
  if (!session.running) {
    return session;
  }

  const { accumulatedMs } = foldSession(session, now, maxGap);
  return { accumulatedMs, startedAt: null, running: false };
}

export function resetSession() {
  return createSession();
}

// A session that was still running when the app was closed must not bill the
// user for the time the app spent offline: cap the unknown gap at `maxGap`.
export function settleSession(session, now = Date.now(), maxGap = RESUME_GRACE_MS) {
  if (!session.running) {
    return session;
  }

  if (now - session.startedAt <= maxGap) {
    return session;
  }

  return { accumulatedMs: session.accumulatedMs + maxGap, startedAt: now, running: true };
}

// Bank the elapsed time and restart the timestamp window, so a crash or a hard
// shutdown loses at most one heartbeat. A gap longer than `maxGap` is treated
// like an offline gap (sleep, hibernation) and only credited `RESUME_GRACE_MS`.
export function foldSession(session, now = Date.now(), maxGap = Infinity) {
  if (!session.running) {
    return session;
  }

  const gap = Math.max(0, now - session.startedAt);
  const credited = gap > maxGap ? Math.min(gap, RESUME_GRACE_MS) : gap;

  return { accumulatedMs: session.accumulatedMs + credited, startedAt: now, running: true };
}

export function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}
