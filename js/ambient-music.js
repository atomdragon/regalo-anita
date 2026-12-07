// Sintetizador offline de musica ambiental + mezcla .mp3 FNAF sin saturacion (Web Audio API)
// Soporta atmosfera oscura del laberinto (.mp3 + dinamica de proximidad) y crossfade suave al Santuario.
import { setAudioState } from './shared-state.js?v=20261207-1';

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
let limiterNode = null;
let musicBus = null;
let tensionBus = null;
let tensionFilter = null;
let tensionPanner = null;
let jumpscareBus = null;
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

let tensionLoopSrc = null;
let tensionActive = false;
let tensionLevel = 0;
let tensionStopTimer = null;
let heartbeatCooldown = 0;
let audioBuffersPromise = null;
let audioBuffers = { tension: null, jumpscare: null };
let sourceMode = 'procedural';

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
  masterGain.gain.value = muted ? 0 : 0.82;
  masterGain.connect(ctx.destination);

  limiterNode = ctx.createDynamicsCompressor();
  limiterNode.threshold.value = -6;
  limiterNode.knee.value = 6;
  limiterNode.ratio.value = 12;
  limiterNode.attack.value = 0.003;
  limiterNode.release.value = 0.14;
  limiterNode.connect(masterGain);

  musicBus = ctx.createGain();
  musicBus.gain.value = 0.58;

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
  warmLP.connect(limiterNode);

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
  breezeGain.connect(limiterNode);
  noiseSrc.start();

  return true;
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
    audioBuffers = { tension, jumpscare };
    sourceMode = tension && jumpscare ? 'mp3' : 'procedural';
    if (tensionActive && playing && tension && !tensionLoopSrc) {
      restartTensionSource();
    }
    notify();
    return audioBuffers;
  })();
  return audioBuffersPromise;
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
  g.connect(isSfx ? limiterNode : musicBus);
  if (sendEcho && echoSend) g.connect(echoSend);

  osc.start(t);
  osc.stop(t + duration + 0.05);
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

function scheduleBeat() {
  if (!playing || !ctx) return;
  const mood = activeMood();
  // En modo laberinto FNAF, la atmosfera principal corre en tensionBus (.mp3) y solo se emite sutil celesta en pausa segura
  if (mood === 'maze' && tensionActive) {
    if (breezeGain) {
      breezeGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    }
    stepCount += 1;
    return;
  }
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
    const targetMusic = activeMood() === 'maze' && tensionActive ? 0.0001 : 0.58;
    musicBus.gain.setTargetAtTime(targetMusic, ctx.currentTime, 0.12);
  }
  if (tensionActive && tensionBus) {
    if (!tensionLoopSrc) restartTensionSource();
    tensionBus.gain.cancelScheduledValues(ctx.currentTime);
    tensionBus.gain.setTargetAtTime(0.24 + tensionLevel * 0.42, ctx.currentTime, 0.18);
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
    if (tensionBus) {
      tensionBus.gain.cancelScheduledValues(ctx.currentTime);
      tensionBus.gain.setTargetAtTime(0.0001, ctx.currentTime, tc);
    }
    if (breezeGain) {
      breezeGain.gain.cancelScheduledValues(ctx.currentTime);
      breezeGain.gain.setTargetAtTime(0, ctx.currentTime, tc);
    }
  }
  notify();
}

export function dispose() {
  tensionActive = false;
  tensionLevel = 0;
  stopTensionSourceImmediate();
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
  scenePhase = 'maze';
  tensionActive = true;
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
  // Latido sutil cuando la amenaza esta cerca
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

  // Atenuar brevemente el bus de tension para que el golpe suene nitido sin sumar picos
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

  // Respaldo procedural si aun no decodifico el .mp3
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
  tensionLevel = 0;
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
    musicBus.gain.linearRampToValueAtTime(0.58, now + durSec * 0.92);
  }
  if (!playing) {
    playing = true;
  }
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
