// Logica pura en primera persona para el Camarote 3D del Barco de los Mugiwara
// Sin dependencias de DOM o WebGL para permitir pruebas unitarias en Node.
// See: docs/decisions/0014-camarote-mugiwara-ace-3d.md

import { clamp } from './maze-core.js?v=20261207-1';

export const ACE_DEDICATION = Object.freeze({
  badge: '🔥 Camarote del Barco de los Mugiwara · Portgaz D. Ace',
  title: 'Para ti, joven Mugiwara',
  body: 'Recuerda joven mugiwara, da todo de ti todos los días, eres lo más importante para una persona que conoces muy bien, recuerda descansar, tomar awita, y comer a tus horas. Eres única hermosa y bella dama.',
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
]);

export const SHIP_TARGETS = Object.freeze([
  {
    id: 'portgaz_ace',
    kind: 'ace',
    name: 'Portgaz D. Ace',
    x: 0,
    y: 1.25,
    z: -2.55,
    note: ACE_DEDICATION.body,
  },
  {
    id: 'ace_scroll',
    kind: 'scroll',
    name: 'Bitácora de los Mugiwara',
    x: 2.25,
    y: 0.92,
    z: -1.2,
    note: ACE_DEDICATION.body,
  },
  {
    id: 'meramera_brazier',
    kind: 'flame',
    name: 'Llama Mera Mera',
    x: 2.5,
    y: 1.05,
    z: -3.5,
    note: '«La llama nunca se apaga cuando peleas por quienes quieres. ¡Cuídate mucho, joven Mugiwara!»',
  },
  {
    id: 'luffy_hat_crate',
    kind: 'hat',
    name: 'Sombrero del Capitán',
    x: -2.85,
    y: 1.02,
    z: -1.8,
    note: 'Luffy dejó su sombrero de paja bien cuidado sobre los barriles mientras vigila cubierta moviendo la cola.',
  },
  {
    id: 'exit_door',
    kind: 'portal',
    name: 'Volver a cubierta',
    x: 0,
    y: 1.2,
    z: 4.95,
    note: 'Regresar a la cubierta del barco donde Luffy te espera.',
  },
]);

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

export function resolveCircleShipCollision(x, z, radius = SHIP_CONFIG.PLAYER_RADIUS) {
  let nx = x;
  let nz = z;

  for (const box of SHIP_OBSTACLES) {
    [nx, nz] = resolveCircleAabb(nx, nz, radius, box);
  }

  const maxX = SHIP_CONFIG.HALF_W - radius;
  const maxZ = SHIP_CONFIG.HALF_Z - radius;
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
      z: 3.1,
      yaw: 0, // mirando hacia -Z (directo hacia Portgaz D. Ace)
      pitch: 0,
      moving: false,
      bobPhase: 0,
    },
    events: [],
  };
}

export function findFocusedShipTarget(sim, maxRange = SHIP_CONFIG.INTERACT_RANGE) {
  const pl = sim.player;
  const fwdX = -Math.sin(pl.yaw);
  const fwdZ = -Math.cos(pl.yaw);

  let best = null;
  let bestScore = -Infinity;

  for (const target of SHIP_TARGETS) {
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
  pl.yaw += input.yawDelta || 0;
  pl.pitch = clamp(pl.pitch + (input.pitchDelta || 0), -0.52, 0.52);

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
    const resolved = resolveCircleShipCollision(pl.x + vx, pl.z + vz, SHIP_CONFIG.PLAYER_RADIUS);
    pl.x = resolved.x;
    pl.z = resolved.z;
    pl.bobPhase += safeDt * (input.sprint ? 10 : 7.2);
  }

  const focused = findFocusedShipTarget(sim);
  sim.focusedTargetId = focused ? focused.id : null;

  const distExit = Math.hypot(
    pl.x - SHIP_CONFIG.EXIT_DOOR.x,
    pl.z - SHIP_CONFIG.EXIT_DOOR.z
  );
  if (sim.portalGrace <= 0 && distExit <= SHIP_CONFIG.EXIT_DOOR.radius) {
    sim.events.push({ type: 'exitDoor' });
  }

  return sim;
}
