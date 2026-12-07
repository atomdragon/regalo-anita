// Estado global centralizado de la aplicacion (desacoplado de app.js y sanctuary.js)
// Ver: docs/decisions/0008-estado-global-y-audio-mp3.md

export const MAZE_PHASE_STATES = Object.freeze({
  INTRO_TENSION: 'INTRO_TENSION',
  EXPLORING: 'EXPLORING',
  ALERT_PROXIMITY: 'ALERT_PROXIMITY',
  JUMPSCARE_FAIL: 'JUMPSCARE_FAIL',
  MEW_FOUND: 'MEW_FOUND',
  TRANSITION_TO_SANCTUARY: 'TRANSITION_TO_SANCTUARY',
  SANCTUARY_ACTIVE: 'SANCTUARY_ACTIVE',
});

export function createInitialMazeProgress() {
  return {
    state: MAZE_PHASE_STATES.INTRO_TENSION,
    attempts: 0,
    battery: 100,
    emergencyDim: false,
    flashlightOn: true,
    threatProximity: 0,
    alertActive: false,
    hintCooldown: 0,
    completed: false,
    transitionProgress: 0,
  };
}

export function createInitialAudioState() {
  return {
    playing: false,
    muted: false,
    sfxEnabled: true,
    mood: 'auto',
    activeMood: 'maze',
    tensionLevel: 0,
    sourceMode: 'procedural',
  };
}

export function createInitialSharedState() {
  return {
    activeScene: 'home',
    inputMode: 'keyboard-mouse',
    audioState: createInitialAudioState(),
    mazeProgress: createInitialMazeProgress(),
  };
}

let state = createInitialSharedState();
let subscribers = [];

function snapshot() {
  return {
    activeScene: state.activeScene,
    inputMode: state.inputMode,
    audioState: { ...state.audioState },
    mazeProgress: { ...state.mazeProgress },
  };
}

function notifySubscribers() {
  const snap = snapshot();
  for (const fn of subscribers) {
    fn(snap);
  }
}

export function getSharedState() {
  return snapshot();
}

export function setActiveScene(sceneName) {
  if (!sceneName || state.activeScene === sceneName) return state.activeScene;
  state.activeScene = sceneName;
  notifySubscribers();
  return state.activeScene;
}

export function setInputMode(mode) {
  const normalized = mode === 'touch' ? 'touch' : 'keyboard-mouse';
  if (state.inputMode === normalized) return state.inputMode;
  state.inputMode = normalized;
  notifySubscribers();
  return state.inputMode;
}

export function setAudioState(patch) {
  if (!patch || typeof patch !== 'object') return { ...state.audioState };
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (k in state.audioState && state.audioState[k] !== v) {
      state.audioState[k] = v;
      changed = true;
    }
  }
  if (changed) notifySubscribers();
  return { ...state.audioState };
}

export function setMazeProgress(patch) {
  if (!patch || typeof patch !== 'object') return { ...state.mazeProgress };
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (k in state.mazeProgress && state.mazeProgress[k] !== v) {
      state.mazeProgress[k] = v;
      changed = true;
    }
  }
  if (changed) notifySubscribers();
  return { ...state.mazeProgress };
}

export function updateSharedState(patch) {
  if (!patch || typeof patch !== 'object') return snapshot();
  let changed = false;
  if (typeof patch.activeScene === 'string' && patch.activeScene !== state.activeScene) {
    state.activeScene = patch.activeScene;
    changed = true;
  }
  if (typeof patch.inputMode === 'string') {
    const mode = patch.inputMode === 'touch' ? 'touch' : 'keyboard-mouse';
    if (mode !== state.inputMode) {
      state.inputMode = mode;
      changed = true;
    }
  }
  if (patch.audioState && typeof patch.audioState === 'object') {
    for (const [k, v] of Object.entries(patch.audioState)) {
      if (k in state.audioState && state.audioState[k] !== v) {
        state.audioState[k] = v;
        changed = true;
      }
    }
  }
  if (patch.mazeProgress && typeof patch.mazeProgress === 'object') {
    for (const [k, v] of Object.entries(patch.mazeProgress)) {
      if (k in state.mazeProgress && state.mazeProgress[k] !== v) {
        state.mazeProgress[k] = v;
        changed = true;
      }
    }
  }
  if (changed) notifySubscribers();
  return snapshot();
}

export function resetMazeProgress({ keepCompleted = true, keepAttempts = false } = {}) {
  const prevCompleted = keepCompleted ? state.mazeProgress.completed : false;
  const prevAttempts = keepAttempts ? state.mazeProgress.attempts : 0;
  state.mazeProgress = {
    ...createInitialMazeProgress(),
    completed: prevCompleted,
    attempts: prevAttempts,
  };
  notifySubscribers();
  return { ...state.mazeProgress };
}

export function subscribeSharedState(fn, { immediate = true } = {}) {
  if (typeof fn !== 'function') return () => {};
  subscribers.push(fn);
  if (immediate) fn(snapshot());
  return () => {
    subscribers = subscribers.filter((item) => item !== fn);
  };
}

export function resetSharedStateForTest() {
  state = createInitialSharedState();
  subscribers = [];
}
