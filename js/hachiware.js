// See: docs/decisions/0001-escenas.md and docs/decisions/0002-ascii-source.md
import { createAsciiPlayer } from './ascii-player.js?v=20261201-1';

let cues = [];
let currentCue = null;
let currentMode = null;

function glyphs(container, cue, language = 'jp') {
  container.replaceChildren();
  for (const token of language === 'es' ? cue.esTokens : cue.tokens) {
    const span = document.createElement('span');
    span.className = 'karaoke-char';
    span.textContent = token.text;
    span.dataset.start = token.start;
    span.dataset.end = token.end;
    container.append(span);
  }
}

function captions(active = false) {
  const time = player.audio.currentTime;
  const cue = cues.find((c) => time >= c.start && time < c.end);
  const mode = document.querySelector('#caption-mode').value;
  const box = document.querySelector('#lyrics-box');
  box.dataset.mode = mode;

  if (cue !== currentCue || mode !== currentMode) {
    const jp = document.querySelector('#caption-jp');
    const es = document.querySelector('#caption-es');
    jp.replaceChildren();
    es.textContent = '';
    if (cue) {
      if (['both', 'jp'].includes(mode)) glyphs(jp, cue);
      if (['both', 'es'].includes(mode)) glyphs(es, cue, 'es');
    }
    box.querySelectorAll('.lyric-item').forEach((b) => {
      const selected = Number(b.dataset.start) === cue?.start;
      b.classList.toggle('active', selected);
      if (selected) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    if (cue !== currentCue && cue && active) {
      const row = box.querySelector('.active');
      if (row) {
        const r = row.getBoundingClientRect();
        const v = box.getBoundingClientRect();
        box.scrollTo({
          top: box.scrollTop + r.top - v.top - box.clientHeight / 2 + r.height / 2,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'instant'
            : 'smooth',
        });
      }
    }
    currentCue = cue;
    currentMode = mode;
  }

  document.querySelectorAll('.karaoke-char').forEach((span) => {
    const a = Number(span.dataset.start);
    const b = Number(span.dataset.end);
    const percent =
      b > a ? Math.max(0, Math.min(100, ((time - a) / (b - a)) * 100)) : time >= b ? 100 : 0;
    span.style.setProperty('--sung', `${percent}%`);
  });
}

const player = createAsciiPlayer({
  audioSelector: '#hachiware-audio',
  canvasSelector: '#hachi-canvas',
  statusSelector: '#hachi-status',
  videoSrc: 'video/hachiware.mp4',
  crop: { x: 0, y: 24, width: 720, height: 800 },
  loopDuration: 25,
  fallbackDuration: 87.4,
  playBtnSelectors: ['#hachi-play-btn', '#hachi-canvas-play-btn'],
  muteBtnSelector: '#hachi-mute-btn',
  timeSelector: '#hachi-current-time',
  durationSelector: '#hachi-duration',
  seekSelector: '#hachi-seek',
  downloadName: 'hachiware-ascii.png',
  onUpdate: ({ active }) => captions(active),
  onPause: () => {
    const box = document.querySelector('#lyrics-box');
    box.scrollTo({ top: box.scrollTop, behavior: 'instant' });
  },
});

export const { show, play, restart, seek, mute, capture, dispose } = player;
export function mount() { return show(true); }

document.querySelector('#caption-mode').addEventListener('change', () => captions(true));

// System volume remains in the phone's media output path; do not attenuate with a second slider.
async function loadLyrics() {
  try {
    const response = await fetch('subtitles/hitorigotsu-karaoke.json');
    if (!response.ok) throw Error('Letra no disponible');
    cues = await response.json();
    const box = document.querySelector('#lyrics-box');
    box.replaceChildren();
    for (const cue of cues) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lyric-item';
      b.dataset.start = cue.start;
      b.setAttribute('aria-label', `${cue.jp} — ${cue.es}`);
      const jp = document.createElement('span');
      jp.className = 'karaoke-jp';
      jp.lang = 'ja';
      glyphs(jp, cue);
      const es = document.createElement('span');
      es.className = 'karaoke-es';
      glyphs(es, cue, 'es');
      b.append(jp, es);
      b.onclick = () => seek(cue.start);
      box.append(b);
    }
    captions(false);
  } catch {
    const box = document.querySelector('#lyrics-box');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'action-btn';
    retry.textContent = 'Volver a cargar la letra';
    retry.onclick = loadLyrics;
    box.replaceChildren(retry);
  }
}

loadLyrics();
