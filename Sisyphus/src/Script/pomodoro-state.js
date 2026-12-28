// État du Pomodoro, indépendant du DOM pour pouvoir être sauvegardé entre deux
// pages et testé. Le temps restant se déduit toujours d'une échéance (endsAt) :
// quand on revient sur la page, on rattrape les phases écoulées entre-temps.
//
// status :
//   "idle"       jamais lancé, ou réinitialisé
//   "running"    décompte en cours jusqu'à endsAt
//   "paused"     décompte figé, `remaining` secondes restantes
//   "transition" message « Temps écoulé ! » jusqu'à resumeAt, puis la phase
//         suivante (déjà inscrite dans phase/remaining) démarre seule
//   "done"       toutes les sessions de travail sont terminées

export const NB_SESSIONS = 3;
export const TRANSITION_MS = 5_000;
export const POMODORO_STORAGE_KEY = "sisyphus-pomodoro";

const STATUSES = new Set(["idle", "running", "paused", "transition", "done"]);
const PHASES = new Set(["work", "break"]);

export function createPomodoro(workSeconds) {
  return {
    phase: "work",
    completed: 0,
    remaining: workSeconds,
    endsAt: null,
    resumeAt: null,
    status: "idle",
  };
}

export function remainingSeconds(state, now = Date.now()) {
  if (state.status !== "running") return state.remaining;
  return Math.max(0, Math.ceil((state.endsAt - now) / 1000));
}

export function startPomodoro(state, now = Date.now()) {
  if (state.status !== "idle" && state.status !== "paused") return state;
  return { ...state, status: "running", endsAt: now + state.remaining * 1000 };
}

export function pausePomodoro(state, now = Date.now()) {
  // Échéance déjà atteinte : la phase est finie, advancePomodoro va la clore.
  // La mettre en pause la figerait à 00:00.
  if (state.status !== "running" || now >= state.endsAt) return state;
  return {
    ...state,
    status: "paused",
    remaining: remainingSeconds(state, now),
    endsAt: null,
  };
}

// Nouvelle durée de travail : appliquée tout de suite seulement au repos.
export function setIdleDuration(state, workSeconds) {
  if (state.status !== "idle") return state;
  return { ...state, remaining: workSeconds };
}

function endPhase(state) {
  const completed = state.phase === "work" ? state.completed + 1 : state.completed;
  return { completed, finished: completed >= NB_SESSIONS };
}

// Fait avancer l'état jusqu'à `now`, en enchaînant autant de phases que
// nécessaire. `ended` = nombre de phases terminées pendant ce rattrapage.
export function advancePomodoro(state, now, durations) {
  let current = state;
  let ended = 0;

  for (;;) {
    if (current.status === "running" && now >= current.endsAt) {
      ended++;
      const { completed, finished } = endPhase(current);

      if (finished) {
        current = {
          ...current,
          completed,
          status: "done",
          remaining: 0,
          endsAt: null,
          resumeAt: null,
        };
        break;
      }

      const phase = current.phase === "work" ? "break" : "work";
      current = {
        ...current,
        phase,
        completed,
        status: "transition",
        remaining: phase === "work" ? durations.work : durations.break,
        endsAt: null,
        resumeAt: current.endsAt + TRANSITION_MS,
      };
      continue;
    }

    if (current.status === "transition" && now >= current.resumeAt) {
      current = {
        ...current,
        status: "running",
        endsAt: current.resumeAt + current.remaining * 1000,
        resumeAt: null,
      };
      continue;
    }

    break;
  }

  return { state: current, ended };
}

// Vrai si le rattrapage depuis `before` n'a terminé qu'une phase, à l'instant :
// l'alarme tombée pendant un changement de page doit encore sonner.
export function endedJustNow(before, ended, now) {
  return ended === 1 && before.status === "running" && now - before.endsAt < TRANSITION_MS;
}

// Valide un état relu depuis le stockage ; null s'il est absent ou corrompu.
export function normalizePomodoro(value) {
  if (!value || typeof value !== "object") return null;
  if (!STATUSES.has(value.status) || !PHASES.has(value.phase)) return null;

  const completed = Math.floor(Number(value.completed));
  const remaining = Math.floor(Number(value.remaining));
  if (!Number.isFinite(completed) || completed < 0) return null;
  if (!Number.isFinite(remaining) || remaining < 0) return null;

  // Number(null) vaut 0 : sans le NaN, une échéance absente passerait pour 1970.
  const endsAt = Number(value.endsAt ?? NaN);
  const resumeAt = Number(value.resumeAt ?? NaN);
  if (value.status === "running" && !Number.isFinite(endsAt)) return null;
  if (value.status === "transition" && !Number.isFinite(resumeAt)) return null;

  return {
    phase: value.phase,
    completed,
    remaining,
    endsAt: value.status === "running" ? endsAt : null,
    resumeAt: value.status === "transition" ? resumeAt : null,
    status: value.status,
  };
}
