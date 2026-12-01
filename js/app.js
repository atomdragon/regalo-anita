// See: docs/decisions/0001-escenas.md
import * as tree from './tree.js?v=20261201-1';
import * as hachi from './hachiware.js?v=20261201-1';
import * as lakeside from './lakeside.js?v=20261201-1';
import { showTreeMusic } from './tree-music.js?v=20261201-1';

let view = 'home';

window.switchView = function (name) {
  view = name;
  document.body.classList.toggle('home-mode', name === 'home');
  document.querySelectorAll('.view-panel').forEach((p) => {
    p.classList.toggle('active', p.id === 'view-' + name);
  });
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.id === 'tab-' + name);
    if (b.id === 'tab-' + name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  tree.show(name === 'tree');
  showTreeMusic(name === 'tree');
  hachi.show(name === 'hachiware');
  lakeside.show(name === 'lakeside');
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
  if (['Escape', 'm', 'M', '0'].includes(e.key)) switchView('home');
  if (e.key === '1') switchView('tree');
  if (e.key === '2') switchView('hachiware');
  if (e.key === '3') switchView('lakeside');
  if (e.code === 'Space') {
    e.preventDefault();
    if (view === 'tree') tree.pause();
    if (view === 'hachiware') hachi.play();
    if (view === 'lakeside') lakeside.play();
  }
});
