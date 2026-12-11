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
  cycleGardenPotStyle,
  getSharedState,
  markGardenNoteRead,
  markMazeCompleted,
  markShipAceMet,
  markShipDedicationRead,
  markShipLetterFound,
  markShipPerlaPetted,
  markShipZoroMet,
  resetMazeProgress,
  resetSharedStateForTest,
  setActiveScene,
  setAudioState,
  setCaveLighting,
  setGardenActiveRecord,
  setGardenSelectedTool,
  setGardenTimeOfDay,
  setInputMode,
  setMazeProgress,
  setStorageAdapter,
  setSubScene,
  subscribeSharedState,
  toggleCaveOrnament,
  updateGardenPlot,
  updateZenGarden,
} from '../js/shared-state.js';
import {
  MAZE_CONFIG,
  applyStickCurve,
  cellToWorld,
  computeTouchLookDelta,
  createMazeSimulation,
  findMazePathBfs,
  generateDifficultMaze,
  resolveCircleMazeCollision,
  smoothstep,
  triggerSimulationHint,
  stepMazeSimulation,
  toggleSimulationFlashlight,
} from '../js/maze-core.js';
import {
  CAVE_CONFIG,
  CAVE_ITEMS,
  createCaveSimulation,
  findFocusedCaveItem,
  resolveCircleCaveCollision,
  stepCaveSimulation,
} from '../js/cave-core.js';
import {
  ANA_LOVE_LETTER,
  GARDEN_CONFIG,
  GARDEN_PLOT_SLOTS,
  GARDEN_RECORDS,
  GARDEN_SPECIES,
  GARDEN_TIMES,
  GARDEN_TIME_PRESETS,
  applyToolToPlot,
  createGardenSimulation,
  createTitaState,
  findFocusedGardenTarget,
  getNextTimeOfDay,
  interactWithTita,
  resolveCircleGardenCollision,
  stepGardenSimulation,
  stepTita,
} from '../js/garden-core.js';
import {
  ACE_DEDICATION,
  LOWER_SHIP_CONFIG,
  SHIP_CONFIG,
  SHIP_HIDDEN_LETTER,
  SHIP_TARGETS,
  STAIR_CONFIG,
  computeStairElevation,
  createShipSimulation,
  findFocusedShipTarget,
  resolveCircleShipCollision,
  stepShipSimulation,
  toggleShipFloor,
} from '../js/ship-core.js';
import { parseMtlText, parseObjText } from '../js/obj-mtl-loader.js';
import {
  decodeBase64DataUri,
  parseGltfMetadataSummary,
  readAccessorTypedArray,
} from '../js/gltf-lite-loader.js';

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
  assert.equal(/^import\s+.*from\s+['"]\.\/(tree|hachiware|lakeside|sunset-bridge|sanctuary|maze3d|cave3d|zen-garden|garden3d|ship3d)\.js/m.test(appJs), false);

  // Todos los onclick="fn(...)" en index.html deben estar asignados en window dentro de app.js
  const onclickFns = new Set(
    [...html.matchAll(/onclick="([a-zA-Z0-9_]+)\(/g)].map((m) => m[1])
  );
  for (const fn of onclickFns) {
    const wired = appJs.includes(`window.${fn}`) || new RegExp(`\\b${fn}\\s*:`).test(appJs);
    assert.equal(wired, true, `Handler ${fn} from index.html must be wired in js/app.js`);
  }
});

test('shared-state persists mazeCompleted, mazeUnlockedAt, caveOrnaments and zenGarden cleanly across reloads', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  setStorageAdapter(mockStorage);
  resetSharedStateForTest({ clearStorage: true });

  assert.equal(getSharedState().mazeCompleted, false);
  assert.equal(getSharedState().mazeUnlockedAt, null);

  markMazeCompleted('2026-12-09T04:00:00.000Z');
  toggleCaveOrnament('crystals', 'sapphire_main', true);
  setCaveLighting('moon');
  updateZenGarden({
    exploredThemes: ['celeste', 'queen'],
    dedicationUnlocked: false,
  });

  // Simular recarga hidratando desde storage
  resetSharedStateForTest({ clearStorage: false });
  const reloaded = getSharedState();
  assert.equal(reloaded.mazeCompleted, true);
  assert.equal(reloaded.mazeUnlockedAt, '2026-12-09T04:00:00.000Z');
  assert.equal(reloaded.mazeProgress.completed, true);
  assert.equal(reloaded.caveOrnaments.lightingMode, 'moon');
  assert.equal(reloaded.caveOrnaments.crystals.sapphire_main, true);
  assert.deepEqual(reloaded.zenGarden.exploredThemes, ['celeste', 'queen']);

  // Recuperacion segura ante JSON corrupto
  mockStorage.setItem('rincon-celeste-state-v1', '{broken-json');
  resetSharedStateForTest({ clearStorage: false });
  assert.equal(getSharedState().mazeCompleted, false);
  setSubScene('cave');
  assert.equal(getSharedState().subScene, 'cave');
  setStorageAdapter(null);
});

test('maze-core applyStickCurve and computeTouchLookDelta normalize deadzone and mobile touch look', () => {
  const dead = applyStickCurve(0.05, -0.06, 0.14);
  assert.deepEqual(dead, { x: 0, y: 0 });

  const full = applyStickCurve(1.4, 1.4, 0.14);
  const mag = Math.hypot(full.x, full.y);
  assert.ok(mag <= 1.0001 && mag >= 0.99);

  const mid = applyStickCurve(0, 0.57, 0.14);
  assert.ok(mid.y > 0 && mid.y < 0.57, 'Exponential stick curve should give finer control near center');

  const look = computeTouchLookDelta(20, 4, 0.005);
  assert.ok(look.yawDelta < 0);
  assert.equal(look.pitchDelta, 0, 'Horizontal-dominant touch drag should suppress tiny vertical jitter');
});

test('ambient-music cave, zen theme, ducking and stopAllTracks degrade gracefully in Node', () => {
  assert.equal(music.startCaveMusic(), false);
  assert.equal(music.playZenThemeTrack('queen-wings'), false);
  music.duckMusic(0.3, 500);
  music.playCrystalChimeSfx(2);
  music.playBloomSfx();
  music.playDedicationSfx();
  music.stopCaveMusic(200);
  music.stopZenThemeTrack(200);
  music.stopAllTracks(150);
  assert.equal(music.getState().playing, false);
});

test('all scene modules expose standardized lifecycle hooks (mount/show/dispose)', () => {
  for (const rel of ['js/tree.js', 'js/hachiware.js', 'js/lakeside.js', 'js/sunset-bridge.js', 'js/sanctuary.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /export\s+(async\s+)?function\s+show\b|export\s+const\s*\{[^}]*\bshow\b/, `${rel} must export show`);
    assert.match(src, /export\s+(async\s+)?function\s+dispose\b|export\s+const\s*\{[^}]*\bdispose\b/, `${rel} must export dispose`);
  }
  for (const rel of ['js/cave3d.js', 'js/zen-garden.js', 'js/garden3d.js', 'js/ship3d.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /\bmount\b/, `${rel} must define mount`);
    assert.match(src, /\bupdate\b/, `${rel} must define update`);
    assert.match(src, /\bdispose\b/, `${rel} must define dispose`);
  }
});

test('cave-core resolves circular boundary & obstacle sliding and detects focused items and exit portal', () => {
  const sim = createCaveSimulation();
  assert.ok(CAVE_ITEMS.length >= 9, 'Sapphire Cave must contain crystals, orchids, and shrine');

  // Limite circular exterior de la caverna
  const wallPush = resolveCircleCaveCollision(CAVE_CONFIG.CHAMBER_RADIUS + 2, 0, CAVE_CONFIG.PLAYER_RADIUS);
  assert.ok(Math.hypot(wallPush.x, wallPush.z) <= CAVE_CONFIG.CHAMBER_RADIUS - CAVE_CONFIG.PLAYER_RADIUS + 1e-4);

  // Colision con el estanque central mantiene deslizamiento lateral
  const poolPush = resolveCircleCaveCollision(0.2, 0.2, CAVE_CONFIG.PLAYER_RADIUS);
  assert.ok(Math.hypot(poolPush.x, poolPush.z - 0.2) >= 1.45 + CAVE_CONFIG.PLAYER_RADIUS - 1e-4);

  // Mirar directamente hacia el Zafiro del Lucero (-2.4, -2.5) a poca distancia
  const sapphire = CAVE_ITEMS.find((i) => i.id === 'sapphire_main');
  sim.player.x = sapphire.x;
  sim.player.z = sapphire.z + 2.0;
  sim.player.yaw = 0; // mirando hacia -Z
  const focused = findFocusedCaveItem(sim);
  assert.equal(focused?.id, 'sapphire_main');

  // Caminar hacia el portal de salida dispara evento exitPortal (tras gracia inicial)
  sim.portalGrace = 0;
  sim.player.x = 0;
  sim.player.z = CAVE_CONFIG.EXIT_PORTAL.z - 1.1;
  sim.player.yaw = Math.PI; // mirando +Z
  stepCaveSimulation(sim, 0.05, { forward: 1 });
  assert.equal(sim.events.some((e) => e.type === 'exitPortal'), false);
  sim.player.z = CAVE_CONFIG.EXIT_PORTAL.z;
  stepCaveSimulation(sim, 0.05, {});
  assert.equal(sim.events.some((e) => e.type === 'exitPortal'), true);
});

test('garden-core handles full planting/watering cycle for all 5 species, time presets, collisions, and Tita AI', () => {
  assert.equal(Object.keys(GARDEN_SPECIES).length, 5);
  assert.equal(GARDEN_PLOT_SLOTS.length, 12);
  assert.equal(GARDEN_TIMES.length, 3);
  assert.equal(GARDEN_RECORDS.length, 6);
  assert.ok(ANA_LOVE_LETTER.body.includes('comer cancha con un poquito de mantequilla'));

  // Flujo de cultivo completo para las 5 especies partiendo desde macetas vacias
  for (const speciesId of Object.keys(GARDEN_SPECIES)) {
    let plot = { id: 'pot_01', species: null, hasSoil: false, stage: 0, waterCount: 0, potStyle: 'terracotta' };

    // Intentar plantar sin tierra devuelve guia sin mutar
    const earlySeed = applyToolToPlot(plot, `seed:${speciesId}`);
    assert.equal(earlySeed.changed, false);
    assert.equal(earlySeed.action, 'hint');

    // Agregar tierra
    const soilRes = applyToolToPlot(plot, 'soil');
    assert.equal(soilRes.changed, true);
    assert.equal(soilRes.action, 'soil_added');
    plot = soilRes.plot;
    assert.equal(plot.hasSoil, true);

    // Plantar semilla -> Etapa 1 (brote)
    const plantRes = applyToolToPlot(plot, `seed:${speciesId}`);
    assert.equal(plantRes.changed, true);
    assert.equal(plantRes.action, 'planted');
    plot = plantRes.plot;
    assert.equal(plot.species, speciesId);
    assert.equal(plot.stage, 1);

    // Primer riego -> Etapa 2 (tallo/capullo)
    const water1 = applyToolToPlot(plot, 'water');
    assert.equal(water1.changed, true);
    assert.equal(water1.action, 'watered');
    plot = water1.plot;
    assert.equal(plot.stage, 2);

    // Segundo riego -> Etapa 3 (floracion completa)
    const water2 = applyToolToPlot(plot, 'water');
    assert.equal(water2.changed, true);
    assert.equal(water2.action, 'bloomed');
    plot = water2.plot;
    assert.equal(plot.stage, 3);
  }

  // Cambio de horario y presets
  assert.equal(getNextTimeOfDay('day'), 'sunset');
  assert.equal(getNextTimeOfDay('sunset'), 'night');
  assert.equal(getNextTimeOfDay('night'), 'day');
  assert.ok(GARDEN_TIME_PRESETS.night.lanternIntensity > GARDEN_TIME_PRESETS.day.lanternIntensity);

  // Colisiones AABB mantienen al jugador dentro del vivero y fuera de mobiliario/muros
  const westWall = resolveCircleGardenCollision(-10, 0, GARDEN_CONFIG.PLAYER_RADIUS);
  assert.ok(westWall.x >= -4.15 + GARDEN_CONFIG.PLAYER_RADIUS - 1e-4);
  const tablePush = resolveCircleGardenCollision(0.2, -3.05, GARDEN_CONFIG.PLAYER_RADIUS);
  assert.ok(
    tablePush.x <= -0.75 - GARDEN_CONFIG.PLAYER_RADIUS + 1e-4 ||
    tablePush.x >= 1.15 + GARDEN_CONFIG.PLAYER_RADIUS - 1e-4 ||
    tablePush.z <= -3.75 - GARDEN_CONFIG.PLAYER_RADIUS + 1e-4 ||
    tablePush.z >= -2.35 + GARDEN_CONFIG.PLAYER_RADIUS - 1e-4
  );

  // IA de Tita: patrulla, se sienta junto a Ana tras 3 s de quietud y salta al tocarla
  const sim = createGardenSimulation();
  const tita = createTitaState();
  assert.equal(tita.pose, 'walk');
  for (let i = 0; i < 80; i++) {
    stepTita(tita, 0.05, sim.player, 3.5);
  }
  assert.equal(tita.mode, 'companion');
  assert.equal(tita.pose, 'sit');
  const petRes = interactWithTita(tita);
  assert.equal(petRes.hopped, true);
  assert.equal(petRes.heartBurst, true);

  // Foco y simulacion general
  sim.player.x = 0.2;
  sim.player.z = -1.6;
  sim.player.yaw = 0;
  stepGardenSimulation(sim, 0.05, {});
  const focused = findFocusedGardenTarget(sim);
  assert.equal(focused?.id, 'love_letter');
});

test('shared-state initializes 12 empty garden3d plots, persists updates, and migrates from legacy zenGarden', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  setStorageAdapter(mockStorage);
  resetSharedStateForTest({ clearStorage: true });

  const initial = getSharedState().garden3d;
  assert.equal(initial.plots.length, 12);
  assert.equal(initial.plots.every((p) => !p.hasSoil && !p.species && p.stage === 0), true);
  assert.equal(initial.timeOfDay, 'day');
  assert.equal(initial.activeRecord, 'magical-ambient');
  assert.equal(initial.noteRead, false);

  setGardenTimeOfDay('night');
  setGardenActiveRecord('morat');
  setGardenSelectedTool('seed:orchid');
  cycleGardenPotStyle();
  updateGardenPlot('pot_03', { hasSoil: true, species: 'orchid', stage: 2, waterCount: 1 });
  markGardenNoteRead();

  resetSharedStateForTest({ clearStorage: false });
  const reloaded = getSharedState().garden3d;
  assert.equal(reloaded.timeOfDay, 'night');
  assert.equal(reloaded.activeRecord, 'morat');
  assert.equal(reloaded.selectedTool, 'seed:orchid');
  assert.equal(reloaded.potStyle, 'ceramic');
  assert.equal(reloaded.noteRead, true);
  assert.equal(reloaded.plots[2].species, 'orchid');
  assert.equal(reloaded.plots[2].stage, 2);

  // Migracion limpia desde un estado antiguo con zenGarden sin garden3d
  mockStorage.setItem('rincon-celeste-state-v1', JSON.stringify({
    version: 1,
    mazeCompleted: true,
    zenGarden: {
      activeTheme: 'queen',
      exploredThemes: ['celeste', 'queen'],
      dedicationUnlocked: true,
    },
  }));
  resetSharedStateForTest({ clearStorage: false });
  const migrated = getSharedState().garden3d;
  assert.equal(migrated.activeRecord, 'spread-your-wings');
  assert.equal(migrated.plots.length, 12);
  assert.equal(migrated.plots.every((p) => p.stage === 0), true);
  setStorageAdapter(null);
});

test('ambient-music vinyl tracks and garden SFX resolve aliases and degrade gracefully in Node', () => {
  const catalog = music.getVinylCatalog();
  assert.equal(catalog.length, 6);
  assert.equal(music.resolveVinylTrack('queen').id, 'spread-your-wings');
  assert.equal(music.resolveVinylTrack('morat').src, 'music/eclipse-solar.mp3');

  for (const id of ['magical-ambient', 'queen', 'hitorigotsu', 'spread-your-wings', 'under-pressure', 'morat', 'kpop']) {
    assert.equal(music.playVinylTrack(id), false);
  }
  music.playSoilSfx();
  music.playPlantSeedSfx();
  music.playWaterSfx();
  music.playVinylClickSfx();
  music.playLetterOpenSfx();
  music.stopVinylTrack(180);
});

test('ship-core resolves cabin collisions, detects Ace focus/exitDoor, and preserves exact Ace dedication', () => {
  assert.equal(
    ACE_DEDICATION.body,
    'Recuerda joven mugiwara, da todo de ti todos los días, eres lo más importante para una persona que conoces muy bien, recuerda descansar, tomar awita, y comer a tus horas. Eres única hermosa y bella dama.'
  );
  assert.ok(SHIP_TARGETS.some((t) => t.id === 'portgaz_ace'));
  assert.ok(SHIP_TARGETS.some((t) => t.id === 'exit_door'));

  const sim = createShipSimulation();
  const wallPush = resolveCircleShipCollision(SHIP_CONFIG.HALF_W + 2, 0, SHIP_CONFIG.PLAYER_RADIUS);
  assert.ok(wallPush.x <= SHIP_CONFIG.HALF_W - SHIP_CONFIG.PLAYER_RADIUS + 1e-4);

  const acePush = resolveCircleShipCollision(0, -2.55, SHIP_CONFIG.PLAYER_RADIUS);
  assert.ok(acePush.z >= -1.9 + SHIP_CONFIG.PLAYER_RADIUS - 1e-4 || acePush.z <= -3.25 - SHIP_CONFIG.PLAYER_RADIUS + 1e-4);

  // Mirando directo hacia Portgaz D. Ace desde el centro
  sim.player.x = 0;
  sim.player.z = 0.2;
  sim.player.yaw = 0;
  assert.equal(findFocusedShipTarget(sim)?.id, 'portgaz_ace');

  // Salida a cubierta tras gracia inicial
  sim.portalGrace = 0;
  sim.player.x = 0;
  sim.player.z = SHIP_CONFIG.EXIT_DOOR.z;
  stepShipSimulation(sim, 0.05, {});
  assert.equal(sim.events.some((e) => e.type === 'exitDoor'), true);
});

test('obj-mtl-loader parses extracted Ace OBJ/MTL offline and relaxes T-pose bounds', () => {
  const mtlText = fs.readFileSync(path.join(ROOT, 'images/sprites/portgaz-d-ace/model/ace.mtl'), 'utf8');
  const objText = fs.readFileSync(path.join(ROOT, 'images/sprites/portgaz-d-ace/model/ace.obj'), 'utf8');

  const mtls = parseMtlText(mtlText);
  assert.ok(mtls.size >= 40);
  const usedTextures = new Set([...mtls.values()].map((m) => m.mapKd).filter(Boolean));
  for (const texFile of usedTextures) {
    assert.equal(fs.existsSync(path.join(ROOT, 'images/sprites/portgaz-d-ace/textures', texFile)), true, `Missing texture ${texFile}`);
  }

  const buckets = parseObjText(objText, { relaxPose: true });
  let tris = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const b of buckets.values()) {
    tris += b.pos.length / 9;
    for (let i = 0; i < b.pos.length; i += 3) {
      if (b.pos[i] < minX) minX = b.pos[i];
      if (b.pos[i] > maxX) maxX = b.pos[i];
    }
  }
  assert.equal(tris, 22769);
  assert.ok(maxX - minX < 100, 'Relaxed arm pose should narrow width from ~193 T-pose');

  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/obj-mtl-loader.js'), 'utf8');
  assert.match(loaderSrc, /RepeatWrapping/, 'Loader must use RepeatWrapping for negative V coordinates in ace.obj');
  assert.doesNotMatch(loaderSrc, /ClampToEdgeWrapping/);
});

test('shared-state persists shipCabin state and ambient-music ship track degrades gracefully in Node', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  setStorageAdapter(mockStorage);
  resetSharedStateForTest({ clearStorage: true });

  assert.deepEqual(getSharedState().shipCabin, {
    aceMet: false,
    dedicationRead: false,
    zoroMet: false,
    perlaPetted: false,
    letterFound: false,
  });
  setSubScene('ship');
  assert.equal(getSharedState().subScene, 'ship');

  markShipDedicationRead();
  markShipAceMet();
  markShipZoroMet();
  markShipPerlaPetted();
  markShipLetterFound();
  resetSharedStateForTest({ clearStorage: false });
  assert.deepEqual(getSharedState().shipCabin, {
    aceMet: true,
    dedicationRead: true,
    zoroMet: true,
    perlaPetted: true,
    letterFound: true,
  });

  // Retrocompatibilidad con estado guardado previo sin campos de planta baja
  mockStorage.setItem('rincon-celeste-state-v1', JSON.stringify({
    version: 2,
    shipCabin: { aceMet: true, dedicationRead: false },
  }));
  resetSharedStateForTest({ clearStorage: false });
  assert.deepEqual(getSharedState().shipCabin, {
    aceMet: true,
    dedicationRead: false,
    zoroMet: false,
    perlaPetted: false,
    letterFound: false,
  });
  setStorageAdapter(null);

  assert.equal(music.startShipMusic(), false);
  music.stopShipMusic(180);
});

test('ship-core lower deck: walkable stairs, Zoro/Perla focus, hidden barrel occlusion, and exact letter', () => {
  assert.equal(
    SHIP_HIDDEN_LETTER.body,
    'Hoy viernes once deseo encontrarte, tomarte de las manos y no soltarte. Hoy quiero encontrarte y abrazarte, susurrarte que quiero estar a tu lado y ahí por siempre quedarme.'
  );
  assert.ok(SHIP_TARGETS.some((t) => t.id === 'roronoa_zoro' && t.floor === 'lower'));
  assert.ok(SHIP_TARGETS.some((t) => t.id === 'perla_dog' && t.floor === 'lower'));
  assert.ok(SHIP_TARGETS.some((t) => t.id === 'hidden_barrel' && t.floor === 'lower'));

  const sim = createShipSimulation();
  assert.equal(sim.player.floor, 'upper');
  assert.equal(sim.player.y, 0);

  // Caminar desde boca superior de escalera (3.12, 0.50) mirando hacia +Z hasta planta baja
  sim.player.x = 3.12;
  sim.player.z = 0.50;
  sim.player.yaw = Math.PI; // forward = (0, +1)
  for (let i = 0; i < 40; i++) {
    stepShipSimulation(sim, 0.05, { forward: 1 });
  }
  assert.equal(sim.player.floor, 'lower');
  assert.equal(sim.player.y, LOWER_SHIP_CONFIG.FLOOR_Y);
  assert.ok(sim.player.z > STAIR_CONFIG.z1);

  // En planta baja, pasar por (0, 4.7) NO debe disparar exitDoor
  sim.portalGrace = 0;
  sim.player.x = 0;
  sim.player.z = SHIP_CONFIG.EXIT_DOOR.z;
  stepShipSimulation(sim, 0.05, {});
  assert.equal(sim.events.some((e) => e.type === 'exitDoor'), false);

  // Volver a subir caminando por la escalera desde el descanso inferior (3.12, 4.45) mirando -Z
  sim.player.x = 3.12;
  sim.player.z = 4.45;
  sim.player.yaw = 0;
  for (let i = 0; i < 40; i++) {
    stepShipSimulation(sim, 0.05, { forward: 1 });
  }
  assert.equal(sim.player.floor, 'upper');
  assert.equal(sim.player.y, 0);
  assert.equal(computeStairElevation(STAIR_CONFIG.z0), STAIR_CONFIG.topY);
  assert.equal(computeStairElevation(STAIR_CONFIG.z1), STAIR_CONFIG.bottomY);

  // Atajo toggleShipFloor cambia entre planta alta y bodega
  assert.equal(toggleShipFloor(sim), 'lower');
  assert.equal(sim.player.floor, 'lower');

  // En bodega: enfocar a Zoro y a Perla
  sim.player.x = -0.55;
  sim.player.z = 0.2;
  sim.player.yaw = 0;
  assert.equal(findFocusedShipTarget(sim)?.id, 'roronoa_zoro');

  sim.player.x = 1.55;
  sim.player.z = 0.1;
  sim.player.yaw = 0;
  assert.equal(findFocusedShipTarget(sim)?.id, 'perla_dog');

  // Barril escondido NO se enfoca a traves del muro de cajas (z = -2.3)
  sim.player.x = -3.4;
  sim.player.z = -2.3;
  sim.player.yaw = 0.12;
  assert.notEqual(findFocusedShipTarget(sim)?.id, 'hidden_barrel');

  // Al rodear detras de las cajas (z = -4.6), si enfoca el barril escondido
  sim.player.x = -2.55;
  sim.player.z = -4.75;
  sim.player.yaw = Math.atan2(2.55 - 3.75, -(-5.15 - (-4.75))) * -1;
  assert.equal(findFocusedShipTarget(sim)?.id, 'hidden_barrel');
});

test('Zoro, Carta de Santa y Perla glTF se parsean completamente offline', () => {
  const zoroMtl = fs.readFileSync(path.join(ROOT, 'images/sprites/roronoa-zoro-post-timeskip/model/zoro.mtl'), 'utf8');
  const zoroObj = fs.readFileSync(path.join(ROOT, 'images/sprites/roronoa-zoro-post-timeskip/model/zoro.obj'), 'utf8');
  const zoroMtls = parseMtlText(zoroMtl);
  assert.equal(zoroMtls.size, 6);
  for (const m of zoroMtls.values()) {
    assert.ok(m.mapKd);
    assert.equal(fs.existsSync(path.join(ROOT, 'images/sprites/roronoa-zoro-post-timeskip/textures', m.mapKd)), true);
  }
  const zoroBuckets = parseObjText(zoroObj, { relaxPose: false });
  let zoroTris = 0;
  for (const b of zoroBuckets.values()) zoroTris += b.pos.length / 9;
  assert.ok(zoroTris >= 20000);

  const letterMtl = fs.readFileSync(path.join(ROOT, 'images/sprites/letter-for-santa/model/letter.mtl'), 'utf8');
  const letterObj = fs.readFileSync(path.join(ROOT, 'images/sprites/letter-for-santa/model/letter.obj'), 'utf8');
  const letterMtls = parseMtlText(letterMtl);
  assert.equal(letterMtls.size, 1);
  assert.equal(fs.existsSync(path.join(ROOT, 'images/sprites/letter-for-santa/model', letterMtls.get('santa_mail_mat').mapKd)), true);
  const letterBuckets = parseObjText(letterObj, { relaxPose: false });
  let letterTris = 0;
  for (const b of letterBuckets.values()) letterTris += b.pos.length / 9;
  assert.equal(letterTris, 666);

  const dogGltf = JSON.parse(fs.readFileSync(path.join(ROOT, 'images/sprites/stylized-dog/source/model.gltf'), 'utf8'));
  const summary = parseGltfMetadataSummary(dogGltf);
  assert.equal(summary.nodeCount, 62);
  assert.equal(summary.meshCount, 32);
  assert.deepEqual(summary.animationNames, ['Sitting', 'Dog_Digs', 'Breathes_Blinks']);
  const buf = decodeBase64DataUri(dogGltf.buffers[0].uri);
  const posArr = readAccessorTypedArray(dogGltf, [buf], dogGltf.meshes[0].primitives[0].attributes.POSITION);
  assert.ok(posArr instanceof Float32Array && posArr.length === 72);
});
