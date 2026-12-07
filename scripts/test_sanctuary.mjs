import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CELL_FREE,
  CELL_SOLID,
  COL_COLS,
  COL_TILE,
  DOGHOUSE_MATEO,
  MATEO_BUSH,
  MATEO_TRUST,
  buildSanctuaryCollisionGrid,
  createMateoState,
  interactMateo,
  stepMateo,
} from '../js/sanctuary.js';
import * as music from '../js/ambient-music.js';
import {
  MAZE_PHASE_STATES,
  getSharedState,
  resetMazeProgress,
  resetSharedStateForTest,
  setActiveScene,
  setAudioState,
  setInputMode,
  setMazeProgress,
  subscribeSharedState,
} from '../js/shared-state.js';
import {
  MAZE_CONFIG,
  cellToWorld,
  createMazeSimulation,
  findMazePathBfs,
  generateDifficultMaze,
  resolveCircleMazeCollision,
  smoothstep,
  triggerSimulationHint,
  stepMazeSimulation,
  toggleSimulationFlashlight,
} from '../js/maze-core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Mateo starts shy/hidden with 0 trust', () => {
  const m = createMateoState();
  assert.equal(m.trust, 0);
  assert.equal(m.mood, 'hidden');
  assert.equal(m.cardOpened, false);
});

test('Rapid taps trigger gentle startled reaction without harsh lockout', () => {
  const m = createMateoState();
  const r1 = interactMateo(m, 10.0, 'tap');
  assert.equal(r1.outcome, 'calm');
  assert.equal(m.trust, 18);

  // Tap again too fast (< 0.55s)
  const r2 = interactMateo(m, 10.25, 'tap');
  assert.equal(r2.outcome, 'startled');
  assert.equal(m.mood, 'startled');
  assert.equal(m.trust, 12);
  assert.equal(r2.openCard, false);

  // Stepping 1.2s recovers smoothly back to normal mood
  stepMateo(m, 1.2, { x: m.x + 80, y: m.y, moving: false, z: 0 });
  assert.equal(m.mood, 'hidden');
});

test('Calm spaced taps and gentle hold raise trust to curious and unlock happy card', () => {
  const m = createMateoState();
  let t = 5.0;
  // Two spaced calm taps -> 36 trust (curious >= 35)
  interactMateo(m, t, 'tap');
  t += 1.0;
  interactMateo(m, t, 'tap');
  assert.ok(m.trust >= MATEO_TRUST.CURIOUS_THRESHOLD);
  assert.equal(m.mood, 'curious');

  // Step forward so curious Mateo steps out from behind the bush
  const startX = m.x;
  for (let i = 0; i < 20; i++) {
    stepMateo(m, 0.05, { x: m.x + 90, y: m.y, moving: false, z: 0 });
  }
  assert.ok(m.x > startX, 'Curious Mateo should step out toward the player');

  // Hold ticks push Mateo over HAPPY_THRESHOLD (80)
  for (let i = 0; i < 4; i++) {
    const res = interactMateo(m, t + i, 'hold');
    if (res.openCard) {
      assert.equal(res.outcome, 'unlocked');
      assert.equal(res.mood, 'happy');
      break;
    }
  }
  assert.ok(m.trust >= MATEO_TRUST.HAPPY_THRESHOLD);
  assert.equal(m.mood, 'happy');
  assert.equal(m.cardPending, true);
});

test('Sanctuary collision grid marks Mateo shelter and bush solid while surrounding meadow is walkable', () => {
  const grid = buildSanctuaryCollisionGrid();
  const cellAt = (wx, wy) => {
    const gx = Math.floor(wx / COL_TILE);
    const gy = Math.floor(wy / COL_TILE);
    return grid[gy * COL_COLS + gx];
  };

  assert.equal(cellAt(DOGHOUSE_MATEO.x + 20, DOGHOUSE_MATEO.y - 16), CELL_SOLID);
  assert.equal(cellAt(MATEO_BUSH.x, MATEO_BUSH.y - 10), CELL_SOLID);
  assert.equal(cellAt(MATEO_BUSH.x + 60, MATEO_BUSH.y + 24), CELL_FREE);
});

test('ambient-music onStateChange returns working unsubscribe and clean dispose', () => {
  let count = 0;
  const unsub = music.onStateChange(() => {
    count += 1;
  });
  assert.equal(count, 1);
  music.toggleSfx();
  assert.equal(count, 2);
  unsub();
  music.toggleSfx();
  assert.equal(count, 2, 'Unsubscribed listener must not fire again');
  music.dispose();
  assert.equal(music.getState().playing, false);
});

test('shared-state centralizes activeScene, inputMode, audioState and mazeProgress with clean unsubscribe', () => {
  resetSharedStateForTest();
  const seen = [];
  const unsub = subscribeSharedState((snap) => seen.push(snap));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].activeScene, 'home');

  setActiveScene('sanctuary');
  setInputMode('touch');
  setAudioState({ playing: true, sourceMode: 'mp3', tensionLevel: 0.4 });
  setMazeProgress({ battery: 64, attempts: 2, completed: true });

  const cur = getSharedState();
  assert.equal(cur.activeScene, 'sanctuary');
  assert.equal(cur.inputMode, 'touch');
  assert.equal(cur.audioState.sourceMode, 'mp3');
  assert.equal(cur.mazeProgress.battery, 64);
  assert.equal(cur.mazeProgress.completed, true);

  resetMazeProgress({ keepCompleted: true });
  assert.equal(getSharedState().mazeProgress.completed, true);
  assert.equal(getSharedState().mazeProgress.battery, 100);

  const countBeforeUnsub = seen.length;
  unsub();
  setActiveScene('tree');
  assert.equal(seen.length, countBeforeUnsub);
});

test('generateDifficultMaze creates solvable 19x19 labyrinth and circle-AABB collision slides without wall penetration', () => {
  const grid = generateDifficultMaze(19, 19, 1987);
  assert.equal(grid.length, 19);
  assert.equal(grid[0].length, 19);
  const path = findMazePathBfs(grid, [1, 1], [17, 17]);
  assert.ok(path.length >= 20, 'Difficult maze must have a valid BFS path to Mew');

  const start = cellToWorld(1, 1, MAZE_CONFIG.CELL_SIZE);
  // Empujar jugador contra muro superior (z = CELL_SIZE) mientras avanza en +X
  const pushed = resolveCircleMazeCollision(
    start.x + 0.5,
    MAZE_CONFIG.CELL_SIZE - 0.1,
    MAZE_CONFIG.PLAYER_RADIUS,
    grid,
    MAZE_CONFIG.CELL_SIZE
  );
  assert.ok(pushed.z >= MAZE_CONFIG.CELL_SIZE + MAZE_CONFIG.PLAYER_RADIUS - 1e-4);
  assert.ok(pushed.x > start.x, 'Collision resolution should preserve tangential sliding');
});

test('FNAF maze state machine runs INTRO -> EXPLORING -> ALERT -> JUMPSCARE_FAIL -> retry and MEW_FOUND -> TRANSITION -> SANCTUARY_ACTIVE', () => {
  const sim = createMazeSimulation({ seed: 1987 });
  assert.equal(sim.state, MAZE_PHASE_STATES.INTRO_TENSION);

  // Avanzar INTRO_TENSION -> EXPLORING
  for (let i = 0; i < 30; i++) {
    stepMazeSimulation(sim, 0.05, {});
  }
  assert.equal(sim.state, MAZE_PHASE_STATES.EXPLORING);

  // Drenar bateria por completo con linterna encendida y verificar modo emergencia + recarga
  sim.flashlight.battery = 1.0;
  for (let i = 0; i < 15; i++) {
    stepMazeSimulation(sim, 0.05, {});
  }
  assert.equal(sim.flashlight.emergencyDim, true);
  assert.equal(sim.flashlight.on, false);
  assert.equal(toggleSimulationFlashlight(sim), false, 'Cannot turn flashlight back on during emergency dim');

  for (let i = 0; i < 70; i++) {
    stepMazeSimulation(sim, 0.05, {});
  }
  assert.equal(sim.flashlight.emergencyDim, false);
  assert.ok(sim.flashlight.battery >= MAZE_CONFIG.BATTERY_EMERGENCY_RECOVER);

  // Alerta de proximidad antes de captura
  sim.graceTimer = 0;
  sim.stalker.x = sim.player.x + 5.0;
  sim.stalker.z = sim.player.z;
  stepMazeSimulation(sim, 0.04, {});
  assert.equal(sim.state, MAZE_PHASE_STATES.ALERT_PROXIMITY);

  // Captura -> Jumpscare Fail -> reinicio limpio
  sim.stalker.x = sim.player.x + 0.4;
  sim.stalker.z = sim.player.z;
  stepMazeSimulation(sim, 0.04, {});
  assert.equal(sim.state, MAZE_PHASE_STATES.JUMPSCARE_FAIL);
  assert.equal(sim.attempts, 1);

  for (let i = 0; i < 30 && sim.state === MAZE_PHASE_STATES.JUMPSCARE_FAIL; i++) {
    stepMazeSimulation(sim, 0.05, {});
  }
  assert.equal(sim.state, MAZE_PHASE_STATES.EXPLORING);
  assert.equal(sim.flashlight.battery, 100);

  // Llegada a Mew -> MEW_FOUND -> TRANSITION_TO_SANCTUARY (smoothstep 3s) -> SANCTUARY_ACTIVE
  sim.player.x = sim.goal.x;
  sim.player.z = sim.goal.z;
  stepMazeSimulation(sim, 0.04, {});
  assert.equal(sim.state, MAZE_PHASE_STATES.MEW_FOUND);
  assert.equal(sim.completed, true);

  for (let i = 0; i < 45; i++) {
    stepMazeSimulation(sim, 0.05, {});
  }
  assert.equal(sim.state, MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY);

  for (let i = 0; i < 65; i++) {
    stepMazeSimulation(sim, 0.05, {});
  }
  assert.equal(sim.state, MAZE_PHASE_STATES.SANCTUARY_ACTIVE);
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(1), 1);
});

test('triggerSimulationHint computes BFS path and enforces cooldown', () => {
  const sim = createMazeSimulation({ seed: 1987 });
  for (let i = 0; i < 30; i++) stepMazeSimulation(sim, 0.05, {});
  assert.equal(sim.state, MAZE_PHASE_STATES.EXPLORING);

  assert.equal(triggerSimulationHint(sim), true);
  assert.ok(sim.hint.path.length > 5);
  assert.ok(sim.hint.cooldown > 0);
  assert.equal(triggerSimulationHint(sim), false, 'Should enforce hint cooldown');
});

test('ambient-music FNAF methods degrade gracefully without browser AudioContext', () => {
  assert.equal(music.startMazeTension(), false);
  music.setThreatProximityAudio(0.8, -0.5);
  music.playJumpscareSting();
  music.crossfadeMazeToSanctuary(3000);
  music.stopMazeTension(200);
  music.playFlashlightClickSfx(true);
  music.playBatteryLowSfx();
  music.dispose();
});

test('index.html and app.js maintain lazy-loading budget and complete window handler wiring', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  // Ninguna pista secundaria de audio debe usar preload="auto" al cargar inicio
  assert.equal(/preload="auto"/.test(html), false, 'Secondary audio must not use preload="auto"');

  // app.js no debe importar estaticamente modulos pesados de escena
  assert.equal(/^import\s+.*from\s+['"]\.\/(tree|hachiware|lakeside|sunset-bridge|sanctuary|maze3d)\.js/m.test(appJs), false);

  // Todos los onclick="fn(...)" en index.html deben estar asignados en window dentro de app.js
  const onclickFns = new Set(
    [...html.matchAll(/onclick="([a-zA-Z0-9_]+)\(/g)].map((m) => m[1])
  );
  for (const fn of onclickFns) {
    const wired = appJs.includes(`window.${fn}`) || new RegExp(`\\b${fn}\\s*:`).test(appJs);
    assert.equal(wired, true, `Handler ${fn} from index.html must be wired in js/app.js`);
  }
});
