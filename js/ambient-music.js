// Sintetizador offline de musica ambiental + mezcla .mp3 normalizada con ducking (Web Audio API)
// See: docs/decisions/0008-estado-global-y-audio-mp3.md, 0011-cueva-zafiros-primera-persona.md & 0013-vivero-3d-ana.md
import { setAudioState } from './shared-state.js?v=20261207-1';

const NOTE_HZ = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51, G6: 1567.98,
};

export const VINYL_TRACKS = Object.freeze({
  'magical-ambient': {
    id: 'magical-ambient',
    label: '✨ Brisa Mágica del Vivero',
    shortLabel: 'Brisa Mágica',
    artist: 'Celesta & Arpa Ambiental',
    color: '#38bdf8',
    accent: '#bae6fd',
    src: null,
    art: null,
    trim: 1.0,
  },
  hitorigotsu: {
    id: 'hitorigotsu',
    label: '🐱 Hitorigotsu · Chiikawa & Hachiware',
    shortLabel: 'Hitorigotsu',
    artist: 'Chiikawa & Hachiware',
    color: '#7dd3fc',
    accent: '#e0f2fe',
    src: 'music/hitorigotsu.mp3',
    art: 'images/hachiware-flores.jpeg',
    trim: 0.72,
  },
  'spread-your-wings': {
    id: 'spread-your-wings',
    label: '👑 Spread Your Wings · Queen',
    shortLabel: 'Spread Your Wings',
    artist: 'Queen',
    color: '#fbbf24',
    accent: '#fef08a',
    src: 'music/spread-your-wings.mp3',
    art: 'images/sprites/queen_vinyl.png',
    trim: 0.56,
  },
  'under-pressure': {
    id: 'under-pressure',
    label: '⚡ Under Pressure · Queen & Bowie',
    shortLabel: 'Under Pressure',
    artist: 'Queen & David Bowie',
    color: '#f59e0b',
    accent: '#fde68a',
    src: 'music/under-pressure.mp3',
    art: 'images/sprites/queen_vinyl.png',
    trim: 0.50,
  },
  morat: {
    id: 'morat',
    label: '🌑 Eclipse Solar · Morat',
    shortLabel: 'Eclipse Solar',
    artist: 'Morat',
    color: '#fb923c',
    accent: '#fed7aa',
    src: 'music/eclipse-solar.mp3',
    art: null,
    trim: 0.56,
  },
  kpop: {
    id: 'kpop',
    label: '🪩 Destellos Pastel · K-pop',
    shortLabel: 'Destellos K-pop',
    artist: 'K-pop',
    color: '#f472b6',
    accent: '#fbcfe8',
    src: 'music/kpop-motif.mp3',
    art: null,
    trim: 0.74,
  },
});

export const VINYL_TRACK_ALIASES = Object.freeze({
  queen: 'spread-your-wings',
  celeste: 'magical-ambient',
  chiikawa: 'hitorigotsu',
  'queen-wings': 'spread-your-wings',
  'queen-pressure': 'under-pressure',
});

export function resolveVinylTrack(trackId = 'magical-ambient') {
  const canonical = VINYL_TRACK_ALIASES[trackId] || trackId;
  return VINYL_TRACKS[canonical] || VINYL_TRACKS['magical-ambient'];
}

export const ZEN_TRACKS = Object.freeze({
  celeste: { ...VINYL_TRACKS['magical-ambient'], id: 'celeste' },
  chiikawa: { ...VINYL_TRACKS.hitorigotsu, id: 'chiikawa' },
  'queen-wings': { ...VINYL_TRACKS['spread-your-wings'], id: 'queen-wings' },
  'queen-pressure': { ...VINYL_TRACKS['under-pressure'], id: 'queen-pressure' },
  morat: { ...VINYL_TRACKS.morat },
  kpop: { ...VINYL_TRACKS.kpop },
});

// Progresiones suaves
const MAZE_CHORDS = [
  ['D3', 'A3', 'Fs4', 'E5'],
  ['B3', 'Fs4', 'A4', 'D5'],
  ['G3', 'D4', 'B4', 'Fs5'],
  ['A3', 'E4', 'G4', 'D5'],
];
const MAZE_MELODY = ['D5', 'E5', 'Fs5', 'A5', 'B5', 'A5', 'Fs5', 'E5'];

const SANCTUARY_CHORDS = [
  ['C3', 'G3', 'E4', 'D5'],
  ['F3', 'C4', 'A4', 'E5'],
  ['A3', 'E4', 'B4', 'G5'],
  ['G3', 'D4', 'A4', 'E5'],
];
const SANCTUARY_MELODY = ['C5', 'D5', 'E5', 'G5', 'A5', 'G5', 'E5', 'D5'];

const CAVE_CHORDS = [
  ['F3', 'C4', 'G4', 'A4'],
  ['G3', 'D4', 'A4', 'E5'],
  ['E3', 'B3', 'G4', 'D5'],
  ['A3', 'E4', 'B4', 'C5'],
];
const CAVE_MELODY = ['E5', 'G5', 'A5', 'G5', 'E5', 'D5', 'B4', 'A4'];

// Escala lidia y pentatonica calida para el sintetizador magico del Vivero Acuatico
const GARDEN_CHORDS = [
  ['F3', 'C4', 'G4', 'A4', 'E5'],
  ['G3', 'D4', 'A4', 'B4', 'Fs5'],
  ['C3', 'G3', 'D4', 'E4', 'B4'],
  ['A3', 'E4', 'B4', 'C5', 'G5'],
];
const GARDEN_CELESTA = ['E5', 'G5', 'A5', 'B5', 'D6', 'B5', 'A5', 'Fs5'];

const SHIP_CHORDS = [
  ['D3', 'A3', 'Fs4', 'D5'],
  ['G3', 'D4', 'B4', 'G5'],
  ['A3', 'E4', 'Cs5', 'A5'],
  ['B3', 'Fs4', 'D5', 'A5'],
];
const SHIP_MELODY = ['Fs5', 'A5', 'G5', 'Fs5', 'D5', 'E5', 'Fs5', 'A5'];

let ctx = null;
let masterGain = null;
let limiterNode = null;
let duckGain = null;
let musicBus = null;
let caveBus = null;
let tensionBus = null;
let tensionFilter = null;
let tensionPanner = null;
let jumpscareBus = null;
let echoSend = null;
let breezeGain = null;
let timerId = null;

let themeAudioEl = null;
let themeSourceNode = null;
let themeGain = null;
let activeThemeKey = null;

let playing = false;
let muted = false;
let sfxEnabled = true;
let moodSetting = 'auto'; // 'auto' | 'maze' | 'sanctuary' | 'cave' | 'zen' | 'garden'
let scenePhase = 'maze';
let stepCount = 0;
let listeners = [];
const sfxCooldowns = new Map();

let tensionLoopSrc = null;
let tensionActive = false;
let tensionLevel = 0;
let tensionStopTimer = null;

let caveLoopSrc = null;
let caveActive = false;
let caveStopTimer = null;

let heartbeatCooldown = 0;
let audioBuffersPromise = null;
let caveBufferPromise = null;
let audioBuffers = { tension: null, jumpscare: null, cave: null };
let sourceMode = 'procedural';
let activeTrackLabel = '';

function notify() {
  const s = getState();
  setAudioState({
    playing: s.playing,
    muted: s.muted,
    sfxEnabled: s.sfxEnabled,
    mood: s.mood,
    activeMood: s.activeMood,
    tensionLevel,
    sourceMode,
    activeTrackLabel,
  });
  for (const fn of listeners) fn(s);
}

function activeMood() {
  return moodSetting === 'auto' ? scenePhase : moodSetting;
}

function ensureContext() {
  if (ctx) return true;
  const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AudioCtx) return false;
  ctx = new AudioCtx();

  masterGain = ctx.createGain();
  masterGain.gain.value = muted ? 0 : 0.84;
  masterGain.connect(ctx.destination);

  limiterNode = ctx.createDynamicsCompressor();
  limiterNode.threshold.value = -6;
  limiterNode.knee.value = 6;
  limiterNode.ratio.value = 12;
  limiterNode.attack.value = 0.003;
  limiterNode.release.value = 0.14;
  limiterNode.connect(masterGain);

  duckGain = ctx.createGain();
  duckGain.gain.value = 1.0;
  duckGain.connect(limiterNode);

  musicBus = ctx.createGain();
  musicBus.gain.value = 0.56;

  caveBus = ctx.createGain();
  caveBus.gain.value = 0.0001;
  caveBus.connect(duckGain);

  // Bus de tension FNAF (.mp3 o respaldo) con filtro y paneo direccional
  tensionBus = ctx.createGain();
  tensionBus.gain.value = 0.0001;
  tensionFilter = ctx.createBiquadFilter();
  tensionFilter.type = 'lowpass';
  tensionFilter.frequency.value = 950;
  tensionFilter.Q.value = 0.7;
  if (typeof ctx.createStereoPanner === 'function') {
    tensionPanner = ctx.createStereoPanner();
    tensionPanner.pan.value = 0;
    tensionBus.connect(tensionFilter);
    tensionFilter.connect(tensionPanner);
    tensionPanner.connect(limiterNode);
  } else {
    tensionBus.connect(tensionFilter);
    tensionFilter.connect(limiterNode);
  }

  jumpscareBus = ctx.createGain();
  jumpscareBus.gain.value = 0.62;
  jumpscareBus.connect(limiterNode);

  // Filtro calido tipo piano con sordina
  const warmLP = ctx.createBiquadFilter();
  warmLP.type = 'lowpass';
  warmLP.frequency.value = 2800;
  warmLP.Q.value = 0.6;
  musicBus.connect(warmLP);
  warmLP.connect(duckGain);

  // Eco suave atmosferico
  const delay = ctx.createDelay(1.0);
  delay.delayTime.value = 0.42;
  const fb = ctx.createGain();
  fb.gain.value = 0.28;
  const echoLP = ctx.createBiquadFilter();
  echoLP.type = 'lowpass';
  echoLP.frequency.value = 1450;

  echoSend = ctx.createGain();
  echoSend.gain.value = 0.34;
  echoSend.connect(delay);
  delay.connect(echoLP);
  echoLP.connect(fb);
  fb.connect(delay);
  echoLP.connect(limiterNode);

  // Capa de brisa suave (ruido rosa filtrado)
  const bufferSize = ctx.sampleRate * 3;
  const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const out = noiseBuf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.96300 * b1 + white * 0.2965164;
    b2 = 0.57000 * b2 + white * 1.0526913;
    out[i] = (b0 + b1 + b2 + white * 0.1848) * 0.04;
  }
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = noiseBuf;
  noiseSrc.loop = true;

  const breezeFilter = ctx.createBiquadFilter();
  breezeFilter.type = 'bandpass';
  breezeFilter.frequency.value = 460;
  breezeFilter.Q.value = 0.85;

  breezeGain = ctx.createGain();
  breezeGain.gain.value = 0.0;
  noiseSrc.connect(breezeFilter);
  breezeFilter.connect(breezeGain);
  breezeGain.connect(duckGain);
  noiseSrc.start();

  // Bus para pistas .mp3 largas del Jardin Zen (Queen / Chiikawa / Morat / K-pop)
  themeGain = ctx.createGain();
  themeGain.gain.value = 0.65;
  themeGain.connect(duckGain);

  return true;
}

function ensureThemeElement() {
  if (typeof Audio === 'undefined') return null;
  if (!themeAudioEl) {
    themeAudioEl = new Audio();
    themeAudioEl.loop = true;
    themeAudioEl.preload = 'none';
    themeAudioEl.crossOrigin = 'anonymous';
    if (ctx && themeGain && !themeSourceNode) {
      try {
        themeSourceNode = ctx.createMediaElementSource(themeAudioEl);
        themeSourceNode.connect(themeGain);
      } catch {
        themeSourceNode = null;
      }
    }
  }
  return themeAudioEl;
}

export async function loadMazeAudioBuffers() {
  if (!ensureContext()) return audioBuffers;
  if (audioBuffersPromise) return audioBuffersPromise;
  audioBuffersPromise = (async () => {
    const decodeTrack = async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        return await ctx.decodeAudioData(arr);
      } catch {
        return null;
      }
    };
    const [tension, jumpscare] = await Promise.all([
      decodeTrack('music/fnaf-tension.mp3'),
      decodeTrack('music/fnaf-jumpscare.mp3'),
    ]);
    audioBuffers.tension = tension;
    audioBuffers.jumpscare = jumpscare;
    sourceMode = tension && jumpscare ? 'mp3' : 'procedural';
    if (tensionActive && playing && tension && !tensionLoopSrc) {
      restartTensionSource();
    }
    notify();
    return audioBuffers;
  })();
  return audioBuffersPromise;
}

export async function loadCaveAudioBuffer() {
  if (!ensureContext()) return null;
  if (audioBuffers.cave) return audioBuffers.cave;
  if (caveBufferPromise) return caveBufferPromise;
  caveBufferPromise = (async () => {
    try {
      const res = await fetch('music/cueva-zafiros.mp3');
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      audioBuffers.cave = buf;
      sourceMode = 'mp3';
      if (caveActive && playing) {
        restartCaveSource();
        if (musicBus && ctx) {
          musicBus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
        }
      }
      notify();
      return buf;
    } catch {
      return null;
    }
  })();
  return caveBufferPromise;
}

function playTone(freq, {
  type = 'sine',
  duration = 1.6,
  gain = 0.12,
  attack = 0.03,
  sendEcho = true,
  detune = 0,
  when = 0,
  isSfx = false,
  celestaOvertones = false,
} = {}) {
  if (!ctx || !musicBus) return;
  const t = when || ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (detune) osc.detune.setValueAtTime(detune, t);

  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  osc.connect(g);
  g.connect(isSfx ? limiterNode : musicBus);
  if (sendEcho && echoSend) g.connect(echoSend);

  osc.start(t);
  osc.stop(t + duration + 0.05);

  if (celestaOvertones) {
    const chime = ctx.createOscillator();
    const cg = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(freq * 2, t);
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.linearRampToValueAtTime(gain * 0.28, t + 0.012);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(duration * 0.55, 0.9));
    chime.connect(cg);
    cg.connect(isSfx ? limiterNode : musicBus);
    if (sendEcho && echoSend) cg.connect(echoSend);
    chime.start(t);
    chime.stop(t + duration + 0.05);
  }
}

function stopTensionSourceImmediate() {
  if (tensionStopTimer) {
    clearTimeout(tensionStopTimer);
    tensionStopTimer = null;
  }
  if (tensionLoopSrc) {
    try {
      tensionLoopSrc.stop();
      tensionLoopSrc.disconnect();
    } catch {
      // Ya detenido
    }
    tensionLoopSrc = null;
  }
}

function stopCaveSourceImmediate() {
  if (caveStopTimer) {
    clearTimeout(caveStopTimer);
    caveStopTimer = null;
  }
  if (caveLoopSrc) {
    try {
      caveLoopSrc.stop();
      caveLoopSrc.disconnect();
    } catch {
      // Ya detenido
    }
    caveLoopSrc = null;
  }
}

function createProceduralTensionBuffer() {
  if (!ctx) return null;
  const len = Math.floor(ctx.sampleRate * 4.0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / ctx.sampleRate;
    const hum = Math.sin(Math.PI * 2 * 48 * t) * 0.12 + Math.sin(Math.PI * 2 * 72 * t) * 0.05;
    const grit = (Math.random() * 2 - 1) * 0.035;
    ch[i] = hum + grit;
  }
  return buf;
}

function restartTensionSource() {
  if (!ctx || !tensionBus) return;
  stopTensionSourceImmediate();
  const buf = audioBuffers.tension || createProceduralTensionBuffer();
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(tensionBus);
  src.start(ctx.currentTime);
  tensionLoopSrc = src;
}

function restartCaveSource() {
  if (!ctx || !caveBus || !audioBuffers.cave) return;
  stopCaveSourceImmediate();
  const src = ctx.createBufferSource();
  src.buffer = audioBuffers.cave;
  src.loop = true;
  src.connect(caveBus);
  src.start(ctx.currentTime);
  caveLoopSrc = src;
  caveBus.gain.cancelScheduledValues(ctx.currentTime);
  caveBus.gain.setValueAtTime(Math.max(0.0001, caveBus.gain.value), ctx.currentTime);
  caveBus.gain.linearRampToValueAtTime(0.62, ctx.currentTime + 0.85);
}

function isProceduralTheme(key) {
  return !key || key === 'celeste' || key === 'magical-ambient';
}

function scheduleBeat() {
  if (!playing || !ctx) return;
  const mood = activeMood();
  // En laberinto FNAF o cuando corre pista .mp3 de Cueva/Vivero, silenciar arpegio procedural
  if ((mood === 'maze' && tensionActive) || (caveActive && caveLoopSrc) || (activeThemeKey && !isProceduralTheme(activeThemeKey))) {
    if (breezeGain) {
      breezeGain.gain.setTargetAtTime(caveActive ? 0.12 : 0, ctx.currentTime, 0.28);
    }
    stepCount += 1;
    return;
  }

  const isGarden = mood === 'garden' || mood === 'zen';
  const isCave = mood === 'cave';
  const isShip = mood === 'ship';
  const isSanctuary = mood === 'sanctuary';
  const chords = isGarden ? GARDEN_CHORDS : isCave ? CAVE_CHORDS : isShip ? SHIP_CHORDS : isSanctuary ? SANCTUARY_CHORDS : MAZE_CHORDS;
  const melody = isGarden ? GARDEN_CELESTA : isCave ? CAVE_MELODY : isShip ? SHIP_MELODY : isSanctuary ? SANCTUARY_MELODY : MAZE_MELODY;
  const barStep = stepCount % 8;
  const chordIdx = Math.floor(stepCount / 8) % chords.length;
  const chord = chords[chordIdx];

  if (breezeGain) {
    const targetBreeze = muted ? 0 : isGarden ? 0.22 : isCave ? 0.18 : isShip ? 0.24 : isSanctuary ? 0.30 : 0.14;
    breezeGain.gain.setTargetAtTime(targetBreeze, ctx.currentTime, 0.8);
  }

  if (barStep === 0) {
    chord.forEach((n, idx) => {
      const hz = NOTE_HZ[n];
      if (!hz) return;
      playTone(hz, {
        type: isGarden ? 'sine' : 'triangle',
        duration: isGarden ? 4.8 : 4.4,
        gain: idx === 0 ? (isGarden ? 0.068 : 0.08) : (isGarden ? 0.036 : 0.045),
        attack: isGarden ? 0.65 : 0.45,
        sendEcho: isGarden,
        detune: idx % 2 === 0 ? -4 : 4,
      });
    });
  }

  if (isGarden || barStep % 2 === 0) {
    const arpIdx = isGarden ? (barStep % chord.length) : ((barStep / 2) % chord.length);
    const arpNote = chord[arpIdx];
    const hz = NOTE_HZ[arpNote];
    if (hz) {
      playTone(hz * (isGarden || isSanctuary || isCave || isShip ? 1 : 2), {
        type: isGarden || isSanctuary || isCave || isShip ? 'sine' : 'triangle',
        duration: isGarden ? 2.4 : isSanctuary || isCave || isShip ? 2.1 : 1.35,
        gain: isGarden ? 0.056 : isSanctuary || isCave || isShip ? 0.072 : 0.05,
        attack: isGarden ? 0.014 : 0.025,
        sendEcho: true,
        celestaOvertones: isGarden || isShip,
      });
    }
  }

  if (barStep === 1 || barStep === 3 || ((isGarden || isSanctuary || isCave || isShip) && barStep === 6) || Math.random() < 0.35) {
    const pick = melody[(stepCount * 3 + Math.floor(Math.random() * 3)) % melody.length];
    const hz = NOTE_HZ[pick];
    if (hz) {
      playTone(hz, {
        type: 'sine',
        duration: isGarden ? 2.6 : isSanctuary || isCave || isShip ? 2.2 : 1.4,
        gain: isGarden ? 0.054 : isSanctuary || isCave || isShip ? 0.065 : 0.048,
        attack: isGarden ? 0.012 : 0.03,
        sendEcho: true,
        celestaOvertones: isGarden || isShip,
      });
    }
  }

  stepCount += 1;
}

function startScheduler() {
  if (timerId) clearInterval(timerId);
  scheduleBeat();
  const mood = activeMood();
  const intervalMs = mood === 'garden' ? 490 : mood === 'sanctuary' || mood === 'cave' || mood === 'zen' ? 540 : 480;
  timerId = setInterval(scheduleBeat, intervalMs);
}

export function duckMusic(ratio = 0.28, holdMs = 620) {
  if (!ctx || !duckGain) return;
  const now = ctx.currentTime;
  const clampedRatio = Math.max(0.1, Math.min(1.0, ratio));
  const holdSec = Math.max(0.12, holdMs / 1000);
  duckGain.gain.cancelScheduledValues(now);
  duckGain.gain.setTargetAtTime(clampedRatio, now, 0.045);
  duckGain.gain.setTargetAtTime(1.0, now + holdSec, 0.18);
}

export function start() {
  if (!ensureContext()) return false;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  const mood = activeMood();
  if (musicBus) {
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    const suppressProcedural =
      (mood === 'maze' && tensionActive) ||
      (caveActive && Boolean(audioBuffers.cave)) ||
      (activeThemeKey && !isProceduralTheme(activeThemeKey));
    const targetMusic = suppressProcedural ? 0.0001 : 0.56;
    musicBus.gain.setTargetAtTime(targetMusic, ctx.currentTime, 0.14);
  }
  if (tensionActive && tensionBus) {
    if (!tensionLoopSrc) restartTensionSource();
    tensionBus.gain.cancelScheduledValues(ctx.currentTime);
    tensionBus.gain.setTargetAtTime(0.24 + tensionLevel * 0.42, ctx.currentTime, 0.18);
  }
  if (caveActive && caveBus && audioBuffers.cave && !caveLoopSrc) {
    restartCaveSource();
  }
  if (activeThemeKey && !isProceduralTheme(activeThemeKey) && themeAudioEl && themeAudioEl.paused) {
    themeAudioEl.play().catch(() => {});
  }
  if (!playing) {
    playing = true;
    startScheduler();
    notify();
  }
  return true;
}

export function pause(fadeMs = 240) {
  playing = false;
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
  if (ctx) {
    const tc = Math.max(0.03, fadeMs / 3000);
    if (musicBus) {
      musicBus.gain.cancelScheduledValues(ctx.currentTime);
      musicBus.gain.setTargetAtTime(0.0001, ctx.currentTime, tc);
    }
    if (caveBus) {
      caveBus.gain.cancelScheduledValues(ctx.currentTime);
      caveBus.gain.setTargetAtTime(0.0001, ctx.currentTime, tc);
    }
    if (tensionBus) {
      tensionBus.gain.cancelScheduledValues(ctx.currentTime);
      tensionBus.gain.setTargetAtTime(0.0001, ctx.currentTime, tc);
    }
    if (breezeGain) {
      breezeGain.gain.cancelScheduledValues(ctx.currentTime);
      breezeGain.gain.setTargetAtTime(0, ctx.currentTime, tc);
    }
  }
  if (themeAudioEl && !themeAudioEl.paused) {
    themeAudioEl.pause();
  }
  notify();
}

export function stopAllTracks(fadeMs = 200) {
  stopMazeTension(fadeMs);
  stopCaveMusic(fadeMs);
  stopZenThemeTrack(fadeMs);
  pause(fadeMs);
}

export function dispose() {
  tensionActive = false;
  caveActive = false;
  tensionLevel = 0;
  activeThemeKey = null;
  activeTrackLabel = '';
  stopTensionSourceImmediate();
  stopCaveSourceImmediate();
  if (themeAudioEl) {
    themeAudioEl.pause();
    themeAudioEl.removeAttribute('src');
    themeAudioEl.load?.();
  }
  pause(120);
  listeners = [];
  sfxCooldowns.clear();
  if (ctx && ctx.state === 'running') {
    ctx.suspend().catch(() => {});
  }
}

export function startMazeTension() {
  if (!ensureContext()) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  stopCaveMusic(200);
  stopZenThemeTrack(200);
  scenePhase = 'maze';
  tensionActive = true;
  activeTrackLabel = '🌑 Laberinto · Tensión';
  loadMazeAudioBuffers().catch(() => {});
  if (tensionStopTimer) {
    clearTimeout(tensionStopTimer);
    tensionStopTimer = null;
  }
  if (!tensionLoopSrc) restartTensionSource();
  const now = ctx.currentTime;
  if (musicBus) {
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(0.0001, now, 0.15);
  }
  if (tensionBus) {
    tensionBus.gain.cancelScheduledValues(now);
    tensionBus.gain.setValueAtTime(Math.max(0.0001, tensionBus.gain.value), now);
    tensionBus.gain.linearRampToValueAtTime(0.24 + tensionLevel * 0.42, now + 0.55);
  }
  if (!playing) {
    playing = true;
    startScheduler();
  }
  notify();
  return true;
}

export function stopMazeTension(fadeMs = 450) {
  tensionActive = false;
  tensionLevel = 0;
  if (!ctx || !tensionBus) return;
  const now = ctx.currentTime;
  const dur = Math.max(0.08, fadeMs / 1000);
  tensionBus.gain.cancelScheduledValues(now);
  tensionBus.gain.setValueAtTime(Math.max(0.0001, tensionBus.gain.value), now);
  tensionBus.gain.linearRampToValueAtTime(0.0001, now + dur);
  if (tensionStopTimer) clearTimeout(tensionStopTimer);
  tensionStopTimer = setTimeout(() => {
    if (!tensionActive) stopTensionSourceImmediate();
  }, fadeMs + 80);
  notify();
}

export function startCaveMusic() {
  if (!ensureContext()) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  stopMazeTension(240);
  stopZenThemeTrack(240);
  scenePhase = 'cave';
  caveActive = true;
  activeTrackLabel = '💎 Cueva de Zafiros · Melodía serena';
  if (caveStopTimer) {
    clearTimeout(caveStopTimer);
    caveStopTimer = null;
  }

  const now = ctx.currentTime;
  if (audioBuffers.cave) {
    if (musicBus) {
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setTargetAtTime(0.0001, now, 0.25);
    }
    restartCaveSource();
  } else {
    // Respaldo armonico inmediato mientras se decodifica cueva-zafiros.mp3
    if (musicBus) {
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setTargetAtTime(0.46, now, 0.2);
    }
    loadCaveAudioBuffer().catch(() => {});
  }

  playing = true;
  startScheduler();
  notify();
  return true;
}

export function stopCaveMusic(fadeMs = 420) {
  caveActive = false;
  if (!ctx || !caveBus) return;
  const now = ctx.currentTime;
  const dur = Math.max(0.08, fadeMs / 1000);
  caveBus.gain.cancelScheduledValues(now);
  caveBus.gain.setValueAtTime(Math.max(0.0001, caveBus.gain.value), now);
  caveBus.gain.linearRampToValueAtTime(0.0001, now + dur);
  if (caveStopTimer) clearTimeout(caveStopTimer);
  caveStopTimer = setTimeout(() => {
    if (!caveActive) stopCaveSourceImmediate();
  }, fadeMs + 80);
  notify();
}

export function playVinylTrack(trackId = 'magical-ambient') {
  const track = resolveVinylTrack(trackId);
  if (!ensureContext()) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  stopMazeTension(200);
  stopCaveMusic(260);
  scenePhase = 'garden';
  activeThemeKey = track.id;
  activeTrackLabel = track.label;

  const now = ctx.currentTime;
  if (!track.src) {
    if (themeAudioEl && !themeAudioEl.paused) themeAudioEl.pause();
    if (themeGain) {
      themeGain.gain.cancelScheduledValues(now);
      themeGain.gain.setTargetAtTime(0.0001, now, 0.14);
    }
    if (musicBus) {
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setTargetAtTime(0.58, now, 0.24);
    }
    playing = true;
    startScheduler();
    notify();
    return true;
  }

  const el = ensureThemeElement();
  if (!el) return false;
  if (musicBus) {
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(0.0001, now, 0.22);
  }

  const resolvedTarget = new URL(track.src, window.location.href).href;
  if (el.src !== resolvedTarget) {
    el.src = track.src;
    el.currentTime = 0;
  }

  if (themeGain && themeSourceNode) {
    themeGain.gain.cancelScheduledValues(now);
    themeGain.gain.setValueAtTime(0.0001, now);
    themeGain.gain.linearRampToValueAtTime(track.trim, now + 0.55);
  } else {
    el.volume = muted ? 0 : track.trim;
  }

  el.play().catch(() => {});
  playing = true;
  startScheduler();
  notify();
  return true;
}

export function playZenThemeTrack(trackKey = 'celeste') {
  return playVinylTrack(trackKey);
}

export function stopVinylTrack(fadeMs = 260) {
  activeThemeKey = null;
  if (themeAudioEl) {
    themeAudioEl.pause();
  }
  if (ctx && themeGain) {
    const now = ctx.currentTime;
    themeGain.gain.cancelScheduledValues(now);
    themeGain.gain.setTargetAtTime(0.0001, now, Math.max(0.04, fadeMs / 2500));
  }
}

export function stopZenThemeTrack(fadeMs = 260) {
  stopVinylTrack(fadeMs);
}

export function startShipMusic() {
  if (!ensureContext()) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  stopMazeTension(240);
  stopCaveMusic(260);
  stopVinylTrack(240);
  scenePhase = 'ship';
  activeTrackLabel = '🏴‍☠️ Camarote Mugiwara · Brisa cálida';
  if (musicBus) {
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setTargetAtTime(0.56, ctx.currentTime, 0.22);
  }
  playing = true;
  startScheduler();
  notify();
  return true;
}

export function stopShipMusic(fadeMs = 260) {
  if (scenePhase === 'ship') {
    scenePhase = 'sanctuary';
  }
  if (ctx && musicBus && !playing) {
    musicBus.gain.setTargetAtTime(0.0001, ctx.currentTime, Math.max(0.04, fadeMs / 2500));
  }
  notify();
}

export function setThreatProximityAudio(level01 = 0, pan = 0) {
  const clamped = Math.max(0, Math.min(1, level01));
  tensionLevel = clamped;
  if (!ctx || !tensionActive || !playing || muted) return;
  const now = ctx.currentTime;
  if (tensionBus) {
    tensionBus.gain.setTargetAtTime(0.22 + clamped * 0.44, now, 0.14);
  }
  if (tensionFilter) {
    tensionFilter.frequency.setTargetAtTime(880 + clamped * 2200, now, 0.14);
  }
  if (tensionPanner) {
    tensionPanner.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, pan)), now, 0.1);
  }
  const nowMs = performance.now();
  if (sfxEnabled && clamped > 0.35 && nowMs - heartbeatCooldown > 950 - clamped * 480) {
    heartbeatCooldown = nowMs;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(64, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.05 + clamped * 0.08, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    g.connect(limiterNode);
    osc.start(now);
    osc.stop(now + 0.18);
  }
}

export function playJumpscareSting() {
  if (!sfxEnabled || muted) return;
  if (!ensureContext()) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const now = ctx.currentTime;

  if (tensionBus) {
    tensionBus.gain.cancelScheduledValues(now);
    tensionBus.gain.setTargetAtTime(0.06, now, 0.03);
    if (tensionActive && playing) {
      tensionBus.gain.setTargetAtTime(0.24, now + 0.95, 0.25);
    }
  }

  if (audioBuffers.jumpscare) {
    const src = ctx.createBufferSource();
    src.buffer = audioBuffers.jumpscare;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.95, now + 0.015);
    g.gain.setValueAtTime(0.95, now + Math.max(0.05, src.buffer.duration - 0.12));
    g.gain.linearRampToValueAtTime(0.0001, now + src.buffer.duration);
    src.connect(g);
    g.connect(jumpscareBus);
    src.start(now);
    return;
  }

  const dur = 0.72;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.4);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1400, now);
  bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.32, now + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  noise.connect(bp);
  bp.connect(g);
  g.connect(jumpscareBus);
  noise.start(now);
}

export function crossfadeMazeToSanctuary(durationMs = 3000) {
  scenePhase = 'sanctuary';
  tensionActive = false;
  caveActive = false;
  tensionLevel = 0;
  activeTrackLabel = '🌸 Santuario Celeste · Piano';
  if (!ensureContext()) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const now = ctx.currentTime;
  const durSec = Math.max(0.5, durationMs / 1000);

  if (tensionBus) {
    tensionBus.gain.cancelScheduledValues(now);
    tensionBus.gain.setValueAtTime(Math.max(0.0001, tensionBus.gain.value), now);
    tensionBus.gain.linearRampToValueAtTime(0.0001, now + durSec * 0.78);
  }
  if (tensionStopTimer) clearTimeout(tensionStopTimer);
  tensionStopTimer = setTimeout(() => {
    if (!tensionActive) stopTensionSourceImmediate();
  }, durationMs + 100);

  if (musicBus) {
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setValueAtTime(Math.max(0.0001, musicBus.gain.value), now);
    musicBus.gain.linearRampToValueAtTime(0.56, now + durSec * 0.92);
  }
  playing = true;
  startScheduler();
  notify();
}

export function playFlashlightClickSfx(on = true) {
  if (!canPlaySfx('flashlight', 90)) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(on ? 980 : 620, now);
  osc.frequency.exponentialRampToValueAtTime(on ? 1320 : 410, now + 0.035);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.065, now + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
  osc.connect(g);
  g.connect(limiterNode);
  osc.start(now);
  osc.stop(now + 0.06);
}

export function playBatteryLowSfx() {
  if (!canPlaySfx('batteryLow', 2600)) return;
  const now = ctx.currentTime;
  [330, 260].forEach((hz, idx) => {
    const t = now + idx * 0.11;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(g);
    g.connect(limiterNode);
    osc.start(t);
    osc.stop(t + 0.1);
  });
}

export function toggle() {
  if (playing) pause();
  else start();
  return playing;
}

export function setMood(mood) {
  if (!['auto', 'maze', 'sanctuary', 'cave', 'zen', 'garden', 'ship'].includes(mood)) return;
  moodSetting = mood;
  if (playing) startScheduler();
  notify();
}

export function setScenePhase(phase) {
  const valid = ['maze', 'sanctuary', 'cave', 'zen', 'garden', 'ship'];
  const next = valid.includes(phase) ? phase : 'maze';
  if (scenePhase === next) return;
  scenePhase = next;
  if (next === 'sanctuary') {
    stopCaveMusic(350);
    stopVinylTrack(300);
    activeTrackLabel = '🌸 Santuario Celeste · Piano';
    if (ctx && musicBus) {
      musicBus.gain.setTargetAtTime(0.56, ctx.currentTime, 0.25);
    }
  }
  if (playing && moodSetting === 'auto') startScheduler();
  notify();
}

export function setMuted(nextMuted) {
  muted = Boolean(nextMuted);
  if (masterGain && ctx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.84, ctx.currentTime, 0.08);
  }
  if (themeAudioEl && !themeSourceNode) {
    const trim = activeThemeKey ? resolveVinylTrack(activeThemeKey).trim : 0.72;
    themeAudioEl.volume = muted ? 0 : trim;
  }
  if (breezeGain && ctx) {
    const mood = activeMood();
    const targetBreeze = muted || !playing ? 0 : mood === 'sanctuary' ? 0.30 : mood === 'garden' ? 0.22 : mood === 'cave' ? 0.14 : 0.12;
    breezeGain.gain.setTargetAtTime(targetBreeze, ctx.currentTime, 0.2);
  }
  notify();
}

export function toggleMute() {
  setMuted(!muted);
  return muted;
}

export function toggleSfx() {
  sfxEnabled = !sfxEnabled;
  notify();
  return sfxEnabled;
}

function canPlaySfx(tag = 'default', cooldownMs = 140) {
  if (!sfxEnabled || muted) return false;
  const nowMs = performance.now();
  const prev = sfxCooldowns.get(tag) || 0;
  if (nowMs - prev < cooldownMs) return false;
  sfxCooldowns.set(tag, nowMs);
  if (!ensureContext()) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return true;
}

export function playJumpSfx() {
  if (!canPlaySfx('jump', 180)) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(392, now);
  osc.frequency.exponentialRampToValueAtTime(620, now + 0.11);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.06, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(now);
  osc.stop(now + 0.18);
}

export function playMeetMewSfx() {
  if (!canPlaySfx('mew', 600)) return;
  duckMusic(0.32, 700);
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 0.9,
      gain: 0.08,
      attack: 0.02,
      sendEcho: true,
      isSfx: true,
      when: ctx.currentTime + i * 0.09,
    });
  });
}

export function playBarkSfx() {
  if (!canPlaySfx('bark', 380)) return;
  [0, 0.14].forEach((offset, idx) => {
    const t = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const base = idx === 0 ? 420 : 490;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.09);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(t);
    osc.stop(t + 0.11);
  });
}

export function playHeartSfx() {
  if (!canPlaySfx('heart', 240)) return;
  [659.25, 880].forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 0.55,
      gain: 0.065,
      attack: 0.015,
      sendEcho: true,
      isSfx: true,
      when: ctx.currentTime + i * 0.08,
    });
  });
}

export function playCrystalChimeSfx(index = 0) {
  if (!canPlaySfx('crystal', 190)) return;
  duckMusic(0.38, 520);
  const lydian = [523.25, 587.33, 659.25, 739.99, 783.99, 880.0, 987.77, 1046.5];
  const base = lydian[Math.abs(index) % lydian.length];
  [base, base * 1.5].forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 1.05,
      gain: i === 0 ? 0.072 : 0.042,
      attack: 0.015,
      sendEcho: true,
      isSfx: true,
      when: ctx.currentTime + i * 0.07,
    });
  });
}

export function playBloomSfx() {
  if (!canPlaySfx('bloom', 240)) return;
  duckMusic(0.38, 600);
  [587.33, 739.99, 880.0, 1174.66].forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 0.9,
      gain: 0.056,
      attack: 0.02,
      sendEcho: true,
      isSfx: true,
      when: ctx.currentTime + i * 0.075,
    });
  });
}

export function playDedicationSfx() {
  if (!canPlaySfx('dedication', 800)) return;
  duckMusic(0.28, 1050);
  [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51].forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 1.4,
      gain: 0.068,
      attack: 0.025,
      sendEcho: true,
      isSfx: true,
      when: ctx.currentTime + i * 0.1,
    });
  });
}

export function playSplashSfx() {
  if (!canPlaySfx('splash', 260)) return;
  const now = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * 0.28);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1100, now);
  filter.frequency.exponentialRampToValueAtTime(340, now + 0.25);
  filter.Q.value = 1.4;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.14, now + 0.025);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);

  src.connect(filter);
  filter.connect(g);
  g.connect(masterGain);
  src.start(now);

  playTone(540, { type: 'sine', duration: 0.14, gain: 0.045, attack: 0.01, sendEcho: true, isSfx: true, when: now + 0.04 });
}

export function playDiscoverSfx() {
  if (!canPlaySfx('discover', 700)) return;
  duckMusic(0.32, 750);
  const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
  notes.forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 1.0,
      gain: 0.085,
      attack: 0.02,
      sendEcho: true,
      isSfx: true,
      when: ctx.currentTime + i * 0.085,
    });
  });
}

export function playRustleSfx() {
  if (!canPlaySfx('rustle', 420)) return;
  const now = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * 0.16);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(750, now);
  filter.Q.value = 1.8;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.055, now + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

  src.connect(filter);
  filter.connect(g);
  g.connect(masterGain);
  src.start(now);

  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(340, now + 0.02);
  osc.frequency.exponentialRampToValueAtTime(270, now + 0.14);
  og.gain.setValueAtTime(0.001, now + 0.02);
  og.gain.linearRampToValueAtTime(0.035, now + 0.04);
  og.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  osc.connect(og);
  og.connect(masterGain);
  osc.start(now + 0.02);
  osc.stop(now + 0.17);
}

export function playTrustChimeSfx(trustRatio = 0.5) {
  if (!canPlaySfx('trustChime', 340)) return;
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  const idx = Math.max(0, Math.min(scale.length - 1, Math.floor(trustRatio * (scale.length - 1))));
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const now = ctx.currentTime;
  osc.type = 'sine';
  osc.frequency.setValueAtTime(scale[idx], now);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.055, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
  osc.connect(g);
  g.connect(masterGain);
  if (echoSend) g.connect(echoSend);
  osc.start(now);
  osc.stop(now + 0.48);
}

export function playMateoHappySfx() {
  if (!canPlaySfx('mateoHappy', 750)) return;
  duckMusic(0.35, 650);
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((hz, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + i * 0.08;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
    osc.connect(g);
    g.connect(masterGain);
    if (echoSend) g.connect(echoSend);
    osc.start(t);
    osc.stop(t + 0.7);
  });
}

export function playSoilSfx() {
  if (!canPlaySfx('soil', 180)) return;
  const now = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * 0.18);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(520, now);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.11, now + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
  src.connect(filter);
  filter.connect(g);
  g.connect(limiterNode);
  src.start(now);
}

export function playPlantSeedSfx() {
  if (!canPlaySfx('seed', 180)) return;
  [523.25, 659.25].forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 0.45,
      gain: 0.06,
      attack: 0.012,
      sendEcho: true,
      isSfx: true,
      celestaOvertones: true,
      when: ctx.currentTime + i * 0.08,
    });
  });
}

export function playWaterSfx() {
  if (!canPlaySfx('water', 220)) return;
  const now = ctx.currentTime;
  const notes = [783.99, 987.77, 1174.66];
  notes.forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 0.34,
      gain: 0.048,
      attack: 0.01,
      sendEcho: true,
      isSfx: true,
      when: now + i * 0.065,
    });
  });
}

export function playVinylClickSfx() {
  if (!canPlaySfx('vinylClick', 160)) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(190, now + 0.04);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.06, now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
  osc.connect(g);
  g.connect(limiterNode);
  osc.start(now);
  osc.stop(now + 0.055);
}

export function playLetterOpenSfx() {
  if (!canPlaySfx('letterOpen', 750)) return;
  duckMusic(0.32, 950);
  [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((hz, i) => {
    playTone(hz, {
      type: 'sine',
      duration: 1.25,
      gain: 0.06,
      attack: 0.02,
      sendEcho: true,
      isSfx: true,
      celestaOvertones: true,
      when: ctx.currentTime + i * 0.085,
    });
  });
}

export function getVinylCatalog() {
  return Object.values(VINYL_TRACKS);
}

export function getTrackCatalog() {
  return ZEN_TRACKS;
}

export function getState() {
  return {
    playing,
    muted,
    sfxEnabled,
    mood: moodSetting,
    activeMood: activeMood(),
    activeThemeKey,
    activeTrackLabel,
  };
}

export function onStateChange(fn) {
  listeners.push(fn);
  fn(getState());
  return () => {
    listeners = listeners.filter((item) => item !== fn);
  };
}
