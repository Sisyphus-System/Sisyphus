// Focus session state. A session is { accumulatedMs, startedAt, running } where
// elapsed time is always derived from timestamps so ticks can never drift or be
// lost while the webview throttles timers in the background.

export const RESUME_GRACE_MS = 60_000;

export function createSession() {
  return { accumulatedMs: 0, startedAt: null, running: false };
}

export function normalizeSession(value) {
  const accumulatedMs = Math.max(0, Math.floor(Number(value?.accumulatedMs) || 0));
  const rawStartedAt = Number(value?.startedAt);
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

export function pauseSession(session, now = Date.now()) {
  if (!session.running) {
    return session;
  }

  return { accumulatedMs: elapsedMs(session, now), startedAt: null, running: false };
}

export function resetSession() {
  return createSession();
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
