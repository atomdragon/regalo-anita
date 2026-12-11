// Logica pura en primera persona para el Camarote y Planta Baja 3D del Barco de los Mugiwara
// Sin dependencias de DOM o WebGL para permitir pruebas unitarias en Node.
// See: docs/decisions/0014-camarote-mugiwara-ace-3d.md & 0015-planta-baja-zoro-perla-carta.md

import { clamp } from './maze-core.js?v=20261207-1';

export const ACE_DEDICATION = Object.freeze({
  badge: '🔥 Camarote del Barco de los Mugiwara · Portgaz D. Ace',
  title: 'Para ti, joven Mugiwara',
  body: 'Recuerda joven mugiwara, da todo de ti todos los días, eres lo más importante para una persona que conoces muy bien, recuerda descansar, tomar awita, y comer a tus horas. Eres única hermosa y bella dama.',
});

export const SHIP_HIDDEN_LETTER = Object.freeze({
  badge: '💌 Barril Escondido · Bodega del Barco',
  title: 'Carta escondida en la bodega',
  body: 'Hoy viernes once deseo encontrarte, tomarte de las manos y no soltarte. Hoy quiero encontrarte y abrazarte, susurrarte que quiero estar a tu lado y ahí por siempre quedarme.',
});

export const SHIP_CONFIG = Object.freeze({
  HALF_W: 4.1,
  HALF_Z: 5.2,
  PLAYER_RADIUS: 0.48,
  EYE_HEIGHT: 1.56,
  WALK_SPEED: 3.15,
  SPRINT_SPEED: 4.5,
  INTERACT_RANGE: 4.6,
  EXIT_DOOR: Object.freeze({ x: 0, z: 4.7, radius: 0.85 }),
});

export const STAIR_CONFIG = Object.freeze({
  x0: 2.32,
  x1: 3.92,
  z0: 0.60,
  z1: 4.30,
  topY: 0,
  bottomY: -3.40,
  radius: 0.36,
});

export const LOWER_SHIP_CONFIG = Object.freeze({
  HALF_W: 4.4,
  HALF_Z: 5.8,
  FLOOR_Y: -3.40,
});

export const SHIP_OBSTACLES = Object.freeze([
  // Espacio de Portgaz D. Ace sobre la alfombra pirata
  { id: 'ace_spot', x0: -0.68, x1: 0.68, z0: -3.25, z1: -1.9 },
  // Mesa pirata lateral derecha con bitacora y brujula
  { id: 'captain_table', x0: 1.45, x1: 3.15, z0: -1.85, z1: -0.55 },
  // Barriles y baul del lado izquierdo
  { id: 'barrel_cluster', x0: -3.75, x1: -2.25, z0: -2.65, z1: -0.95 },
  // Cofre del tesoro junto al mamparo trasero
  { id: 'treasure_chest', x0: -3.45, x1: -1.85, z0: -4.8, z1: -3.75 },
  // Brasero Mera Mera junto al costado derecho
  { id: 'brazier', x0: 2.05, x1: 2.95, z0: -3.95, z1: -3.05 },
  // Barandales de la escalera hacia planta baja (entrada abierta en z <= 0.60)
  { id: 'stair_rail_left', x0: 2.18, x1: 2.32, z0: 0.68, z1: 4.55 },
  { id: 'stair_rail_right', x0: 3.92, x1: 4.10, z0: 0.68, z1: 4.55 },
  { id: 'stair_rail_front', x0: 2.18, x1: 4.10, z0: 4.30, z1: 4.55 },
]);

export const LOWER_SHIP_OBSTACLES = Object.freeze([
  // Cerramiento de madera bajo la escalera (boca inferior despejada en z >= 4.30)
  { id: 'stair_wall_left', x0: 2.18, x1: 2.32, z0: 0.55, z1: 4.22 },
  { id: 'stair_wall_right', x0: 3.92, x1: 4.40, z0: 0.55, z1: 4.22 },
  { id: 'stair_under_bulkhead', x0: 2.32, x1: 3.92, z0: 0.55, z1: 3.60 },
  // Roronoa Zoro sobre su tapete en la bodega
  { id: 'zoro_spot', x0: -1.10, x1: 0.00, z0: -2.15, z1: -1.15 },
  // Perla (compañera de Zoro) sobre su cojin
  { id: 'perla_spot', x0: 1.15, x1: 1.95, z0: -1.95, z1: -1.15 },
  // Muro de cajas y carga que oculta el rincon del barril escondido
  { id: 'lower_cargo_wall', x0: -4.40, x1: -2.05, z0: -3.95, z1: -2.85 },
  // Barriles de sake y soporte de entrenamiento junto al costado derecho
  { id: 'lower_sake_crates', x0: 2.35, x1: 4.15, z0: -4.95, z1: -3.25 },
  // Barril escondido con la carta detras de las cajas (pasillo de acceso por z <= -3.95)
  { id: 'hidden_barrel', x0: -4.15, x1: -3.35, z0: -5.55, z1: -4.75 },
]);

export const SHIP_TARGETS = Object.freeze([
  {
    id: 'portgaz_ace',
    floor: 'upper',
    kind: 'ace',
    name: 'Portgaz D. Ace',
    x: 0,
    y: 1.25,
    z: -2.55,
    note: ACE_DEDICATION.body,
  },
  {
    id: 'ace_scroll',
    floor: 'upper',
    kind: 'scroll',
    name: 'Bitácora de los Mugiwara',
    x: 2.25,
    y: 0.92,
    z: -1.2,
    note: ACE_DEDICATION.body,
  },
  {
    id: 'meramera_brazier',
    floor: 'upper',
    kind: 'flame',
    name: 'Llama Mera Mera',
    x: 2.5,
    y: 1.05,
    z: -3.5,
    note: '«La llama nunca se apaga cuando peleas por quienes quieres. ¡Cuídate mucho, joven Mugiwara!»',
  },
  {
    id: 'luffy_hat_crate',
    floor: 'upper',
    kind: 'hat',
    name: 'Sombrero del Capitán',
    x: -2.85,
    y: 1.02,
    z: -1.8,
    note: 'Luffy dejó su sombrero de paja bien cuidado sobre los barriles mientras vigila cubierta moviendo la cola.',
  },
  {
    id: 'stairs_down',
    floor: 'upper',
    kind: 'stairs_down',
    name: 'Bajar a la planta baja (Bodega)',
    x: 3.12,
    y: 0.85,
    z: 0.62,
    note: 'Escaleras de madera hacia la bodega del barco donde descansan Zoro y Perla.',
  },
  {
    id: 'exit_door',
    floor: 'upper',
    kind: 'portal',
    name: 'Volver a cubierta',
    x: 0,
    y: 1.2,
    z: 4.95,
    note: 'Regresar a la cubierta del barco donde Luffy te espera.',
  },
  {
    id: 'roronoa_zoro',
    floor: 'lower',
    kind: 'zoro',
    name: 'Roronoa Zoro',
    x: -0.55,
    y: LOWER_SHIP_CONFIG.FLOOR_Y + 1.18,
    z: -1.65,
    note: '«¿Qué haces por la bodega? Perla y yo cuidamos este nivel. Aunque… creo haber visto a Luffy y a Perla esconder una carta en un barril detrás de las cajas del rincón.»',
  },
  {
    id: 'perla_dog',
    floor: 'lower',
    kind: 'perla',
    name: 'Perla',
    x: 1.55,
    y: LOWER_SHIP_CONFIG.FLOOR_Y + 0.45,
    z: -1.55,
    note: '«¡Guau, guau! 🐾» (Perla mueve la cola feliz junto a Zoro y mira de reojo hacia las cajas del fondo a la izquierda, como guardando un secreto especial.)',
  },
  {
    id: 'hidden_barrel',
    floor: 'lower',
    kind: 'hidden_letter',
    name: 'Barril escondido · Carta',
    x: -3.75,
    y: LOWER_SHIP_CONFIG.FLOOR_Y + 0.68,
    z: -5.15,
    note: SHIP_HIDDEN_LETTER.body,
  },
  {
    id: 'zoro_sake_crates',
    floor: 'lower',
    kind: 'sake',
    name: 'Barriles de sake de Zoro',
    x: 3.25,
    y: LOWER_SHIP_CONFIG.FLOOR_Y + 0.72,
    z: -4.10,
    note: 'Barriles de sake bien guardados por Zoro tras entrenar con sus tres katanas.',
  },
  {
    id: 'stairs_up',
    floor: 'lower',
    kind: 'stairs_up',
    name: 'Subir al camarote de Ace',
    x: 3.12,
    y: LOWER_SHIP_CONFIG.FLOOR_Y + 1.05,
    z: 4.35,
    note: 'Escaleras de regreso al camarote superior.',
  },
]);

export function computeStairElevation(z) {
  const span = Math.max(1e-4, STAIR_CONFIG.z1 - STAIR_CONFIG.z0);
  const t = clamp((z - STAIR_CONFIG.z0) / span, 0, 1);
  return STAIR_CONFIG.topY + (STAIR_CONFIG.bottomY - STAIR_CONFIG.topY) * t;
}

function resolveCircleAabb(nx, nz, radius, box) {
  const closestX = clamp(nx, box.x0, box.x1);
  const closestZ = clamp(nz, box.z0, box.z1);
  const dx = nx - closestX;
  const dz = nz - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return [nx, nz];

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return [nx + (dx / dist) * push, nz + (dz / dist) * push];
  }

  const leftPen = Math.abs(nx - box.x0);
  const rightPen = Math.abs(box.x1 - nx);
  const topPen = Math.abs(nz - box.z0);
  const botPen = Math.abs(box.z1 - nz);
  const minPen = Math.min(leftPen, rightPen, topPen, botPen);
  if (minPen === leftPen) return [box.x0 - radius, nz];
  if (minPen === rightPen) return [box.x1 + radius, nz];
  if (minPen === topPen) return [nx, box.z0 - radius];
  return [nx, box.z1 + radius];
}

export function resolveCircleShipCollision(x, z, radius = SHIP_CONFIG.PLAYER_RADIUS, floor = 'upper') {
  let nx = x;
  let nz = z;

  if (floor === 'stairs') {
    const minX = STAIR_CONFIG.x0 + STAIR_CONFIG.radius;
    const maxX = STAIR_CONFIG.x1 - STAIR_CONFIG.radius;
    nx = clamp(nx, minX, maxX);
    nz = clamp(nz, STAIR_CONFIG.z0 - 0.15, STAIR_CONFIG.z1 + 0.15);
    return { x: nx, z: nz };
  }

  const isLower = floor === 'lower';
  const obstacles = isLower ? LOWER_SHIP_OBSTACLES : SHIP_OBSTACLES;
  const bounds = isLower ? LOWER_SHIP_CONFIG : SHIP_CONFIG;

  for (const box of obstacles) {
    [nx, nz] = resolveCircleAabb(nx, nz, radius, box);
  }

  const maxX = bounds.HALF_W - radius;
  const maxZ = bounds.HALF_Z - radius;
  nx = clamp(nx, -maxX, maxX);
  nz = clamp(nz, -maxZ, maxZ);

  return { x: nx, z: nz };
}

export function createShipSimulation() {
  return {
    simTime: 0,
    portalGrace: 1.1,
    focusedTargetId: null,
    player: {
      x: 0,
      y: 0,
      z: 3.1,
      floor: 'upper',
      yaw: 0, // mirando hacia -Z (directo hacia Portgaz D. Ace)
      pitch: 0,
      moving: false,
      bobPhase: 0,
    },
    events: [],
  };
}

export function toggleShipFloor(sim) {
  if (!sim?.player) return 'upper';
  const pl = sim.player;
  if (pl.floor === 'lower') {
    pl.floor = 'upper';
    pl.y = STAIR_CONFIG.topY;
    pl.x = 3.12;
    pl.z = 0.25;
    pl.yaw = 0;
  } else {
    pl.floor = 'lower';
    pl.y = LOWER_SHIP_CONFIG.FLOOR_Y;
    pl.x = 3.12;
    pl.z = 4.75;
    pl.yaw = Math.PI * 0.18;
  }
  const focused = findFocusedShipTarget(sim);
  sim.focusedTargetId = focused ? focused.id : null;
  return pl.floor;
}

export function findFocusedShipTarget(sim, maxRange = SHIP_CONFIG.INTERACT_RANGE) {
  const pl = sim.player;
  const fwdX = -Math.sin(pl.yaw);
  const fwdZ = -Math.cos(pl.yaw);
  const activeFloor = pl.floor === 'stairs'
    ? (pl.y > STAIR_CONFIG.bottomY * 0.5 ? 'upper' : 'lower')
    : pl.floor;

  let best = null;
  let bestScore = -Infinity;

  for (const target of SHIP_TARGETS) {
    if (target.floor !== activeFloor) {
      const isMatchingStair =
        pl.floor === 'stairs' &&
        (target.id === 'stairs_down' || target.id === 'stairs_up');
      if (!isMatchingStair) continue;
    }

    if (target.id === 'hidden_barrel' && pl.z > -3.75) {
      continue;
    }

    const dx = target.x - pl.x;
    const dz = target.z - pl.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange) continue;
    if (dist < 0.05) return target;

    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    const minDot = dist < 2.2 ? 0.52 : 0.78;
    if (dot < minDot) continue;

    const score = dot * 2.2 - dist * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = target;
    }
  }

  return best;
}

export function stepShipSimulation(sim, dt, input = {}) {
  sim.events.length = 0;
  const safeDt = clamp(dt, 0, 0.05);
  sim.simTime += safeDt;
  if (sim.portalGrace > 0) sim.portalGrace = Math.max(0, sim.portalGrace - safeDt);

  const pl = sim.player;
  const prevFloor = pl.floor;
  pl.yaw += input.yawDelta || 0;
  pl.pitch = clamp(pl.pitch + (input.pitchDelta || 0), -0.58, 0.58);

  const fwdInput = clamp(input.forward || 0, -1, 1);
  const strInput = clamp(input.strafe || 0, -1, 1);
  const len = Math.hypot(fwdInput, strInput);
  const nf = len > 1 ? fwdInput / len : fwdInput;
  const ns = len > 1 ? strInput / len : strInput;

  pl.moving = len > 0.05;
  if (pl.moving) {
    const fwdX = -Math.sin(pl.yaw);
    const fwdZ = -Math.cos(pl.yaw);
    const rightX = Math.cos(pl.yaw);
    const rightZ = -Math.sin(pl.yaw);
    const speed = input.sprint ? SHIP_CONFIG.SPRINT_SPEED : SHIP_CONFIG.WALK_SPEED;
    const vx = (fwdX * nf + rightX * ns) * speed * safeDt;
    const vz = (fwdZ * nf + rightZ * ns) * speed * safeDt;
    const candX = pl.x + vx;
    const candZ = pl.z + vz;

    const inStairCorridor =
      candX >= STAIR_CONFIG.x0 + 0.1 &&
      candX <= STAIR_CONFIG.x1 - 0.1;

    if (pl.floor === 'upper' && inStairCorridor && candZ >= STAIR_CONFIG.z0 && pl.z <= STAIR_CONFIG.z0 + 0.4 && candZ <= STAIR_CONFIG.z1) {
      pl.floor = 'stairs';
      pl.x = clamp(candX, STAIR_CONFIG.x0 + STAIR_CONFIG.radius, STAIR_CONFIG.x1 - STAIR_CONFIG.radius);
      pl.z = candZ;
      pl.y = computeStairElevation(pl.z);
    } else if (pl.floor === 'lower' && inStairCorridor && candZ <= STAIR_CONFIG.z1 && pl.z >= STAIR_CONFIG.z1 - 0.35 && candZ >= STAIR_CONFIG.z0) {
      pl.floor = 'stairs';
      pl.x = clamp(candX, STAIR_CONFIG.x0 + STAIR_CONFIG.radius, STAIR_CONFIG.x1 - STAIR_CONFIG.radius);
      pl.z = candZ;
      pl.y = computeStairElevation(pl.z);
    } else if (pl.floor === 'stairs') {
      if (candZ < STAIR_CONFIG.z0) {
        pl.floor = 'upper';
        pl.y = STAIR_CONFIG.topY;
        const resolved = resolveCircleShipCollision(candX, candZ, SHIP_CONFIG.PLAYER_RADIUS, 'upper');
        pl.x = resolved.x;
        pl.z = resolved.z;
      } else if (candZ > STAIR_CONFIG.z1) {
        pl.floor = 'lower';
        pl.y = LOWER_SHIP_CONFIG.FLOOR_Y;
        const resolved = resolveCircleShipCollision(candX, candZ, SHIP_CONFIG.PLAYER_RADIUS, 'lower');
        pl.x = resolved.x;
        pl.z = resolved.z;
      } else {
        const resolved = resolveCircleShipCollision(candX, candZ, STAIR_CONFIG.radius, 'stairs');
        pl.x = resolved.x;
        pl.z = resolved.z;
        pl.y = computeStairElevation(pl.z);
      }
    } else {
      const resolved = resolveCircleShipCollision(candX, candZ, SHIP_CONFIG.PLAYER_RADIUS, pl.floor);
      pl.x = resolved.x;
      pl.z = resolved.z;
      pl.y = pl.floor === 'lower' ? LOWER_SHIP_CONFIG.FLOOR_Y : STAIR_CONFIG.topY;
    }

    pl.bobPhase += safeDt * (input.sprint ? 10 : 7.2);
  }

  if (pl.floor !== prevFloor) {
    sim.events.push({ type: 'floorChange', floor: pl.floor, prevFloor });
  }

  const focused = findFocusedShipTarget(sim);
  sim.focusedTargetId = focused ? focused.id : null;

  if (pl.floor === 'upper') {
    const distExit = Math.hypot(
      pl.x - SHIP_CONFIG.EXIT_DOOR.x,
      pl.z - SHIP_CONFIG.EXIT_DOOR.z
    );
    if (sim.portalGrace <= 0 && distExit <= SHIP_CONFIG.EXIT_DOOR.radius) {
      sim.events.push({ type: 'exitDoor' });
    }
  }

  return sim;
}
