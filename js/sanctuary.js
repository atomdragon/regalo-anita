// Escena interactiva 2.5D + Laberinto 3D estilo FNAF y transicion gradual al Santuario Celeste
// Ver: docs/decisions/0005-santuario-celeste.md & 0009-laberinto-fnaf-y-transicion.md

import { SPRITE_DATA } from './sprite-data.js?v=20261207-1';
import * as music from './ambient-music.js?v=20261207-1';
import { createMaze3DController } from './maze3d.js?v=20261207-1';
import {
  MAZE_PHASE_STATES,
  getSharedState,
  markMazeCompleted,
  resetMazeProgress,
  setMazeProgress,
  setSubScene,
} from './shared-state.js?v=20261207-1';

const TAU = Math.PI * 2;

// Dimensiones del laberinto (impares para recursive backtracker)
const MAZE_COLS = 15;
const MAZE_ROWS = 13;
const TILE = 64;
const MAZE_W = MAZE_COLS * TILE;
const MAZE_H = MAZE_ROWS * TILE;

// Dimensiones del Santuario Celeste y su Capa 2 (grilla de colision en secciones pequenas)
export const SANC_W = 1440;
export const SANC_H = 1080;
export const COL_TILE = 24;
export const COL_COLS = SANC_W / COL_TILE; // 60 secciones
export const COL_ROWS = SANC_H / COL_TILE; // 45 secciones

export const CELL_FREE = 0;
export const CELL_SOLID = 1;
export const CELL_DOCK = 2;
export const CELL_WATER = 3;

const LAKE = { cx: 1090, cy: 705, rx: 335, ry: 290 };
const ISLAND = { cx: 1235, cy: 785, rx: 118, ry: 92 };
const SHIP = { x: 1085, y: 535 }; // centro del Barco de los Mugiwara en el lago
const DOCK = { x0: 768, y0: 624, x1: 960, y1: 696 };
const DOGHOUSE = { x: 380, y: 505 }; // ancla inferior centrada de doghouse_caramelo.png
const DOGHOUSE_CIELO = { x: 1235, y: 770 }; // nueva casita celeste de Cielo en la isla del lago
export const DOGHOUSE_MATEO = { x: 310, y: 905 }; // refugio tranquilo de Mateo en el rincon suroeste
export const MATEO_BUSH = { x: 404, y: 912 }; // arbusto con flor celeste junto a la casita de Mateo
export const CAVE_PORTAL = { x: 735, y: 215 }; // arco hacia el Invernadero / Cueva de Zafiros
export const ZEN_PORTAL = { x: 645, y: 905 }; // arco hacia el Vivero Acuatico 3D de Ana

export const MATEO_TRUST = {
  CURIOUS_THRESHOLD: 35,
  HAPPY_THRESHOLD: 80,
  FAST_TAP_WINDOW_S: 0.55,
  HOLD_TICK_INTERVAL_S: 0.38,
};

const TREES = [
  { x: 250, y: 310, phase: 0 },
  { x: 560, y: 270, phase: 4 },
  { x: 920, y: 295, phase: 8 },
  { x: 210, y: 785, phase: 11 },
  { x: 1210, y: 280, phase: 14 },
];

const LANTERNS = [
  { x: 295, y: 515 },
  { x: 645, y: 495 },
  { x: 755, y: 600 },
  { x: 730, y: 745 },
  { x: 265, y: 660 },
];

const ATMOSPHERES = ['day', 'sunset', 'night'];
const ATMO_LABELS = {
  day: '☀️ Mañana Celeste',
  sunset: '🌅 Atardecer Dorado',
  night: '🌙 Noche Estrellada',
};

const MEW_MESSAGES = [
  '¡Mew~! Qué bonito se siente caminar contigo aquí.',
  'Las flores de sakura y el agua suenan más dulces cuando sonríes.',
  '¡Mira cómo brilla el lago! Siempre puedes volver a este rincón.',
  'Caramelo y yo cuidaremos este lugar tranquilo para ti.',
];

const CARAMELO_MESSAGES = [
  '¡Guau~! Caramelo mueve la cola muy feliz frente a su casita.',
  'Caramelo te trajo una ramita imaginaria y pide caricias.',
  '¡Guau, guau! Caramelo quiere correr contigo junto al lago.',
  'Caramelo cuida su letrero con mucho orgullo.',
];

const CIELO_MESSAGES = [
  '¡Aquí estás, gorda! Cielo da saltitos felices en su nueva isla.',
  'Cielo («gorda») olfatea las flores junto a su casita celeste.',
  '¡Guau~! A Cielo le encantó verte cruzar nadando el lago.',
  'Cielo mueve su colita esponjosa mientras mira las ondas del agua.',
];

const LUFFY_MESSAGES = [
  '¡Guau! ¡Soy Luffy, el perro capitán del Barco de los Mugiwara! 🐶🏴‍☠️ Adentro del camarote te espera Ace.',
  '¡Shishishi~! Qué aventura nadar hasta nuestro barco. ¡Guau! Pasa al camarote a saludar a Ace.',
  'Luffy mueve la cola feliz sobre la cubierta y te invita a pasar al camarote donde está Ace.',
  '¡Guau, guau! ¿Quieres entrar al camarote? Ace tiene unas palabras muy especiales para ti.',
];

const MATEO_CALM_MESSAGES = [
  'Mateo mueve apenitas las orejas desde su arbusto celeste...',
  '¡Mira! Mateo asoma la cabecita con curiosidad al sentir tu calma.',
  'Mateo olfatea tus pasitos suaves y empieza a mover la cola.',
];

const MATEO_HAPPY_MESSAGES = [
  '¡Guau~! Mateo sale moviendo la cola muy feliz para saludarte. 💙',
  'Mateo da saltitos alegres junto a su flor celeste y pide mimos.',
  '¡Qué alegría! Mateo confía plenamente en ti y no deja de mover la colita.',
];

export function getMateoMoodForTrust(trust) {
  if (trust >= MATEO_TRUST.HAPPY_THRESHOLD) return 'happy';
  if (trust >= MATEO_TRUST.CURIOUS_THRESHOLD) return 'curious';
  return 'hidden';
}

export function createMateoState() {
  return {
    homeX: 398,
    homeY: 914,
    x: 398,
    y: 914,
    facing: 1,
    moving: false,
    trust: 0,
    mood: 'hidden',
    startleTimer: 0,
    bushRustle: 0,
    lastTapTime: -10,
    happyBarkTimer: 0,
    cardOpened: false,
    cardPending: false,
    animTime: 0,
    reactionBubble: '',
    reactionTimer: 0,
  };
}

export function interactMateo(m, nowSec, mode = 'tap') {
  if (mode === 'hold') {
    const prevTrust = m.trust;
    m.trust = Math.min(100, m.trust + 12);
    m.startleTimer = 0;
    m.mood = getMateoMoodForTrust(m.trust);
    m.bushRustle = 0.4;
    m.reactionBubble = m.mood === 'happy' ? '♥' : '✨';
    m.reactionTimer = 0.9;
    const justUnlocked = prevTrust < MATEO_TRUST.HAPPY_THRESHOLD && m.mood === 'happy';
    if (m.mood === 'happy') m.happyBarkTimer = 1.1;
    if (justUnlocked) m.cardPending = true;
    return { outcome: justUnlocked ? 'unlocked' : 'calm', trust: m.trust, mood: m.mood, openCard: justUnlocked };
  }

  if (mode === 'pet') {
    m.trust = Math.min(100, Math.max(m.trust, MATEO_TRUST.HAPPY_THRESHOLD) + 6);
    m.startleTimer = 0;
    m.mood = getMateoMoodForTrust(m.trust);
    m.bushRustle = 0.4;
    m.happyBarkTimer = 1.2;
    m.reactionBubble = '♥';
    m.reactionTimer = 1.3;
    return { outcome: 'happy', trust: m.trust, mood: m.mood, openCard: false };
  }

  const dtTap = nowSec - m.lastTapTime;
  m.lastTapTime = nowSec;
  if (m.trust < MATEO_TRUST.HAPPY_THRESHOLD && dtTap >= 0 && dtTap < MATEO_TRUST.FAST_TAP_WINDOW_S) {
    m.trust = Math.max(0, m.trust - 6);
    m.mood = 'startled';
    m.startleTimer = 1.15;
    m.bushRustle = 0.65;
    m.reactionBubble = '...';
    m.reactionTimer = 1.15;
    return { outcome: 'startled', trust: m.trust, mood: m.mood, openCard: false };
  }

  const prevTrust = m.trust;
  const gain = m.trust >= MATEO_TRUST.HAPPY_THRESHOLD ? 8 : 18;
  m.trust = Math.min(100, m.trust + gain);
  m.startleTimer = 0;
  m.mood = getMateoMoodForTrust(m.trust);
  m.bushRustle = 0.45;
  m.reactionBubble = m.mood === 'happy' ? '♥' : m.mood === 'curious' ? '¿hm?' : '✨';
  m.reactionTimer = 1.25;

  if (m.mood === 'happy') {
    m.happyBarkTimer = 1.15;
    const justUnlocked = prevTrust < MATEO_TRUST.HAPPY_THRESHOLD;
    const shouldOpen = justUnlocked || !m.cardOpened;
    if (shouldOpen) m.cardPending = true;
    return { outcome: justUnlocked ? 'unlocked' : 'happy', trust: m.trust, mood: m.mood, openCard: shouldOpen };
  }
  return { outcome: 'calm', trust: m.trust, mood: m.mood, openCard: false };
}

export function stepMateo(m, dt, venusState) {
  m.animTime += dt;
  if (m.bushRustle > 0) m.bushRustle = Math.max(0, m.bushRustle - dt);
  if (m.reactionTimer > 0) m.reactionTimer = Math.max(0, m.reactionTimer - dt);
  if (m.happyBarkTimer > 0) m.happyBarkTimer = Math.max(0, m.happyBarkTimer - dt);

  if (m.startleTimer > 0) {
    m.startleTimer = Math.max(0, m.startleTimer - dt);
    m.mood = 'startled';
    if (m.startleTimer === 0) {
      m.mood = getMateoMoodForTrust(m.trust);
    }
  }

  const distVenus = Math.hypot(venusState.x - m.x, venusState.y - m.y);
  if (distVenus <= 125 && !venusState.moving && (venusState.z || 0) <= 1 && m.startleTimer <= 0 && m.trust < 48) {
    m.trust = Math.min(48, m.trust + 4.5 * dt);
    m.mood = getMateoMoodForTrust(m.trust);
  }

  let targetX = m.homeX - 4;
  let targetY = m.homeY - 2;
  if (m.mood === 'curious') {
    const t = Math.max(0, Math.min(1, (m.trust - MATEO_TRUST.CURIOUS_THRESHOLD) / (MATEO_TRUST.HAPPY_THRESHOLD - MATEO_TRUST.CURIOUS_THRESHOLD)));
    targetX = m.homeX + 20 + t * 28;
    targetY = m.homeY + 8 + t * 8;
  } else if (m.mood === 'happy') {
    if (venusState.resting && distVenus < 210) {
      targetX = Math.max(64, venusState.x - 42);
      targetY = venusState.y + 14;
    } else {
      targetX = m.homeX + 64;
      targetY = m.homeY + 18;
    }
  }

  const dx = targetX - m.x;
  const dy = targetY - m.y;
  const d = Math.hypot(dx, dy);
  const speed = m.mood === 'startled' ? 95 : m.mood === 'happy' ? 88 : 52;
  if (d > 3) {
    const step = Math.min(d, speed * dt);
    m.x += (dx / d) * step;
    m.y += (dy / d) * step;
    m.moving = true;
    if (Math.abs(dx) > 1) m.facing = dx >= 0 ? 1 : -1;
  } else {
    m.moving = false;
    if (distVenus < 200) {
      m.facing = venusState.x >= m.x ? 1 : -1;
    }
  }
}

// ================= UTILIDADES DE LABERINTO Y COLISION (exportadas para tests) =================

export function createRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateMaze(cols = MAZE_COLS, rows = MAZE_ROWS, seed = 1203) {
  const rng = createRng(seed);
  const grid = Array.from({ length: rows }, () => Array(cols).fill(1));
  const stack = [[1, 1]];
  grid[1][1] = 0;

  const dirs = [
    [0, -2],
    [2, 0],
    [0, 2],
    [-2, 0],
  ];

  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const candidates = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && grid[ny][nx] === 1) {
        candidates.push([nx, ny, cx + dx / 2, cy + dy / 2]);
      }
    }
    if (candidates.length === 0) {
      stack.pop();
    } else {
      const [nx, ny, mx, my] = candidates[Math.floor(rng() * candidates.length)];
      grid[my][mx] = 0;
      grid[ny][nx] = 0;
      stack.push([nx, ny]);
    }
  }

  for (let y = 2; y < rows - 2; y += 2) {
    for (let x = 2; x < cols - 2; x += 2) {
      if (grid[y][x] === 1 && rng() < 0.14) {
        const horiz = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
        const vert = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
        if (horiz || vert) grid[y][x] = 0;
      }
    }
  }

  const gx = cols - 2;
  const gy = rows - 2;
  grid[gy][gx] = 0;
  if (gx - 1 > 0 && gy - 1 > 0 && (grid[gy][gx - 1] === 0 || grid[gy - 1][gx] === 0)) {
    grid[gy][gx - 1] = 0;
  }
  return grid;
}

export function findPathBfs(grid, start, goal) {
  const rows = grid.length;
  const cols = grid[0].length;
  const key = (x, y) => `${x},${y}`;
  const q = [start];
  const prev = new Map();
  prev.set(key(start[0], start[1]), null);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (q.length > 0) {
    const [cx, cy] = q.shift();
    if (cx === goal[0] && cy === goal[1]) {
      const path = [];
      let cur = goal;
      while (cur) {
        path.push(cur);
        cur = prev.get(key(cur[0], cur[1]));
      }
      path.reverse();
      return path;
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      if (grid[ny][nx] !== 0) continue;
      const k = key(nx, ny);
      if (!prev.has(k)) {
        prev.set(k, [cx, cy]);
        q.push([nx, ny]);
      }
    }
  }
  return [];
}

/**
 * Capa 2 (Invisible): Grilla dividida en secciones pequenas de 24x24 px.
 * 0 = libre, 1 = solido (agua, troncos, casita, letrero, faroles, bordes), 2 = muelle caminable.
 */
export function buildSanctuaryCollisionGrid() {
  const grid = new Uint8Array(COL_COLS * COL_ROWS);
  const setCell = (gx, gy, val) => {
    if (gx >= 0 && gx < COL_COLS && gy >= 0 && gy < COL_ROWS) {
      grid[gy * COL_COLS + gx] = val;
    }
  };
  const markWorldRect = (x0, y0, x1, y1, val) => {
    const gx0 = Math.floor(x0 / COL_TILE);
    const gy0 = Math.floor(y0 / COL_TILE);
    const gx1 = Math.floor((x1 - 1) / COL_TILE);
    const gy1 = Math.floor((y1 - 1) / COL_TILE);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        setCell(gx, gy, val);
      }
    }
  };

  // Borde superior del cielo/horizonte y perimetro del mapa
  markWorldRect(0, 0, SANC_W, 148, CELL_SOLID);
  markWorldRect(0, SANC_H - 24, SANC_W, SANC_H, CELL_SOLID);
  markWorldRect(0, 0, 24, SANC_H, CELL_SOLID);
  markWorldRect(SANC_W - 24, 0, SANC_W, SANC_H, CELL_SOLID);

  // Lago eliptico nadable (secciones dentro de la elipse)
  for (let gy = 0; gy < COL_ROWS; gy++) {
    for (let gx = 0; gx < COL_COLS; gx++) {
      const cx = (gx + 0.5) * COL_TILE;
      const cy = (gy + 0.5) * COL_TILE;
      const dx = (cx - LAKE.cx) / LAKE.rx;
      const dy = (cy - LAKE.cy) / LAKE.ry;
      if (dx * dx + dy * dy < 0.96) {
        setCell(gx, gy, CELL_WATER);
      }
      // Isla secreta de Cielo en la parte lejana del lago (caminable)
      const idx = (cx - ISLAND.cx) / ISLAND.rx;
      const idy = (cy - ISLAND.cy) / ISLAND.ry;
      if (idx * idx + idy * idy < 0.92) {
        setCell(gx, gy, CELL_FREE);
      }
    }
  }

  // Reafirmar bordes del mapa como solidos para no salir nadando fuera
  markWorldRect(0, SANC_H - 24, SANC_W, SANC_H, CELL_SOLID);
  markWorldRect(SANC_W - 24, 0, SANC_W, SANC_H, CELL_SOLID);

  // Muelle de madera: sobrescribe el agua para caminar seco sobre la orilla
  markWorldRect(DOCK.x0, DOCK.y0, DOCK.x1, DOCK.y1, CELL_DOCK);

  // Cubierta abordable del Barco de los Mugiwara (CELL_DOCK) + mastil/vela solido
  markWorldRect(1032, 504, 1128, 576, CELL_DOCK);
  markWorldRect(1032, 456, 1080, 504, CELL_SOLID);

  // Casita de Caramelo + letrero (solo huella de base, permitiendo pasar por detras del tejado)
  markWorldRect(DOGHOUSE.x - 102, DOGHOUSE.y - 28, DOGHOUSE.x - 36, DOGHOUSE.y - 2, CELL_SOLID);
  markWorldRect(DOGHOUSE.x - 24, DOGHOUSE.y - 42, DOGHOUSE.x + 102, DOGHOUSE.y - 2, CELL_SOLID);

  // Nueva casita de Cielo + letrero en la isla del lago
  markWorldRect(DOGHOUSE_CIELO.x - 92, DOGHOUSE_CIELO.y - 28, DOGHOUSE_CIELO.x - 30, DOGHOUSE_CIELO.y - 2, CELL_SOLID);
  markWorldRect(DOGHOUSE_CIELO.x - 20, DOGHOUSE_CIELO.y - 42, DOGHOUSE_CIELO.x + 96, DOGHOUSE_CIELO.y - 2, CELL_SOLID);

  // Casita de Mateo + letrero y raiz del arbusto celeste en su rincon tranquilo
  markWorldRect(DOGHOUSE_MATEO.x - 92, DOGHOUSE_MATEO.y - 28, DOGHOUSE_MATEO.x - 30, DOGHOUSE_MATEO.y - 2, CELL_SOLID);
  markWorldRect(DOGHOUSE_MATEO.x - 20, DOGHOUSE_MATEO.y - 42, DOGHOUSE_MATEO.x + 96, DOGHOUSE_MATEO.y - 2, CELL_SOLID);
  markWorldRect(MATEO_BUSH.x - 16, MATEO_BUSH.y - 22, MATEO_BUSH.x + 18, MATEO_BUSH.y + 2, CELL_SOLID);

  // Pilares laterales de la entrada a la Cueva de Zafiros y del Jardin Zen (centro libre)
  markWorldRect(CAVE_PORTAL.x - 48, CAVE_PORTAL.y - 24, CAVE_PORTAL.x - 24, CAVE_PORTAL.y + 4, CELL_SOLID);
  markWorldRect(CAVE_PORTAL.x + 24, CAVE_PORTAL.y - 24, CAVE_PORTAL.x + 48, CAVE_PORTAL.y + 4, CELL_SOLID);
  markWorldRect(ZEN_PORTAL.x - 48, ZEN_PORTAL.y - 20, ZEN_PORTAL.x - 24, ZEN_PORTAL.y + 4, CELL_SOLID);
  markWorldRect(ZEN_PORTAL.x + 24, ZEN_PORTAL.y - 20, ZEN_PORTAL.x + 48, ZEN_PORTAL.y + 4, CELL_SOLID);

  // Base de cada tronco de cerezo (deja libre la copa superior para efecto 2.5D)
  for (const t of TREES) {
    markWorldRect(t.x - 22, t.y - 24, t.x + 22, t.y + 4, CELL_SOLID);
  }

  // Postes de faroles
  for (const l of LANTERNS) {
    markWorldRect(l.x - 10, l.y - 16, l.x + 10, l.y + 4, CELL_SOLID);
  }

  return grid;
}

// ================= ESTADO DEL JUEGO =================

let canvas = null;
let ctx = null;
let resizeObserver = null;
let viewW = 960;
let viewH = 640;

let active = false;
let started = false;
let mounted = false;
let controlsModalOpen = false;
let mateoCardOpen = false;
let debugCollision = false;
let rafId = 0;
let lastNow = 0;
let simTime = 0;
let lifecycleAbort = null;
let unsubscribeAudioUi = null;

const mateoHold = {
  active: false,
  pointerId: null,
  elapsed: 0,
  tickAccum: 0,
};

const images = {};
let spritesLoaded = false;

const keys = new Set();
const touchVec = { x: 0, y: 0 };
let moveTarget = null;

let mazeSeed = 1203;
let mazeGrid = null;
let mazeDecor = null;
let hintTimer = 0;
let hintPath = [];

const sanctuaryGrid = buildSanctuaryCollisionGrid();

let phase = 'maze'; // 'maze' | 'transition' | 'sanctuary' | 'cave' | 'zen' | 'ship'
let maze3d = null;
let cave3d = null;
let zenGarden = null;
let ship3d = null;
let lastShipDeckNearby = false;
let subSceneSeq = 0;
let portalEntryCooldown = 0;
let lastVisitedPortal = 'cave';
let transitionTimer = 0;
let transitionBlend = 0;
let atmosphereIdx = 0;
let mewMsgIdx = 0;
let carameloMsgIdx = 0;
let cieloMsgIdx = 0;
let luffyMsgIdx = 0;
let mateoMsgIdx = 0;

let cam = { x: 0, y: 0 };

const venus = {
  x: TILE * 1.5,
  y: TILE * 1.5,
  z: 0,
  vz: 0,
  dir: 'down',
  moving: false,
  resting: false,
  swimming: false,
  swimWakeTimer: 0,
  cheerTimer: 0,
  animTime: 0,
};

const mew = {
  x: (MAZE_COLS - 1.5) * TILE,
  y: (MAZE_ROWS - 1.5) * TILE,
  dir: 'down',
  happyTimer: 0,
  animTime: 0,
};

const caramelo = {
  homeX: 430,
  homeY: 540,
  x: 455,
  y: 555,
  facing: 1,
  state: 'idle',
  stateTimer: 0,
  barkTimer: 0,
  animTime: 0,
  targetX: 465,
  targetY: 560,
};

const cielo = {
  discovered: false,
  homeX: 1245,
  homeY: 815,
  x: 1245,
  y: 815,
  facing: -1,
  state: 'idle1',
  stateTimer: 0,
  jumpTimer: 0,
  animTime: 0,
  targetX: 1230,
  targetY: 815,
};

const luffy = {
  discovered: false,
  homeX: 1080,
  homeY: 548,
  x: 1080,
  y: 548,
  dir: 'down',
  moving: false,
  stateTimer: 0,
  animTime: 0,
  targetX: 1080,
  targetY: 548,
};

const mateo = createMateoState();

const particles = [];
const ripples = [];
const splashes = [];
const worldDecor = buildSanctuaryDecor();

let dialogue = {
  text: '',
  speaker: '',
  timer: 0,
};

// ================= CARGA DE SPRITES Y TAMANO RESPONSIVO =================

function loadSprites() {
  if (spritesLoaded) return;
  spritesLoaded = true;
  const toLoad = [
    ['venus', SPRITE_DATA.venus.src],
    ['portrait', SPRITE_DATA.venus.portrait],
    ['mew', SPRITE_DATA.mew.src],
    ['puppy', SPRITE_DATA.puppy.src],
    ['cielo', SPRITE_DATA.cielo.src],
    ['luffy', SPRITE_DATA.luffy.src],
    ['mugiwaraShip', SPRITE_DATA.mugiwaraShip.src],
    ['sakuraTree', SPRITE_DATA.sakuraTree.src],
    ['doghouse', SPRITE_DATA.doghouse.src],
    ['doghouseCielo', SPRITE_DATA.doghouseCielo.src],
    ['doghouseMateo', SPRITE_DATA.doghouseMateo.src],
    ['mateo', SPRITE_DATA.mateo.src],
    ['mateoPortrait', SPRITE_DATA.mateo.portrait],
    ['sakuraPetals', SPRITE_DATA.sakuraPetals.src],
    ['waterRipples', SPRITE_DATA.waterRipples.src],
    ['waterSplash', SPRITE_DATA.waterSplash.src],
  ];
  for (const [key, src] of toLoad) {
    const img = new Image();
    img.src = src;
    images[key] = img;
  }
}

function syncCanvasSize() {
  if (!canvas) return;
  const wrap = canvas.parentElement;
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;

  // Escala pixel limpia segun dispositivo para aprovechar toda la pantalla sin que los sprites se vean diminutos
  const zoom = rect.width >= 900 ? 1.25 : 1.0;
  const nextW = Math.max(360, Math.round(rect.width / zoom));
  const nextH = Math.max(320, Math.round(rect.height / zoom));
  if (viewW !== nextW || viewH !== nextH || canvas.width !== nextW || canvas.height !== nextH) {
    viewW = nextW;
    viewH = nextH;
    canvas.width = nextW;
    canvas.height = nextH;
  }
}

function drawSpriteFrame(sheetKey, spec, frameIdx, dx, dy, scale = 1, flipX = false, anchor = 'bottom') {
  const img = images[sheetKey];
  if (!img || !img.complete || img.naturalWidth === 0) return;
  const cw = spec.cellW;
  const ch = spec.cellH;
  const sx = frameIdx * cw;
  const dw = cw * scale;
  const dh = ch * scale;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(dx), Math.round(dy));
  if (flipX) ctx.scale(-1, 1);
  const offY = anchor === 'center' ? -dh / 2 : -dh;
  ctx.drawImage(img, sx, 0, cw, ch, -dw / 2, offY, dw, dh);
  ctx.restore();
}

function drawFullSprite(sheetKey, dx, dy, scale = 1) {
  const img = images[sheetKey];
  if (!img || !img.complete || img.naturalWidth === 0) return;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, Math.round(dx - dw / 2), Math.round(dy - dh), dw, dh);
  ctx.restore();
}

// ================= CONSTRUCCION DEL MUNDO =================

function buildMazeDecor(grid, seed) {
  const rng = createRng(seed + 99);
  const lanterns = [];
  const puddles = [];
  const flowers = [];

  for (let y = 1; y < MAZE_ROWS - 1; y++) {
    for (let x = 1; x < MAZE_COLS - 1; x++) {
      if (grid[y][x] === 0) {
        const px = (x + 0.5) * TILE;
        const py = (y + 0.5) * TILE;
        const isStart = x === 1 && y === 1;
        const isGoal = x >= MAZE_COLS - 3 && y >= MAZE_ROWS - 3;
        if (!isStart && !isGoal) {
          const r = rng();
          if (r < 0.08) {
            puddles.push({ x: px, y: py, rx: 14 + rng() * 5, ry: 9 + rng() * 3 });
          } else if (r < 0.24) {
            lanterns.push({ x: px - 18, y: py - 18 });
          }
        }
      } else if (rng() < 0.45) {
        flowers.push({
          x: (x + 0.2 + rng() * 0.6) * TILE,
          y: (y + 0.15 + rng() * 0.5) * TILE,
          frame: SPRITE_DATA.sakuraPetals.flowers[Math.floor(rng() * 5)],
        });
      }
    }
  }
  return { lanterns, puddles, flowers };
}

function buildSanctuaryDecor() {
  const rng = createRng(777);

  // Flores pixel-art en zonas libres de la pradera
  const flowers = [];
  const flowerFrames = SPRITE_DATA.sakuraPetals.flowers;
  for (let i = 0; i < 85; i++) {
    const fx = 60 + rng() * (SANC_W - 140);
    const fy = 170 + rng() * (SANC_H - 220);
    const dx = (fx - LAKE.cx) / (LAKE.rx + 28);
    const dy = (fy - LAKE.cy) / (LAKE.ry + 28);
    if (dx * dx + dy * dy < 1.0) continue;
    if (fx > DOGHOUSE.x - 125 && fx < DOGHOUSE.x + 125 && fy > DOGHOUSE.y - 65 && fy < DOGHOUSE.y + 30) continue;
    if (fx > DOGHOUSE_MATEO.x - 115 && fx < MATEO_BUSH.x + 48 && fy > DOGHOUSE_MATEO.y - 65 && fy < MATEO_BUSH.y + 36) continue;
    flowers.push({
      x: fx,
      y: fy,
      frame: flowerFrames[i % flowerFrames.length],
      phase: rng() * TAU,
      scale: 0.48 + (i % 3) * 0.12,
    });
  }

  // Flores celestes suaves guiando hacia el rincon tranquilo de Mateo
  const celesteTrail = [
    { x: 465, y: 745 },
    { x: 420, y: 795 },
    { x: 385, y: 845 },
    { x: 448, y: 882 },
    { x: 358, y: 928 },
    { x: 432, y: 936 },
  ];

  // Nenufares en el lago (fuera del muelle y fuera de la isla de Cielo)
  const lilies = [
    { x: 925, y: 555, lotus: true },
    { x: 1025, y: 805, lotus: false },
    { x: 1125, y: 545, lotus: true },
    { x: 895, y: 810, lotus: true },
  ];

  // Petalos sakura cayendo y luciernagas
  const petalFrames = SPRITE_DATA.sakuraPetals.petals;
  const ambientMotes = Array.from({ length: 42 }, (_, i) => ({
    x: rng() * SANC_W,
    y: rng() * SANC_H,
    vx: -12 + rng() * 24,
    vy: 18 + rng() * 22,
    phase: rng() * TAU,
    spin: (rng() - 0.5) * 1.4,
    frame: petalFrames[i % petalFrames.length],
    scale: 0.45 + (i % 3) * 0.12,
  }));

  return { flowers, celesteTrail, lilies, ambientMotes };
}

function ensureMaze3D() {
  if (maze3d) return maze3d;
  maze3d = createMaze3DController({
    onDialogue: (speaker, text, dur) => showDialogue(speaker, text, dur),
    onMewFound: () => {
      markMazeCompleted();
      setMazeProgress({ state: MAZE_PHASE_STATES.MEW_FOUND, completed: true });
      showDialogue(
        'Mew ✨',
        '¡Lo lograste! Qué valiente eres... ven, entremos juntos a nuestro lugar tranquilo~',
        4.6
      );
      updateHud();
    },
    onTransitionStart: () => {
      phase = 'transition';
      transitionBlend = 0;
      prepareSanctuaryArrivalState();
      if (canvas) {
        canvas.style.opacity = '0';
      }
      render();
      updateHud();
    },
    onTransitionProgress: (u) => {
      transitionBlend = u;
      if (canvas) {
        const sAlpha = u < 0.58 ? 0 : Math.min(1, (u - 0.58) / 0.42);
        canvas.style.opacity = String(sAlpha);
      }
    },
    onTransitionComplete: () => {
      maze3d?.dispose();
      maze3d = null;
      if (canvas) canvas.style.opacity = '1';
      enterSanctuary();
    },
  });
  return maze3d;
}

function resetToMaze(newSeed = false) {
  if (newSeed) mazeSeed += 17;
  phase = 'maze';
  setSubScene('maze');
  transitionTimer = 0;
  transitionBlend = 0;
  hintTimer = 0;
  hintPath = [];
  particles.length = 0;
  ripples.length = 0;
  setMateoCardVisible(false);

  if (canvas) canvas.style.opacity = '0';

  const stage = document.querySelector('.sanctuary-stage-wrap');
  const shared = getSharedState();
  const ctrl = ensureMaze3D();
  if (newSeed) {
    ctrl.restart(true, stage, shared);
  } else if (!ctrl.isMounted()) {
    ctrl.mount(stage, shared, { seed: mazeSeed });
  }

  music.setScenePhase('maze');
  if (started) {
    if (!newSeed) ctrl.startAudio();
    showDialogue(
      'Sailor Venus',
      'Encuentra a Mew en la oscuridad. Pulsa F para tu linterna y H si necesitas un destello guía.',
      4.6
    );
  }
  updateHud();
}

function prepareSanctuaryArrivalState() {
  particles.length = 0;
  ripples.length = 0;

  venus.x = 560;
  venus.y = 635;
  venus.z = 0;
  venus.vz = 0;
  venus.dir = 'down';
  venus.resting = false;
  venus.swimming = false;
  venus.cheerTimer = 1.4;

  mew.x = 515;
  mew.y = 605;
  mew.happyTimer = 1.6;

  caramelo.x = 455;
  caramelo.y = 555;
  caramelo.state = 'idle';
  caramelo.barkTimer = 1.1;

  cielo.discovered = false;
  cielo.x = cielo.homeX;
  cielo.y = cielo.homeY;
  cielo.state = 'idle1';
  cielo.jumpTimer = 0;

  luffy.discovered = false;
  luffy.x = luffy.homeX;
  luffy.y = luffy.homeY;
  luffy.dir = 'down';
  luffy.moving = false;
  Object.assign(mateo, createMateoState());
  setMateoCardVisible(false);
  splashes.length = 0;

  cam.x = venus.x - viewW / 2;
  cam.y = venus.y - viewH / 2;
}

function enterSanctuary({ silentWelcome = false } = {}) {
  phase = 'sanctuary';
  setSubScene('sanctuary');
  transitionTimer = 0;
  transitionBlend = 1;
  if (canvas) canvas.style.opacity = '1';
  prepareSanctuaryArrivalState();

  setMazeProgress({
    state: MAZE_PHASE_STATES.SANCTUARY_ACTIVE,
    transitionProgress: 1,
    threatProximity: 0,
    alertActive: false,
  });

  music.setScenePhase('sanctuary');
  if (!silentWelcome) {
    showDialogue(
      'Mew ✨',
      '¡Bienvenida al Santuario Celeste! Ahí está Caramelo, puedes nadar al lago o visitar a Mateo en el rincón celeste del sur.',
      6.2
    );
  } else {
    showDialogue('', '', 0);
  }
  updateHud();
}

// ================= INTERACCIONES Y DIALOGOS =================

function showDialogue(speaker, text, duration = 4.5, action = null) {
  dialogue.speaker = speaker;
  dialogue.text = text;
  dialogue.timer = duration;
  const box = document.getElementById('sanctuary-dialogue');
  const spEl = document.getElementById('sanctuary-speaker');
  const txEl = document.getElementById('sanctuary-dialogue-text');
  const actBtn = document.getElementById('sanctuary-dialogue-action');
  if (spEl) spEl.textContent = speaker;
  if (txEl) txEl.textContent = text;
  if (actBtn) {
    if (action && action.label && typeof action.onClick === 'function') {
      actBtn.textContent = action.label;
      actBtn.onclick = () => {
        dialogue.timer = 0;
        if (box) box.classList.remove('visible');
        actBtn.hidden = true;
        action.onClick();
      };
      actBtn.hidden = false;
    } else {
      actBtn.onclick = null;
      actBtn.hidden = true;
    }
  }
  if (box) box.classList.toggle('visible', Boolean(text));
}

function updateDialogue(dt) {
  if (dialogue.timer > 0) {
    dialogue.timer -= dt;
    if (dialogue.timer <= 0) {
      dialogue.timer = 0;
      const box = document.getElementById('sanctuary-dialogue');
      const actBtn = document.getElementById('sanctuary-dialogue-action');
      if (box) box.classList.remove('visible');
      if (actBtn) {
        actBtn.onclick = null;
        actBtn.hidden = true;
      }
    }
  }
}

function spawnBurst(x, y, z, color, count = 10, symbol = 'spark') {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + Math.random() * 0.4;
    const sp = 28 + Math.random() * 55;
    particles.push({
      x,
      y,
      z: z + 10,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp * 0.65,
      vz: 45 + Math.random() * 75,
      life: 0.75 + Math.random() * 0.5,
      color,
      symbol,
    });
  }
}

function triggerJump() {
  if (!started || phase !== 'sanctuary') return;
  if (venus.resting) venus.resting = false;
  if (venus.z <= 0.5) {
    venus.vz = 285;
    venus.z = 1;
    music.playJumpSfx();
    spawnBurst(venus.x, venus.y, 0, '#bae6fd', 6, 'dot');
    mew.happyTimer = Math.max(mew.happyTimer, 0.8);
  }
}

function setMateoCardVisible(visible) {
  mateoCardOpen = visible;
  const modal = document.getElementById('mateo-card-modal');
  if (modal) modal.classList.toggle('hidden', !visible);
  if (visible) {
    mateo.cardOpened = true;
    mateo.cardPending = false;
    keys.clear();
    touchVec.x = 0;
    touchVec.y = 0;
    moveTarget = null;
    mateoHold.active = false;
  }
}

function handleMateoInteraction(mode = 'tap') {
  const res = interactMateo(mateo, simTime, mode);
  venus.resting = false;
  mateo.facing = venus.x >= mateo.x ? 1 : -1;

  if (res.outcome === 'startled') {
    music.playRustleSfx();
    spawnBurst(mateo.x, mateo.y - 16, 10, '#bae6fd', 5, 'dot');
    showDialogue(
      'Mateo 🐾',
      'Shh... Mateo es un poquito tímido. Acércate despacito, espera un segundo entre toques o mantén pulsado suave.',
      3.8
    );
    return;
  }

  if (res.outcome === 'unlocked') {
    venus.cheerTimer = 1.2;
    music.playMateoHappySfx();
    music.playBarkSfx();
    spawnBurst(mateo.x, mateo.y - 18, 18, '#7dd3fc', 12, 'star');
    spawnBurst(mateo.x, mateo.y - 22, 22, '#f472b6', 10, 'heart');
    showDialogue(
      'Mateo 💙',
      '¡Mateo salió por completo moviendo la cola! Se siente muy seguro contigo.',
      4.8
    );
    setMateoCardVisible(true);
    return;
  }

  if (res.outcome === 'happy') {
    venus.cheerTimer = 0.9;
    music.playMateoHappySfx();
    spawnBurst(mateo.x, mateo.y - 14, 16, '#f472b6', 9, 'heart');
    const msg = MATEO_HAPPY_MESSAGES[mateoMsgIdx % MATEO_HAPPY_MESSAGES.length];
    mateoMsgIdx += 1;
    showDialogue('Mateo 💙', msg, 4.4);
    if (res.openCard) setMateoCardVisible(true);
    return;
  }

  // Estado calmado (hidden -> curious)
  const ratio = mateo.trust / MATEO_TRUST.HAPPY_THRESHOLD;
  music.playTrustChimeSfx(ratio);
  spawnBurst(mateo.x, mateo.y - 14, 12, '#7dd3fc', 7, 'star');
  if (mateo.mood === 'curious') {
    showDialogue('Mateo 🐾', MATEO_CALM_MESSAGES[1 + (mateoMsgIdx % 2)], 3.8);
    mateoMsgIdx += 1;
  } else {
    showDialogue('Mateo 🐾', MATEO_CALM_MESSAGES[0], 3.4);
  }
}

function triggerInteract() {
  if (!started) return;
  if (phase === 'maze') {
    showHint();
    return;
  }
  if (phase !== 'sanctuary') return;

  const dCaramelo = Math.hypot(venus.x - caramelo.x, venus.y - caramelo.y);
  const dCielo = cielo.discovered ? Math.hypot(venus.x - cielo.x, venus.y - cielo.y) : Infinity;
  const dLuffy = Math.hypot(venus.x - luffy.x, venus.y - luffy.y);
  const dMateo = Math.hypot(venus.x - mateo.x, venus.y - mateo.y);
  const dMew = Math.hypot(venus.x - mew.x, venus.y - mew.y);
  const dCavePortal = Math.hypot(venus.x - CAVE_PORTAL.x, venus.y - CAVE_PORTAL.y);
  const dZenPortal = Math.hypot(venus.x - ZEN_PORTAL.x, venus.y - ZEN_PORTAL.y);

  if (dCavePortal <= 78) {
    enterCaveDirect();
  } else if (dZenPortal <= 78) {
    enterZenDirect();
  } else if (dMateo <= 165 && dMateo <= dCaramelo && dMateo <= dCielo && dMateo <= dLuffy && dMateo <= dMew + 30) {
    handleMateoInteraction('tap');
  } else if (dLuffy <= 115 && dLuffy <= dCielo && dLuffy <= dCaramelo && dLuffy <= dMew + 20) {
    venus.resting = false;
    venus.cheerTimer = 0.9;
    luffy.discovered = true;
    music.playBarkSfx();
    spawnBurst(luffy.x, luffy.y - 12, 16, '#facc15', 9, 'heart');
    const msg = LUFFY_MESSAGES[luffyMsgIdx % LUFFY_MESSAGES.length];
    luffyMsgIdx += 1;
    showDialogue('Luffy 🐶🏴‍☠️', msg, 10.0, {
      label: '🚪 Entrar al camarote',
      onClick: () => enterShipDirect(),
    });
    updateHud();
  } else if (dCielo <= 125 && dCielo <= dCaramelo && dCielo <= dMew + 25) {
    venus.resting = false;
    venus.cheerTimer = 0.9;
    cielo.state = 'jump';
    cielo.jumpTimer = 1.2;
    cielo.facing = venus.x >= cielo.x ? 1 : -1;
    music.playBarkSfx();
    spawnBurst(cielo.x, cielo.y - 10, 14, '#f472b6', 9, 'heart');
    const msg = CIELO_MESSAGES[cieloMsgIdx % CIELO_MESSAGES.length];
    cieloMsgIdx += 1;
    showDialogue('Sailor Venus 💕', msg, 4.6);
  } else if (dCaramelo <= 125 && dCaramelo <= dMew + 25) {
    venus.resting = false;
    venus.cheerTimer = 0.9;
    caramelo.state = 'bark';
    caramelo.barkTimer = 1.4;
    caramelo.facing = venus.x >= caramelo.x ? 1 : -1;
    music.playBarkSfx();
    spawnBurst(caramelo.x, caramelo.y - 12, 16, '#fb7185', 8, 'heart');
    const msg = CARAMELO_MESSAGES[carameloMsgIdx % CARAMELO_MESSAGES.length];
    carameloMsgIdx += 1;
    showDialogue('Caramelo 🐶', msg, 4.5);
  } else if (dMew <= 135) {
    venus.resting = false;
    venus.cheerTimer = 0.9;
    mew.happyTimer = 1.6;
    music.playHeartSfx();
    spawnBurst(mew.x, mew.y, 20, '#f472b6', 10, 'star');
    const msg = MEW_MESSAGES[mewMsgIdx % MEW_MESSAGES.length];
    mewMsgIdx += 1;
    showDialogue('Mew ✨', msg, 4.5);
  } else {
    venus.cheerTimer = 0.7;
    music.playHeartSfx();
    spawnBurst(venus.x, venus.y, 12, '#93c5fd', 7, 'star');
    showDialogue('Sailor Venus', 'Acércate a Caramelo, Mateo o Mew para saludarlos~', 3.0);
  }
}

function toggleRest() {
  if (!started || phase !== 'sanctuary') return;
  venus.resting = !venus.resting;
  if (venus.resting) {
    showDialogue('Sailor Venus', 'Qué paz se siente aquí... Caramelo y Mew descansan contigo.', 4.5);
  } else {
    showDialogue('Sailor Venus', '¡A seguir paseando por el santuario!', 2.2);
  }
  updateHud();
}

function showHint() {
  if (!started || phase !== 'maze') return;
  maze3d?.triggerHint();
}

function cycleAtmosphere() {
  atmosphereIdx = (atmosphereIdx + 1) % ATMOSPHERES.length;
  updateHud();
}

function setStartOverlayVisible(visible) {
  controlsModalOpen = visible;
  const el = document.getElementById('sanctuary-start-overlay');
  if (el) el.classList.toggle('hidden', !visible);
}

// ================= COLISIONES Y FISICA =================

function isMazeWallAt(px, py) {
  const r = 12;
  const corners = [
    [px - r, py - r * 0.7],
    [px + r, py - r * 0.7],
    [px - r, py + r * 0.5],
    [px + r, py + r * 0.5],
  ];
  for (const [cx, cy] of corners) {
    const gx = Math.floor(cx / TILE);
    const gy = Math.floor(cy / TILE);
    if (gx < 0 || gx >= MAZE_COLS || gy < 0 || gy >= MAZE_ROWS) return true;
    if (mazeGrid[gy][gx] !== 0) return true;
  }
  return false;
}

function getSanctuaryCellAt(px, py) {
  const gx = Math.floor(px / COL_TILE);
  const gy = Math.floor(py / COL_TILE);
  if (gx < 0 || gx >= COL_COLS || gy < 0 || gy >= COL_ROWS) return CELL_SOLID;
  return sanctuaryGrid[gy * COL_COLS + gx];
}

function spawnWaterSplash(x, y) {
  splashes.push({ x, y, animTime: 0, frameCount: SPRITE_DATA.waterSplash.frames });
  music.playSplashSfx();
}

function isSanctuaryBlocked(px, py) {
  const rx = 10;
  const ryTop = 10;
  const ryBot = 4;
  const corners = [
    [px - rx, py - ryTop],
    [px + rx, py - ryTop],
    [px - rx, py + ryBot],
    [px + rx, py + ryBot],
  ];
  for (const [cx, cy] of corners) {
    const gx = Math.floor(cx / COL_TILE);
    const gy = Math.floor(cy / COL_TILE);
    if (gx < 0 || gx >= COL_COLS || gy < 0 || gy >= COL_ROWS) return true;
    if (sanctuaryGrid[gy * COL_COLS + gx] === CELL_SOLID) return true;
  }
  return false;
}

function moveWithSlide(entity, dx, dy, blocker) {
  if (!blocker(entity.x + dx, entity.y)) entity.x += dx;
  if (!blocker(entity.x, entity.y + dy)) entity.y += dy;
}

function updateCamera(worldW, worldH, dt, smooth = 7) {
  const targetX = worldW <= viewW
    ? -(viewW - worldW) / 2
    : Math.max(0, Math.min(worldW - viewW, venus.x - viewW / 2));
  const targetY = worldH <= viewH
    ? -(viewH - worldH) / 2
    : Math.max(0, Math.min(worldH - viewH, venus.y - viewH / 2));

  cam.x += (targetX - cam.x) * Math.min(1, dt * smooth);
  cam.y += (targetY - cam.y) * Math.min(1, dt * smooth);
}

function stepWorld(dt) {
  simTime += dt;
  updateDialogue(dt);

  // Antes de iniciar, solo animar suavemente el fondo para vista previa
  if (!started) {
    mew.animTime += dt;
    if (phase === 'maze') updateCamera(MAZE_W, MAZE_H, dt, 10);
    else {
      stepSanctuaryMotes(dt);
      updateCamera(SANC_W, SANC_H, dt, 10);
    }
    return;
  }

  let ix = touchVec.x;
  let iy = touchVec.y;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) ix -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) ix += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) iy -= 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) iy += 1;

  const mag = Math.hypot(ix, iy);
  if (mag > 0.05) {
    moveTarget = null;
  } else if (moveTarget && !controlsModalOpen && !mateoCardOpen) {
    const mdx = moveTarget.x - venus.x;
    const mdy = moveTarget.y - venus.y;
    const md = Math.hypot(mdx, mdy);
    if (md > 8) {
      ix = mdx / md;
      iy = mdy / md;
    } else {
      moveTarget = null;
    }
  }
  const moveMag = Math.hypot(ix, iy);
  if (moveMag > 1) {
    ix /= moveMag;
    iy /= moveMag;
  }

  const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const baseSpeed = venus.swimming ? 132 : 180;
  const speed = running ? baseSpeed * 1.32 : baseSpeed;

  if (phase === 'transition') {
    stepSanctuaryCompanions(dt);
    stepSanctuaryMotes(dt);
    updateCamera(SANC_W, SANC_H, dt, 6);
    stepParticles(dt);
    return;
  }

  if (phase === 'maze') {
    return;
  }

  if (moveMag > 0.05 && !controlsModalOpen && !mateoCardOpen) {
    venus.resting = false;
    venus.moving = true;
    if (Math.abs(ix) > Math.abs(iy)) venus.dir = ix < 0 ? 'left' : 'right';
    else venus.dir = iy < 0 ? 'up' : 'down';
    const blocker = phase === 'maze' ? isMazeWallAt : isSanctuaryBlocked;
    moveWithSlide(venus, ix * speed * dt, iy * speed * dt, blocker);
    venus.animTime += dt * (running ? 1.35 : 1.0);
    if (venus.swimming) {
      venus.swimWakeTimer -= dt;
      if (venus.swimWakeTimer <= 0) {
        venus.swimWakeTimer = 0.22;
        ripples.push({ x: venus.x, y: venus.y - 2, r: 5, life: 0.75 });
      }
    }
  } else {
    venus.moving = false;
  }

  // Detectar entrada/salida al agua en el Santuario
  if (phase === 'sanctuary') {
    const cellNow = getSanctuaryCellAt(venus.x, venus.y);
    const shouldSwim = venus.z <= 2 && cellNow === CELL_WATER;
    if (shouldSwim !== venus.swimming) {
      venus.swimming = shouldSwim;
      if (venus.z <= 2) {
        spawnWaterSplash(venus.x, venus.y);
      }
    }
    if (venus.swimming && venus.resting) venus.resting = false;
  } else {
    venus.swimming = false;
  }

  if (venus.z > 0 || venus.vz !== 0) {
    venus.z += venus.vz * dt;
    venus.vz -= 780 * dt;
    if (venus.z <= 0) {
      venus.z = 0;
      venus.vz = 0;
      if (phase === 'sanctuary' && getSanctuaryCellAt(venus.x, venus.y) === CELL_WATER) {
        venus.swimming = true;
        spawnWaterSplash(venus.x, venus.y);
      } else {
        spawnBurst(venus.x, venus.y, 0, '#e0f2fe', 5, 'dot');
      }
      if (phase === 'maze') {
        for (const p of mazeDecor.puddles) {
          if (Math.hypot(venus.x - p.x, venus.y - p.y) < p.rx + 8) {
            ripples.push({ x: venus.x, y: venus.y, r: 4, life: 0.7 });
          }
        }
      }
    }
  }

  if (venus.cheerTimer > 0) venus.cheerTimer = Math.max(0, venus.cheerTimer - dt);

  if (phase === 'maze') {
    if (hintTimer > 0) hintTimer = Math.max(0, hintTimer - dt);
    mew.animTime += dt;
    if (Math.hypot(venus.x - mew.x, venus.y - mew.y) < 44) {
      phase = 'transition';
      transitionTimer = 0;
      mew.happyTimer = 2.0;
      venus.cheerTimer = 2.0;
      music.playMeetMewSfx();
      spawnBurst(mew.x, mew.y, 20, '#f472b6', 18, 'star');
      showDialogue(
        'Mew ✨',
        '¡Lo lograste, Venus! Te estaba esperando. Ven, entremos juntos a nuestro lugar tranquilo~',
        3.2
      );
      updateHud();
    }
    updateCamera(MAZE_W, MAZE_H, dt, 8);
  }

  if (phase === 'sanctuary') {
    if (portalEntryCooldown > 0) portalEntryCooldown = Math.max(0, portalEntryCooldown - dt);
    if (portalEntryCooldown <= 0 && !controlsModalOpen && !mateoCardOpen) {
      if (Math.hypot(venus.x - CAVE_PORTAL.x, venus.y - CAVE_PORTAL.y) < 34) {
        enterCaveDirect();
        return;
      }
      if (Math.hypot(venus.x - ZEN_PORTAL.x, venus.y - ZEN_PORTAL.y) < 34) {
        enterZenDirect();
        return;
      }
    }
    if (mateoHold.active && !controlsModalOpen && !mateoCardOpen) {
      const dMateo = Math.hypot(venus.x - mateo.x, venus.y - mateo.y);
      if (dMateo <= 190) {
        mateoHold.elapsed += dt;
        if (mateoHold.elapsed >= 0.42) {
          mateoHold.tickAccum += dt;
          if (mateoHold.tickAccum >= MATEO_TRUST.HOLD_TICK_INTERVAL_S) {
            mateoHold.tickAccum = 0;
            handleMateoInteraction('hold');
          }
        }
      } else {
        mateoHold.active = false;
      }
    }
    stepSanctuaryCompanions(dt);
    stepSanctuaryMotes(dt);
    updateCamera(SANC_W, SANC_H, dt, 6);
  }

  stepParticles(dt);
}

function stepCarameloCompanion(dt) {
  caramelo.animTime += dt;
  if (caramelo.barkTimer > 0) {
    caramelo.barkTimer -= dt;
    caramelo.state = 'bark';
    return;
  }

  const distVenus = Math.hypot(venus.x - caramelo.x, venus.y - caramelo.y);

  if (venus.resting) {
    const restSpotX = Math.max(48, venus.x - 48);
    const restSpotY = venus.y + 6;
    const dSpot = Math.hypot(restSpotX - caramelo.x, restSpotY - caramelo.y);
    if (dSpot > 18) {
      const ang = Math.atan2(restSpotY - caramelo.y, restSpotX - caramelo.x);
      caramelo.x += Math.cos(ang) * 95 * dt;
      caramelo.y += Math.sin(ang) * 95 * dt;
      caramelo.facing = Math.cos(ang) >= 0 ? 1 : -1;
      caramelo.state = 'walk';
    } else {
      caramelo.state = 'sleep';
    }
    return;
  }

  if (distVenus < 155 && distVenus > 56) {
    const ang = Math.atan2(venus.y - caramelo.y, venus.x - caramelo.x);
    const nx = caramelo.x + Math.cos(ang) * 112 * dt;
    const ny = caramelo.y + Math.sin(ang) * 112 * dt;
    if (!isSanctuaryBlocked(nx, ny)) {
      caramelo.x = nx;
      caramelo.y = ny;
    }
    caramelo.facing = venus.x >= caramelo.x ? 1 : -1;
    caramelo.state = distVenus > 95 ? 'run' : 'walk';
  } else if (distVenus <= 56) {
    caramelo.facing = venus.x >= caramelo.x ? 1 : -1;
    caramelo.state = 'idle';
  } else {
    caramelo.stateTimer -= dt;
    if (caramelo.stateTimer <= 0) {
      if (caramelo.state === 'idle' || caramelo.state === 'sleep') {
        const angle = Math.random() * TAU;
        const rad = 35 + Math.random() * 90;
        caramelo.targetX = caramelo.homeX + Math.cos(angle) * rad;
        caramelo.targetY = caramelo.homeY + 25 + Math.sin(angle) * (rad * 0.55);
        caramelo.state = 'walk';
        caramelo.stateTimer = 2.6 + Math.random() * 2.2;
      } else {
        caramelo.state = Math.random() < 0.35 ? 'sleep' : 'idle';
        caramelo.stateTimer = 2.8 + Math.random() * 3.0;
      }
    }
    if (caramelo.state === 'walk') {
      const dx = caramelo.targetX - caramelo.x;
      const dy = caramelo.targetY - caramelo.y;
      const d = Math.hypot(dx, dy);
      if (d > 6) {
        const vx = (dx / d) * 62 * dt;
        const vy = (dy / d) * 62 * dt;
        if (!isSanctuaryBlocked(caramelo.x + vx, caramelo.y + vy)) {
          caramelo.x += vx;
          caramelo.y += vy;
          caramelo.facing = vx >= 0 ? 1 : -1;
        } else {
          caramelo.state = 'idle';
        }
      } else {
        caramelo.state = 'idle';
      }
    }
  }
}

function stepSanctuaryCompanions(dt) {
  mew.animTime += dt;
  if (mew.happyTimer > 0) mew.happyTimer = Math.max(0, mew.happyTimer - dt);

  const offsetX = venus.dir === 'right' ? -46 : venus.dir === 'left' ? 46 : -42;
  const offsetY = venus.dir === 'up' ? 30 : -22;
  const targetMewX = venus.x + offsetX + Math.sin(simTime * 1.4) * 10;
  const targetMewY = venus.y + offsetY + Math.cos(simTime * 1.1) * 6;
  const mdx = targetMewX - mew.x;
  const mdy = targetMewY - mew.y;
  mew.x += mdx * Math.min(1, dt * 2.8);
  mew.y += mdy * Math.min(1, dt * 2.8);
  mew.dir = Math.abs(mdx) > 3 ? (mdx > 0 ? 'right' : 'left') : 'down';

  stepCarameloCompanion(dt);
  stepCieloCompanion(dt);
  stepLuffyCompanion(dt);
  stepMateo(mateo, dt, venus);

  const shipNearby = Math.hypot(venus.x - SHIP.x, venus.y - SHIP.y) <= 135;
  if (shipNearby !== lastShipDeckNearby) {
    lastShipDeckNearby = shipNearby;
    updateHud();
  }
}

function stepLuffyCompanion(dt) {
  luffy.animTime += dt;
  const distVenus = Math.hypot(venus.x - luffy.x, venus.y - luffy.y);
  if (!luffy.discovered && distVenus < 120) {
    luffy.discovered = true;
    venus.cheerTimer = 1.2;
    music.playDiscoverSfx();
    spawnBurst(luffy.x, luffy.y - 12, 18, '#facc15', 12, 'star');
    showDialogue(
      'Sailor Venus ✨',
      '¡Mira! ¡Es Luffy, el perrito del Barco de los Mugiwara! Puedes saludarlo para entrar al camarote.',
      5.5
    );
  }

  if (venus.resting && distVenus < 110) {
    luffy.moving = false;
    return;
  }

  luffy.stateTimer -= dt;
  if (luffy.stateTimer <= 0) {
    if (luffy.moving) {
      luffy.moving = false;
      luffy.stateTimer = 1.6 + Math.random() * 1.8;
    } else {
      luffy.targetX = 1046 + Math.random() * 68;
      luffy.targetY = 516 + Math.random() * 48;
      luffy.moving = true;
      luffy.stateTimer = 1.8 + Math.random() * 1.4;
    }
  }

  if (luffy.moving) {
    const dx = luffy.targetX - luffy.x;
    const dy = luffy.targetY - luffy.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) {
      if (Math.abs(dx) > Math.abs(dy)) luffy.dir = dx < 0 ? 'left' : 'right';
      else luffy.dir = dy < 0 ? 'up' : 'down';
      luffy.x += (dx / d) * 38 * dt;
      luffy.y += (dy / d) * 38 * dt;
    } else {
      luffy.moving = false;
    }
  }
}

function stepCieloCompanion(dt) {
  cielo.animTime += dt;
  const distToIsland = Math.hypot(venus.x - ISLAND.cx, venus.y - ISLAND.cy);

  if (!cielo.discovered) {
    if (distToIsland < 175) {
      cielo.discovered = true;
      cielo.state = 'jump';
      cielo.jumpTimer = 1.8;
      venus.cheerTimer = 1.5;
      cielo.facing = venus.x >= cielo.x ? 1 : -1;
      music.playDiscoverSfx();
      spawnBurst(cielo.x, cielo.y - 12, 18, '#f472b6', 14, 'heart');
      spawnBurst(DOGHOUSE_CIELO.x, DOGHOUSE_CIELO.y - 30, 24, '#bae6fd', 12, 'star');
      showDialogue(
        'Sailor Venus 💕',
        '¡Aquí estás, gorda! 💕 ¡Descubriste a Cielo y su nueva casita celeste en la isla!',
        6.0
      );
      updateHud();
    }
    return;
  }

  if (cielo.jumpTimer > 0) {
    cielo.jumpTimer -= dt;
    cielo.state = 'jump';
    return;
  }

  const distVenus = Math.hypot(venus.x - cielo.x, venus.y - cielo.y);
  if (venus.resting && distVenus < 180) {
    cielo.facing = venus.x >= cielo.x ? 1 : -1;
    cielo.state = 'sit';
    return;
  }

  if (distVenus < 140 && distVenus > 46 && getSanctuaryCellAt(venus.x, venus.y) === CELL_FREE) {
    const ang = Math.atan2(venus.y - cielo.y, venus.x - cielo.x);
    const nx = cielo.x + Math.cos(ang) * 95 * dt;
    const ny = cielo.y + Math.sin(ang) * 95 * dt;
    if (!isSanctuaryBlocked(nx, ny) && getSanctuaryCellAt(nx, ny) === CELL_FREE) {
      cielo.x = nx;
      cielo.y = ny;
    }
    cielo.facing = venus.x >= cielo.x ? 1 : -1;
    cielo.state = distVenus > 85 ? 'run' : 'walk';
    return;
  }

  cielo.stateTimer -= dt;
  if (cielo.stateTimer <= 0) {
    const pick = Math.random();
    if (pick < 0.38) {
      const ang = Math.random() * TAU;
      cielo.targetX = ISLAND.cx + Math.cos(ang) * 65;
      cielo.targetY = ISLAND.cy + 25 + Math.sin(ang) * 42;
      cielo.state = Math.random() < 0.5 ? 'sniff_walk' : 'walk';
      cielo.stateTimer = 2.4 + Math.random() * 1.8;
    } else if (pick < 0.65) {
      cielo.state = 'sniff';
      cielo.stateTimer = 2.0 + Math.random() * 1.5;
    } else if (pick < 0.85) {
      cielo.state = Math.random() < 0.5 ? 'idle1' : 'idle2';
      cielo.stateTimer = 2.2 + Math.random() * 2.0;
    } else {
      cielo.state = 'sit';
      cielo.stateTimer = 2.5 + Math.random() * 2.0;
    }
  }

  if (cielo.state === 'walk' || cielo.state === 'sniff_walk') {
    const dx = cielo.targetX - cielo.x;
    const dy = cielo.targetY - cielo.y;
    const d = Math.hypot(dx, dy);
    if (d > 6) {
      const sp = cielo.state === 'sniff_walk' ? 42 : 58;
      const vx = (dx / d) * sp * dt;
      const vy = (dy / d) * sp * dt;
      if (!isSanctuaryBlocked(cielo.x + vx, cielo.y + vy) && getSanctuaryCellAt(cielo.x + vx, cielo.y + vy) === CELL_FREE) {
        cielo.x += vx;
        cielo.y += vy;
        cielo.facing = vx >= 0 ? 1 : -1;
      } else {
        cielo.state = 'sniff';
      }
    } else {
      cielo.state = 'idle2';
    }
  }
}

function stepSanctuaryMotes(dt) {
  for (const m of worldDecor.ambientMotes) {
    m.x += (m.vx + Math.sin(simTime + m.phase) * 14) * dt;
    m.y += m.vy * dt;
    if (m.y > SANC_H) {
      m.y = 95;
      m.x = (m.x + 210) % SANC_W;
    }
    if (m.x < 0) m.x += SANC_W;
    if (m.x > SANC_W) m.x -= SANC_W;
  }
}

function stepParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z = Math.max(0, p.z + p.vz * dt);
    p.vz -= 160 * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.r += 34 * dt;
    r.life -= dt;
    if (r.life <= 0) ripples.splice(i, 1);
  }
  for (let i = splashes.length - 1; i >= 0; i--) {
    splashes[i].animTime += dt * 16;
    if (splashes[i].animTime >= splashes[i].frameCount) {
      splashes.splice(i, 1);
    }
  }
}

// ================= RENDERIZADO (CAPA 1 VISUAL + OPCIONAL CAPA 2 DEBUG) =================

function render() {
  if (!ctx) return;
  ctx.clearRect(0, 0, viewW, viewH);

  if (phase === 'sanctuary' || (phase === 'transition' && transitionBlend >= 0.55)) {
    renderSanctuary();
  }
}

function renderMaze() {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

  for (let y = 0; y < MAZE_ROWS; y++) {
    for (let x = 0; x < MAZE_COLS; x++) {
      if (mazeGrid[y][x] === 0) {
        const px = x * TILE;
        const py = y * TILE;
        ctx.fillStyle = (x + y) % 2 === 0 ? '#23354f' : '#263a56';
        ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.05)';
        ctx.fillRect(px + 6, py + 6, TILE - 12, TILE - 12);
      }
    }
  }

  const gx = (MAZE_COLS - 1.5) * TILE;
  const gy = (MAZE_ROWS - 1.5) * TILE;
  const aura = ctx.createRadialGradient(gx, gy, 6, gx, gy, 88);
  aura.addColorStop(0, 'rgba(244, 114, 182, 0.55)');
  aura.addColorStop(0.55, 'rgba(125, 211, 252, 0.28)');
  aura.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(gx, gy, 88, 0, TAU);
  ctx.fill();

  for (const p of mazeDecor.puddles) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, TAU);
    ctx.fill();
  }

  for (const r of ripples) {
    ctx.strokeStyle = `rgba(186, 230, 253, ${r.life})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.65, 0, 0, TAU);
    ctx.stroke();
  }

  if (hintTimer > 0 && hintPath.length > 1) {
    const fade = Math.min(1, hintTimer);
    for (let i = 1; i < hintPath.length; i++) {
      const [hx, hy] = hintPath[i];
      const cx = (hx + 0.5) * TILE;
      const cy = (hy + 0.5) * TILE;
      const pulse = 0.55 + 0.45 * Math.sin(simTime * 5 - i * 0.5);
      ctx.fillStyle = `rgba(249, 168, 212, ${0.72 * fade * pulse})`;
      ctx.beginPath();
      ctx.arc(cx, cy, 5 + pulse * 2.5, 0, TAU);
      ctx.fill();
    }
  }

  const drawables = [];
  for (let y = 0; y < MAZE_ROWS; y++) {
    for (let x = 0; x < MAZE_COLS; x++) {
      if (mazeGrid[y][x] === 1) {
        drawables.push({
          sortY: (y + 1) * TILE,
          draw: () => drawHedgeTile(x * TILE, y * TILE),
        });
      }
    }
  }

  for (const l of mazeDecor.lanterns) {
    drawables.push({ sortY: l.y + 8, draw: () => drawLantern(l.x, l.y, true) });
  }
  drawables.push({ sortY: mew.y, draw: drawMewEntity });
  drawables.push({ sortY: venus.y, draw: drawVenusEntity });
  drawables.sort((a, b) => a.sortY - b.sortY);
  for (const d of drawables) d.draw();

  const petSpec = SPRITE_DATA.sakuraPetals;
  for (const f of mazeDecor.flowers) {
    drawSpriteFrame('sakuraPetals', petSpec, f.frame, f.x, f.y, 0.48, false, 'center');
  }

  drawParticles();
  ctx.restore();
}

function drawHedgeTile(px, py) {
  ctx.fillStyle = 'rgba(7, 12, 24, 0.35)';
  ctx.fillRect(px + 2, py + TILE - 4, TILE - 4, 8);
  ctx.fillStyle = '#14532d';
  ctx.fillRect(px + 1, py + 12, TILE - 2, TILE - 12);
  ctx.fillStyle = '#1e7845';
  ctx.fillRect(px + 1, py + 2, TILE - 2, TILE - 18);
  ctx.fillStyle = '#2da360';
  ctx.fillRect(px + 5, py + 5, TILE - 10, 10);
}

function renderSanctuary() {
  const atmo = ATMOSPHERES[atmosphereIdx];

  // Fondo exterior celeste por si el viewport excede el mundo
  ctx.fillStyle = atmo === 'night' ? '#090d24' : atmo === 'sunset' ? '#4c1d95' : '#86efac';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

  // === CAPA 1: ELEMENTOS VISUALES DEL SANTUARIO ===
  drawSanctuarySky(atmo);

  const grassGrad = ctx.createLinearGradient(0, 136, 0, SANC_H);
  if (atmo === 'day') {
    grassGrad.addColorStop(0, '#86efac');
    grassGrad.addColorStop(0.5, '#6ee7b7');
    grassGrad.addColorStop(1, '#4ade80');
  } else if (atmo === 'sunset') {
    grassGrad.addColorStop(0, '#78b36b');
    grassGrad.addColorStop(1, '#4d7c59');
  } else {
    grassGrad.addColorStop(0, '#1e3a4c');
    grassGrad.addColorStop(1, '#152c3b');
  }
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, 136, SANC_W, SANC_H - 136);

  // Sendero suave de piedra blanca hacia la casita de Caramelo y hacia el muelle
  ctx.strokeStyle = atmo === 'night' ? 'rgba(186, 230, 253, 0.25)' : 'rgba(255, 255, 255, 0.56)';
  ctx.lineWidth = 46;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(220, 610);
  ctx.quadraticCurveTo(500, 565, 780, 660);
  ctx.stroke();

  // Manta acogedora de descanso junto al lago y cerezo
  ctx.fillStyle = '#fbcfe8';
  ctx.fillRect(590, 515, 74, 48);
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 3;
  ctx.strokeRect(590, 515, 74, 48);

  drawSanctuaryLake(atmo);
  drawSanctuaryIsland(atmo);
  drawDock();

  // Ondas de nado en el agua
  for (const r of ripples) {
    ctx.strokeStyle = `rgba(224, 242, 254, ${Math.max(0, r.life)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.55, 0, 0, TAU);
    ctx.stroke();
  }

  // Flores pixel-art en la pradera
  const petSpec = SPRITE_DATA.sakuraPetals;
  for (const f of worldDecor.flowers) {
    const sway = Math.sin(simTime * 2 + f.phase) * 1.2;
    drawSpriteFrame('sakuraPetals', petSpec, f.frame, f.x + sway, f.y, f.scale, false, 'center');
  }

  // Florecitas celestes guiando hacia el rincon de Mateo
  for (let i = 0; i < worldDecor.celesteTrail.length; i++) {
    const cf = worldDecor.celesteTrail[i];
    const sway = Math.sin(simTime * 2.2 + i) * 1.2;
    drawCelesteFlower(cf.x + sway, cf.y, 0.85, atmo === 'night');
  }

  // Entidades ordenadas por Y (permite pasar detras de la copa de los cerezos y la casita)
  const drawables = [];

  drawables.push({
    sortY: DOGHOUSE.y - 6,
    draw: () => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
      ctx.beginPath();
      ctx.ellipse(DOGHOUSE.x + 36, DOGHOUSE.y - 4, 68, 16, 0, 0, TAU);
      ctx.fill();
      drawFullSprite('doghouse', DOGHOUSE.x, DOGHOUSE.y, 1);
    },
  });

  drawables.push({
    sortY: DOGHOUSE_MATEO.y - 6,
    draw: () => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
      ctx.beginPath();
      ctx.ellipse(DOGHOUSE_MATEO.x + 30, DOGHOUSE_MATEO.y - 4, 66, 15, 0, 0, TAU);
      ctx.fill();
      drawFullSprite('doghouseMateo', DOGHOUSE_MATEO.x, DOGHOUSE_MATEO.y, 1);
    },
  });

  drawables.push({
    sortY: MATEO_BUSH.y + 4,
    draw: () => drawMateoBush(atmo),
  });
  drawables.push({ sortY: mateo.y, draw: drawMateoEntity });

  const treeSpec = SPRITE_DATA.sakuraTree;
  for (const t of TREES) {
    drawables.push({
      sortY: t.y - 4,
      draw: () => {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.beginPath();
        ctx.ellipse(t.x, t.y - 2, 74, 22, 0, 0, TAU);
        ctx.fill();
        const fIdx = Math.floor(simTime * 7 + t.phase) % treeSpec.frames;
        drawSpriteFrame('sakuraTree', treeSpec, fIdx, t.x, t.y, 1.15, false, 'bottom');
      },
    });
  }

  for (const l of LANTERNS) {
    drawables.push({ sortY: l.y + 4, draw: () => drawLantern(l.x, l.y, atmo !== 'day') });
  }

  drawables.push({ sortY: CAVE_PORTAL.y + 4, draw: () => drawCavePortal(atmo) });
  drawables.push({ sortY: ZEN_PORTAL.y + 4, draw: () => drawZenPortal(atmo) });

  // Barco de los Mugiwara animado en el lago (sortY bajo para que Venus y Luffy caminen encima de su cubierta)
  const shipSpec = SPRITE_DATA.mugiwaraShip;
  drawables.push({
    sortY: SHIP.y - 48,
    draw: () => {
      const fIdx = Math.floor(simTime * 6) % shipSpec.frames;
      const bob = Math.sin(simTime * 2.2) * 2.5;
      drawSpriteFrame('mugiwaraShip', shipSpec, fIdx, SHIP.x, SHIP.y + bob, 1.0, false, 'center');
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🏴‍☠️ Barco de los Mugiwara', SHIP.x, SHIP.y - 96 + bob);
      ctx.textAlign = 'left';
    },
  });
  drawables.push({ sortY: luffy.y, draw: drawLuffyEntity });

  drawables.push({ sortY: caramelo.y, draw: drawCarameloEntity });
  if (cielo.discovered) {
    drawables.push({
      sortY: DOGHOUSE_CIELO.y - 6,
      draw: () => {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
        ctx.beginPath();
        ctx.ellipse(DOGHOUSE_CIELO.x + 30, DOGHOUSE_CIELO.y - 4, 66, 15, 0, 0, TAU);
        ctx.fill();
        drawFullSprite('doghouseCielo', DOGHOUSE_CIELO.x, DOGHOUSE_CIELO.y, 1);
      },
    });
    drawables.push({ sortY: cielo.y, draw: drawCieloEntity });
  }
  drawables.push({ sortY: mew.y, draw: drawMewEntity });
  drawables.push({ sortY: venus.y, draw: drawVenusEntity });

  drawables.sort((a, b) => a.sortY - b.sortY);
  for (const d of drawables) d.draw();

  // Splashes de agua animados encima del agua
  const spSpec = SPRITE_DATA.waterSplash;
  for (const s of splashes) {
    const f = Math.min(spSpec.frames - 1, Math.floor(s.animTime));
    drawSpriteFrame('waterSplash', spSpec, f, s.x, s.y + 8, 1.0, false, 'bottom');
  }

  // Hojas / flores pixel-art cayendo o luciernagas de noche
  for (const m of worldDecor.ambientMotes) {
    if (atmo === 'night') {
      const glow = 0.45 + 0.55 * Math.sin(simTime * 3.2 + m.phase);
      ctx.fillStyle = `rgba(253, 224, 71, ${glow})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 2.8, 0, TAU);
      ctx.fill();
    } else {
      ctx.save();
      ctx.translate(Math.round(m.x), Math.round(m.y));
      ctx.rotate(simTime * m.spin + m.phase);
      drawSpriteFrame('sakuraPetals', petSpec, m.frame, 0, 0, m.scale, false, 'center');
      ctx.restore();
    }
  }

  drawParticles();

  // === CAPA 2 (DEBUG OPCIONAL CON TECLA G): GRILLA INVISIBLE DE SECCIONES PEQUENAS ===
  if (debugCollision) {
    drawCollisionDebugLayer();
  }

  ctx.restore();
}

function drawCollisionDebugLayer() {
  for (let gy = 0; gy < COL_ROWS; gy++) {
    for (let gx = 0; gx < COL_COLS; gx++) {
      const v = sanctuaryGrid[gy * COL_COLS + gx];
      if (v === CELL_SOLID) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
        ctx.fillRect(gx * COL_TILE, gy * COL_TILE, COL_TILE, COL_TILE);
      } else if (v === CELL_DOCK) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.36)';
        ctx.fillRect(gx * COL_TILE, gy * COL_TILE, COL_TILE, COL_TILE);
      } else if (v === CELL_WATER) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.30)';
        ctx.fillRect(gx * COL_TILE, gy * COL_TILE, COL_TILE, COL_TILE);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.strokeRect(gx * COL_TILE, gy * COL_TILE, COL_TILE, COL_TILE);
    }
  }
}

function drawSanctuarySky(atmo) {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, 150);
  if (atmo === 'day') {
    skyGrad.addColorStop(0, '#7dd3fc');
    skyGrad.addColorStop(1, '#e0f2fe');
  } else if (atmo === 'sunset') {
    skyGrad.addColorStop(0, '#4c1d95');
    skyGrad.addColorStop(0.55, '#db2777');
    skyGrad.addColorStop(1, '#fdba74');
  } else {
    skyGrad.addColorStop(0, '#090d24');
    skyGrad.addColorStop(1, '#1e293b');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, SANC_W, 150);

  if (atmo === 'night') {
    for (let i = 0; i < 55; i++) {
      const sx = (i * 197) % SANC_W;
      const sy = 10 + ((i * 53) % 110);
      const tw = 0.4 + 0.6 * Math.sin(simTime * 2.5 + i);
      ctx.fillStyle = `rgba(255, 255, 255, ${tw})`;
      ctx.fillRect(sx, sy, 2, 2);
    }
  } else {
    ctx.fillStyle = atmo === 'day' ? 'rgba(255,255,255,0.85)' : 'rgba(254,215,170,0.55)';
    for (let i = 0; i < 7; i++) {
      const cx = ((i * 240 + simTime * 10) % (SANC_W + 160)) - 80;
      const cy = 42 + (i % 2) * 28;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, TAU);
      ctx.arc(cx + 22, cy - 6, 20, 0, TAU);
      ctx.arc(cx + 42, cy + 2, 18, 0, TAU);
      ctx.fill();
    }
  }

  ctx.fillStyle = atmo === 'day' ? '#93c5fd' : atmo === 'sunset' ? '#7c3aed' : '#1e1b4b';
  ctx.beginPath();
  ctx.moveTo(0, 145);
  ctx.lineTo(200, 92);
  ctx.lineTo(420, 138);
  ctx.lineTo(680, 84);
  ctx.lineTo(950, 134);
  ctx.lineTo(1200, 88);
  ctx.lineTo(SANC_W, 136);
  ctx.lineTo(SANC_W, 150);
  ctx.lineTo(0, 150);
  ctx.closePath();
  ctx.fill();
}

function drawSanctuaryLake(atmo) {
  ctx.fillStyle = atmo === 'night' ? '#334155' : '#fef3c7';
  ctx.beginPath();
  ctx.ellipse(LAKE.cx, LAKE.cy, LAKE.rx + 14, LAKE.ry + 14, 0, 0, TAU);
  ctx.fill();

  const waterGrad = ctx.createLinearGradient(LAKE.cx - 220, LAKE.cy - 200, LAKE.cx + 200, LAKE.cy + 200);
  if (atmo === 'day') {
    waterGrad.addColorStop(0, '#38bdf8');
    waterGrad.addColorStop(1, '#0284c7');
  } else if (atmo === 'sunset') {
    waterGrad.addColorStop(0, '#f472b6');
    waterGrad.addColorStop(0.5, '#fb923c');
    waterGrad.addColorStop(1, '#4f46e5');
  } else {
    waterGrad.addColorStop(0, '#0f172a');
    waterGrad.addColorStop(1, '#1e3a8a');
  }
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.ellipse(LAKE.cx, LAKE.cy, LAKE.rx, LAKE.ry, 0, 0, TAU);
  ctx.fill();

  // Textura animada de movimiento de agua (12 cuadros de Fishing GIF)
  const ripImg = images.waterRipples;
  const ripSpec = SPRITE_DATA.waterRipples;
  if (ripImg && ripImg.complete && ripImg.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(LAKE.cx, LAKE.cy, LAKE.rx - 2, LAKE.ry - 2, 0, 0, TAU);
    ctx.clip();
    const fIdx = Math.floor(simTime * 5) % ripSpec.frames;
    const sx = fIdx * ripSpec.cellW;
    const drift = (simTime * 14) % ripSpec.cellW;
    ctx.globalAlpha = atmo === 'night' ? 0.32 : atmo === 'sunset' ? 0.42 : 0.65;
    ctx.imageSmoothingEnabled = false;
    for (let wy = LAKE.cy - LAKE.ry; wy < LAKE.cy + LAKE.ry; wy += ripSpec.cellH) {
      for (let wx = LAKE.cx - LAKE.rx - ripSpec.cellW; wx < LAKE.cx + LAKE.rx + ripSpec.cellW; wx += ripSpec.cellW) {
        ctx.drawImage(
          ripImg,
          sx,
          0,
          ripSpec.cellW,
          ripSpec.cellH,
          Math.round(wx + drift),
          Math.round(wy),
          ripSpec.cellW,
          ripSpec.cellH
        );
      }
    }
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const ry = LAKE.cy - 170 + i * 30;
    const rx = LAKE.cx - 170 + ((i * 67) % 240) + Math.sin(simTime * 1.5 + i) * 14;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + 36, ry);
    ctx.stroke();
  }

  for (const l of worldDecor.lilies) {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(l.x, l.y, 16, 10, 0, 0.25, TAU - 0.25);
    ctx.fill();
    if (l.lotus) {
      ctx.fillStyle = '#fbcfe8';
      ctx.beginPath();
      ctx.arc(l.x + 2, l.y - 3, 5, 0, TAU);
      ctx.fill();
    }
  }
}

function drawSanctuaryIsland(atmo) {
  // Orilla arenosa de la isla secreta en el lago
  ctx.fillStyle = atmo === 'night' ? '#475569' : '#fef3c7';
  ctx.beginPath();
  ctx.ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx + 10, ISLAND.ry + 10, 0, 0, TAU);
  ctx.fill();

  // Cesped de la isla
  ctx.fillStyle = atmo === 'night' ? '#1e3a4c' : atmo === 'sunset' ? '#65a365' : '#6ee7b7';
  ctx.beginPath();
  ctx.ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx, ISLAND.ry, 0, 0, TAU);
  ctx.fill();

  // Antes del descubrimiento, brillan destellos invitando a nadar hasta la isla
  if (!cielo.discovered) {
    for (let i = 0; i < 5; i++) {
      const a = simTime * 1.4 + i * (TAU / 5);
      const sx = ISLAND.cx + Math.cos(a) * 44;
      const sy = ISLAND.cy + Math.sin(a) * 28;
      const alpha = 0.45 + 0.5 * Math.sin(simTime * 4 + i);
      ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('✦', sx - 6, sy);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✨ ¿Quién vive aquí?', ISLAND.cx, ISLAND.cy - 44);
    ctx.textAlign = 'left';
  }
}

function drawDock() {
  ctx.fillStyle = '#78350f';
  for (const px of [788, 868, 944]) {
    ctx.fillRect(px, DOCK.y1 - 4, 10, 18);
  }
  ctx.fillStyle = '#b45309';
  ctx.fillRect(DOCK.x0, DOCK.y0, DOCK.x1 - DOCK.x0, DOCK.y1 - DOCK.y0);
  ctx.fillStyle = '#d97706';
  for (let x = DOCK.x0 + 4; x < DOCK.x1 - 12; x += 18) {
    ctx.fillRect(x, DOCK.y0 + 3, 14, DOCK.y1 - DOCK.y0 - 6);
  }
}

function drawLantern(x, y, lit) {
  ctx.fillStyle = '#475569';
  ctx.fillRect(x - 4, y - 28, 8, 28);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(x - 9, y - 38, 18, 12);
  ctx.fillStyle = lit ? '#fde047' : '#cbd5e1';
  ctx.fillRect(x - 5, y - 35, 10, 7);
  if (lit) {
    const glow = ctx.createRadialGradient(x, y - 32, 2, x, y - 32, 48);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.42)');
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y - 32, 48, 0, TAU);
    ctx.fill();
  }
}

function drawVenusEntity() {
  const spec = SPRITE_DATA.venus;

  if (venus.swimming) {
    const bob = Math.sin(simTime * 5.2) * 2.5;
    const waterY = venus.y - 4 + bob;
    // Aro de agua en la cintura
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.88)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(venus.x, waterY + 2, 18 + Math.sin(simTime * 4) * 2, 7, 0, 0, TAU);
    ctx.stroke();

    let seq = spec.anims.swim_down;
    let flip = false;
    if (venus.dir === 'up') seq = spec.anims.swim_up;
    else if (venus.dir === 'left' || venus.dir === 'right') {
      seq = spec.anims.swim_side;
      flip = venus.dir === 'right';
    }
    const fps = venus.moving ? 6 : 2.5;
    const idx = seq[Math.floor((venus.moving ? venus.animTime : simTime) * fps) % seq.length];

    // Recortar mitad inferior bajo el agua para efecto de nado real
    ctx.save();
    ctx.beginPath();
    ctx.rect(venus.x - 42, waterY - 72, 84, 72);
    ctx.clip();
    drawSpriteFrame('venus', spec, idx, venus.x, venus.y + 18 + bob, 1.35, flip, 'bottom');
    ctx.restore();
    return;
  }

  const shadowScale = Math.max(0.55, 1 - venus.z / 130);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.ellipse(venus.x, venus.y + 1, 14 * shadowScale, 6 * shadowScale, 0, 0, TAU);
  ctx.fill();

  let seq = spec.anims.idle_down;
  let flip = false;
  let speed = 8;

  if (venus.cheerTimer > 0) {
    seq = spec.anims.cheer;
    speed = 6;
  } else if (venus.z > 2) {
    seq = spec.anims.jump;
    speed = 5;
  } else if (venus.resting) {
    seq = spec.anims.rest;
  } else if (venus.moving) {
    if (venus.dir === 'down') seq = spec.anims.walk_down;
    else if (venus.dir === 'up') seq = spec.anims.walk_up;
    else {
      seq = spec.anims.walk_left;
      flip = venus.dir === 'right';
    }
  } else if (venus.dir === 'down') seq = spec.anims.idle_down;
  else if (venus.dir === 'up') seq = spec.anims.idle_up;
  else {
    seq = spec.anims.idle_left;
    flip = venus.dir === 'right';
  }

  const idx = seq[Math.floor((venus.moving ? venus.animTime : simTime) * speed) % seq.length];
  drawSpriteFrame('venus', spec, idx, venus.x, venus.y - venus.z, 1.35, flip, 'bottom');
}

function drawMewEntity() {
  const spec = SPRITE_DATA.mew;
  const bob = Math.sin(simTime * 3.2) * 5;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(mew.x, mew.y + 3, 12, 5, 0, 0, TAU);
  ctx.fill();

  let seq = spec.anims.float_down;
  let flip = false;
  if (mew.happyTimer > 0) seq = spec.anims.happy;
  else if (mew.dir === 'left' || mew.dir === 'right') {
    seq = spec.anims.float_side;
    flip = mew.dir === 'right';
  }

  const idx = seq[Math.floor(mew.animTime * 6) % seq.length];
  drawSpriteFrame('mew', spec, idx, mew.x, mew.y - 12 + bob, 1.45, flip, 'bottom');

  if (phase === 'maze') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✨ Mew', mew.x, mew.y - 54 + bob);
    ctx.textAlign = 'left';
  }
}

function drawCarameloEntity() {
  const spec = SPRITE_DATA.puppy;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.beginPath();
  ctx.ellipse(caramelo.x, caramelo.y + 1, 22, 7, 0, 0, TAU);
  ctx.fill();

  const seq = spec.anims[caramelo.state] || spec.anims.idle;
  const fps = caramelo.state === 'run' ? 9 : caramelo.state === 'sleep' ? 2 : 6;
  const idx = seq[Math.floor(caramelo.animTime * fps) % seq.length];
  drawSpriteFrame('puppy', spec, idx, caramelo.x, caramelo.y, 0.85, caramelo.facing < 0, 'bottom');

  if (caramelo.state === 'sleep') {
    const zOff = (simTime * 14) % 18;
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
    ctx.fillText('zZz', caramelo.x + 14, caramelo.y - 34 - zOff);
  } else if (caramelo.state === 'bark') {
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
    ctx.fillText('¡Guau!', caramelo.x + 14, caramelo.y - 44);
  }
}

function drawCieloEntity() {
  const spec = SPRITE_DATA.cielo;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cielo.x, cielo.y + 1, 20, 7, 0, 0, TAU);
  ctx.fill();

  const seq = spec.anims[cielo.state] || spec.anims.idle1;
  const fps = cielo.state === 'run' || cielo.state === 'jump' ? 11 : 7;
  const idx = seq[Math.floor(cielo.animTime * fps) % seq.length];
  drawSpriteFrame('cielo', spec, idx, cielo.x, cielo.y, 1.15, cielo.facing < 0, 'bottom');

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Cielo ("gorda")', cielo.x, cielo.y - 46);
  ctx.textAlign = 'left';
}

function drawLuffyEntity() {
  const spec = SPRITE_DATA.luffy;
  const bob = Math.sin(simTime * 2.2) * 2.5;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(luffy.x, luffy.y + bob + 1, 14, 5, 0, 0, TAU);
  ctx.fill();

  let seq = spec.anims.walk_down;
  let flip = false;
  if (venus.resting && Math.hypot(venus.x - luffy.x, venus.y - luffy.y) < 110) {
    seq = spec.anims.rest;
  } else if (luffy.dir === 'up') {
    seq = spec.anims.walk_up;
  } else if (luffy.dir === 'left' || luffy.dir === 'right') {
    seq = spec.anims.walk_right;
    flip = luffy.dir === 'left';
  }
  const fps = luffy.moving ? 7 : 2.5;
  const idx = seq[Math.floor((luffy.moving ? luffy.animTime : simTime) * fps) % seq.length];
  drawSpriteFrame('luffy', spec, idx, luffy.x, luffy.y + bob, 0.85, flip, 'bottom');

  ctx.fillStyle = 'rgba(254, 240, 138, 0.96)';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Luffy', luffy.x, luffy.y - 44 + bob);
  ctx.textAlign = 'left';
}

function drawCelesteFlower(x, y, scale = 1, glow = false) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  if (glow) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.28)';
    ctx.beginPath();
    ctx.arc(0, -3, 12, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(-1, -1, 2, 6);
  const petals = [
    [-4, -4],
    [4, -4],
    [-4, 1],
    [4, 1],
    [0, -6],
  ];
  ctx.fillStyle = '#38bdf8';
  for (const [px, py] of petals) {
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(0, -2.5, 2.2, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawCavePortal(atmo) {
  const { x, y } = CAVE_PORTAL;
  const pulse = 0.65 + 0.35 * Math.sin(simTime * 2.6);
  ctx.save();
  ctx.translate(x, y);

  const glow = ctx.createRadialGradient(0, -24, 6, 0, -24, 64);
  glow.addColorStop(0, `rgba(56, 189, 248, ${0.42 * pulse})`);
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -24, 64, 0, TAU);
  ctx.fill();

  ctx.fillStyle = atmo === 'night' ? '#1e293b' : '#334155';
  ctx.fillRect(-44, -52, 20, 52);
  ctx.fillRect(24, -52, 20, 52);
  ctx.beginPath();
  ctx.arc(0, -50, 44, Math.PI, 0);
  ctx.lineWidth = 18;
  ctx.strokeStyle = atmo === 'night' ? '#1e3a5f' : '#475569';
  ctx.stroke();

  ctx.fillStyle = '#071529';
  ctx.beginPath();
  ctx.arc(0, -48, 26, Math.PI, 0);
  ctx.lineTo(26, 0);
  ctx.lineTo(-26, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = `rgba(125, 211, 252, ${0.45 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -34, 18, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(-36, -12); ctx.lineTo(-42, -28); ctx.lineTo(-28, -22); ctx.closePath();
  ctx.moveTo(36, -12); ctx.lineTo(42, -28); ctx.lineTo(28, -22); ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(224, 242, 254, 0.96)';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('💎 Cueva de Zafiros', 0, -78);
  ctx.textAlign = 'left';
  ctx.restore();
}

function drawZenPortal(atmo) {
  const { x, y } = ZEN_PORTAL;
  const glow = 0.65 + 0.35 * Math.sin(simTime * 2.1 + 1.2);
  ctx.save();
  ctx.translate(x, y);

  const aura = ctx.createRadialGradient(0, -24, 4, 0, -24, 56);
  aura.addColorStop(0, `rgba(186, 230, 253, ${0.38 * glow})`);
  aura.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -24, 56, 0, TAU);
  ctx.fill();

  ctx.fillStyle = atmo === 'night' ? '#0284c7' : '#38bdf8';
  ctx.fillRect(-38, -56, 10, 56);
  ctx.fillRect(28, -56, 10, 56);
  ctx.fillRect(-48, -62, 96, 9);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(-42, -48, 84, 6);

  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.ellipse(-10, -2, 12, 5, 0, 0, TAU);
  ctx.ellipse(12, -3, 10, 4, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🌿 Vivero de Ana', 0, -72);
  ctx.textAlign = 'left';
  ctx.restore();
}

function drawMateoBush(atmo) {
  const bx = MATEO_BUSH.x;
  const by = MATEO_BUSH.y;
  const rustle = mateo.bushRustle > 0 ? Math.sin(simTime * 36) * 2.5 * mateo.bushRustle : 0;
  const trustRatio = mateo.trust / 100;

  ctx.save();
  ctx.translate(Math.round(bx + rustle), Math.round(by));

  // Brillo celeste creciente conforme Mateo confia
  const auraR = 32 + trustRatio * 20;
  const aura = ctx.createRadialGradient(0, -14, 4, 0, -14, auraR);
  aura.addColorStop(0, `rgba(125, 211, 252, ${0.18 + trustRatio * 0.28})`);
  aura.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -14, auraR, 0, TAU);
  ctx.fill();

  // Sombra
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 28, 9, 0, 0, TAU);
  ctx.fill();

  // Capas de arbusto frondoso
  const darkLeaf = atmo === 'night' ? '#14532d' : '#15803d';
  const midLeaf = atmo === 'night' ? '#166534' : '#22c55e';
  const hiLeaf = atmo === 'night' ? '#15803d' : '#4ade80';

  ctx.fillStyle = darkLeaf;
  for (const [cx, cy, r] of [[-16, -12, 13], [16, -12, 13], [0, -18, 16]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = midLeaf;
  for (const [cx, cy, r] of [[-12, -16, 11], [12, -16, 11], [0, -21, 13]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = hiLeaf;
  for (const [cx, cy, r] of [[-7, -21, 7], [8, -20, 7], [0, -25, 8]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
  }

  // Flores celestes sobre el arbusto
  drawCelesteFlower(-12, -18, 0.9, true);
  drawCelesteFlower(11, -16, 0.95, true);
  drawCelesteFlower(0, -26, 1.1, true);
  ctx.restore();
}

function drawMateoEntity() {
  const spec = SPRITE_DATA.mateo;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(mateo.x, mateo.y + 1, 20, 7, 0, 0, TAU);
  ctx.fill();

  let seq = spec.anims.hidden;
  let fps = 2.5;
  let flip = mateo.facing > 0; // las animaciones direccionales del sheet miran hacia la izquierda

  if (mateo.moving) {
    seq = spec.anims.walk;
    fps = 8;
  } else if (mateo.mood === 'startled') {
    seq = spec.anims.shy;
    fps = 5;
    flip = false;
  } else if (mateo.mood === 'hidden') {
    if (mateo.trust >= 15) {
      seq = [spec.anims.peek[0], spec.anims.peek[1]];
      fps = 2.5;
    } else {
      seq = spec.anims.hidden;
      fps = 2;
    }
    flip = false;
  } else if (mateo.mood === 'curious') {
    seq = spec.anims.peek;
    fps = 3.6;
    flip = false;
  } else if (mateo.mood === 'happy') {
    if (mateo.happyBarkTimer > 0) {
      seq = spec.anims.happy;
      fps = 7;
      flip = false;
    } else if (venus.resting && Math.hypot(venus.x - mateo.x, venus.y - mateo.y) < 210) {
      seq = spec.anims.happy;
      fps = 3.5;
      flip = false;
    } else {
      seq = spec.anims.wag;
      fps = 7.5;
    }
  }

  const idx = seq[Math.floor(mateo.animTime * fps) % seq.length];
  drawSpriteFrame('mateo', spec, idx, mateo.x, mateo.y, 1.15, flip, 'bottom');

  const distVenus = Math.hypot(venus.x - mateo.x, venus.y - mateo.y);
  if (distVenus < 240 || mateo.trust > 0) {
    const moodLabel =
      mateo.mood === 'startled'
        ? 'Mateo · ¡Shh!'
        : mateo.mood === 'happy'
          ? 'Mateo · ¡Feliz!'
          : mateo.mood === 'curious'
            ? 'Mateo · Curioso'
            : 'Mateo · Tímido';
    const barW = 64;
    const bx = Math.round(mateo.x - barW / 2);
    const by = Math.round(mateo.y - 54);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(bx - 12, by - 16, barW + 24, 24, 10);
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(moodLabel, mateo.x, by - 4);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(bx, by, barW, 4);
    ctx.fillStyle = mateo.mood === 'happy' ? '#f472b6' : '#38bdf8';
    ctx.fillRect(bx, by, Math.round((barW * mateo.trust) / 100), 4);
    ctx.textAlign = 'left';
  }

  if (mateo.reactionTimer > 0 && mateo.reactionBubble) {
    ctx.fillStyle = mateo.mood === 'startled' ? '#bae6fd' : mateo.mood === 'happy' ? '#f9a8d4' : '#fef08a';
    ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(mateo.reactionBubble, mateo.x + 18, mateo.y - 68);
    ctx.textAlign = 'left';
  }
}

function drawParticles() {
  for (const p of particles) {
    const alpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.color;
    ctx.globalAlpha = alpha;
    const py = p.y - p.z;
    if (p.symbol === 'heart') {
      ctx.font = '14px sans-serif';
      ctx.fillText('♥', p.x - 5, py);
    } else if (p.symbol === 'star') {
      ctx.font = '14px sans-serif';
      ctx.fillText('✦', p.x - 5, py);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, py, 3, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// ================= BUCLE PRINCIPAL Y UI =================

function loop(now) {
  if (!active) return;
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;
  if (phase === 'cave') {
    simTime += dt;
    updateDialogue(dt);
    cave3d?.update(dt);
  } else if (phase === 'zen') {
    simTime += dt;
    updateDialogue(dt);
    zenGarden?.update(dt);
  } else if (phase === 'ship') {
    simTime += dt;
    updateDialogue(dt);
    ship3d?.update(dt);
  } else if (phase === 'maze' || phase === 'transition') {
    simTime += dt;
    updateDialogue(dt);
    if (maze3d) {
      if (!started || controlsModalOpen) {
        maze3d.setPausedInput(true);
        maze3d.renderIdle(dt);
      } else {
        maze3d.setPausedInput(false);
        maze3d.update(dt);
      }
    }
    if (phase === 'transition' && transitionBlend >= 0.55) {
      stepWorld(dt);
      render();
    }
  } else {
    stepWorld(dt);
    render();
  }
  rafId = requestAnimationFrame(loop);
}

function updateHud() {
  const phaseEl = document.getElementById('sanctuary-phase-label');
  const atmoBtn = document.getElementById('sanctuary-atmo-btn');
  const hintBtn = document.getElementById('sanctuary-hint-btn');
  const restBtn = document.getElementById('sanctuary-rest-btn');
  const greetBtn = document.getElementById('sanctuary-greet-btn');
  const mazeStatusEl = document.getElementById('maze-hud-status');
  const sanctuaryTouchEl = document.getElementById('sanctuary-touch-controls');
  const mazeTouchEl = document.getElementById('maze-touch-controls');
  const directBtn = document.getElementById('sanctuary-direct-btn');
  const skipHudBtn = document.getElementById('maze-skip-btn');
  const caveBtn = document.getElementById('sanctuary-cave-btn');
  const zenBtn = document.getElementById('sanctuary-zen-btn');
  const shipBtn = document.getElementById('sanctuary-ship-btn');
  const shipDeckBtn = document.getElementById('ship-deck-btn');
  const shipDedicationBtn = document.getElementById('ship-dedication-btn');
  const shipLetterBtn = document.getElementById('ship-letter-btn');
  const shipReticle = document.getElementById('ship-reticle');
  const shipTouchEl = document.getElementById('ship-touch-controls');
  const caveLightingBtn = document.getElementById('cave-lighting-btn');
  const caveProgressPill = document.getElementById('cave-progress-pill');
  const caveReticle = document.getElementById('cave-reticle');
  const caveTouchEl = document.getElementById('cave-touch-controls');
  const gardenTimeBar = document.getElementById('garden-time-bar');
  const gardenProgressPill = document.getElementById('garden-progress-pill');
  const gardenVinylBtn = document.getElementById('garden-vinyl-btn');
  const gardenNoteBtn = document.getElementById('garden-note-btn');
  const gardenReticle = document.getElementById('garden-reticle');
  const gardenToolbar = document.getElementById('garden-toolbar');
  const gardenTouchEl = document.getElementById('garden-touch-controls');
  const stageWrap = document.querySelector('.sanctuary-stage-wrap');
  const backBtn = document.getElementById('subscene-back-btn');
  const subjumps = document.getElementById('sanctuary-start-subjumps');
  const unlockedBanner = document.getElementById('sanctuary-unlocked-banner');
  const unlockedDate = document.getElementById('sanctuary-unlocked-date');
  const startMazeBtn = document.getElementById('sanctuary-start-maze-btn');
  const shared = getSharedState();

  if (phaseEl) {
    phaseEl.textContent =
      phase === 'cave'
        ? '💎 Invernadero · Cueva de Zafiros'
        : phase === 'zen'
          ? '🌿 Vivero Acuático 3D · Ana'
          : phase === 'ship'
            ? (ship3d?.getFloor?.() === 'lower'
              ? '⚓ Bodega Mugiwara · Zoro & Perla'
              : '🏴‍☠️ Camarote Mugiwara · Planta Alta')
            : phase === 'sanctuary'
              ? '🌸 Santuario Celeste · Mew & Caramelo'
              : phase === 'transition'
                ? '✨ Entrando al Santuario Celeste...'
                : '🌑 Laberinto 3D · Encuentra a Mew';
  }
  if (atmoBtn) {
    atmoBtn.textContent = ATMO_LABELS[ATMOSPHERES[atmosphereIdx]];
    atmoBtn.style.display = phase === 'sanctuary' ? 'inline-flex' : 'none';
  }
  if (hintBtn) hintBtn.style.display = phase === 'maze' ? 'inline-flex' : 'none';
  if (skipHudBtn) skipHudBtn.style.display = phase === 'maze' ? 'inline-flex' : 'none';
  if (mazeStatusEl) mazeStatusEl.style.display = phase === 'maze' ? 'flex' : 'none';
  if (caveBtn) caveBtn.style.display = phase === 'sanctuary' ? 'inline-flex' : 'none';
  if (zenBtn) zenBtn.style.display = phase === 'sanctuary' ? 'inline-flex' : 'none';
  if (shipBtn) {
    const nearShip = Math.hypot(venus.x - SHIP.x, venus.y - SHIP.y) <= 135;
    shipBtn.style.display = phase === 'sanctuary' && (nearShip || luffy.discovered || shared.shipCabin?.aceMet) ? 'inline-flex' : 'none';
  }
  if (shipDeckBtn) {
    shipDeckBtn.style.display = phase === 'ship' ? 'inline-flex' : 'none';
    shipDeckBtn.textContent = ship3d?.getFloor?.() === 'lower' ? '⬆ Subir al Camarote' : '⬇ Ir a Bodega';
  }
  if (shipDedicationBtn) shipDedicationBtn.style.display = phase === 'ship' ? 'inline-flex' : 'none';
  if (shipLetterBtn) {
    shipLetterBtn.style.display = phase === 'ship' && shared.shipCabin?.letterFound ? 'inline-flex' : 'none';
  }
  if (shipReticle) shipReticle.classList.toggle('visible', phase === 'ship');
  if (caveLightingBtn) caveLightingBtn.style.display = phase === 'cave' ? 'inline-flex' : 'none';
  if (caveProgressPill) caveProgressPill.style.display = phase === 'cave' ? 'inline-flex' : 'none';
  if (caveReticle) caveReticle.classList.toggle('visible', phase === 'cave');
  if (gardenTimeBar) gardenTimeBar.style.display = phase === 'zen' ? 'inline-flex' : 'none';
  if (gardenProgressPill) gardenProgressPill.style.display = phase === 'zen' ? 'inline-flex' : 'none';
  if (gardenVinylBtn) gardenVinylBtn.style.display = phase === 'zen' ? 'inline-flex' : 'none';
  if (gardenNoteBtn) gardenNoteBtn.style.display = phase === 'zen' ? 'inline-flex' : 'none';
  if (gardenReticle) gardenReticle.classList.toggle('visible', phase === 'zen');
  if (gardenToolbar) gardenToolbar.classList.toggle('active', phase === 'zen');
  if (stageWrap) stageWrap.classList.toggle('garden-active', phase === 'zen');
  if (backBtn) {
    backBtn.style.display = phase === 'cave' || phase === 'zen' || phase === 'ship' ? 'inline-flex' : 'none';
    backBtn.textContent = phase === 'ship' ? '⚓ Volver a cubierta' : '🌸 Volver al Santuario';
  }
  if (restBtn) {
    restBtn.style.display = phase === 'sanctuary' ? 'inline-flex' : 'none';
    restBtn.textContent = venus.resting ? '🌸 Levantarme (C)' : '🌸 Descansar (C)';
  }
  if (greetBtn) greetBtn.style.display = phase === 'sanctuary' ? 'inline-flex' : 'none';
  if (sanctuaryTouchEl) sanctuaryTouchEl.dataset.visible = phase === 'sanctuary' ? 'true' : 'false';
  if (mazeTouchEl) mazeTouchEl.dataset.visible = phase === 'maze' && started && !controlsModalOpen ? 'true' : 'false';
  if (caveTouchEl) caveTouchEl.dataset.visible = phase === 'cave' && started && !controlsModalOpen ? 'true' : 'false';
  if (gardenTouchEl) gardenTouchEl.dataset.visible = phase === 'zen' && started && !controlsModalOpen ? 'true' : 'false';
  if (shipTouchEl) shipTouchEl.dataset.visible = phase === 'ship' && started && !controlsModalOpen ? 'true' : 'false';
  if (subjumps) subjumps.classList.toggle('visible', Boolean(shared.mazeCompleted));
  if (directBtn) {
    directBtn.style.display = 'inline-flex';
  }
  if (unlockedBanner) {
    unlockedBanner.classList.toggle('visible', Boolean(shared.mazeCompleted));
  }
  if (unlockedDate && shared.mazeUnlockedAt) {
    try {
      const dt = new Date(shared.mazeUnlockedAt);
      unlockedDate.textContent = `Desbloqueado: ${dt.toLocaleDateString('es-ES')}`;
    } catch {
      unlockedDate.textContent = '';
    }
  }
  if (startMazeBtn) {
    startMazeBtn.textContent = shared.mazeCompleted
      ? '↺ Volver a recorrer el laberinto'
      : '✨ Comenzar aventura';
  }
}

function syncAudioUi(s) {
  const playBtn = document.getElementById('sanctuary-audio-play-btn');
  const muteBtn = document.getElementById('sanctuary-mute-btn');
  const sfxBtn = document.getElementById('sanctuary-sfx-btn');
  const moodSel = document.getElementById('sanctuary-mood-select');
  if (playBtn) playBtn.textContent = s.playing ? '⏸ Música' : '▶ Música';
  if (muteBtn) muteBtn.textContent = s.muted ? '🔇' : '🔊';
  if (sfxBtn) sfxBtn.textContent = s.sfxEnabled ? '✨ Efectos: ON' : '✨ Efectos: OFF';
  if (moodSel && moodSel.value !== s.mood) moodSel.value = s.mood;
}

function bindEvents() {
  mount();
}

export function mount() {
  if (mounted) return;
  canvas = document.getElementById('sanctuary-canvas');
  if (!canvas) return;
  mounted = true;
  ctx = canvas.getContext('2d');
  loadSprites();

  if (lifecycleAbort) lifecycleAbort.abort();
  lifecycleAbort = new AbortController();
  const { signal } = lifecycleAbort;

  if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
    resizeObserver = new ResizeObserver(() => syncCanvasSize());
    resizeObserver.observe(canvas.parentElement);
  }
  window.addEventListener('resize', syncCanvasSize, { signal });

  const stopHold = () => {
    mateoHold.active = false;
    mateoHold.pointerId = null;
    mateoHold.elapsed = 0;
    mateoHold.tickAccum = 0;
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!active || !started || controlsModalOpen || mateoCardOpen || phase !== 'sanctuary') return;
    const rect = canvas.getBoundingClientRect();
    const wx = ((e.clientX - rect.left) / rect.width) * viewW + cam.x;
    const wy = ((e.clientY - rect.top) / rect.height) * viewH + cam.y;
    if (phase === 'sanctuary') {
      if (Math.hypot(wx - CAVE_PORTAL.x, wy - (CAVE_PORTAL.y - 24)) < 56) {
        if (Math.hypot(venus.x - CAVE_PORTAL.x, venus.y - CAVE_PORTAL.y) <= 95) {
          enterCaveDirect();
        } else {
          moveTarget = { x: CAVE_PORTAL.x, y: CAVE_PORTAL.y + 8 };
          showDialogue('Sailor Venus', 'Voy entrando al Invernadero de Zafiros...', 2.4);
        }
        return;
      }

      if (Math.hypot(wx - ZEN_PORTAL.x, wy - (ZEN_PORTAL.y - 24)) < 56) {
        if (Math.hypot(venus.x - ZEN_PORTAL.x, venus.y - ZEN_PORTAL.y) <= 95) {
          enterZenDirect();
        } else {
          moveTarget = { x: ZEN_PORTAL.x, y: ZEN_PORTAL.y + 8 };
          showDialogue('Sailor Venus', 'Voy caminando hacia el Vivero Acuático de Ana...', 2.4);
        }
        return;
      }

      const clickedMateo =
        Math.hypot(wx - mateo.x, wy - (mateo.y - 18)) < 58 ||
        Math.hypot(wx - MATEO_BUSH.x, wy - (MATEO_BUSH.y - 12)) < 48;
      if (clickedMateo) {
        if (Math.hypot(venus.x - mateo.x, venus.y - mateo.y) <= 175) {
          handleMateoInteraction('tap');
          mateoHold.active = true;
          mateoHold.pointerId = e.pointerId;
          mateoHold.elapsed = 0;
          mateoHold.tickAccum = 0;
        } else {
          moveTarget = { x: MATEO_BUSH.x + 58, y: MATEO_BUSH.y + 22 };
          spawnBurst(wx, wy, 8, '#7dd3fc', 6, 'star');
          showDialogue('Sailor Venus', 'Voy acercándome despacito al rincón de Mateo...', 2.6);
        }
        return;
      }

      if (Math.hypot(wx - luffy.x, wy - (luffy.y - 20)) < 48 || Math.hypot(wx - SHIP.x, wy - SHIP.y) < 54) {
        if (Math.hypot(venus.x - luffy.x, venus.y - luffy.y) <= 115) {
          triggerInteract();
        } else {
          moveTarget = { x: SHIP.x + 10, y: SHIP.y + 18 };
          spawnBurst(wx, wy, 8, '#facc15', 6, 'star');
          showDialogue('Sailor Venus', 'Voy subiendo al Barco de los Mugiwara para saludar a Luffy...', 2.6);
        }
        return;
      }

      if (Math.hypot(wx - caramelo.x, wy - (caramelo.y - 20)) < 48 ||
          (cielo.discovered && Math.hypot(wx - cielo.x, wy - (cielo.y - 18)) < 48) ||
          Math.hypot(wx - mew.x, wy - (mew.y - 16)) < 42) {
        triggerInteract();
        return;
      }
    }
    moveTarget = { x: wx, y: wy };
    spawnBurst(wx, wy, 4, '#bae6fd', 4, 'dot');
  }, { signal });

  window.addEventListener('pointerup', stopHold, { signal });
  window.addEventListener('pointercancel', stopHold, { signal });
  window.addEventListener('blur', () => {
    stopHold();
    keys.clear();
    touchVec.x = 0;
    touchVec.y = 0;
  }, { signal });

  const mateoModal = document.getElementById('mateo-card-modal');
  if (mateoModal) {
    mateoModal.addEventListener('click', (e) => {
      if (e.target === mateoModal) closeMateoCard();
    }, { signal });
  }

  window.addEventListener('keydown', (e) => {
    if (!active) return;
    if (e.target.closest('input,select,textarea')) return;

    if (e.code === 'Escape' && handleEscape()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
      if (e.target.closest('button')) e.target.blur();
    }

    if (mateoCardOpen) return;

    if (!started) {
      if (e.code === 'Enter' || e.code === 'Space') startGame();
      return;
    }

    if (phase === 'sanctuary') {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
        keys.add(e.code);
      }
      if ((e.code === 'Space' || e.code === 'KeyZ') && !e.repeat) triggerJump();
      if (e.code === 'KeyE' && !e.repeat) triggerInteract();
      if (e.code === 'KeyC' && !e.repeat) toggleRest();
      if (e.code === 'KeyT' && !e.repeat) cycleAtmosphere();
      if (e.code === 'KeyG' && !e.repeat) debugCollision = !debugCollision;
    }
    if (e.code === 'KeyP' && !e.repeat) music.toggle();
  }, { signal });

  window.addEventListener('keyup', (e) => {
    if (active && e.code === 'Space' && !e.target.closest('input,select,textarea')) {
      e.preventDefault();
    }
    keys.delete(e.code);
  }, { signal });

  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) {
      stopHold();
      keys.clear();
      touchVec.x = 0;
      touchVec.y = 0;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      music.pause();
    } else {
      lastNow = performance.now();
      if (!rafId) rafId = requestAnimationFrame(loop);
      if (started) {
        if (phase === 'maze') music.startMazeTension();
        else if (phase === 'cave') music.startCaveMusic();
        else if (phase === 'zen') music.playVinylTrack(getSharedState().garden3d.activeRecord);
        else if (phase === 'ship') music.startShipMusic();
        else music.start();
      }
    }
  }, { signal });

  document.querySelectorAll('[data-dpad]').forEach((btn) => {
    const dir = btn.dataset.dpad;
    const setVec = (on) => {
      if (!started || mateoCardOpen) return;
      if (!on) {
        touchVec.x = 0;
        touchVec.y = 0;
        return;
      }
      touchVec.x = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      touchVec.y = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); setVec(true); }, { signal });
    btn.addEventListener('pointerup', () => setVec(false), { signal });
    btn.addEventListener('pointerleave', () => setVec(false), { signal });
    btn.addEventListener('pointercancel', () => setVec(false), { signal });
  });

  unsubscribeAudioUi = music.onStateChange(syncAudioUi);
}

// ================= EXPORTS PUBLICOS =================

export { mount as init, stepWorld as update };

export function dispose() {
  active = false;
  mounted = false;
  started = false;
  controlsModalOpen = false;
  keys.clear();
  touchVec.x = 0;
  touchVec.y = 0;
  moveTarget = null;
  mateoHold.active = false;
  maze3d?.dispose();
  maze3d = null;
  cave3d?.dispose();
  cave3d = null;
  zenGarden?.dispose();
  zenGarden = null;
  ship3d?.dispose();
  ship3d = null;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (lifecycleAbort) {
    lifecycleAbort.abort();
    lifecycleAbort = null;
  }
  if (unsubscribeAudioUi) {
    unsubscribeAudioUi();
    unsubscribeAudioUi = null;
  }
  setMateoCardVisible(false);
  music.stopAllTracks(120);
}

export function show(visible) {
  active = visible;
  if (visible) {
    mount();
    syncCanvasSize();
    const shared = getSharedState();
    if (shared.mazeProgress.state === MAZE_PHASE_STATES.SANCTUARY_ACTIVE) {
      started = true;
      enterSanctuary({ silentWelcome: true });
      music.start();
    } else if (!maze3d) {
      resetToMaze(false);
    }
    setStartOverlayVisible(!started);
    lastNow = performance.now();
    if (!rafId) rafId = requestAnimationFrame(loop);
    updateHud();
  } else {
    keys.clear();
    touchVec.x = 0;
    touchVec.y = 0;
    moveTarget = null;
    mateoHold.active = false;
    setMateoCardVisible(false);
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    music.stopAllTracks(150);
  }
}

export function handleEscape() {
  if (phase === 'maze' && maze3d?.wasRecentlyPointerLocked?.()) {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    return true;
  }
  if (mateoCardOpen) {
    closeMateoCard();
    return true;
  }
  if (phase === 'zen' && zenGarden?.handleEscape?.()) {
    return true;
  }
  if (phase === 'ship' && ship3d?.handleEscape?.()) {
    return true;
  }
  if (started && controlsModalOpen) {
    setStartOverlayVisible(false);
    updateHud();
    return true;
  }
  return false;
}

export function openMateoCard() {
  setMateoCardVisible(true);
}

export function closeMateoCard() {
  setMateoCardVisible(false);
}

export function petMateoFromCard() {
  interactMateo(mateo, simTime, 'pet');
  music.playMateoHappySfx();
  spawnBurst(mateo.x, mateo.y - 16, 18, '#f472b6', 12, 'heart');
  showDialogue('Mateo 💙', '¡Guau~! Mateo da un saltito feliz por tu caricia.', 4.0);
}

export function startGame() {
  started = true;
  setStartOverlayVisible(false);
  if (phase === 'maze') {
    ensureMaze3D();
    maze3d?.startAudio();
    showDialogue(
      'Sailor Venus',
      'Encuentra a Mew en la oscuridad. Pulsa F para tu linterna y H si necesitas un destello guía.',
      4.6
    );
  } else {
    music.start();
  }
  updateHud();
}

export function enterSanctuaryDirect() {
  subSceneSeq += 1;
  started = true;
  setStartOverlayVisible(false);
  maze3d?.dispose();
  maze3d = null;
  cave3d?.dispose();
  cave3d = null;
  zenGarden?.dispose();
  zenGarden = null;
  ship3d?.dispose();
  ship3d = null;
  music.stopMazeTension(250);
  music.stopCaveMusic(250);
  music.stopZenThemeTrack(250);
  music.stopShipMusic(250);
  enterSanctuary();
  music.start();
}

export async function enterCaveDirect() {
  const token = ++subSceneSeq;
  started = true;
  setStartOverlayVisible(false);
  setMateoCardVisible(false);
  keys.clear();
  touchVec.x = 0;
  touchVec.y = 0;
  moveTarget = null;
  lastVisitedPortal = 'cave';

  maze3d?.dispose();
  maze3d = null;
  zenGarden?.dispose();
  zenGarden = null;
  ship3d?.dispose();
  ship3d = null;

  const { createCave3DController } = await import('./cave3d.js?v=20261207-1');
  if (token !== subSceneSeq) return;

  phase = 'cave';
  setSubScene('cave');
  cave3d?.dispose();
  cave3d = createCave3DController({
    onDialogue: (speaker, text, dur) => showDialogue(speaker, text, dur),
    onExitCave: () => returnToSanctuary(),
  });
  cave3d.mount(document.querySelector('.sanctuary-stage-wrap'));
  music.startCaveMusic();
  showDialogue(
    'Invernadero de Zafiros 💎',
    'Camina en primera persona y toca las orquídeas, flores celestes y gemas para encender su brillo y leer sus notas.',
    5.4
  );
  updateHud();
}

export async function enterZenDirect() {
  const token = ++subSceneSeq;
  started = true;
  setStartOverlayVisible(false);
  setMateoCardVisible(false);
  keys.clear();
  touchVec.x = 0;
  touchVec.y = 0;
  moveTarget = null;
  lastVisitedPortal = 'zen';

  maze3d?.dispose();
  maze3d = null;
  cave3d?.dispose();
  cave3d = null;
  ship3d?.dispose();
  ship3d = null;

  const { createZenGardenController } = await import('./zen-garden.js?v=20261207-1');
  if (token !== subSceneSeq) return;

  phase = 'zen';
  setSubScene('zen');
  zenGarden?.dispose();
  zenGarden = createZenGardenController({
    onDialogue: (speaker, text, dur) => showDialogue(speaker, text, dur),
    onExitZen: () => returnToSanctuary(),
  });
  zenGarden.mount(document.querySelector('.sanctuary-stage-wrap'));
  updateHud();
}

export async function enterShipDirect() {
  const token = ++subSceneSeq;
  started = true;
  setStartOverlayVisible(false);
  setMateoCardVisible(false);
  keys.clear();
  touchVec.x = 0;
  touchVec.y = 0;
  moveTarget = null;
  lastVisitedPortal = 'ship';
  luffy.discovered = true;

  maze3d?.dispose();
  maze3d = null;
  cave3d?.dispose();
  cave3d = null;
  zenGarden?.dispose();
  zenGarden = null;

  const { createShip3DController } = await import('./ship3d.js?v=20261207-1');
  if (token !== subSceneSeq) return;

  phase = 'ship';
  setSubScene('ship');
  ship3d?.dispose();
  ship3d = createShip3DController({
    onDialogue: (speaker, text, dur) => showDialogue(speaker, text, dur),
    onExitShip: () => returnToSanctuary(),
    onFloorChange: () => updateHud(),
    onLetterFound: () => updateHud(),
  });
  ship3d.mount(document.querySelector('.sanctuary-stage-wrap'));
  music.startShipMusic();
  showDialogue(
    'Camarote de los Mugiwara 🔥',
    'Habla con Ace o baja por las escaleras de madera a la planta baja para ver a Zoro, Perla y su secreto.',
    5.8
  );
  updateHud();
}

export function returnToSanctuary() {
  subSceneSeq += 1;
  cave3d?.dispose();
  cave3d = null;
  zenGarden?.dispose();
  zenGarden = null;
  ship3d?.dispose();
  ship3d = null;
  portalEntryCooldown = 1.8;

  phase = 'sanctuary';
  setSubScene('sanctuary');
  if (canvas) canvas.style.opacity = '1';

  if (lastVisitedPortal === 'cave') {
    venus.x = CAVE_PORTAL.x;
    venus.y = CAVE_PORTAL.y + 62;
    venus.dir = 'down';
  } else if (lastVisitedPortal === 'zen') {
    venus.x = ZEN_PORTAL.x;
    venus.y = ZEN_PORTAL.y - 62;
    venus.dir = 'up';
  } else if (lastVisitedPortal === 'ship') {
    venus.x = SHIP.x - 16;
    venus.y = SHIP.y + 22;
    venus.dir = 'down';
  }
  cam.x = venus.x - viewW / 2;
  cam.y = venus.y - viewH / 2;

  setMazeProgress({
    state: MAZE_PHASE_STATES.SANCTUARY_ACTIVE,
    transitionProgress: 1,
    threatProximity: 0,
    alertActive: false,
  });
  music.setScenePhase('sanctuary');
  music.start();
  if (lastVisitedPortal === 'ship') {
    showDialogue('Luffy 🐶🏴‍☠️', '¡Guau~! Qué alegría verte salir sonriendo del camarote.', 3.4);
  } else {
    showDialogue('Mew ✨', 'De vuelta en la pradera celeste~', 2.8);
  }
  updateHud();
}

export function caveInspect() {
  if (phase !== 'cave') return false;
  return cave3d?.inspectFocused?.() ?? false;
}

export function caveToggleLighting() {
  if (phase !== 'cave') return;
  cave3d?.toggleLightingMode?.();
}

export function zenSelectTool(tool) { return zenGarden?.selectTool?.(tool); }
export function zenSelectTheme(theme) { return zenGarden?.selectRecord?.(theme); }
export function zenClearSand() { return null; }
export function zenToggleAudio() { return zenGarden?.toggleAudio?.(); }
export function zenNextQueenTrack() { return zenGarden?.selectRecord?.('under-pressure'); }
export function zenOpenDedication() { return zenGarden?.openNoteModal?.(); }
export function zenCloseDedication() { return zenGarden?.closeNoteModal?.(); }

export function gardenSetTimeOfDay(mode) { return zenGarden?.setTimeOfDay?.(mode); }
export function gardenSelectTool(tool) { return zenGarden?.selectTool?.(tool); }
export function gardenSelectRecord(recordId) { return zenGarden?.selectRecord?.(recordId); }
export function gardenToggleAudio() { return zenGarden?.toggleAudio?.(); }
export function gardenOpenVinylModal() { return zenGarden?.openVinylModal?.(); }
export function gardenCloseVinylModal() { return zenGarden?.closeVinylModal?.(); }
export function gardenOpenNoteModal() { return zenGarden?.openNoteModal?.(); }
export function gardenCloseNoteModal() { return zenGarden?.closeNoteModal?.(); }
export function gardenInspect() { return zenGarden?.inspectFocused?.(); }
export function shipInspect() { return phase === 'ship' ? (ship3d?.inspectFocused?.() ?? false) : false; }
export function shipOpenDedicationModal() { return ship3d?.openDedicationModal?.(); }
export function shipCloseDedicationModal() { return ship3d?.closeDedicationModal?.(); }
export function shipOpenLetterModal() { return ship3d?.openLetterModal?.(); }
export function shipCloseLetterModal() { return ship3d?.closeLetterModal?.(); }
export function shipToggleDeck() { return ship3d?.toggleDeck?.(); }

export function toggleControlsOverlay() {
  if (!started) return;
  setStartOverlayVisible(!controlsModalOpen);
  updateHud();
}

export function restartMaze() {
  started = true;
  setStartOverlayVisible(false);
  resetMazeProgress({ keepCompleted: true });
  resetToMaze(true);
}

export function toggleFlashlight() {
  if (phase !== 'maze') return false;
  return maze3d?.toggleFlashlight() ?? false;
}

export function jump() { triggerJump(); }
export function interact() { triggerInteract(); }
export function rest() { toggleRest(); }
export function hint() { showHint(); }
export function nextAtmosphere() { cycleAtmosphere(); }
export function toggleDebugCollision() { debugCollision = !debugCollision; }
export function toggleMusic() { music.toggle(); }
export function toggleMute() { music.toggleMute(); }
export function toggleSfx() { music.toggleSfx(); }
export function setMusicMood(mood) { music.setMood(mood); }

export function capture() {
  let href = null;
  if (phase === 'maze' || phase === 'transition') {
    href = maze3d?.capture();
  } else if (phase === 'cave') {
    href = cave3d?.capture();
  } else if (phase === 'zen') {
    href = zenGarden?.capture();
  } else if (phase === 'ship') {
    href = ship3d?.capture();
  } else if (canvas) {
    href = canvas.toDataURL('image/png');
  }
  if (!href) return;
  const a = document.createElement('a');
  a.download = phase === 'cave'
    ? 'cueva-zafiros.png'
    : phase === 'zen'
      ? 'vivero-acuatico-ana.png'
      : phase === 'ship'
        ? 'camarote-mugiwara-ace.png'
        : phase === 'sanctuary'
          ? 'santuario-celeste.png'
          : 'laberinto-de-mew.png';
  a.href = href;
  a.click();
}
