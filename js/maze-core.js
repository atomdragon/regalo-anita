// Logica pura del laberinto dificil estilo FNAF, colisiones circulo-AABB y maquina de estados
// Sin dependencias de DOM o WebGL para permitir pruebas unitarias en Node.
// Ver: docs/decisions/0009-laberinto-fnaf-y-transicion.md

import { MAZE_PHASE_STATES } from './shared-state.js?v=20261207-1';

export { MAZE_PHASE_STATES };

export const MAZE_CONFIG = Object.freeze({
  COLS: 19,
  ROWS: 19,
  CELL_SIZE: 3.2,
  WALL_HEIGHT: 3.4,
  PLAYER_RADIUS: 0.55,
  EYE_HEIGHT: 1.58,
  WALK_SPEED: 3.55,
  SPRINT_SPEED: 5.55,
  STALKER_PATROL_SPEED: 2.35,
  STALKER_HUNT_SPEED: 3.95,
  CATCH_RADIUS: 1.05,
  ALERT_RANGE: 13.5,
  GOAL_RADIUS: 2.35,
  INTRO_DURATION_S: 1.15,
  JUMPSCARE_DURATION_S: 1.15,
  MEW_REVEAL_DURATION_S: 1.85,
  TRANSITION_DURATION_S: 3.0,
  BATTERY_DRAIN_PER_S: 3.6,
  BATTERY_RECHARGE_PER_S: 6.2,
  BATTERY_EMERGENCY_RECOVER: 18,
  BATTERY_FLICKER_THRESHOLD: 22,
  HINT_COOLDOWN_S: 12.0,
  HINT_DURATION_S: 4.0,
});

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Normaliza entrada de joystick tactil aplicando zona muerta y curva suave.
 */
export function applyStickCurve(x, y, deadzone = 0.14) {
  const rawMag = Math.hypot(x || 0, y || 0);
  if (rawMag <= deadzone || rawMag < 1e-6) {
    return { x: 0, y: 0 };
  }
  const clampedMag = Math.min(1, rawMag);
  const norm = (clampedMag - deadzone) / (1 - deadzone);
  const eased = Math.pow(clamp(norm, 0, 1), 1.35);
  return {
    x: ((x || 0) / rawMag) * eased,
    y: ((y || 0) / rawMag) * eased,
  };
}

/**
 * Convierte desplazamiento tactil en rotacion de camara amortiguando vibracion vertical.
 */
export function computeTouchLookDelta(dx, dy, sensitivity = 0.0048) {
  const adx = Math.abs(dx || 0);
  const ady = Math.abs(dy || 0);
  const dampedDy = adx > ady * 2.4 && ady < 6 ? 0 : (dy || 0) * 0.78;
  return {
    yawDelta: dx ? -dx * sensitivity : 0,
    pitchDelta: dampedDy ? -dampedDy * sensitivity : 0,
  };
}

export function createRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateDifficultMaze(
  cols = MAZE_CONFIG.COLS,
  rows = MAZE_CONFIG.ROWS,
  seed = 1987
) {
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

  // Pequenos bucles estrategicos (~10%) para permitir esquivar a la amenaza
  // conservando callejones sin salida y bifurcaciones tensas.
  for (let y = 2; y < rows - 2; y += 2) {
    for (let x = 2; x < cols - 2; x += 2) {
      if (grid[y][x] === 1 && rng() < 0.1) {
        const horiz = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
        const vert = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
        if (horiz || vert) grid[y][x] = 0;
      }
    }
  }

  // Asegurar camara final accesible para Mew
  const gx = cols - 2;
  const gy = rows - 2;
  grid[gy][gx] = 0;
  if (grid[gy][gx - 1] === 1 && grid[gy - 1][gx] === 1) {
    grid[gy][gx - 1] = 0;
  }

  return grid;
}

export function findMazePathBfs(grid, start, goal) {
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

export function cellToWorld(gx, gz, cellSize = MAZE_CONFIG.CELL_SIZE) {
  return {
    x: (gx + 0.5) * cellSize,
    z: (gz + 0.5) * cellSize,
  };
}

export function worldToCell(x, z, grid, cellSize = MAZE_CONFIG.CELL_SIZE) {
  const rows = grid.length;
  const cols = grid[0].length;
  return [
    clamp(Math.floor(x / cellSize), 0, cols - 1),
    clamp(Math.floor(z / cellSize), 0, rows - 1),
  ];
}

/**
 * Colision circulo vs celdas AABB solidas con deslizamiento suave en esquinas.
 */
export function resolveCircleMazeCollision(
  x,
  z,
  radius,
  grid,
  cellSize = MAZE_CONFIG.CELL_SIZE
) {
  const rows = grid.length;
  const cols = grid[0].length;
  let nx = x;
  let nz = z;

  for (let pass = 0; pass < 2; pass++) {
    const cgx = Math.floor(nx / cellSize);
    const cgz = Math.floor(nz / cellSize);
    for (let gz = cgz - 1; gz <= cgz + 1; gz++) {
      for (let gx = cgx - 1; gx <= cgx + 1; gx++) {
        const isWall =
          gx < 0 || gx >= cols || gz < 0 || gz >= rows || grid[gz][gx] !== 0;
        if (!isWall) continue;

        const minX = gx * cellSize;
        const maxX = (gx + 1) * cellSize;
        const minZ = gz * cellSize;
        const maxZ = (gz + 1) * cellSize;

        const closestX = clamp(nx, minX, maxX);
        const closestZ = clamp(nz, minZ, maxZ);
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
            // Centro dentro de celda solida: expulsar por el eje de menor penetracion
            const leftPen = nx - minX;
            const rightPen = maxX - nx;
            const topPen = nz - minZ;
            const botPen = maxZ - nz;
            const minPen = Math.min(leftPen, rightPen, topPen, botPen);
            if (minPen === leftPen) nx = minX - radius;
            else if (minPen === rightPen) nx = maxX + radius;
            else if (minPen === topPen) nz = minZ - radius;
            else nz = maxZ + radius;
          }
        }
      }
    }
  }

  return { x: nx, z: nz };
}

export function hasLineOfSight(grid, x0, z0, x1, z1, cellSize = MAZE_CONFIG.CELL_SIZE) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return true;
  const step = cellSize * 0.25;
  const count = Math.ceil(dist / step);
  const rows = grid.length;
  const cols = grid[0].length;
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const px = x0 + dx * t;
    const pz = z0 + dz * t;
    const gx = Math.floor(px / cellSize);
    const gz = Math.floor(pz / cellSize);
    if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) return false;
    if (grid[gz][gx] !== 0) return false;
  }
  return true;
}

function collectPatrolNodes(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  const nodes = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== 0) continue;
      if (x <= 4 && y <= 4) continue;
      if (x >= cols - 4 && y >= rows - 4) continue;
      let degree = 0;
      if (grid[y - 1][x] === 0) degree += 1;
      if (grid[y + 1][x] === 0) degree += 1;
      if (grid[y][x - 1] === 0) degree += 1;
      if (grid[y][x + 1] === 0) degree += 1;
      if (degree >= 2) nodes.push([x, y]);
    }
  }
  return nodes.length > 0 ? nodes : [[Math.floor(cols / 2), Math.floor(rows / 2)]];
}

function pickInitialYaw(grid) {
  // Orientar camara hacia el primer pasillo abierto desde (1,1)
  if (grid[1][2] === 0) return -Math.PI / 2; // +X
  if (grid[2][1] === 0) return Math.PI; // +Z
  return 0;
}

export function createMazeSimulation({ seed = 1987, completed = false } = {}) {
  const grid = generateDifficultMaze(MAZE_CONFIG.COLS, MAZE_CONFIG.ROWS, seed);
  const startWorld = cellToWorld(1, 1);
  const goalCell = [MAZE_CONFIG.COLS - 2, MAZE_CONFIG.ROWS - 2];
  const goalWorld = cellToWorld(goalCell[0], goalCell[1]);
  const patrolNodes = collectPatrolNodes(grid);

  // Elegir nodo inicial lejano del jugador (zona media-este)
  const farNode = patrolNodes.reduce((best, n) => {
    const dBest = Math.hypot(best[0] - 1, best[1] - 1);
    const dCur = Math.hypot(n[0] - 1, n[1] - 1);
    return Math.abs(dCur - 12) < Math.abs(dBest - 12) ? n : best;
  }, patrolNodes[0]);
  const stalkerStart = cellToWorld(farNode[0], farNode[1]);

  return {
    seed,
    grid,
    cellSize: MAZE_CONFIG.CELL_SIZE,
    cols: MAZE_CONFIG.COLS,
    rows: MAZE_CONFIG.ROWS,
    state: MAZE_PHASE_STATES.INTRO_TENSION,
    stateTimer: 0,
    simTime: 0,
    attempts: 0,
    completed,
    graceTimer: 1.8,
    player: {
      x: startWorld.x,
      z: startWorld.z,
      yaw: pickInitialYaw(grid),
      pitch: 0,
      moving: false,
      sprinting: false,
      noiseLevel: 0,
      bobPhase: 0,
    },
    flashlight: {
      on: true,
      battery: 100,
      emergencyDim: false,
      flicker: 1,
    },
    stalker: {
      x: stalkerStart.x,
      z: stalkerStart.z,
      yaw: 0,
      mode: 'patrol', // 'patrol' | 'investigate' | 'hunt'
      alertTimer: 0,
      path: [],
      pathCooldown: 0,
      patrolIdx: 0,
      targetCell: farNode,
      proximity: 0,
      pan: 0,
    },
    patrolNodes,
    goal: {
      cell: goalCell,
      x: goalWorld.x,
      z: goalWorld.z,
    },
    hint: {
      timer: 0,
      cooldown: 0,
      path: [],
    },
    transition: {
      elapsed: 0,
      duration: MAZE_CONFIG.TRANSITION_DURATION_S,
      progress: 0,
      eased: 0,
    },
    events: [],
  };
}

export function toggleSimulationFlashlight(sim) {
  if (
    sim.state !== MAZE_PHASE_STATES.EXPLORING &&
    sim.state !== MAZE_PHASE_STATES.ALERT_PROXIMITY &&
    sim.state !== MAZE_PHASE_STATES.INTRO_TENSION
  ) {
    return sim.flashlight.on;
  }
  if (sim.flashlight.emergencyDim) {
    sim.flashlight.on = false;
    return false;
  }
  sim.flashlight.on = !sim.flashlight.on;
  sim.events.push({ type: 'flashlightToggle', on: sim.flashlight.on });
  return sim.flashlight.on;
}

export function triggerSimulationHint(sim) {
  if (
    sim.state !== MAZE_PHASE_STATES.EXPLORING &&
    sim.state !== MAZE_PHASE_STATES.ALERT_PROXIMITY
  ) {
    return false;
  }
  if (sim.hint.cooldown > 0) return false;
  const startCell = worldToCell(sim.player.x, sim.player.z, sim.grid, sim.cellSize);
  sim.hint.path = findMazePathBfs(sim.grid, startCell, sim.goal.cell);
  sim.hint.timer = MAZE_CONFIG.HINT_DURATION_S;
  sim.hint.cooldown = MAZE_CONFIG.HINT_COOLDOWN_S;
  sim.events.push({ type: 'hintActivated' });
  return true;
}

export function resetAttemptAfterJumpscare(sim) {
  const startWorld = cellToWorld(1, 1, sim.cellSize);
  sim.player.x = startWorld.x;
  sim.player.z = startWorld.z;
  sim.player.yaw = pickInitialYaw(sim.grid);
  sim.player.pitch = 0;
  sim.player.moving = false;
  sim.player.sprinting = false;
  sim.player.noiseLevel = 0;

  sim.flashlight.battery = 100;
  sim.flashlight.emergencyDim = false;
  sim.flashlight.on = true;
  sim.flashlight.flicker = 1;

  const farNode = sim.patrolNodes[sim.patrolNodes.length - 1] || [Math.floor(sim.cols / 2), Math.floor(sim.rows / 2)];
  const stalkerWorld = cellToWorld(farNode[0], farNode[1], sim.cellSize);
  sim.stalker.x = stalkerWorld.x;
  sim.stalker.z = stalkerWorld.z;
  sim.stalker.mode = 'patrol';
  sim.stalker.alertTimer = 0;
  sim.stalker.path = [];
  sim.stalker.pathCooldown = 0;
  sim.stalker.proximity = 0;
  sim.stalker.pan = 0;

  sim.graceTimer = 2.0;
  sim.state = MAZE_PHASE_STATES.EXPLORING;
  sim.stateTimer = 0;
  sim.events.push({ type: 'attemptReset', attempts: sim.attempts });
}

function updateBattery(sim, dt) {
  const fl = sim.flashlight;
  if (fl.on && !fl.emergencyDim) {
    const staticPenalty = sim.stalker.proximity > 0.55 ? 1.15 : 0;
    fl.battery = Math.max(0, fl.battery - (MAZE_CONFIG.BATTERY_DRAIN_PER_S + staticPenalty) * dt);
    if (fl.battery <= 0) {
      fl.battery = 0;
      fl.emergencyDim = true;
      fl.on = false;
      sim.events.push({ type: 'batteryDepleted' });
    }
  } else {
    fl.battery = Math.min(100, fl.battery + MAZE_CONFIG.BATTERY_RECHARGE_PER_S * dt);
    if (fl.emergencyDim && fl.battery >= MAZE_CONFIG.BATTERY_EMERGENCY_RECOVER) {
      fl.emergencyDim = false;
      sim.events.push({ type: 'batteryRecovered' });
    }
  }

  if (fl.emergencyDim) {
    fl.flicker = 0.25 + 0.15 * Math.sin(sim.simTime * 19);
  } else if (!fl.on) {
    fl.flicker = 0;
  } else if (fl.battery < MAZE_CONFIG.BATTERY_FLICKER_THRESHOLD) {
    const wave = Math.sin(sim.simTime * 27) * Math.sin(sim.simTime * 13);
    fl.flicker = wave > 0.35 ? 0.35 : 0.92;
  } else {
    fl.flicker = 1;
  }
}

function stepStalker(sim, dt) {
  const st = sim.stalker;
  const pl = sim.player;
  const dx = pl.x - st.x;
  const dz = pl.z - st.z;
  const dist = Math.hypot(dx, dz);

  // Calcular angulo relativo para paneo estereo respecto a la camara del jugador
  const fwdX = -Math.sin(pl.yaw);
  const fwdZ = -Math.cos(pl.yaw);
  const rightX = Math.cos(pl.yaw);
  const rightZ = -Math.sin(pl.yaw);
  const toThreatX = dist > 1e-4 ? (st.x - pl.x) / dist : 0;
  const toThreatZ = dist > 1e-4 ? (st.z - pl.z) / dist : 0;
  st.pan = clamp(toThreatX * rightX + toThreatZ * rightZ, -0.85, 0.85);
  // Atenuar levemente si esta justo enfrente vs detras solo en pan; distancia gobierna proximidad
  void fwdX;
  void fwdZ;

  const canSee =
    sim.graceTimer <= 0 &&
    dist <= (sim.flashlight.on ? 15.0 : 6.0) &&
    hasLineOfSight(sim.grid, st.x, st.z, pl.x, pl.z, sim.cellSize);

  const hearingRange = pl.sprinting
    ? 13.0
    : sim.flashlight.on
      ? 8.2
      : pl.moving
        ? 4.4
        : 2.0;

  if (sim.graceTimer <= 0 && (canSee || dist <= hearingRange)) {
    st.mode = 'hunt';
    st.alertTimer = 4.2;
    st.targetCell = worldToCell(pl.x, pl.z, sim.grid, sim.cellSize);
  } else if (st.alertTimer > 0) {
    st.alertTimer = Math.max(0, st.alertTimer - dt);
    st.mode = st.alertTimer > 1.5 ? 'investigate' : 'patrol';
  } else {
    st.mode = 'patrol';
  }

  st.pathCooldown -= dt;
  const stalkerCell = worldToCell(st.x, st.z, sim.grid, sim.cellSize);

  if (st.mode === 'patrol' && (st.path.length === 0 || (stalkerCell[0] === st.targetCell[0] && stalkerCell[1] === st.targetCell[1]))) {
    st.patrolIdx = (st.patrolIdx + 1) % sim.patrolNodes.length;
    st.targetCell = sim.patrolNodes[st.patrolIdx];
    st.pathCooldown = 0;
  }

  if (st.pathCooldown <= 0) {
    st.pathCooldown = st.mode === 'hunt' ? 0.35 : 0.85;
    st.path = findMazePathBfs(sim.grid, stalkerCell, st.targetCell);
  }

  // Seguir siguiente waypoint
  let targetWorld = cellToWorld(st.targetCell[0], st.targetCell[1], sim.cellSize);
  if (st.path.length > 1) {
    const nextCell = st.path[1];
    targetWorld = cellToWorld(nextCell[0], nextCell[1], sim.cellSize);
    if (Math.hypot(targetWorld.x - st.x, targetWorld.z - st.z) < 0.45) {
      st.path.shift();
    }
  }

  const moveDx = targetWorld.x - st.x;
  const moveDz = targetWorld.z - st.z;
  const moveD = Math.hypot(moveDx, moveDz);
  if (moveD > 0.05) {
    const sp = st.mode === 'hunt' ? MAZE_CONFIG.STALKER_HUNT_SPEED : MAZE_CONFIG.STALKER_PATROL_SPEED;
    const step = Math.min(moveD, sp * dt);
    st.x += (moveDx / moveD) * step;
    st.z += (moveDz / moveD) * step;
    st.yaw = Math.atan2(moveDx, moveDz);
  }

  const newDist = Math.hypot(pl.x - st.x, pl.z - st.z);
  st.proximity = clamp(
    1 - (newDist - MAZE_CONFIG.CATCH_RADIUS) / (MAZE_CONFIG.ALERT_RANGE - MAZE_CONFIG.CATCH_RADIUS),
    0,
    1
  );

  if (sim.graceTimer <= 0 && newDist <= MAZE_CONFIG.CATCH_RADIUS) {
    sim.state = MAZE_PHASE_STATES.JUMPSCARE_FAIL;
    sim.stateTimer = MAZE_CONFIG.JUMPSCARE_DURATION_S;
    sim.attempts += 1;
    st.proximity = 1;
    sim.events.push({ type: 'jumpscare', attempts: sim.attempts });
    return;
  }

  sim.state =
    st.proximity > 0.28 || st.mode === 'hunt'
      ? MAZE_PHASE_STATES.ALERT_PROXIMITY
      : MAZE_PHASE_STATES.EXPLORING;
}

/**
 * Avanza un paso de simulacion del laberinto FNAF.
 * input: { forward (-1..1), strafe (-1..1), yawDelta, pitchDelta, sprint }
 */
export function stepMazeSimulation(sim, dt, input = {}) {
  sim.events.length = 0;
  const safeDt = clamp(dt, 0, 0.05);
  sim.simTime += safeDt;

  if (sim.state === MAZE_PHASE_STATES.SANCTUARY_ACTIVE) {
    return sim;
  }

  if (sim.state === MAZE_PHASE_STATES.INTRO_TENSION) {
    sim.stateTimer += safeDt;
    if (sim.stateTimer >= MAZE_CONFIG.INTRO_DURATION_S) {
      sim.state = MAZE_PHASE_STATES.EXPLORING;
      sim.stateTimer = 0;
      sim.events.push({ type: 'exploringStarted' });
    }
    return sim;
  }

  if (sim.state === MAZE_PHASE_STATES.JUMPSCARE_FAIL) {
    sim.stateTimer -= safeDt;
    if (sim.stateTimer <= 0) {
      resetAttemptAfterJumpscare(sim);
    }
    return sim;
  }

  if (sim.state === MAZE_PHASE_STATES.MEW_FOUND) {
    sim.stateTimer += safeDt;
    sim.stalker.proximity = 0;
    if (sim.stateTimer >= MAZE_CONFIG.MEW_REVEAL_DURATION_S) {
      sim.state = MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY;
      sim.stateTimer = 0;
      sim.transition.elapsed = 0;
      sim.transition.progress = 0;
      sim.transition.eased = 0;
      sim.events.push({ type: 'transitionStarted' });
    }
    return sim;
  }

  if (sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY) {
    sim.transition.elapsed = Math.min(sim.transition.duration, sim.transition.elapsed + safeDt);
    const raw = sim.transition.elapsed / sim.transition.duration;
    sim.transition.progress = clamp(raw, 0, 1);
    sim.transition.eased = smoothstep(raw);
    if (sim.transition.progress >= 1) {
      sim.state = MAZE_PHASE_STATES.SANCTUARY_ACTIVE;
      sim.events.push({ type: 'sanctuaryReached' });
    }
    return sim;
  }

  // Estados activos de exploracion: EXPLORING | ALERT_PROXIMITY
  if (sim.graceTimer > 0) sim.graceTimer = Math.max(0, sim.graceTimer - safeDt);
  if (sim.hint.timer > 0) sim.hint.timer = Math.max(0, sim.hint.timer - safeDt);
  if (sim.hint.cooldown > 0) sim.hint.cooldown = Math.max(0, sim.hint.cooldown - safeDt);

  const pl = sim.player;
  pl.yaw += input.yawDelta || 0;
  pl.pitch = clamp(pl.pitch + (input.pitchDelta || 0), -0.58, 0.58);

  const fwdInput = clamp(input.forward || 0, -1, 1);
  const strInput = clamp(input.strafe || 0, -1, 1);
  const inputLen = Math.hypot(fwdInput, strInput);
  const normFwd = inputLen > 1 ? fwdInput / inputLen : fwdInput;
  const normStr = inputLen > 1 ? strInput / inputLen : strInput;

  pl.moving = inputLen > 0.05;
  pl.sprinting = Boolean(input.sprint) && pl.moving;

  if (pl.moving) {
    const fwdX = -Math.sin(pl.yaw);
    const fwdZ = -Math.cos(pl.yaw);
    const rightX = Math.cos(pl.yaw);
    const rightZ = -Math.sin(pl.yaw);

    const speed = pl.sprinting ? MAZE_CONFIG.SPRINT_SPEED : MAZE_CONFIG.WALK_SPEED;
    const vx = (fwdX * normFwd + rightX * normStr) * speed * safeDt;
    const vz = (fwdZ * normFwd + rightZ * normStr) * speed * safeDt;

    const resolved = resolveCircleMazeCollision(
      pl.x + vx,
      pl.z + vz,
      MAZE_CONFIG.PLAYER_RADIUS,
      sim.grid,
      sim.cellSize
    );
    pl.x = resolved.x;
    pl.z = resolved.z;
    pl.bobPhase += safeDt * (pl.sprinting ? 13 : 8.5);
  }

  pl.noiseLevel = pl.sprinting ? 1 : pl.moving ? 0.5 : sim.flashlight.on ? 0.35 : 0.05;

  updateBattery(sim, safeDt);

  // Comprobar encuentro con Mew antes de la amenaza
  const distGoal = Math.hypot(pl.x - sim.goal.x, pl.z - sim.goal.z);
  if (distGoal <= MAZE_CONFIG.GOAL_RADIUS) {
    sim.state = MAZE_PHASE_STATES.MEW_FOUND;
    sim.stateTimer = 0;
    sim.completed = true;
    sim.stalker.proximity = 0;
    sim.stalker.mode = 'patrol';
    sim.events.push({ type: 'mewFound' });
    return sim;
  }

  stepStalker(sim, safeDt);
  return sim;
}
