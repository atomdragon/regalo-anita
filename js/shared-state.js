// Estado global centralizado de la aplicacion con persistencia local segura
// See: docs/decisions/0008-estado-global-y-audio-mp3.md & 0010-persistencia-salto-y-mobile-first.md

export const STORAGE_KEY = 'rincon-celeste-state-v1';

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
    activeTrackLabel: '',
  };
}

export function createInitialCaveOrnaments() {
  return {
    lightingMode: 'crystal', // 'crystal' | 'moon'
    crystals: {
      sapphire_main: true,
      cyan_star: false,
      pearl_moon: false,
      amethyst_orb: false,
      emerald_moss: false,
      pink_quartz: false,
    },
    orchids: {
      orchid_west: false,
      orchid_east: false,
      orchid_altar: false,
    },
    inspectedIds: [],
  };
}

export function createInitialZenGarden() {
  return {
    sprouts: [],
    rakes: [],
    exploredThemes: [],
    activeTheme: null,
    dedicationUnlocked: false,
  };
}

export function createInitialSharedState() {
  return {
    activeScene: 'home',
    subScene: 'maze', // 'maze' | 'transition' | 'sanctuary' | 'cave' | 'zen'
    inputMode: 'keyboard-mouse',
    mazeCompleted: false,
    mazeUnlockedAt: null,
    audioState: createInitialAudioState(),
    mazeProgress: createInitialMazeProgress(),
    caveOrnaments: createInitialCaveOrnaments(),
    zenGarden: createInitialZenGarden(),
  };
}

let customStorage = null;

export function setStorageAdapter(adapter) {
  customStorage = adapter || null;
}

function resolveStorage() {
  if (customStorage) return customStorage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function safeCloneCave(cave) {
  return {
    lightingMode: cave.lightingMode === 'moon' ? 'moon' : 'crystal',
    crystals: { ...cave.crystals },
    orchids: { ...cave.orchids },
    inspectedIds: [...cave.inspectedIds],
  };
}

function safeCloneZen(zen) {
  return {
    sprouts: zen.sprouts.map((s) => ({ ...s })),
    rakes: zen.rakes.map((stroke) => stroke.map((pt) => ({ ...pt }))),
    exploredThemes: [...zen.exploredThemes],
    activeTheme: zen.activeTheme || null,
    dedicationUnlocked: Boolean(zen.dedicationUnlocked),
  };
}

function persistToStorage() {
  const store = resolveStorage();
  if (!store) return;
  try {
    const payload = {
      version: 1,
      mazeCompleted: Boolean(state.mazeCompleted),
      mazeUnlockedAt: state.mazeUnlockedAt || null,
      caveOrnaments: safeCloneCave(state.caveOrnaments),
      zenGarden: safeCloneZen(state.zenGarden),
    };
    store.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Modo privado o cuota llena: degradar sin interrumpir el juego
  }
}

function hydrateStateFromStorage(base) {
  const store = resolveStorage();
  if (!store) return base;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;

    if (parsed.mazeCompleted === true) {
      base.mazeCompleted = true;
      base.mazeProgress.completed = true;
      base.mazeUnlockedAt = typeof parsed.mazeUnlockedAt === 'string' ? parsed.mazeUnlockedAt : null;
    }
    if (parsed.caveOrnaments && typeof parsed.caveOrnaments === 'object') {
      const c = parsed.caveOrnaments;
      if (c.lightingMode === 'moon' || c.lightingMode === 'crystal') {
        base.caveOrnaments.lightingMode = c.lightingMode;
      }
      if (c.crystals && typeof c.crystals === 'object') {
        for (const k of Object.keys(base.caveOrnaments.crystals)) {
          if (typeof c.crystals[k] === 'boolean') {
            base.caveOrnaments.crystals[k] = c.crystals[k];
          }
        }
      }
      if (c.orchids && typeof c.orchids === 'object') {
        for (const k of Object.keys(base.caveOrnaments.orchids)) {
          if (typeof c.orchids[k] === 'boolean') {
            base.caveOrnaments.orchids[k] = c.orchids[k];
          }
        }
      }
      if (Array.isArray(c.inspectedIds)) {
        base.caveOrnaments.inspectedIds = c.inspectedIds.filter((v) => typeof v === 'string').slice(0, 32);
      }
    }
    if (parsed.zenGarden && typeof parsed.zenGarden === 'object') {
      const z = parsed.zenGarden;
      if (Array.isArray(z.sprouts)) {
        base.zenGarden.sprouts = z.sprouts
          .filter((s) => s && typeof s.theme === 'string' && Number.isFinite(s.xNorm) && Number.isFinite(s.yNorm))
          .slice(0, 28)
          .map((s) => ({
            id: typeof s.id === 'string' ? s.id : `${s.theme}-${Math.random().toString(36).slice(2, 7)}`,
            theme: s.theme,
            xNorm: Math.max(0.05, Math.min(0.95, s.xNorm)),
            yNorm: Math.max(0.08, Math.min(0.92, s.yNorm)),
          }));
      }
      if (Array.isArray(z.rakes)) {
        base.zenGarden.rakes = z.rakes
          .filter((st) => Array.isArray(st) && st.length >= 2)
          .slice(-40)
          .map((st) => st.slice(0, 120).map((pt) => ({
            x: Number(pt.x) || 0,
            y: Number(pt.y) || 0,
          })));
      }
      if (Array.isArray(z.exploredThemes)) {
        base.zenGarden.exploredThemes = [...new Set(z.exploredThemes.filter((t) => typeof t === 'string'))].slice(0, 10);
      }
      if (typeof z.activeTheme === 'string' || z.activeTheme === null) {
        base.zenGarden.activeTheme = z.activeTheme;
      }
      if (typeof z.dedicationUnlocked === 'boolean') {
        base.zenGarden.dedicationUnlocked = z.dedicationUnlocked;
      }
    }
  } catch {
    return createInitialSharedState();
  }
  return base;
}

let state = hydrateStateFromStorage(createInitialSharedState());
let subscribers = [];

function snapshot() {
  return {
    activeScene: state.activeScene,
    subScene: state.subScene,
    inputMode: state.inputMode,
    mazeCompleted: state.mazeCompleted,
    mazeUnlockedAt: state.mazeUnlockedAt,
    audioState: { ...state.audioState },
    mazeProgress: { ...state.mazeProgress },
    caveOrnaments: safeCloneCave(state.caveOrnaments),
    zenGarden: safeCloneZen(state.zenGarden),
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

export function setSubScene(subName) {
  const allowed = ['maze', 'transition', 'sanctuary', 'cave', 'zen'];
  if (!allowed.includes(subName) || state.subScene === subName) return state.subScene;
  state.subScene = subName;
  notifySubscribers();
  return state.subScene;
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

export function markMazeCompleted(unlockedAt = new Date().toISOString()) {
  const nextDate = state.mazeUnlockedAt || unlockedAt;
  const changed = !state.mazeCompleted || state.mazeUnlockedAt !== nextDate || !state.mazeProgress.completed;
  state.mazeCompleted = true;
  state.mazeUnlockedAt = nextDate;
  state.mazeProgress.completed = true;
  if (changed) {
    persistToStorage();
    notifySubscribers();
  }
  return { mazeCompleted: state.mazeCompleted, mazeUnlockedAt: state.mazeUnlockedAt };
}

export function setMazeProgress(patch) {
  if (!patch || typeof patch !== 'object') return { ...state.mazeProgress };
  let changed = false;
  let shouldPersist = false;
  for (const [k, v] of Object.entries(patch)) {
    if (k in state.mazeProgress && state.mazeProgress[k] !== v) {
      state.mazeProgress[k] = v;
      changed = true;
    }
  }
  if (patch.completed === true && !state.mazeCompleted) {
    state.mazeCompleted = true;
    state.mazeUnlockedAt = state.mazeUnlockedAt || new Date().toISOString();
    changed = true;
    shouldPersist = true;
  }
  if (shouldPersist) persistToStorage();
  if (changed) notifySubscribers();
  return { ...state.mazeProgress };
}

export function toggleCaveOrnament(category, id, forceValue) {
  if (category !== 'crystals' && category !== 'orchids') return false;
  const group = state.caveOrnaments[category];
  if (!group || !(id in group)) return false;
  const next = typeof forceValue === 'boolean' ? forceValue : !group[id];
  group[id] = next;
  if (!state.caveOrnaments.inspectedIds.includes(id)) {
    state.caveOrnaments.inspectedIds.push(id);
  }
  persistToStorage();
  notifySubscribers();
  return next;
}

export function markCaveItemInspected(id) {
  if (!id || typeof id !== 'string') return;
  if (!state.caveOrnaments.inspectedIds.includes(id)) {
    state.caveOrnaments.inspectedIds.push(id);
    persistToStorage();
    notifySubscribers();
  }
}

export function setCaveLighting(mode) {
  const next = mode === 'moon' ? 'moon' : 'crystal';
  if (state.caveOrnaments.lightingMode === next) return next;
  state.caveOrnaments.lightingMode = next;
  persistToStorage();
  notifySubscribers();
  return next;
}

export function updateZenGarden(patch) {
  if (!patch || typeof patch !== 'object') return safeCloneZen(state.zenGarden);
  let changed = false;
  if (Array.isArray(patch.sprouts)) {
    state.zenGarden.sprouts = patch.sprouts.slice(0, 28).map((s) => ({ ...s }));
    changed = true;
  }
  if (Array.isArray(patch.rakes)) {
    state.zenGarden.rakes = patch.rakes.slice(-40).map((st) => st.map((pt) => ({ ...pt })));
    changed = true;
  }
  if (Array.isArray(patch.exploredThemes)) {
    state.zenGarden.exploredThemes = [...new Set(patch.exploredThemes)];
    changed = true;
  }
  if ('activeTheme' in patch && state.zenGarden.activeTheme !== patch.activeTheme) {
    state.zenGarden.activeTheme = patch.activeTheme;
    changed = true;
  }
  if (typeof patch.dedicationUnlocked === 'boolean' && state.zenGarden.dedicationUnlocked !== patch.dedicationUnlocked) {
    state.zenGarden.dedicationUnlocked = patch.dedicationUnlocked;
    changed = true;
  }
  if (changed) {
    persistToStorage();
    notifySubscribers();
  }
  return safeCloneZen(state.zenGarden);
}

export function updateSharedState(patch) {
  if (!patch || typeof patch !== 'object') return snapshot();
  let changed = false;
  if (typeof patch.activeScene === 'string' && patch.activeScene !== state.activeScene) {
    state.activeScene = patch.activeScene;
    changed = true;
  }
  if (typeof patch.subScene === 'string' && patch.subScene !== state.subScene) {
    state.subScene = patch.subScene;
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
  const prevCompleted = keepCompleted ? (state.mazeProgress.completed || state.mazeCompleted) : false;
  const prevAttempts = keepAttempts ? state.mazeProgress.attempts : 0;
  state.mazeProgress = {
    ...createInitialMazeProgress(),
    completed: prevCompleted,
    attempts: prevAttempts,
  };
  if (!keepCompleted) {
    state.mazeCompleted = false;
    state.mazeUnlockedAt = null;
    persistToStorage();
  }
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

export function resetSharedStateForTest({ clearStorage = true } = {}) {
  if (clearStorage) {
    const store = resolveStorage();
    try {
      store?.removeItem?.(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  state = clearStorage
    ? createInitialSharedState()
    : hydrateStateFromStorage(createInitialSharedState());
  subscribers = [];
}
