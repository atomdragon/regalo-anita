// Logica pura del Jardin Zen celeste (arena rastrillable, brotes tematicos y cierre emocional)
// Sin dependencias de DOM para permitir pruebas unitarias en Node.
// See: docs/decisions/0012-jardin-zen-interactivo.md

import { clamp } from './maze-core.js?v=20261207-1';

export const ZEN_CONFIG = Object.freeze({
  GRID_W: 160,
  GRID_H: 100,
  MAX_SPROUTS: 24,
  DEDICATION_THRESHOLD: 3,
  POND_BOX: Object.freeze({ minX: 0.68, maxY: 0.44 }),
});

export const ZEN_THEMES = Object.freeze([
  {
    id: 'celeste',
    emoji: '💎',
    label: 'Celeste',
    trackKey: 'celeste',
    color: '#38bdf8',
    glow: '#bae6fd',
    note: 'Arena suave, agua tranquila y luz celeste para respirar sin prisas.',
  },
  {
    id: 'chiikawa',
    emoji: '🐱',
    label: 'Chiikawa',
    trackKey: 'chiikawa',
    color: '#7dd3fc',
    glow: '#e0f2fe',
    note: 'Hachiware y Chiikawa tararean Hitorigotsu junto a tus flores favoritas.',
  },
  {
    id: 'queen',
    emoji: '👑',
    label: 'Queen',
    trackKey: 'queen-wings',
    altTrackKey: 'queen-pressure',
    color: '#fbbf24',
    glow: '#fef08a',
    note: '«Spread your wings and fly away» — un destello dorado al ritmo de Queen.',
  },
  {
    id: 'morat',
    emoji: '🎸',
    label: 'Morat',
    trackKey: 'morat',
    color: '#fb923c',
    glow: '#fed7aa',
    note: 'Acordes acústicos cálidos que guardan melodías que hablan bonito.',
  },
  {
    id: 'kpop',
    emoji: '🪩',
    label: 'K-pop',
    trackKey: 'kpop',
    color: '#f472b6',
    glow: '#fbcfe8',
    note: 'Estrellas pastel y ritmo luminoso para alegrar todo tu jardín.',
  },
]);

export function getZenThemeById(id) {
  return ZEN_THEMES.find((t) => t.id === id) || ZEN_THEMES[0];
}

export function isInsideZenPond(xNorm, yNorm) {
  return xNorm > ZEN_CONFIG.POND_BOX.minX && yNorm < ZEN_CONFIG.POND_BOX.maxY;
}

export function createSandGrid(w = ZEN_CONFIG.GRID_W, h = ZEN_CONFIG.GRID_H) {
  const grid = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xn = x / w;
      const yn = y / h;
      if (isInsideZenPond(xn, yn)) continue;
      grid[y * w + x] = Math.sin(y * 0.65) * 0.14;
    }
  }
  return grid;
}

export function smoothSandGrid(grid) {
  grid.fill(0);
  return grid;
}

export function stampRakeSegment(
  grid,
  x0Norm,
  y0Norm,
  x1Norm,
  y1Norm,
  w = ZEN_CONFIG.GRID_W,
  h = ZEN_CONFIG.GRID_H
) {
  const x0 = clamp(x0Norm, 0, 1) * (w - 1);
  const y0 = clamp(y0Norm, 0, 1) * (h - 1);
  const x1 = clamp(x1Norm, 0, 1) * (w - 1);
  const y1 = clamp(y1Norm, 0, 1) * (h - 1);

  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist * 1.5));

  // Perpendicular al trazo para tallar 5 surcos paralelos de rastrillo zen
  const nx = dist > 1e-4 ? -dy / dist : 0;
  const ny = dist > 1e-4 ? dx / dist : 1;

  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = x0 + dx * t;
    const cy = y0 + dy * t;

    for (let offset = -4.2; offset <= 4.2; offset += 0.5) {
      const gx = Math.round(cx + nx * offset);
      const gy = Math.round(cy + ny * offset);
      if (gx < 1 || gx >= w - 1 || gy < 1 || gy >= h - 1) continue;
      if (isInsideZenPond(gx / w, gy / h)) continue;

      // Perfil de dientes: picos en -4, -2, 0, +2, +4 y valles entre ellos
      const ridge = Math.cos((offset * Math.PI) / 1.0);
      const falloff = 1 - Math.abs(offset) / 5.2;
      const val = clamp(ridge * falloff * 0.92, -1, 1);
      const idx = gy * w + gx;
      grid[idx] = clamp(grid[idx] * 0.35 + val * 0.85, -1, 1);
    }
  }
  return grid;
}

export function isDedicationReady(zenState) {
  const explored = Array.isArray(zenState?.exploredThemes) ? zenState.exploredThemes : [];
  return new Set(explored).size >= ZEN_CONFIG.DEDICATION_THRESHOLD;
}

export function placeZenSprout(zenState, themeId, xNorm, yNorm) {
  const theme = getZenThemeById(themeId);
  let sx = clamp(xNorm, 0.08, 0.92);
  let sy = clamp(yNorm, 0.12, 0.86);
  if (isInsideZenPond(sx, sy)) {
    sx = Math.min(sx, ZEN_CONFIG.POND_BOX.minX - 0.05);
  }

  const prevSprouts = Array.isArray(zenState?.sprouts) ? zenState.sprouts : [];
  const nextSprouts = [
    ...prevSprouts,
    {
      id: `${theme.id}-${Date.now().toString(36)}-${prevSprouts.length}`,
      theme: theme.id,
      xNorm: Number(sx.toFixed(4)),
      yNorm: Number(sy.toFixed(4)),
    },
  ].slice(-ZEN_CONFIG.MAX_SPROUTS);

  const prevExplored = Array.isArray(zenState?.exploredThemes) ? zenState.exploredThemes : [];
  const nextExplored = [...new Set([...prevExplored, theme.id])];
  const dedicationUnlocked =
    Boolean(zenState?.dedicationUnlocked) || nextExplored.length >= ZEN_CONFIG.DEDICATION_THRESHOLD;

  return {
    ...zenState,
    sprouts: nextSprouts,
    exploredThemes: nextExplored,
    activeTheme: theme.id,
    dedicationUnlocked,
  };
}
