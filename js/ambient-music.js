// Sintetizador offline de musica ambiental tranquila y efectos suaves (Web Audio API)
// Sin dependencias externas ni archivos extra; soporta dos atmosferas: laberinto y santuario.

const NOTE_HZ = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
};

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

let ctx = null;
let masterGain = null;
let musicBus = null;
let echoSend = null;
let breezeGain = null;
let timerId = null;

let playing = false;
let muted = false;
let sfxEnabled = true;
let moodSetting = 'auto'; // 'auto' | 'maze' | 'sanctuary'
let scenePhase = 'maze';
let stepCount = 0;
let listeners = [];
const sfxCooldowns = new Map();

function notify() {
  const s = getState();
  for (const fn of listeners) fn(s);
}

function activeMood() {
  return moodSetting === 'auto' ? scenePhase : moodSetting;
}

function ensureContext() {
  if (ctx) return true;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return false;
  ctx = new AudioCtx();

  masterGain = ctx.createGain();
  masterGain.gain.value = muted ? 0 : 0.82;
  masterGain.connect(ctx.destination);

  musicBus = ctx.createGain();
  musicBus.gain.value = 0.58;

  // Filtro calido tipo piano con sordina
  const warmLP = ctx.createBiquadFilter();
  warmLP.type = 'lowpass';
  warmLP.frequency.value = 2800;
  warmLP.Q.value = 0.6;
  musicBus.connect(warmLP);
  warmLP.connect(masterGain);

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
  echoLP.connect(masterGain);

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
  breezeGain.connect(masterGain);
  noiseSrc.start();

  return true;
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
  g.connect(isSfx ? masterGain : musicBus);
  if (sendEcho && echoSend) g.connect(echoSend);

  osc.start(t);
  osc.stop(t + duration + 0.05);
}

function scheduleBeat() {
  if (!playing || !ctx) return;
  const mood = activeMood();
  const isSanctuary = mood === 'sanctuary';
  const chords = isSanctuary ? SANCTUARY_CHORDS : MAZE_CHORDS;
  const melody = isSanctuary ? SANCTUARY_MELODY : MAZE_MELODY;
  const barStep = stepCount % 8;
  const chordIdx = Math.floor(stepCount / 8) % chords.length;
  const chord = chords[chordIdx];

  // Actualizar nivel de brisa suave (mas presente en el santuario)
  if (breezeGain) {
    const targetBreeze = muted ? 0 : isSanctuary ? 0.34 : 0.14;
    breezeGain.gain.setTargetAtTime(targetBreeze, ctx.currentTime, 0.8);
  }

  // Colchon armonico al inicio de cada compas
  if (barStep === 0) {
    chord.forEach((n, idx) => {
      const hz = NOTE_HZ[n];
      if (!hz) return;
      playTone(hz, {
        type: 'triangle',
        duration: 4.4,
        gain: idx === 0 ? 0.085 : 0.048,
        attack: 0.45,
        sendEcho: false,
        detune: idx % 2 === 0 ? -3 : 3,
      });
    });
  }

  // Arpegio / notas suaves de piano o celesta
  if (barStep % 2 === 0) {
    const arpNote = chord[(barStep / 2) % chord.length];
    const hz = NOTE_HZ[arpNote];
    if (hz) {
      playTone(hz * (isSanctuary ? 1 : 2), {
        type: isSanctuary ? 'sine' : 'triangle',
        duration: isSanctuary ? 2.1 : 1.35,
        gain: isSanctuary ? 0.075 : 0.052,
        attack: 0.025,
        sendEcho: true,
      });
    }
  }

  // Melodia suave esporadica no repetitiva
  if (barStep === 1 || barStep === 3 || (isSanctuary && barStep === 6) || Math.random() < 0.35) {
    const pick = melody[(stepCount * 3 + Math.floor(Math.random() * 3)) % melody.length];
    const hz = NOTE_HZ[pick];
    if (hz) {
      playTone(hz, {
        type: 'sine',
        duration: isSanctuary ? 2.2 : 1.4,
        gain: isSanctuary ? 0.068 : 0.05,
        attack: 0.03,
        sendEcho: true,
      });
    }
  }

  stepCount += 1;
}

function startScheduler() {
  if (timerId) clearInterval(timerId);
  scheduleBeat();
  const intervalMs = activeMood() === 'sanctuary' ? 540 : 480;
  timerId = setInterval(scheduleBeat, intervalMs);
}

export function start() {
  if (!ensureContext()) return false;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  if (musicBus) {
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setTargetAtTime(0.58, ctx.currentTime, 0.08);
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
    if (breezeGain) {
      breezeGain.gain.cancelScheduledValues(ctx.currentTime);
      breezeGain.gain.setTargetAtTime(0, ctx.currentTime, tc);
    }
  }
  notify();
}

export function dispose() {
  pause(120);
  listeners = [];
  sfxCooldowns.clear();
  if (ctx && ctx.state === 'running') {
    ctx.suspend().catch(() => {});
  }
}

export function toggle() {
  if (playing) pause();
  else start();
  return playing;
}

export function setMood(mood) {
  if (!['auto', 'maze', 'sanctuary'].includes(mood)) return;
  moodSetting = mood;
  if (playing) startScheduler();
  notify();
}

export function setScenePhase(phase) {
  if (scenePhase === phase) return;
  scenePhase = phase === 'sanctuary' ? 'sanctuary' : 'maze';
  if (playing && moodSetting === 'auto') startScheduler();
  notify();
}

export function setMuted(nextMuted) {
  muted = Boolean(nextMuted);
  if (masterGain && ctx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.82, ctx.currentTime, 0.08);
  }
  if (breezeGain && ctx) {
    const targetBreeze = muted || !playing ? 0 : activeMood() === 'sanctuary' ? 0.34 : 0.14;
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

  // Gotita suave
  playTone(540, { type: 'sine', duration: 0.14, gain: 0.045, attack: 0.01, sendEcho: true, isSfx: true, when: now + 0.04 });
}

export function playDiscoverSfx() {
  if (!canPlaySfx('discover', 700)) return;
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

  // Nota suave descendente sin aspereza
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

export function getState() {
  return {
    playing,
    muted,
    sfxEnabled,
    mood: moodSetting,
    activeMood: activeMood(),
  };
}

export function onStateChange(fn) {
  listeners.push(fn);
  fn(getState());
  return () => {
    listeners = listeners.filter((item) => item !== fn);
  };
}
