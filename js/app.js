// See: docs/decisions/0001-escenas.md, 0007-vendor-three-y-carga.md & 0008-estado-global-y-audio-mp3.md
import {
  getSharedState,
  setActiveScene,
  setInputMode,
} from './shared-state.js?v=20261207-1';

const SCENE_LOADERS = {
  tree: () => import('./tree.js?v=20261207-1'),
  hachiware: () => import('./hachiware.js?v=20261207-1'),
  lakeside: () => import('./lakeside.js?v=20261207-1'),
  bridge: () => import('./sunset-bridge.js?v=20261207-1'),
  sanctuary: () => import('./sanctuary.js?v=20261207-1'),
};

const loadedModules = new Map();
let treeMusicMod = null;
let view = 'home';
let switchSeq = 0;

async function ensureScene(name) {
  if (!SCENE_LOADERS[name]) return null;
  if (!loadedModules.has(name)) {
    const mod = await SCENE_LOADERS[name]();
    loadedModules.set(name, mod);
  }
  if (name === 'tree' && !treeMusicMod) {
    treeMusicMod = await import('./tree-music.js?v=20261207-1');
  }
  return loadedModules.get(name);
}

function getLoadedScene(name) {
  return loadedModules.get(name) || null;
}

function stopStrayAudioElements() {
  for (const sel of ['#tree-music-audio', '#hachiware-audio', '#lakeside-audio', '#bridge-audio']) {
    const el = document.querySelector(sel);
    if (el && !el.paused) el.pause();
  }
}

function deactivateView(name) {
  stopStrayAudioElements();
  const mod = getLoadedScene(name);
  if (!mod) return;
  if (name === 'tree') {
    mod.show?.(false);
    treeMusicMod?.showTreeMusic(false);
    mod.dispose?.();
  } else if (name === 'sanctuary') {
    mod.show?.(false);
    mod.dispose?.();
  } else {
    mod.show?.(false);
  }
}

function activateView(name, mod) {
  if (!mod) return;
  const shared = getSharedState();
  if (name === 'tree') {
    mod.mount?.(document.querySelector('#tree-stage'), shared);
    mod.show?.(true);
    treeMusicMod?.showTreeMusic(true);
  } else if (name === 'sanctuary') {
    mod.mount?.(document.querySelector('#view-sanctuary'), shared);
    mod.show?.(true);
  } else if (name === 'bridge') {
    mod.mount?.(document.querySelector('#view-bridge'), shared);
    mod.show?.(true);
  } else {
    mod.show?.(true);
  }
}

window.switchView = async function (name) {
  const token = ++switchSeq;
  const prev = view;
  if (prev !== name) deactivateView(prev);
  view = name;
  setActiveScene(name);

  document.body.classList.toggle('home-mode', name === 'home');
  document.body.classList.toggle('sanctuary-mode', name === 'sanctuary');
  document.querySelectorAll('.view-panel').forEach((p) => {
    p.classList.toggle('active', p.id === 'view-' + name);
  });
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.id === 'tab-' + name);
    if (b.id === 'tab-' + name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });

  if (name !== 'home') {
    const mod = await ensureScene(name);
    if (token !== switchSeq || view !== name) return;
    activateView(name, mod);
  }

  document.querySelector(name === 'home' ? '#home-title' : '#tab-' + name)?.focus({ preventScroll: true });
};

function callScene(name, fnName, ...args) {
  const mod = getLoadedScene(name);
  if (mod && typeof mod[fnName] === 'function') {
    return mod[fnName](...args);
  }
  return ensureScene(name).then((m) => m?.[fnName]?.(...args));
}

Object.assign(window, {
  toggleTreePause: () => callScene('tree', 'pause'),
  toggleTreeRotation: () => callScene('tree', 'toggleRotation'),
  restartTree: () => callScene('tree', 'restart'),
  resetTreeCamera: () => callScene('tree', 'reset'),
  takeTreeScreenshot: () => callScene('tree', 'capture'),
  toggleHachiwarePlay: () => callScene('hachiware', 'play'),
  restartHachiware: () => callScene('hachiware', 'restart'),
  toggleMuteAudio: () => callScene('hachiware', 'mute'),
  seekHachiware: (v) => callScene('hachiware', 'seek', v),
  takeHachiScreenshot: () => callScene('hachiware', 'capture'),
  toggleLakesidePlay: () => callScene('lakeside', 'play'),
  restartLakeside: () => callScene('lakeside', 'restart'),
  toggleLakesideMute: () => callScene('lakeside', 'mute'),
  seekLakeside: (v) => callScene('lakeside', 'seek', v),
  takeLakesideScreenshot: () => callScene('lakeside', 'capture'),
  toggleBridgePause: () => callScene('bridge', 'pause'),
  restartBridge: () => callScene('bridge', 'restart'),
  toggleBridgeMute: () => callScene('bridge', 'mute'),
  seekBridge: (v) => callScene('bridge', 'seek', v),
  takeBridgeScreenshot: () => callScene('bridge', 'capture'),
  toggleBridgeGlow: () => callScene('bridge', 'toggleGlow'),
  addBridgeCar: () => callScene('bridge', 'addCar'),
  boostBridgeBoat: () => callScene('bridge', 'boostBoat'),
  changeBridgeCell: (d) => callScene('bridge', 'changeCell', d),
  sanctuaryJump: () => callScene('sanctuary', 'jump'),
  startSanctuaryGame: () => callScene('sanctuary', 'startGame'),
  enterSanctuaryDirect: () => callScene('sanctuary', 'enterSanctuaryDirect'),
  enterCaveDirect: () => callScene('sanctuary', 'enterCaveDirect'),
  enterZenDirect: () => callScene('sanctuary', 'enterZenDirect'),
  enterShipDirect: () => callScene('sanctuary', 'enterShipDirect'),
  returnToSanctuary: () => callScene('sanctuary', 'returnToSanctuary'),
  caveInspect: () => callScene('sanctuary', 'caveInspect'),
  caveToggleLighting: () => callScene('sanctuary', 'caveToggleLighting'),
  shipInspect: () => callScene('sanctuary', 'shipInspect'),
  shipOpenDedicationModal: () => callScene('sanctuary', 'shipOpenDedicationModal'),
  shipCloseDedicationModal: () => callScene('sanctuary', 'shipCloseDedicationModal'),
  shipOpenLetterModal: () => callScene('sanctuary', 'shipOpenLetterModal'),
  shipCloseLetterModal: () => callScene('sanctuary', 'shipCloseLetterModal'),
  shipToggleDeck: () => callScene('sanctuary', 'shipToggleDeck'),
  zenSelectTool: (t) => callScene('sanctuary', 'zenSelectTool', t),
  zenSelectTheme: (t) => callScene('sanctuary', 'zenSelectTheme', t),
  zenClearSand: () => callScene('sanctuary', 'zenClearSand'),
  zenToggleAudio: () => callScene('sanctuary', 'zenToggleAudio'),
  zenNextQueenTrack: () => callScene('sanctuary', 'zenNextQueenTrack'),
  zenOpenDedication: () => callScene('sanctuary', 'zenOpenDedication'),
  zenCloseDedication: () => callScene('sanctuary', 'zenCloseDedication'),
  gardenSetTimeOfDay: (m) => callScene('sanctuary', 'gardenSetTimeOfDay', m),
  gardenSelectTool: (t) => callScene('sanctuary', 'gardenSelectTool', t),
  gardenSelectRecord: (r) => callScene('sanctuary', 'gardenSelectRecord', r),
  gardenToggleAudio: () => callScene('sanctuary', 'gardenToggleAudio'),
  gardenOpenVinylModal: () => callScene('sanctuary', 'gardenOpenVinylModal'),
  gardenCloseVinylModal: () => callScene('sanctuary', 'gardenCloseVinylModal'),
  gardenOpenNoteModal: () => callScene('sanctuary', 'gardenOpenNoteModal'),
  gardenCloseNoteModal: () => callScene('sanctuary', 'gardenCloseNoteModal'),
  gardenInspect: () => callScene('sanctuary', 'gardenInspect'),
  toggleSanctuaryControlsOverlay: () => callScene('sanctuary', 'toggleControlsOverlay'),
  sanctuaryInteract: () => callScene('sanctuary', 'interact'),
  sanctuaryRest: () => callScene('sanctuary', 'rest'),
  sanctuaryHint: () => callScene('sanctuary', 'hint'),
  sanctuaryAtmosphere: () => callScene('sanctuary', 'nextAtmosphere'),
  sanctuaryRestartMaze: () => callScene('sanctuary', 'restartMaze'),
  sanctuaryToggleFlashlight: () => callScene('sanctuary', 'toggleFlashlight'),
  takeSanctuaryScreenshot: () => callScene('sanctuary', 'capture'),
  toggleSanctuaryMusic: () => callScene('sanctuary', 'toggleMusic'),
  toggleSanctuaryMute: () => callScene('sanctuary', 'toggleMute'),
  toggleSanctuarySfx: () => callScene('sanctuary', 'toggleSfx'),
  setSanctuaryMusicMood: (m) => callScene('sanctuary', 'setMusicMood', m),
  openMateoCard: () => callScene('sanctuary', 'openMateoCard'),
  closeMateoCard: () => callScene('sanctuary', 'closeMateoCard'),
  petMateoFromCard: () => callScene('sanctuary', 'petMateoFromCard'),
  toggleFullscreen: () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen(),
  toggleCRT: () => {
    const on = document.body.classList.toggle('crt');
    const btn = document.getElementById('crt-btn');
    if (btn) btn.textContent = on ? 'CRT: ON' : 'CRT: OFF';
  },
  toggleHomeSnow: (b) => {
    const p = document.body.classList.toggle('snow-paused');
    b.setAttribute('aria-pressed', p);
    b.textContent = p ? 'Reanudar nieve' : 'Pausar nieve';
  },
});

const snow = document.querySelector('.home-snow');
for (let i = 0; i < 48; i++) {
  const f = document.createElement('span');
  f.className = 'snowflake';
  f.style.cssText = `--left:${(i * 37.7) % 100}%;--size:${3 + (i % 5)}px;--opacity:.6;--duration:${10 + (i % 11)}s;--delay:-${i % 21}s;--drift:40px`;
  snow.append(f);
}

window.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.pointerType === 'pen') {
    setInputMode('touch');
  } else {
    setInputMode('keyboard-mouse');
  }
}, { passive: true });

window.addEventListener('keydown', (e) => {
  setInputMode('keyboard-mouse');
  if (e.target.closest('input,select,textarea')) return;
  if (e.code === 'Space' && e.target.closest('button,a,summary')) return;
  if (e.key === 'Escape' && view === 'sanctuary' && getLoadedScene('sanctuary')?.handleEscape?.()) return;
  if (['Escape', 'm', 'M', '0'].includes(e.key)) window.switchView('home');
  if (e.key === '1') window.switchView('tree');
  if (e.key === '2') window.switchView('hachiware');
  if (e.key === '3') window.switchView('lakeside');
  if (e.key === '4') window.switchView('bridge');
  if (e.key === '5') window.switchView('sanctuary');
  if (e.code === 'Space') {
    if (view === 'sanctuary') return;
    e.preventDefault();
    if (view === 'tree') getLoadedScene('tree')?.pause?.();
    if (view === 'hachiware') getLoadedScene('hachiware')?.play?.();
    if (view === 'lakeside') getLoadedScene('lakeside')?.play?.();
    if (view === 'bridge') getLoadedScene('bridge')?.pause?.();
  }
});

window.addEventListener('pagehide', () => {
  deactivateView(view);
  for (const mod of loadedModules.values()) {
    mod?.dispose?.();
  }
});
