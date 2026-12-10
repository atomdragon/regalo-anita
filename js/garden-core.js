// Logica pura del Vivero Acuatico 3D de Ana (parcelas, cultivo, Tita, reloj y colisiones AABB)
// Sin dependencias de DOM ni Three.js para pruebas unitarias en Node.
// See: docs/decisions/0013-vivero-3d-ana.md

import { clamp } from './maze-core.js?v=20261207-1';

export const GARDEN_CONFIG = Object.freeze({
  EYE_HEIGHT: 1.65,
  PLAYER_RADIUS: 0.42,
  TITA_RADIUS: 0.26,
  WALK_SPEED: 3.15,
  SPRINT_SPEED: 4.55,
  INTERACT_RANGE: 3.6,
  TITA_IDLE_THRESHOLD_S: 3.0,
  LIGHT_TRANSITION_S: 0.8,
  PAN_DURATION_S: 0.6,
});

export const ANA_LOVE_LETTER = Object.freeze({
  title: 'Para la hermosa y bella Ana',
  body: 'Hermosa y bella Ana, te quiero. Quiero ser tu caballero, quiero cuidarte y quiero abrazarte. Déjame admirarte porque tú eres todo un arte, déjame sentarme y tomarte de la mano para no separarme, déjame oírte cantar para así ser tu mayor fan. Eres aquello que ilumina mis días, aquello que sueño todos los días. Ojala estar a tu costado y tomarte de la mano, ojala hacerte cosquillas, o comer cancha con un poquito de mantequilla.',
});

export const GARDEN_SPECIES = Object.freeze({
  rose: {
    id: 'rose',
    name: 'Rosa',
    emoji: '🌹',
    colorHex: 0xe11d48,
    accentHex: 0x9f1239,
    leafHex: 0x16a34a,
    description: 'Pétalos carmesí aterciopelados sobre un tallo con hojas dentadas.',
  },
  tulip: {
    id: 'tulip',
    name: 'Tulipán',
    emoji: '🌷',
    colorHex: 0xf472b6,
    accentHex: 0xfde047,
    leafHex: 0x22c55e,
    description: 'Copa elegante en tonos rosados y destellos pastel.',
  },
  sunflower: {
    id: 'sunflower',
    name: 'Girasol',
    emoji: '🌻',
    colorHex: 0xfacc15,
    accentHex: 0x78350f,
    leafHex: 0x15803d,
    description: 'Tallo esbelto, hojas anchas y corona amarilla luminosa.',
  },
  orchid: {
    id: 'orchid',
    name: 'Orquídea',
    emoji: '🪷',
    colorHex: 0xd8b4fe,
    accentHex: 0xffffff,
    leafHex: 0x166534,
    description: 'Tallo arqueado delicado con flores blancas y lila simétricas.',
  },
  cactus: {
    id: 'cactus',
    name: 'Cactus',
    emoji: '🌵',
    colorHex: 0x4ade80,
    accentHex: 0xfb7185,
    leafHex: 0x15803d,
    description: 'Cuerpo acanalado coronado con una florecita coral.',
  },
});

export const GARDEN_TIMES = Object.freeze(['day', 'sunset', 'night']);

export const GARDEN_TIME_PRESETS = Object.freeze({
  day: {
    id: 'day',
    label: '☀️ Día',
    bgHex: 0xbfe6ff,
    fogHex: 0xd5efff,
    hemiSkyHex: 0xf0f9ff,
    hemiGroundHex: 0x86efac,
    hemiIntensity: 1.15,
    dirColorHex: 0xfff8e7,
    dirIntensity: 1.35,
    dirPos: [8, 14, 9],
    waterHex: 0x38bdf8,
    waterEmissiveHex: 0x0284c7,
    waterOpacity: 0.72,
    lanternIntensity: 0.0,
    lanternEmissive: 0.06,
    fireflyOpacity: 0.0,
    pollenOpacity: 0.65,
    bloomStrength: 0.14,
  },
  sunset: {
    id: 'sunset',
    label: '🌅 Atardecer',
    bgHex: 0xff9e6d,
    fogHex: 0xffc699,
    hemiSkyHex: 0xffd194,
    hemiGroundHex: 0x7c3f2c,
    hemiIntensity: 0.96,
    dirColorHex: 0xff9b54,
    dirIntensity: 1.48,
    dirPos: [-12, 4.2, 6],
    waterHex: 0xf59e0b,
    waterEmissiveHex: 0xb45309,
    waterOpacity: 0.76,
    lanternIntensity: 1.05,
    lanternEmissive: 1.05,
    fireflyOpacity: 0.28,
    pollenOpacity: 0.75,
    bloomStrength: 0.28,
  },
  night: {
    id: 'night',
    label: '🌙 Noche',
    bgHex: 0x0f172a,
    fogHex: 0x131e3a,
    hemiSkyHex: 0x6488ea,
    hemiGroundHex: 0x0b1220,
    hemiIntensity: 0.68,
    dirColorHex: 0x93c5fd,
    dirIntensity: 0.72,
    dirPos: [6, 12, -8],
    waterHex: 0x1e40af,
    waterEmissiveHex: 0x1d4ed8,
    waterOpacity: 0.82,
    lanternIntensity: 2.35,
    lanternEmissive: 2.45,
    fireflyOpacity: 0.92,
    pollenOpacity: 0.0,
    bloomStrength: 0.48,
  },
});

export const GARDEN_RECORDS = Object.freeze([
  { id: 'magical-ambient', title: 'Brisa Mágica del Vivero', artist: 'Celesta & Arpa', color: '#38bdf8', badge: '✨' },
  { id: 'hitorigotsu', title: 'Hitorigotsu', artist: 'Chiikawa & Hachiware', color: '#7dd3fc', badge: '🐱' },
  { id: 'spread-your-wings', title: 'Spread Your Wings', artist: 'Queen', color: '#fbbf24', badge: '👑' },
  { id: 'under-pressure', title: 'Under Pressure', artist: 'Queen & David Bowie', color: '#f59e0b', badge: '⚡' },
  { id: 'morat', title: 'Eclipse Solar', artist: 'Morat', color: '#fb923c', badge: '🌑' },
  { id: 'kpop', title: 'Destellos Pastel', artist: 'K-pop', color: '#f472b6', badge: '🪩' },
]);

// Obstaculos AABB solidos: muros exteriores del vivero/porche/tunel y mobiliario interior
export const GARDEN_OBSTACLES = Object.freeze([
  // Muros perimetrales de cristal y limites del muelle sobre el estanque
  { id: 'wall_north', minX: -100, maxX: 100, minZ: -100, maxZ: -4.15 },
  { id: 'wall_west', minX: -100, maxX: -4.15, minZ: -100, maxZ: 100 },
  { id: 'wall_front_left', minX: -100, maxX: -1.15, minZ: 3.22, maxZ: 3.55 },
  { id: 'wall_front_right', minX: 1.15, maxX: 100, minZ: 3.22, maxZ: 3.55 },
  { id: 'pond_guard_west', minX: -100, maxX: -2.05, minZ: 3.45, maxZ: 100 },
  { id: 'pond_guard_east', minX: 2.05, maxX: 100, minZ: 3.45, maxZ: 100 },
  { id: 'pond_guard_south', minX: -100, maxX: 100, minZ: 5.35, maxZ: 100 },
  { id: 'wall_east_north', minX: 4.15, maxX: 4.5, minZ: -100, maxZ: -1.45 },
  { id: 'wall_east_south', minX: 4.15, maxX: 4.5, minZ: 1.45, maxZ: 100 },
  { id: 'tunnel_planter_north', minX: 4.2, maxX: 100, minZ: -100, maxZ: -1.05 },
  { id: 'tunnel_planter_south', minX: 4.2, maxX: 100, minZ: 1.05, maxZ: 100 },
  { id: 'tunnel_end_east', minX: 11.15, maxX: 100, minZ: -100, maxZ: 100 },

  // Mobiliario interior (anclado a los muros para evitar bolsas atrapadas)
  { id: 'workbench', minX: -100, maxX: -2.92, minZ: -1.78, maxZ: 1.78 },
  { id: 'turntable_cabinet', minX: -4.08, maxX: -2.05, minZ: -100, maxZ: -2.95 },
  { id: 'letter_table', minX: -0.75, maxX: 1.15, minZ: -3.75, maxZ: -2.35 },
]);

// 12 espacios distribuidos entre macetas de mesa, jardineras de entrada y el tunel curvo de cristal
export const GARDEN_PLOT_SLOTS = Object.freeze([
  { id: 'pot_01', label: 'Maceta de Mesa 1', zone: 'mesa', x: -3.82, y: 0.92, z: -1.25 },
  { id: 'pot_02', label: 'Maceta de Mesa 2', zone: 'mesa', x: -3.82, y: 0.92, z: -0.45 },
  { id: 'pot_03', label: 'Maceta de Mesa 3', zone: 'mesa', x: -3.82, y: 0.92, z: 0.35 },
  { id: 'pot_04', label: 'Maceta de Mesa 4', zone: 'mesa', x: -3.82, y: 0.92, z: 1.15 },
  { id: 'pot_05', label: 'Jardinera Ventanal Oeste', zone: 'entrada', x: -2.35, y: 0.36, z: 2.75 },
  { id: 'pot_06', label: 'Jardinera Ventanal Este', zone: 'entrada', x: 2.35, y: 0.36, z: 2.75 },
  { id: 'pot_07', label: 'Túnel Norte 1', zone: 'tunel', x: 5.55, y: 0.58, z: -1.36 },
  { id: 'pot_08', label: 'Túnel Norte 2', zone: 'tunel', x: 7.65, y: 0.58, z: -1.36 },
  { id: 'pot_09', label: 'Túnel Norte 3', zone: 'tunel', x: 9.75, y: 0.58, z: -1.36 },
  { id: 'pot_10', label: 'Túnel Sur 1', zone: 'tunel', x: 5.55, y: 0.58, z: 1.36 },
  { id: 'pot_11', label: 'Túnel Sur 2', zone: 'tunel', x: 7.65, y: 0.58, z: 1.36 },
  { id: 'pot_12', label: 'Túnel Sur 3', zone: 'tunel', x: 9.75, y: 0.58, z: 1.36 },
]);

export const GARDEN_PROPS = Object.freeze([
  { id: 'tool_soil', kind: 'tool', tool: 'soil', name: 'Saco de Tierra Fértil', x: -3.45, y: 0.42, z: 2.22 },
  { id: 'tool_water', kind: 'tool', tool: 'water', name: 'Regadera Vintage', x: -3.22, y: 1.04, z: -1.25 },
  { id: 'pot_stack', kind: 'potStack', name: 'Pila de Macetas (cambiar estilo)', x: -3.55, y: 0.38, z: -2.25 },
  { id: 'seed_rose', kind: 'seed', tool: 'seed:rose', species: 'rose', name: 'Semillas de Rosa 🌹', x: -3.20, y: 0.96, z: -0.55 },
  { id: 'seed_tulip', kind: 'seed', tool: 'seed:tulip', species: 'tulip', name: 'Semillas de Tulipán 🌷', x: -3.20, y: 0.96, z: -0.15 },
  { id: 'seed_sunflower', kind: 'seed', tool: 'seed:sunflower', species: 'sunflower', name: 'Semillas de Girasol 🌻', x: -3.20, y: 0.96, z: 0.25 },
  { id: 'seed_orchid', kind: 'seed', tool: 'seed:orchid', species: 'orchid', name: 'Semillas de Orquídea 🪷', x: -3.20, y: 0.96, z: 0.65 },
  { id: 'seed_cactus', kind: 'seed', tool: 'seed:cactus', species: 'cactus', name: 'Semillas de Cactus 🌵', x: -3.20, y: 0.96, z: 1.05 },
  { id: 'turntable', kind: 'turntable', name: 'Tocadiscos de Vinilos', x: -3.05, y: 0.94, z: -3.55 },
  { id: 'love_letter', kind: 'letter', name: 'Carta Sellada para Ana', x: 0.2, y: 0.86, z: -3.05 },
  { id: 'exit_door', kind: 'portal', name: 'Salir al Santuario Celeste', x: 0.0, y: 1.0, z: 5.05 },
]);

export const TITA_PATROL_WAYPOINTS = Object.freeze([
  { x: 1.75, z: -0.6 },
  { x: 2.35, z: 1.75 },
  { x: -1.35, z: 1.75 },
  { x: -1.55, z: -1.35 },
  { x: 5.8, z: 0.0 },
  { x: 9.2, z: 0.0 },
]);

export function resolveCircleGardenCollision(x, z, radius = GARDEN_CONFIG.PLAYER_RADIUS) {
  let nx = x;
  let nz = z;

  for (let pass = 0; pass < 3; pass++) {
    for (const box of GARDEN_OBSTACLES) {
      const closestX = clamp(nx, box.minX, box.maxX);
      const closestZ = clamp(nz, box.minZ, box.maxZ);
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          nx += (dx / dist) * push;
          nz += (dz / dist) * push;
        } else {
          const leftPen = nx - box.minX;
          const rightPen = box.maxX - nx;
          const topPen = nz - box.minZ;
          const botPen = box.maxZ - nz;
          const minPen = Math.min(leftPen, rightPen, topPen, botPen);
          if (minPen === leftPen) nx = box.minX - radius;
          else if (minPen === rightPen) nx = box.maxX + radius;
          else if (minPen === topPen) nz = box.minZ - radius;
          else nz = box.maxZ + radius;
        }
      }
    }
  }

  return { x: nx, z: nz };
}

export function getNextTimeOfDay(current = 'day') {
  const idx = GARDEN_TIMES.indexOf(current);
  return GARDEN_TIMES[(idx + 1) % GARDEN_TIMES.length];
}

export function parseSeedSpecies(toolId) {
  if (typeof toolId !== 'string' || !toolId.startsWith('seed:')) return null;
  const sp = toolId.slice(5);
  return GARDEN_SPECIES[sp] ? sp : null;
}

/**
 * Ejecuta el flujo de cultivo sobre una maceta:
 * Vacia -> Anadir Tierra -> Plantar Semilla (Etapa 1) -> Regar (Etapa 2) -> Regar (Etapa 3).
 */
export function applyToolToPlot(plot, toolId) {
  if (!plot || typeof plot !== 'object') {
    return { changed: false, action: 'invalid', plot };
  }

  if (!toolId) {
    if (!plot.hasSoil) {
      return {
        changed: false,
        action: 'hint',
        reason: 'missing_tool',
        message: 'Toma primero el saco de tierra fértil para preparar esta maceta.',
        plot,
      };
    }
    if (!plot.species) {
      return {
        changed: false,
        action: 'hint',
        reason: 'missing_seed',
        message: 'Elige un paquete de semillas (Rosa, Tulipán, Girasol, Orquídea o Cactus) para sembrar.',
        plot,
      };
    }
    if (plot.stage < 3) {
      return {
        changed: false,
        action: 'hint',
        reason: 'needs_water',
        message: 'Usa la regadera vintage para ayudar a crecer tu plantita.',
        plot,
      };
    }
    const sp = GARDEN_SPECIES[plot.species];
    return {
      changed: false,
      action: 'inspect',
      message: `${sp.emoji} ${sp.name} en floración completa. ${sp.description}`,
      plot,
    };
  }

  if (toolId === 'soil') {
    if (plot.hasSoil) {
      return {
        changed: false,
        action: 'hint',
        reason: 'already_has_soil',
        message: 'Esta maceta ya tiene tierra fértil lista para sembrar.',
        plot,
      };
    }
    return {
      changed: true,
      action: 'soil_added',
      message: 'Añadiste tierra fértil a la maceta. ¡Ya puedes plantar una semilla!',
      plot: { ...plot, hasSoil: true },
    };
  }

  const seedSpecies = parseSeedSpecies(toolId);
  if (seedSpecies) {
    if (!plot.hasSoil) {
      return {
        changed: false,
        action: 'hint',
        reason: 'needs_soil_first',
        message: 'Primero coloca tierra fértil en la maceta antes de sembrar.',
        plot,
      };
    }
    if (plot.species) {
      const existing = GARDEN_SPECIES[plot.species];
      return {
        changed: false,
        action: 'hint',
        reason: 'already_planted',
        message: `Aquí ya crece ${existing?.name || 'una planta'}. Puedes regarla con la regadera.`,
        plot,
      };
    }
    const sp = GARDEN_SPECIES[seedSpecies];
    return {
      changed: true,
      action: 'planted',
      message: `${sp.emoji} Sembraste un brote de ${sp.name}. ¡Riégalo para verlo crecer!`,
      plot: { ...plot, species: sp.id, stage: 1, waterCount: 0 },
    };
  }

  if (toolId === 'water') {
    if (!plot.hasSoil || !plot.species) {
      return {
        changed: false,
        action: 'hint',
        reason: 'empty_for_water',
        message: 'Primero añade tierra y planta una semilla antes de regar.',
        plot,
      };
    }
    const sp = GARDEN_SPECIES[plot.species];
    const nextWater = (plot.waterCount || 0) + 1;
    if (plot.stage >= 3) {
      return {
        changed: true,
        action: 'refreshed',
        message: `💧 Refrescaste tu ${sp.name} florecida; sus pétalos brillan con el agua.`,
        plot: { ...plot, waterCount: Math.min(5, nextWater) },
      };
    }
    const nextStage = Math.min(3, 1 + nextWater);
    const bloomed = nextStage === 3;
    return {
      changed: true,
      action: bloomed ? 'bloomed' : 'watered',
      message: bloomed
        ? `✨ ¡Tu ${sp.name} floreció por completo! (${sp.emoji})`
        : `💧 Regaste tu ${sp.name} (etapa ${nextStage}/3: tallo y capullo).`,
      plot: { ...plot, stage: nextStage, waterCount: Math.min(5, nextWater) },
    };
  }

  return { changed: false, action: 'unknown', plot };
}

export function createTitaState() {
  return {
    x: 1.55,
    z: -0.95,
    yaw: Math.PI * 0.85,
    mode: 'patrol', // 'patrol' | 'companion'
    pose: 'walk', // 'walk' | 'sit'
    waypointIdx: 0,
    walkPhase: 0,
    wagPhase: 0,
    wagSpeed: 4.5,
    hopTimer: 0,
    happyTimer: 0,
    hopOffsetY: 0,
    hearts: 0,
  };
}

export function stepTita(tita, dt, player, idleSeconds = 0) {
  const safeDt = clamp(dt, 0, 0.05);
  if (tita.hopTimer > 0) {
    tita.hopTimer = Math.max(0, tita.hopTimer - safeDt);
    const p = 1 - tita.hopTimer / 0.68;
    tita.hopOffsetY = Math.sin(p * Math.PI) * 0.24;
  } else {
    tita.hopOffsetY = 0;
  }

  if (tita.happyTimer > 0) {
    tita.happyTimer = Math.max(0, tita.happyTimer - safeDt);
  }

  const distToPlayer = Math.hypot(player.x - tita.x, player.z - tita.z);
  const shouldAccompany = idleSeconds >= GARDEN_CONFIG.TITA_IDLE_THRESHOLD_S;

  if (shouldAccompany) {
    tita.mode = 'companion';
    const targetX = player.x + Math.cos(player.yaw + 0.55) * 1.05;
    const targetZ = player.z - Math.sin(player.yaw + 0.55) * 1.05;
    const clampedTarget = resolveCircleGardenCollision(targetX, targetZ, GARDEN_CONFIG.TITA_RADIUS);
    const dx = clampedTarget.x - tita.x;
    const dz = clampedTarget.z - tita.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.35 && distToPlayer > 0.95) {
      tita.pose = 'walk';
      const step = Math.min(dist, 1.45 * safeDt);
      const moved = resolveCircleGardenCollision(
        tita.x + (dx / dist) * step,
        tita.z + (dz / dist) * step,
        GARDEN_CONFIG.TITA_RADIUS
      );
      tita.x = moved.x;
      tita.z = moved.z;
      tita.yaw = Math.atan2(dx, dz);
      tita.walkPhase += safeDt * 8.2;
      tita.wagSpeed = 6.2;
    } else {
      tita.pose = 'sit';
      tita.yaw = Math.atan2(player.x - tita.x, player.z - tita.z);
      tita.wagSpeed = tita.happyTimer > 0 ? 13.0 : 7.5;
    }
  } else {
    tita.mode = 'patrol';
    tita.pose = 'walk';
    const wp = TITA_PATROL_WAYPOINTS[tita.waypointIdx % TITA_PATROL_WAYPOINTS.length];
    const dx = wp.x - tita.x;
    const dz = wp.z - tita.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.35) {
      tita.waypointIdx = (tita.waypointIdx + 1) % TITA_PATROL_WAYPOINTS.length;
    } else {
      const step = Math.min(dist, 0.95 * safeDt);
      const moved = resolveCircleGardenCollision(
        tita.x + (dx / dist) * step,
        tita.z + (dz / dist) * step,
        GARDEN_CONFIG.TITA_RADIUS
      );
      tita.x = moved.x;
      tita.z = moved.z;
      tita.yaw = Math.atan2(dx, dz);
      tita.walkPhase += safeDt * 5.8;
    }
    tita.wagSpeed = tita.happyTimer > 0 ? 12.5 : 4.5;
  }

  tita.wagPhase += safeDt * tita.wagSpeed;
  return tita;
}

export function interactWithTita(tita) {
  tita.hopTimer = 0.68;
  tita.happyTimer = 2.6;
  tita.wagSpeed = 13.5;
  tita.hearts += 1;
  return {
    hopped: true,
    heartBurst: true,
    message: '¡Guau~! Tita da un saltito alegre y mueve la colita junto a ti. 🐾💛',
  };
}

export function createGardenSimulation() {
  return {
    simTime: 0,
    idleTime: 0,
    portalGrace: 1.0,
    focusedTarget: null,
    player: {
      x: 0,
      z: 2.45,
      yaw: 0, // mirando hacia -Z (mesa de la carta, enredaderas, tocadiscos y vivero)
      pitch: -0.04,
      moving: false,
      bobPhase: 0,
    },
    tita: createTitaState(),
    events: [],
  };
}

export function findFocusedGardenTarget(sim, maxRange = GARDEN_CONFIG.INTERACT_RANGE) {
  const pl = sim.player;
  const fwdX = -Math.sin(pl.yaw);
  const fwdZ = -Math.cos(pl.yaw);

  const candidates = [
    ...GARDEN_PLOT_SLOTS.map((s) => ({ id: s.id, kind: 'plot', name: s.label, x: s.x, y: s.y, z: s.z })),
    ...GARDEN_PROPS,
    { id: 'tita', kind: 'tita', name: 'Tita 🐾', x: sim.tita.x, y: 0.35, z: sim.tita.z },
  ];

  let best = null;
  let bestScore = -Infinity;

  for (const item of candidates) {
    const dx = item.x - pl.x;
    const dz = item.z - pl.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange) continue;
    if (dist < 0.1) return item;

    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    const minDot = dist < 1.5 ? 0.45 : 0.72;
    if (dot < minDot) continue;

    const score = dot * 2.4 - dist * 0.28;
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return best;
}

export function stepGardenSimulation(sim, dt, input = {}) {
  sim.events.length = 0;
  const safeDt = clamp(dt, 0, 0.05);
  sim.simTime += safeDt;
  if (sim.portalGrace > 0) sim.portalGrace = Math.max(0, sim.portalGrace - safeDt);

  const pl = sim.player;
  pl.yaw += input.yawDelta || 0;
  pl.pitch = clamp(pl.pitch + (input.pitchDelta || 0), -0.62, 0.58);

  const fwdInput = clamp(input.forward || 0, -1, 1);
  const strInput = clamp(input.strafe || 0, -1, 1);
  const len = Math.hypot(fwdInput, strInput);
  const nf = len > 1 ? fwdInput / len : fwdInput;
  const ns = len > 1 ? strInput / len : strInput;

  pl.moving = len > 0.05;
  if (pl.moving) {
    sim.idleTime = 0;
    const fwdX = -Math.sin(pl.yaw);
    const fwdZ = -Math.cos(pl.yaw);
    const rightX = Math.cos(pl.yaw);
    const rightZ = -Math.sin(pl.yaw);
    const speed = input.sprint ? GARDEN_CONFIG.SPRINT_SPEED : GARDEN_CONFIG.WALK_SPEED;
    const vx = (fwdX * nf + rightX * ns) * speed * safeDt;
    const vz = (fwdZ * nf + rightZ * ns) * speed * safeDt;
    const resolved = resolveCircleGardenCollision(pl.x + vx, pl.z + vz, GARDEN_CONFIG.PLAYER_RADIUS);
    pl.x = resolved.x;
    pl.z = resolved.z;
    pl.bobPhase += safeDt * (input.sprint ? 9.5 : 7.0);
  } else {
    sim.idleTime += safeDt;
  }

  stepTita(sim.tita, safeDt, pl, sim.idleTime);

  const focused = findFocusedGardenTarget(sim);
  sim.focusedTarget = focused ? { id: focused.id, kind: focused.kind, name: focused.name } : null;

  return sim;
}
