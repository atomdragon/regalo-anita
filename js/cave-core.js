// Logica pura en primera persona para el Invernadero / Cueva de Zafiros
// Sin dependencias de DOM o WebGL para permitir pruebas unitarias en Node.
// See: docs/decisions/0011-cueva-zafiros-primera-persona.md

import { clamp } from './maze-core.js?v=20261207-1';

export const CAVE_CONFIG = Object.freeze({
  CHAMBER_RADIUS: 9.2,
  PLAYER_RADIUS: 0.52,
  EYE_HEIGHT: 1.56,
  WALK_SPEED: 3.45,
  SPRINT_SPEED: 4.85,
  INTERACT_RANGE: 4.5,
  EXIT_PORTAL: Object.freeze({ x: 0, z: 8.15, radius: 0.75 }),
});

export const CAVE_OBSTACLES = Object.freeze([
  { id: 'pool', x: 0, z: 0.2, radius: 1.45 },
  { id: 'altar', x: 0, z: -5.0, radius: 1.35 },
  { id: 'planter_west', x: -4.8, z: -0.6, radius: 0.85 },
  { id: 'planter_east', x: 4.8, z: -0.6, radius: 0.85 },
]);

export const CAVE_ITEMS = Object.freeze([
  {
    id: 'sapphire_main',
    kind: 'crystal',
    gemKey: 'sapphire',
    name: 'Zafiro del Lucero',
    x: -2.4,
    y: 1.45,
    z: -2.5,
    colorHex: 0x38bdf8,
    pitchIdx: 0,
    toggleVerb: 'Encender / atenuar zafiro',
    note: 'Un zafiro celeste que guarda la calma de tus tardes favoritas. Su brillo tranquilo siempre te acompaña, Anita.',
  },
  {
    id: 'cyan_star',
    kind: 'crystal',
    gemKey: 'cyanStar',
    name: 'Estrella de Zafiro',
    x: 2.4,
    y: 1.45,
    z: -2.5,
    colorHex: 0x7dd3fc,
    pitchIdx: 2,
    toggleVerb: 'Encender / atenuar estrella',
    note: 'Brilla como un deseo bonito en el cielo despejado; cada destello recuerda lo especial que eres.',
  },
  {
    id: 'pearl_moon',
    kind: 'crystal',
    gemKey: 'pearl',
    name: 'Perla Lunar',
    x: -4.1,
    y: 1.35,
    z: 1.9,
    colorHex: 0xe0f2fe,
    pitchIdx: 4,
    toggleVerb: 'Encender / atenuar perla',
    note: 'Suave y serena, como escuchar tus canciones favoritas en paz antes de dormir.',
  },
  {
    id: 'amethyst_orb',
    kind: 'crystal',
    gemKey: 'amethyst',
    name: 'Orbe Amatista',
    x: 4.1,
    y: 1.35,
    z: 1.9,
    colorHex: 0xc084fc,
    pitchIdx: 5,
    toggleVerb: 'Encender / atenuar orbe',
    note: 'Un reflejo violeta entre las rocas que resuena en armonía con la melodía de la cueva.',
  },
  {
    id: 'emerald_moss',
    kind: 'crystal',
    gemKey: 'emerald',
    name: 'Esmeralda del Invernadero',
    x: -3.1,
    y: 1.32,
    z: 4.3,
    colorHex: 0x4ade80,
    pitchIdx: 3,
    toggleVerb: 'Encender / atenuar esmeralda',
    note: 'Cuida los brotes frescos y el musgo celeste para que este invernadero nunca pierda su magia.',
  },
  {
    id: 'pink_quartz',
    kind: 'crystal',
    gemKey: 'pinkCrystal',
    name: 'Cuarzo de Mew',
    x: 3.1,
    y: 1.32,
    z: 4.3,
    colorHex: 0xf472b6,
    pitchIdx: 6,
    toggleVerb: 'Encender / atenuar cuarzo',
    note: 'Un guiño dulce a Mew, a los detalles rosas entre tanto azul y a cada sonrisa tuya.',
  },
  {
    id: 'orchid_west',
    kind: 'orchid',
    name: 'Orquídea del Tragaluz',
    x: -4.8,
    y: 1.24,
    z: -0.6,
    colorHex: 0xfb7185,
    pitchIdx: 1,
    toggleVerb: 'Hacer florecer / descansar',
    note: 'Abre sus pétalos bajo el rayo de luz celeste; florece cada vez que te detienes a respirar hondo.',
  },
  {
    id: 'orchid_east',
    kind: 'orchid',
    name: 'Orquídea Coralina',
    x: 4.8,
    y: 1.24,
    z: -0.6,
    colorHex: 0xf472b6,
    pitchIdx: 4,
    toggleVerb: 'Hacer florecer / descansar',
    note: 'Sus pétalos se mecen despacio al ritmo tranquilo del agua y la música del invernadero.',
  },
  {
    id: 'orchid_altar',
    kind: 'orchid',
    name: 'Orquídea de la Gruta',
    x: -1.6,
    y: 1.18,
    z: -4.2,
    colorHex: 0x38bdf8,
    pitchIdx: 7,
    toggleVerb: 'Hacer florecer / descansar',
    note: 'Crece junto al altar azul guardando un pedacito de primavera eterna para ti.',
  },
  {
    id: 'grotto_altar',
    kind: 'shrine',
    name: 'Altar de la Gruta Azul',
    x: 0,
    y: 1.9,
    z: -5.3,
    colorHex: 0x7dd3fc,
    pitchIdx: 0,
    toggleVerb: 'Cambiar luz de la gruta',
    note: '«Que esta gruta tranquila, sus zafiros y sus flores te recuerden siempre cuánto vales y lo querida que eres, Anita.»',
  },
  {
    id: 'exit_portal',
    kind: 'portal',
    name: 'Salida al Santuario Celeste',
    x: CAVE_CONFIG.EXIT_PORTAL.x,
    y: 1.4,
    z: CAVE_CONFIG.EXIT_PORTAL.z,
    colorHex: 0xbae6fd,
    pitchIdx: 3,
    toggleVerb: 'Volver al Santuario',
    note: 'Regresar a la pradera donde Mew, Caramelo, Cielo, Mateo y Luffy te esperan.',
  },
]);

export function resolveCircleCaveCollision(x, z, radius = CAVE_CONFIG.PLAYER_RADIUS) {
  let nx = x;
  let nz = z;

  // Empujar contra obstaculos circulares interiores (estanque, altar, jardineras)
  for (const obs of CAVE_OBSTACLES) {
    const dx = nx - obs.x;
    const dz = nz - obs.z;
    const minDist = obs.radius + radius;
    const dist = Math.hypot(dx, dz);
    if (dist < minDist) {
      if (dist > 1e-6) {
        nx = obs.x + (dx / dist) * minDist;
        nz = obs.z + (dz / dist) * minDist;
      } else {
        nz = obs.z + minDist;
      }
    }
  }

  // Contener dentro de la camara circular de la cueva
  const maxR = CAVE_CONFIG.CHAMBER_RADIUS - radius;
  const r = Math.hypot(nx, nz);
  if (r > maxR && r > 1e-6) {
    nx = (nx / r) * maxR;
    nz = (nz / r) * maxR;
  }

  return { x: nx, z: nz };
}

export function createCaveSimulation() {
  return {
    simTime: 0,
    portalGrace: 1.1,
    focusedItemId: null,
    player: {
      x: 0,
      z: 6.1,
      yaw: 0, // mirando hacia -Z (hacia el estanque, zafiros y altar)
      pitch: 0,
      moving: false,
      bobPhase: 0,
    },
    events: [],
  };
}

export function findFocusedCaveItem(sim, maxRange = CAVE_CONFIG.INTERACT_RANGE) {
  const pl = sim.player;
  const fwdX = -Math.sin(pl.yaw);
  const fwdZ = -Math.cos(pl.yaw);

  let best = null;
  let bestScore = -Infinity;

  for (const item of CAVE_ITEMS) {
    const dx = item.x - pl.x;
    const dz = item.z - pl.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange) continue;

    if (dist < 0.05) {
      return item;
    }
    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    const minDot = dist < 1.9 ? 0.52 : 0.78;
    if (dot < minDot) continue;

    const score = dot * 2.2 - dist * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

export function stepCaveSimulation(sim, dt, input = {}) {
  sim.events.length = 0;
  const safeDt = clamp(dt, 0, 0.05);
  sim.simTime += safeDt;
  if (sim.portalGrace > 0) sim.portalGrace = Math.max(0, sim.portalGrace - safeDt);

  const pl = sim.player;
  pl.yaw += input.yawDelta || 0;
  pl.pitch = clamp(pl.pitch + (input.pitchDelta || 0), -0.55, 0.55);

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
    const speed = input.sprint ? CAVE_CONFIG.SPRINT_SPEED : CAVE_CONFIG.WALK_SPEED;
    const vx = (fwdX * nf + rightX * ns) * speed * safeDt;
    const vz = (fwdZ * nf + rightZ * ns) * speed * safeDt;
    const resolved = resolveCircleCaveCollision(pl.x + vx, pl.z + vz, CAVE_CONFIG.PLAYER_RADIUS);
    pl.x = resolved.x;
    pl.z = resolved.z;
    pl.bobPhase += safeDt * (input.sprint ? 10 : 7.5);
  }

  const focused = findFocusedCaveItem(sim);
  sim.focusedItemId = focused ? focused.id : null;

  const distExit = Math.hypot(
    pl.x - CAVE_CONFIG.EXIT_PORTAL.x,
    pl.z - CAVE_CONFIG.EXIT_PORTAL.z
  );
  if (sim.portalGrace <= 0 && distExit <= CAVE_CONFIG.EXIT_PORTAL.radius) {
    sim.events.push({ type: 'exitPortal' });
  }

  return sim;
}
