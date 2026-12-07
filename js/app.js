// See: docs/decisions/0001-escenas.md
import * as tree from './tree.js?v=20261201-1';
import * as hachi from './hachiware.js?v=20261201-1';
import * as lakeside from './lakeside.js?v=20261201-1';
import * as bridge from './sunset-bridge.js?v=20261202-2';
import * as sanctuary from './sanctuary.js?v=20261206-1';
import { showTreeMusic } from './tree-music.js?v=20261201-1';

let view = 'home';

function deactivateView(name) {
  if (name === 'tree') {
    tree.show(false);
    showTreeMusic(false);
  } else if (name === 'hachiware') {
    hachi.show(false);
  } else if (name === 'lakeside') {
    lakeside.show(false);
  } else if (name === 'bridge') {
    bridge.show(false);
  } else if (name === 'sanctuary') {
    sanctuary.show(false);
  }
}

function activateView(name) {
  if (name === 'tree') {
    tree.show(true);
    showTreeMusic(true);
  } else if (name === 'hachiware') {
    hachi.show(true);
  } else if (name === 'lakeside') {
    lakeside.show(true);
  } else if (name === 'bridge') {
    bridge.show(true);
  } else if (name === 'sanctuary') {
    sanctuary.show(true);
  }
}

window.switchView = function (name) {
  const prev = view;
  if (prev !== name) deactivateView(prev);
  view = name;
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
  activateView(name);
  document.querySelector(name === 'home' ? '#home-title' : '#tab-' + name)?.focus({ preventScroll: true });
};

Object.assign(window, {
  toggleTreePause: tree.pause,
  toggleTreeRotation: tree.toggleRotation,
  restartTree: tree.restart,
  resetTreeCamera: tree.reset,
  takeTreeScreenshot: tree.capture,
  toggleHachiwarePlay: hachi.play,
  restartHachiware: hachi.restart,
  toggleMuteAudio: hachi.mute,
  seekHachiware: hachi.seek,
  takeHachiScreenshot: hachi.capture,
  toggleLakesidePlay: lakeside.play,
  restartLakeside: lakeside.restart,
  toggleLakesideMute: lakeside.mute,
  seekLakeside: lakeside.seek,
  takeLakesideScreenshot: lakeside.capture,
  toggleBridgePause: bridge.pause,
  restartBridge: bridge.restart,
  toggleBridgeMute: bridge.mute,
  seekBridge: bridge.seek,
  takeBridgeScreenshot: bridge.capture,
  toggleBridgeGlow: bridge.toggleGlow,
  addBridgeCar: bridge.addCar,
  boostBridgeBoat: bridge.boostBoat,
  changeBridgeCell: bridge.changeCell,
  sanctuaryJump: sanctuary.jump,
  startSanctuaryGame: sanctuary.startGame,
  toggleSanctuaryControlsOverlay: sanctuary.toggleControlsOverlay,
  sanctuaryInteract: sanctuary.interact,
  sanctuaryRest: sanctuary.rest,
  sanctuaryHint: sanctuary.hint,
  sanctuaryAtmosphere: sanctuary.nextAtmosphere,
  sanctuaryRestartMaze: sanctuary.restartMaze,
  takeSanctuaryScreenshot: sanctuary.capture,
  toggleSanctuaryMusic: sanctuary.toggleMusic,
  toggleSanctuaryMute: sanctuary.toggleMute,
  toggleSanctuarySfx: sanctuary.toggleSfx,
  setSanctuaryMusicMood: sanctuary.setMusicMood,
  openMateoCard: sanctuary.openMateoCard,
  closeMateoCard: sanctuary.closeMateoCard,
  petMateoFromCard: sanctuary.petMateoFromCard,
  toggleFullscreen: () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen(),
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

window.addEventListener('keydown', (e) => {
  if (e.target.closest('input,select,textarea')) return;
  if (e.code === 'Space' && e.target.closest('button,a,summary')) return;
  if (e.key === 'Escape' && view === 'sanctuary' && sanctuary.handleEscape()) return;
  if (['Escape', 'm', 'M', '0'].includes(e.key)) switchView('home');
  if (e.key === '1') switchView('tree');
  if (e.key === '2') switchView('hachiware');
  if (e.key === '3') switchView('lakeside');
  if (e.key === '4') switchView('bridge');
  if (e.key === '5') switchView('sanctuary');
  if (e.code === 'Space') {
    if (view === 'sanctuary') return;
    e.preventDefault();
    if (view === 'tree') tree.pause();
    if (view === 'hachiware') hachi.play();
    if (view === 'lakeside') lakeside.play();
    if (view === 'bridge') bridge.pause();
  }
});

window.addEventListener('pagehide', () => {
  deactivateView(view);
  sanctuary.dispose();
});
