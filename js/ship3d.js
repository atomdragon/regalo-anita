// Escena 3D en primera persona (Three.js) para el Camarote y Planta Baja del Barco de los Mugiwara
// Planta alta: Portgaz D. Ace | Planta baja (Bodega): Roronoa Zoro, Perla y barril escondido con carta
// See: docs/decisions/0014-camarote-mugiwara-ace-3d.md & 0015-planta-baja-zoro-perla-carta.md

import * as T from '../vendor/three/three.module.js';
import * as music from './ambient-music.js?v=20261207-1';
import {
  applyStickCurve,
  clamp,
  computeTouchLookDelta,
} from './maze-core.js?v=20261207-1';
import { loadObjMtlModel } from './obj-mtl-loader.js?v=20261207-1';
import { loadGltfLiteModel } from './gltf-lite-loader.js?v=20261207-1';
import {
  ACE_DEDICATION,
  LOWER_SHIP_CONFIG,
  SHIP_CONFIG,
  SHIP_HIDDEN_LETTER,
  SHIP_TARGETS,
  STAIR_CONFIG,
  createShipSimulation,
  stepShipSimulation,
  toggleShipFloor,
} from './ship-core.js?v=20261207-1';
import {
  getSharedState,
  markShipAceMet,
  markShipDedicationRead,
  markShipLetterFound,
  markShipPerlaPetted,
  markShipZoroMet,
  setInputMode,
} from './shared-state.js?v=20261207-1';

const TAU = Math.PI * 2;

const ZORO_LINES_HINT = [
  '«¿Buscas algo por la bodega? Creo haber visto a Luffy y a Perla esconder una carta en un barril detrás de esas cajas de carga del fondo.»',
  '«Perla no me deja dormir tranquilo si no vigilamos ese rincón de atrás… Seguro guarda algo muy importante para ti.»',
];

const ZORO_LINES_FOUND = [
  '«Así que encontraste la carta… Guárdala bien, joven Mugiwara. Hoy es un día especial.»',
  '«Mis tres katanas y Perla siempre cuidarán este barco mientras tú sonríes.»',
];

function isMobileViewport() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    window.innerWidth <= 850 ||
    window.innerHeight <= 520
  );
}

function createShipWoodTexture(size = 128, baseHex = [126, 79, 44], repeat = [5, 6]) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = `rgb(${baseHex[0]}, ${baseHex[1]}, ${baseHex[2]})`;
  g.fillRect(0, 0, size, size);

  const planks = 4;
  const pw = size / planks;
  for (let i = 0; i < planks; i++) {
    const shade = (i % 2 === 0 ? 9 : -8) + ((i * 7) % 5);
    g.fillStyle = `rgb(${baseHex[0] + shade}, ${baseHex[1] + shade}, ${baseHex[2] + shade})`;
    g.fillRect(i * pw + 1, 0, pw - 2, size);
    g.fillStyle = 'rgba(34, 18, 8, 0.45)';
    g.fillRect(i * pw, 0, 2, size);
    for (let s = 0; s < 14; s++) {
      const y = (s * 23 + i * 13) % size;
      g.fillStyle = 'rgba(46, 24, 10, 0.16)';
      g.fillRect(i * pw + 3, y, pw - 6, 2);
    }
  }

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  return tex;
}

function createRugTexture(primary = '#7f1d1d', border = '#f59e0b', inner = '#fde68a') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = primary;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = border;
  g.lineWidth = 10;
  g.strokeRect(12, 12, 232, 232);
  g.strokeStyle = inner;
  g.lineWidth = 3;
  g.strokeRect(24, 24, 208, 208);

  g.fillStyle = 'rgba(251, 191, 36, 0.22)';
  g.beginPath();
  g.arc(128, 128, 56, 0, TAU);
  g.fill();

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createSignTexture(title, subtitle) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#3b200f';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#f59e0b';
  g.lineWidth = 6;
  g.strokeRect(6, 6, 244, 116);
  g.fillStyle = '#fef3c7';
  g.font = 'bold 28px "Trebuchet MS", sans-serif';
  g.textAlign = 'center';
  g.fillText(title, 128, 56);
  g.fillStyle = '#fcd34d';
  g.font = 'bold 20px "Trebuchet MS", sans-serif';
  g.fillText(subtitle, 128, 92);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createJollyBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#111827';
  g.fillRect(0, 0, 256, 192);
  g.strokeStyle = '#f59e0b';
  g.lineWidth = 6;
  g.strokeRect(8, 8, 240, 176);

  g.strokeStyle = '#f8fafc';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(74, 52);
  g.lineTo(182, 142);
  g.moveTo(182, 52);
  g.lineTo(74, 142);
  g.stroke();

  g.fillStyle = '#f8fafc';
  g.beginPath();
  g.arc(128, 102, 28, 0, TAU);
  g.fill();
  g.fillRect(112, 118, 32, 18);

  g.fillStyle = '#111827';
  g.beginPath();
  g.arc(118, 100, 6, 0, TAU);
  g.arc(138, 100, 6, 0, TAU);
  g.fill();

  g.fillStyle = '#facc15';
  g.beginPath();
  g.ellipse(128, 76, 46, 10, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(128, 74, 26, Math.PI, 0);
  g.fill();
  g.fillStyle = '#dc2626';
  g.fillRect(102, 68, 52, 6);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createFlameSparkTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 251, 235, 1)');
  grad.addColorStop(0.35, 'rgba(251, 146, 60, 0.85)');
  grad.addColorStop(0.7, 'rgba(234, 88, 12, 0.3)');
  grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function createShip3DController(callbacks = {}) {
  let hostContainer = null;
  let canvas3d = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let hemiLight = null;
  let keyLight = null;
  let flameLight = null;
  let lowerLight = null;

  let aceGroup = null;
  let aceBaseY = 0.02;
  let acePlaceholder = null;
  let zoroGroup = null;
  let zoroBaseY = LOWER_SHIP_CONFIG.FLOOR_Y + 0.02;
  let zoroPlaceholder = null;
  let perlaGroup = null;
  let perlaBaseY = LOWER_SHIP_CONFIG.FLOOR_Y + 0.06;
  let perlaPlaceholder = null;
  let perlaMixer = null;
  let perlaActions = new Map();
  let perlaActiveAction = null;
  let perlaExcitedTimer = 0;

  let letterGroup = null;
  let letterBaseY = LOWER_SHIP_CONFIG.FLOOR_Y + 0.68;
  let hiddenBarrelLid = null;
  let hiddenLetterSpark = null;
  let letterRevealed = false;
  let letterRevealAnim = 0;

  let flameOrbs = [];
  let emberPoints = null;
  let lanternPivot = null;
  let lowerLanternPivot = null;
  let aimRing = null;

  const trackedGeos = [];
  const trackedMats = [];
  const trackedTexs = [];
  const interactiveMeshes = [];
  const occluderMeshes = [];

  let resizeObserver = null;
  let lifecycleAbort = null;
  let modelLoadAbort = null;
  let mounted = false;
  let active = false;
  let mobileMode = false;
  let maxPixelRatio = 2;
  let slowFrames = 0;

  let sim = null;
  let exitTriggered = false;
  let dedicationModalOpen = false;
  let letterModalOpen = false;
  let lastFocusId = null;
  let lastReportedFloor = 'upper';
  let zoroLineIdx = 0;

  const keys = new Set();
  const joyVec = { x: 0, y: 0 };
  let pendingYaw = 0;
  let pendingPitch = 0;
  let joyPointerId = null;
  let lookState = { active: false, pointerId: null, startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false };
  const raycaster = new T.Raycaster();
  const pointerNdc = new T.Vector2();

  function trackGeo(g) { trackedGeos.push(g); return g; }
  function trackMat(m) { trackedMats.push(m); return m; }
  function trackTex(t) { trackedTexs.push(t); return t; }

  function registerInteractive(obj, targetId) {
    obj.userData.shipTargetId = targetId;
    interactiveMeshes.push(obj);
  }

  function registerOccluder(obj) {
    occluderMeshes.push(obj);
  }

  function anyModalOpen() {
    return dedicationModalOpen || letterModalOpen;
  }

  function clearInputMotion() {
    keys.clear();
    joyVec.x = 0;
    joyVec.y = 0;
    lookState.active = false;
  }

  function openDedicationModal() {
    dedicationModalOpen = true;
    clearInputMotion();
    markShipAceMet();
    markShipDedicationRead();

    const modal = document.getElementById('ace-dedication-modal');
    const titleEl = document.getElementById('ace-dedication-title');
    const bodyEl = document.getElementById('ace-dedication-body');
    if (titleEl) titleEl.textContent = ACE_DEDICATION.title;
    if (bodyEl) bodyEl.textContent = ACE_DEDICATION.body;
    if (modal) modal.classList.remove('hidden');

    music.playDedicationSfx();
    callbacks.onDialogue?.(
      'Portgaz D. Ace 🔥',
      '«Escucha bien esto, joven Mugiwara...»',
      4.5
    );
  }

  function closeDedicationModal() {
    dedicationModalOpen = false;
    const modal = document.getElementById('ace-dedication-modal');
    if (modal) modal.classList.add('hidden');
  }

  function openLetterModal() {
    letterModalOpen = true;
    letterRevealed = true;
    clearInputMotion();
    markShipLetterFound();
    callbacks.onLetterFound?.();

    const modal = document.getElementById('ship-hidden-letter-modal');
    const titleEl = document.getElementById('ship-letter-title');
    const bodyEl = document.getElementById('ship-letter-body');
    if (titleEl) titleEl.textContent = SHIP_HIDDEN_LETTER.title;
    if (bodyEl) bodyEl.textContent = SHIP_HIDDEN_LETTER.body;
    if (modal) modal.classList.remove('hidden');

    music.playLetterOpenSfx();
    callbacks.onDialogue?.(
      '💌 Carta Escondida',
      '¡Encontraste la carta guardada en el barril secreto!',
      5.0
    );
  }

  function closeLetterModal() {
    letterModalOpen = false;
    const modal = document.getElementById('ship-hidden-letter-modal');
    if (modal) modal.classList.add('hidden');
  }

  function triggerPerlaReaction() {
    perlaExcitedTimer = 2.2;
    const digAction = perlaActions.get('Dog_Digs');
    const idleAction = perlaActions.get('Breathes_Blinks');
    if (digAction && perlaActiveAction !== digAction) {
      digAction.reset();
      digAction.setLoop(T.LoopRepeat, 2);
      digAction.play();
      if (idleAction) idleAction.crossFadeTo(digAction, 0.16, true);
      perlaActiveAction = digAction;
    }
  }

  function updateDeckUiState(floor) {
    const normalized = floor === 'lower' ? 'lower' : floor === 'upper' ? 'upper' : lastReportedFloor;
    if (floor === 'upper' || floor === 'lower') {
      lastReportedFloor = floor;
    }
    const deckBtn = document.getElementById('ship-deck-btn');
    if (deckBtn) {
      deckBtn.textContent = normalized === 'lower' ? '⬆ Subir al Camarote' : '⬇ Ir a Bodega';
    }
    callbacks.onFloorChange?.(floor);
  }

  function toggleDeck() {
    if (!sim) return 'upper';
    const nextFloor = toggleShipFloor(sim);
    updateDeckUiState(nextFloor);
    lastFocusId = null;
    music.playDiscoverSfx();
    callbacks.onDialogue?.(
      nextFloor === 'lower' ? '⚓ Planta Baja · Bodega' : '🏴‍☠️ Camarote Mugiwara',
      nextFloor === 'lower'
        ? 'Bajaste a la bodega del barco. Roronoa Zoro y Perla están aquí abajo.'
        : 'Subiste de regreso al camarote de Portgaz D. Ace.',
      4.2
    );
    return nextFloor;
  }

  function addBoxSlab(x0, x1, y0, y1, z0, z1, mat, registerAsOccluder = false) {
    const w = x1 - x0;
    const h = y1 - y0;
    const d = z1 - z0;
    const mesh = new T.Mesh(trackGeo(new T.BoxGeometry(w, h, d)), mat);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    scene.add(mesh);
    if (registerAsOccluder) registerOccluder(mesh);
    return mesh;
  }

  function buildCabinEnvironment() {
    const texSize = mobileMode ? 64 : 128;
    const floorTex = trackTex(createShipWoodTexture(texSize, [122, 74, 40], [5, 6]));
    const lowerFloorTex = trackTex(createShipWoodTexture(texSize, [88, 52, 28], [6, 7]));
    const wallTex = trackTex(createShipWoodTexture(texSize, [98, 58, 32], [4, 2]));
    const lowerWallTex = trackTex(createShipWoodTexture(texSize, [74, 43, 24], [5, 2]));
    const rugTex = trackTex(createRugTexture());
    const zoroMatTex = trackTex(createRugTexture('#14532d', '#d97706', '#bbf7d0'));
    const bannerTex = trackTex(createJollyBannerTexture());
    const sparkTex = trackTex(createFlameSparkTexture());
    const signDownTex = trackTex(createSignTexture('⬇ BODEGA', 'Planta Baja'));
    const signUpTex = trackTex(createSignTexture('⬆ CAMAROTE', 'Planta Alta'));

    const hw = SHIP_CONFIG.HALF_W;
    const hz = SHIP_CONFIG.HALF_Z;
    const ceilingY = 3.25;
    const ly = LOWER_SHIP_CONFIG.FLOOR_Y;
    const lhw = LOWER_SHIP_CONFIG.HALF_W;
    const lhz = LOWER_SHIP_CONFIG.HALF_Z;

    const floorMat = trackMat(new T.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.05 }));
    const lowerFloorMat = trackMat(new T.MeshStandardMaterial({ map: lowerFloorTex, roughness: 0.86, metalness: 0.04 }));
    const wallMat = trackMat(new T.MeshStandardMaterial({ map: wallTex, roughness: 0.86, metalness: 0.04 }));
    const lowerWallMat = trackMat(new T.MeshStandardMaterial({ map: lowerWallTex, roughness: 0.88, metalness: 0.04 }));
    const beamMat = trackMat(new T.MeshStandardMaterial({ color: 0x3b200f, roughness: 0.88 }));
    const darkWoodMat = trackMat(new T.MeshStandardMaterial({ color: 0x5c3419, roughness: 0.8 }));
    const crateMat = trackMat(new T.MeshStandardMaterial({ color: 0x6b3f1d, roughness: 0.84 }));
    const ironMat = trackMat(new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.7 }));
    const brassMat = trackMat(new T.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.72 }));

    // ================= PLANTA ALTA (CAMAROTE DE ACE) =================
    // Piso en losas gruesas dejando hueco abierto para la escalera (x: 2.32..3.92, z: 0.60..4.30)
    addBoxSlab(-hw - 0.2, STAIR_CONFIG.x0, -0.18, 0, -hz - 0.2, hz + 0.2, floorMat);
    addBoxSlab(STAIR_CONFIG.x0, hw + 0.2, -0.18, 0, -hz - 0.2, STAIR_CONFIG.z0, floorMat);
    addBoxSlab(STAIR_CONFIG.x0, hw + 0.2, -0.18, 0, STAIR_CONFIG.z1, hz + 0.2, floorMat);
    addBoxSlab(STAIR_CONFIG.x1, hw + 0.2, -0.18, 0, STAIR_CONFIG.z0, STAIR_CONFIG.z1, floorMat);

    // Techo con vigas de madera (planta alta)
    const ceilMat = trackMat(new T.MeshStandardMaterial({ color: 0x452714, roughness: 0.9 }));
    const ceiling = new T.Mesh(trackGeo(new T.PlaneGeometry(hw * 2 + 0.4, hz * 2 + 0.4)), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ceilingY;
    scene.add(ceiling);

    const beamGeo = trackGeo(new T.BoxGeometry(hw * 2 + 0.2, 0.18, 0.24));
    for (let bz = -4.2; bz <= 4.2; bz += 2.1) {
      const beam = new T.Mesh(beamGeo, beamMat);
      beam.position.set(0, ceilingY - 0.09, bz);
      scene.add(beam);
    }

    // Paredes planta alta
    const backWall = new T.Mesh(trackGeo(new T.PlaneGeometry(hw * 2 + 0.4, ceilingY)), wallMat);
    backWall.position.set(0, ceilingY / 2, -hz);
    scene.add(backWall);

    const frontWall = new T.Mesh(trackGeo(new T.PlaneGeometry(hw * 2 + 0.4, ceilingY)), wallMat);
    frontWall.rotation.y = Math.PI;
    frontWall.position.set(0, ceilingY / 2, hz);
    scene.add(frontWall);

    const leftWall = new T.Mesh(trackGeo(new T.PlaneGeometry(hz * 2 + 0.4, ceilingY)), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-hw, ceilingY / 2, 0);
    scene.add(leftWall);

    const rightWall = new T.Mesh(trackGeo(new T.PlaneGeometry(hz * 2 + 0.4, ceilingY)), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(hw, ceilingY / 2, 0);
    scene.add(rightWall);

    // Barandales alrededor de la escotilla de la escalera (planta alta)
    addBoxSlab(2.22, 2.32, 0.80, 0.90, 0.68, 4.48, darkWoodMat);
    addBoxSlab(3.92, 4.04, 0.80, 0.90, 0.68, 4.48, darkWoodMat);
    addBoxSlab(2.22, 4.04, 0.80, 0.90, 4.34, 4.46, darkWoodMat);
    for (const [px, pz] of [[2.27, 0.72], [2.27, 2.55], [2.27, 4.40], [3.98, 0.72], [3.98, 4.40]]) {
      addBoxSlab(px - 0.05, px + 0.05, 0, 0.96, pz - 0.05, pz + 0.05, beamMat);
    }

    // Cartel superior "⬇ BODEGA / Planta Baja"
    const signDownMesh = new T.Mesh(
      trackGeo(new T.BoxGeometry(0.76, 0.38, 0.06)),
      trackMat(new T.MeshBasicMaterial({ map: signDownTex }))
    );
    signDownMesh.position.set(2.35, 1.12, 0.62);
    signDownMesh.rotation.y = -0.35;
    scene.add(signDownMesh);
    registerInteractive(signDownMesh, 'stairs_down');

    // Ojos de buey en planta alta
    const portholeGlassMat = trackMat(new T.MeshBasicMaterial({ color: 0x7dd3fc }));
    const frameGeo = trackGeo(new T.TorusGeometry(0.42, 0.06, 10, 24));
    const glassGeo = trackGeo(new T.CircleGeometry(0.39, 24));
    for (const side of [-1, 1]) {
      for (const pz of [-2.4, 1.3]) {
        const frame = new T.Mesh(frameGeo, brassMat);
        frame.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        frame.position.set(side * (hw - 0.03), 1.85, pz);
        const glass = new T.Mesh(glassGeo, portholeGlassMat);
        glass.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        glass.position.set(side * (hw - 0.02), 1.85, pz);
        scene.add(frame, glass);
      }
    }

    // Estandarte Jolly Roger Mugiwara detras de Ace
    const bannerMat = trackMat(new T.MeshBasicMaterial({ map: bannerTex }));
    const banner = new T.Mesh(trackGeo(new T.PlaneGeometry(2.2, 1.65)), bannerMat);
    banner.position.set(0, 2.28, -hz + 0.03);
    scene.add(banner);

    // Alfombra pirata bajo Portgaz D. Ace
    const rugMat = trackMat(new T.MeshStandardMaterial({ map: rugTex, roughness: 0.92 }));
    const rug = new T.Mesh(trackGeo(new T.PlaneGeometry(2.8, 2.8)), rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.012, -2.55);
    scene.add(rug);

    // Hitbox y silueta temporal de Ace
    const aceHitMat = trackMat(new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    const aceHitBox = new T.Mesh(trackGeo(new T.CylinderGeometry(0.55, 0.55, 1.9, 12)), aceHitMat);
    aceHitBox.position.set(0, 0.96, -2.55);
    scene.add(aceHitBox);
    registerInteractive(aceHitBox, 'portgaz_ace');

    const phMat = trackMat(new T.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.35, wireframe: true }));
    acePlaceholder = new T.Mesh(trackGeo(new T.CylinderGeometry(0.28, 0.34, 1.65, 12)), phMat);
    acePlaceholder.position.set(0, 0.85, -2.55);
    scene.add(acePlaceholder);

    // Mesa pirata con bitacora
    const tableTop = new T.Mesh(trackGeo(new T.BoxGeometry(1.5, 0.1, 1.15)), darkWoodMat);
    tableTop.position.set(2.3, 0.78, -1.2);
    scene.add(tableTop);
    const legGeo = trackGeo(new T.BoxGeometry(0.1, 0.78, 0.1));
    for (const [lx, lz] of [[1.65, -1.68], [2.95, -1.68], [1.65, -0.72], [2.95, -0.72]]) {
      const leg = new T.Mesh(legGeo, beamMat);
      leg.position.set(lx, 0.39, lz);
      scene.add(leg);
    }

    const scrollMat = trackMat(new T.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.32,
      roughness: 0.7,
    }));
    const scrollMesh = new T.Mesh(trackGeo(new T.BoxGeometry(0.54, 0.04, 0.38)), scrollMat);
    scrollMesh.position.set(2.25, 0.85, -1.2);
    scrollMesh.rotation.y = -0.25;
    scene.add(scrollMesh);
    registerInteractive(scrollMesh, 'ace_scroll');
    registerInteractive(tableTop, 'ace_scroll');

    // Brasero Mera Mera
    const brazierBase = new T.Mesh(trackGeo(new T.CylinderGeometry(0.34, 0.24, 0.65, 14)), ironMat);
    brazierBase.position.set(2.5, 0.325, -3.5);
    scene.add(brazierBase);
    registerInteractive(brazierBase, 'meramera_brazier');

    const flameColors = [0xfef08a, 0xfb923c, 0xea580c];
    flameOrbs = flameColors.map((col, idx) => {
      const fm = trackMat(new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.88 }));
      const orb = new T.Mesh(trackGeo(new T.OctahedronGeometry(0.24 - idx * 0.045, 1)), fm);
      orb.position.set(2.5 + (idx - 1) * 0.05, 0.84 + idx * 0.14, -3.5);
      scene.add(orb);
      registerInteractive(orb, 'meramera_brazier');
      return { mesh: orb, baseY: 0.84 + idx * 0.14, phase: idx * 1.4 };
    });

    // Barriles izquierda + sombrero de paja de Luffy
    const barrelMat = trackMat(new T.MeshStandardMaterial({ color: 0x7c4a24, roughness: 0.82 }));
    for (const [bx, bz, bh] of [[-2.95, -1.8, 0.82], [-3.4, -2.35, 0.78], [-2.55, -2.4, 0.74]]) {
      const b = new T.Mesh(trackGeo(new T.CylinderGeometry(0.32, 0.34, bh, 14)), barrelMat);
      b.position.set(bx, bh / 2, bz);
      const hoop = new T.Mesh(trackGeo(new T.TorusGeometry(0.33, 0.02, 6, 16)), ironMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(bx, bh * 0.72, bz);
      scene.add(b, hoop);
      registerInteractive(b, 'luffy_hat_crate');
    }

    const strawMat = trackMat(new T.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.75 }));
    const bandMat = trackMat(new T.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 }));
    const hatBrim = new T.Mesh(trackGeo(new T.CylinderGeometry(0.3, 0.31, 0.03, 18)), strawMat);
    hatBrim.position.set(-2.95, 0.85, -1.8);
    const hatCrown = new T.Mesh(trackGeo(new T.CylinderGeometry(0.16, 0.19, 0.13, 16)), strawMat);
    hatCrown.position.set(-2.95, 0.92, -1.8);
    const hatBand = new T.Mesh(trackGeo(new T.CylinderGeometry(0.185, 0.19, 0.04, 16)), bandMat);
    hatBand.position.set(-2.95, 0.88, -1.8);
    scene.add(hatBrim, hatCrown, hatBand);
    registerInteractive(hatBrim, 'luffy_hat_crate');
    registerInteractive(hatCrown, 'luffy_hat_crate');

    // Cofre trasero izquierdo (planta alta)
    const chestBody = new T.Mesh(trackGeo(new T.BoxGeometry(1.15, 0.56, 0.68)), darkWoodMat);
    chestBody.position.set(-2.65, 0.28, -4.3);
    const chestTrim = new T.Mesh(trackGeo(new T.BoxGeometry(1.18, 0.12, 0.71)), brassMat);
    chestTrim.position.set(-2.65, 0.52, -4.3);
    scene.add(chestBody, chestTrim);

    // Farol colgante central (planta alta)
    lanternPivot = new T.Group();
    lanternPivot.position.set(0, ceilingY, -1.1);
    const chain = new T.Mesh(trackGeo(new T.CylinderGeometry(0.02, 0.02, 0.55, 6)), ironMat);
    chain.position.y = -0.27;
    const lanternGlass = new T.Mesh(
      trackGeo(new T.CylinderGeometry(0.14, 0.12, 0.26, 8)),
      trackMat(new T.MeshBasicMaterial({ color: 0xfde68a }))
    );
    lanternGlass.position.y = -0.62;
    lanternPivot.add(chain, lanternGlass);
    scene.add(lanternPivot);

    // Puerta de salida a cubierta en la pared frontal (+Z, planta alta)
    const doorMat = trackMat(new T.MeshStandardMaterial({
      color: 0x3b200f,
      emissive: 0x0284c7,
      emissiveIntensity: 0.24,
      roughness: 0.72,
    }));
    const exitDoorMesh = new T.Mesh(trackGeo(new T.BoxGeometry(1.35, 2.2, 0.12)), doorMat);
    exitDoorMesh.position.set(0, 1.1, hz - 0.06);
    scene.add(exitDoorMesh);
    registerInteractive(exitDoorMesh, 'exit_door');

    const exitHandle = new T.Mesh(trackGeo(new T.SphereGeometry(0.07, 10, 8)), brassMat);
    exitHandle.position.set(0.45, 1.05, hz - 0.14);
    scene.add(exitHandle);

    // ================= ESCALERA DE MADERA HACIA PLANTA BAJA =================
    const stepCount = 12;
    const stepGeo = trackGeo(new T.BoxGeometry(1.52, 0.12, 0.34));
    for (let i = 0; i < stepCount; i++) {
      const t = (i + 0.5) / stepCount;
      const sz = STAIR_CONFIG.z0 + t * (STAIR_CONFIG.z1 - STAIR_CONFIG.z0);
      const sy = STAIR_CONFIG.topY + t * (STAIR_CONFIG.bottomY - STAIR_CONFIG.topY) - 0.06;
      const stepMesh = new T.Mesh(stepGeo, darkWoodMat);
      stepMesh.position.set(3.12, sy, sz);
      scene.add(stepMesh);
    }

    // Cerramiento de madera bajo la escalera en planta baja
    addBoxSlab(2.22, 2.32, ly, -0.18, 0.55, 4.22, lowerWallMat, true);
    addBoxSlab(3.92, lhw, ly, -0.18, 0.55, 4.22, lowerWallMat, true);
    addBoxSlab(2.32, 3.92, ly, ly + 2.35, 0.55, 3.55, darkWoodMat, true);

    const signUpMesh = new T.Mesh(
      trackGeo(new T.BoxGeometry(0.76, 0.38, 0.06)),
      trackMat(new T.MeshBasicMaterial({ map: signUpTex }))
    );
    signUpMesh.position.set(2.26, ly + 1.48, 4.26);
    signUpMesh.rotation.y = -0.3;
    scene.add(signUpMesh);
    registerInteractive(signUpMesh, 'stairs_up');

    // ================= PLANTA BAJA (BODEGA · ZORO, PERLA Y BARRIL) =================
    const lowerFloor = new T.Mesh(trackGeo(new T.PlaneGeometry(lhw * 2 + 0.4, lhz * 2 + 0.4)), lowerFloorMat);
    lowerFloor.rotation.x = -Math.PI / 2;
    lowerFloor.position.y = ly;
    scene.add(lowerFloor);

    // Techo exterior para la franja expandida de bodega mas alla de planta alta
    const lowerCeilY = -0.18;
    addBoxSlab(-lhw - 0.2, lhw + 0.2, lowerCeilY, 0, -lhz - 0.2, -hz - 0.1, beamMat);
    addBoxSlab(-lhw - 0.2, lhw + 0.2, lowerCeilY, 0, hz + 0.1, lhz + 0.2, beamMat);
    addBoxSlab(-lhw - 0.2, -hw - 0.1, lowerCeilY, 0, -hz - 0.1, hz + 0.1, beamMat);
    addBoxSlab(hw + 0.1, lhw + 0.2, lowerCeilY, 0, -hz - 0.1, hz + 0.1, beamMat);

    // Paredes y cuadernas del casco en bodega
    const lowerWallH = Math.abs(ly) - 0.16;
    const lowerWallMidY = ly + lowerWallH / 2;
    const lBackWall = new T.Mesh(trackGeo(new T.PlaneGeometry(lhw * 2 + 0.4, lowerWallH)), lowerWallMat);
    lBackWall.position.set(0, lowerWallMidY, -lhz);
    scene.add(lBackWall);

    const lFrontWall = new T.Mesh(trackGeo(new T.PlaneGeometry(lhw * 2 + 0.4, lowerWallH)), lowerWallMat);
    lFrontWall.rotation.y = Math.PI;
    lFrontWall.position.set(0, lowerWallMidY, lhz);
    scene.add(lFrontWall);

    const lLeftWall = new T.Mesh(trackGeo(new T.PlaneGeometry(lhz * 2 + 0.4, lowerWallH)), lowerWallMat);
    lLeftWall.rotation.y = Math.PI / 2;
    lLeftWall.position.set(-lhw, lowerWallMidY, 0);
    scene.add(lLeftWall);

    const lRightWall = new T.Mesh(trackGeo(new T.PlaneGeometry(lhz * 2 + 0.4, lowerWallH)), lowerWallMat);
    lRightWall.rotation.y = -Math.PI / 2;
    lRightWall.position.set(lhw, lowerWallMidY, 0);
    scene.add(lRightWall);

    for (let rz = -4.6; rz <= 4.6; rz += 2.3) {
      addBoxSlab(-lhw, -lhw + 0.16, ly, lowerCeilY, rz - 0.12, rz + 0.12, beamMat);
      addBoxSlab(lhw - 0.16, lhw, ly, lowerCeilY, rz - 0.12, rz + 0.12, beamMat);
      addBoxSlab(-lhw, lhw, lowerCeilY - 0.16, lowerCeilY, rz - 0.12, rz + 0.12, beamMat);
    }

    // Farol colgante de la bodega
    lowerLanternPivot = new T.Group();
    lowerLanternPivot.position.set(0.2, lowerCeilY, -0.5);
    const lChain = new T.Mesh(trackGeo(new T.CylinderGeometry(0.02, 0.02, 0.55, 6)), ironMat);
    lChain.position.y = -0.27;
    const lLanternGlass = new T.Mesh(
      trackGeo(new T.CylinderGeometry(0.15, 0.13, 0.28, 8)),
      trackMat(new T.MeshBasicMaterial({ color: 0xfef08a }))
    );
    lLanternGlass.position.y = -0.62;
    lowerLanternPivot.add(lChain, lLanternGlass);
    scene.add(lowerLanternPivot);

    // Tapete verde Mugiwara bajo Zoro y cojin celeste para Perla
    const zoroRug = new T.Mesh(
      trackGeo(new T.PlaneGeometry(2.3, 2.0)),
      trackMat(new T.MeshStandardMaterial({ map: zoroMatTex, roughness: 0.92 }))
    );
    zoroRug.rotation.x = -Math.PI / 2;
    zoroRug.position.set(-0.55, ly + 0.014, -1.65);
    scene.add(zoroRug);

    const perlaCushionMat = trackMat(new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.85 }));
    const perlaRimMat = trackMat(new T.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 }));
    const perlaCushion = new T.Mesh(trackGeo(new T.CylinderGeometry(0.54, 0.60, 0.08, 18)), perlaCushionMat);
    perlaCushion.position.set(1.55, ly + 0.04, -1.55);
    const perlaRim = new T.Mesh(trackGeo(new T.TorusGeometry(0.54, 0.05, 8, 20)), perlaRimMat);
    perlaRim.rotation.x = Math.PI / 2;
    perlaRim.position.set(1.55, ly + 0.07, -1.55);
    scene.add(perlaCushion, perlaRim);

    // Hitboxes y placeholders temporales de Zoro y Perla
    const zoroHit = new T.Mesh(trackGeo(new T.CylinderGeometry(0.52, 0.52, 1.85, 12)), aceHitMat);
    zoroHit.position.set(-0.55, ly + 0.94, -1.65);
    scene.add(zoroHit);
    registerInteractive(zoroHit, 'roronoa_zoro');

    zoroPlaceholder = new T.Mesh(
      trackGeo(new T.CylinderGeometry(0.26, 0.32, 1.65, 12)),
      trackMat(new T.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.35, wireframe: true }))
    );
    zoroPlaceholder.position.set(-0.55, ly + 0.85, -1.65);
    scene.add(zoroPlaceholder);

    const perlaHit = new T.Mesh(trackGeo(new T.CylinderGeometry(0.46, 0.46, 0.95, 12)), aceHitMat);
    perlaHit.position.set(1.55, ly + 0.5, -1.55);
    scene.add(perlaHit);
    registerInteractive(perlaHit, 'perla_dog');

    perlaPlaceholder = new T.Mesh(
      trackGeo(new T.BoxGeometry(0.45, 0.45, 0.65)),
      trackMat(new T.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.35, wireframe: true }))
    );
    perlaPlaceholder.position.set(1.55, ly + 0.32, -1.55);
    scene.add(perlaPlaceholder);

    // Barriles de sake de Zoro en estribor trasero (x: 2.35..4.15, z: -4.95..-3.25)
    for (const [sbx, sbz, sbh] of [[3.25, -4.1, 0.92], [2.75, -3.65, 0.84], [3.75, -4.45, 0.88]]) {
      const sb = new T.Mesh(trackGeo(new T.CylinderGeometry(0.36, 0.38, sbh, 14)), barrelMat);
      sb.position.set(sbx, ly + sbh / 2, sbz);
      const sh = new T.Mesh(trackGeo(new T.TorusGeometry(0.37, 0.022, 6, 16)), ironMat);
      sh.rotation.x = Math.PI / 2;
      sh.position.set(sbx, ly + sbh * 0.72, sbz);
      scene.add(sb, sh);
      registerInteractive(sb, 'zoro_sake_crates');
    }

    // Muro de cajas y carga (lower_cargo_wall: x -4.40..-2.05, z -3.95..-2.85) que oculta el barril secreto
    addBoxSlab(-4.35, -3.15, ly, ly + 1.38, -3.90, -2.90, crateMat, true);
    addBoxSlab(-3.20, -2.10, ly, ly + 1.02, -3.88, -2.92, darkWoodMat, true);
    addBoxSlab(-4.15, -3.35, ly + 1.38, ly + 2.02, -3.78, -3.05, darkWoodMat, true);
    addBoxSlab(-3.00, -2.25, ly + 1.02, ly + 1.62, -3.72, -3.08, crateMat, true);

    // Barril escondido con la carta en (-3.75, -5.15)
    const hb = new T.Mesh(trackGeo(new T.CylinderGeometry(0.37, 0.39, 0.86, 16)), barrelMat);
    hb.position.set(-3.75, ly + 0.43, -5.15);
    scene.add(hb);
    registerInteractive(hb, 'hidden_barrel');

    for (const hy of [0.22, 0.66]) {
      const hoop = new T.Mesh(trackGeo(new T.TorusGeometry(0.38, 0.024, 6, 18)), brassMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(-3.75, ly + hy, -5.15);
      scene.add(hoop);
    }

    hiddenBarrelLid = new T.Mesh(trackGeo(new T.CylinderGeometry(0.35, 0.35, 0.05, 16)), darkWoodMat);
    const alreadyFound = Boolean(getSharedState().shipCabin?.letterFound);
    letterRevealed = alreadyFound;
    letterRevealAnim = alreadyFound ? 1 : 0;
    hiddenBarrelLid.position.set(alreadyFound ? -3.45 : -3.72, ly + (alreadyFound ? 0.86 : 0.875), alreadyFound ? -5.32 : -5.15);
    hiddenBarrelLid.rotation.z = alreadyFound ? -0.34 : -0.06;
    scene.add(hiddenBarrelLid);
    registerInteractive(hiddenBarrelLid, 'hidden_barrel');

    const hbHit = new T.Mesh(trackGeo(new T.CylinderGeometry(0.46, 0.46, 1.35, 12)), aceHitMat);
    hbHit.position.set(-3.75, ly + 0.68, -5.15);
    scene.add(hbHit);
    registerInteractive(hbHit, 'hidden_barrel');

    const sparkMat = trackMat(new T.SpriteMaterial({
      map: sparkTex,
      color: 0xfef08a,
      transparent: true,
      opacity: 0.72,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }));
    hiddenLetterSpark = new T.Sprite(sparkMat);
    hiddenLetterSpark.position.set(-3.75, ly + 1.05, -5.15);
    hiddenLetterSpark.scale.set(0.55, 0.55, 0.55);
    scene.add(hiddenLetterSpark);

    // Anillo resaltador bajo el objetivo en mira
    aimRing = new T.Mesh(
      trackGeo(new T.RingGeometry(0.32, 0.38, 24)),
      trackMat(new T.MeshBasicMaterial({ color: 0xfdba74, transparent: true, opacity: 0.75, side: T.DoubleSide }))
    );
    aimRing.rotation.x = -Math.PI / 2;
    aimRing.visible = false;
    scene.add(aimRing);

    // Chispas flotantes Mera Mera alrededor de Ace
    const count = mobileMode ? 45 : 95;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (Math.random() - 0.5) * 4.2;
      pos[i + 1] = 0.2 + Math.random() * 2.5;
      pos[i + 2] = -3.8 + Math.random() * 3.8;
    }
    const eGeo = trackGeo(new T.BufferGeometry());
    eGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const eMat = trackMat(new T.PointsMaterial({
      map: sparkTex,
      size: 0.16,
      transparent: true,
      opacity: 0.82,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }));
    emberPoints = new T.Points(eGeo, eMat);
    scene.add(emberPoints);
  }

  async function loadShipCharacters() {
    modelLoadAbort?.abort();
    modelLoadAbort = new AbortController();
    const { signal } = modelLoadAbort;

    // Cargar Ace, Zoro, Perla y Carta en paralelo
    const aceTask = loadObjMtlModel({
      objUrl: 'images/sprites/portgaz-d-ace/model/ace.obj',
      mtlUrl: 'images/sprites/portgaz-d-ace/model/ace.mtl',
      textureBaseUrl: 'images/sprites/portgaz-d-ace/textures',
      targetHeight: 1.84,
      relaxPose: true,
      fallbackUntexturedColor: 0x1f242d,
      signal,
    }).then((loaded) => {
      if (!scene || !mounted || signal.aborted) {
        loaded.geometries.forEach((g) => g.dispose());
        loaded.materials.forEach((m) => m.dispose());
        loaded.textures.forEach((t) => t.dispose());
        return;
      }
      loaded.geometries.forEach(trackGeo);
      loaded.materials.forEach(trackMat);
      loaded.textures.forEach(trackTex);
      aceGroup = loaded.group;
      aceBaseY = 0.02;
      aceGroup.position.set(0, aceBaseY, -2.55);
      scene.add(aceGroup);
      for (const child of aceGroup.children) registerInteractive(child, 'portgaz_ace');
      if (acePlaceholder) {
        scene.remove(acePlaceholder);
        acePlaceholder = null;
      }
      markShipAceMet();
    }).catch((err) => {
      if (err?.name !== 'AbortError') {
        callbacks.onDialogue?.('Camarote de los Mugiwara', 'Ace te envía un abrazo cálido desde cubierta.', 3.5);
      }
    });

    const zoroTask = loadObjMtlModel({
      objUrl: 'images/sprites/roronoa-zoro-post-timeskip/model/zoro.obj',
      mtlUrl: 'images/sprites/roronoa-zoro-post-timeskip/model/zoro.mtl',
      textureBaseUrl: 'images/sprites/roronoa-zoro-post-timeskip/textures',
      targetHeight: 1.82,
      relaxPose: false,
      fallbackUntexturedColor: 0x14532d,
      signal,
    }).then((loaded) => {
      if (!scene || !mounted || signal.aborted) {
        loaded.geometries.forEach((g) => g.dispose());
        loaded.materials.forEach((m) => m.dispose());
        loaded.textures.forEach((t) => t.dispose());
        return;
      }
      loaded.geometries.forEach(trackGeo);
      loaded.materials.forEach(trackMat);
      loaded.textures.forEach(trackTex);
      zoroGroup = loaded.group;
      zoroBaseY = LOWER_SHIP_CONFIG.FLOOR_Y + 0.02;
      zoroGroup.position.set(-0.55, zoroBaseY, -1.65);
      zoroGroup.rotation.y = 0.28;
      scene.add(zoroGroup);
      for (const child of zoroGroup.children) registerInteractive(child, 'roronoa_zoro');
      if (zoroPlaceholder) {
        scene.remove(zoroPlaceholder);
        zoroPlaceholder = null;
      }
    }).catch(() => {});

    const perlaTask = loadGltfLiteModel({
      url: 'images/sprites/stylized-dog/source/model.gltf',
      targetHeight: 0.58,
      signal,
    }).then((loaded) => {
      if (!scene || !mounted || signal.aborted) {
        loaded.geometries.forEach((g) => g.dispose());
        loaded.materials.forEach((m) => m.dispose());
        loaded.textures.forEach((t) => t.dispose());
        return;
      }
      loaded.geometries.forEach(trackGeo);
      loaded.materials.forEach(trackMat);
      loaded.textures.forEach(trackTex);
      perlaGroup = loaded.group;
      perlaBaseY = LOWER_SHIP_CONFIG.FLOOR_Y + 0.06;
      perlaGroup.position.set(1.55, perlaBaseY, -1.55);
      perlaGroup.rotation.y = Math.PI - 0.35; // mirando hacia el centro / escalera
      scene.add(perlaGroup);

      perlaGroup.traverse((node) => {
        if (node.isMesh) registerInteractive(node, 'perla_dog');
      });

      perlaMixer = loaded.mixer;
      perlaActions = loaded.clips
        ? new Map([...loaded.clips.entries()].map(([name, clip]) => [name, perlaMixer.clipAction(clip)]))
        : new Map();

      const idle = perlaActions.get('Breathes_Blinks');
      if (idle) {
        idle.play();
        perlaActiveAction = idle;
      }

      if (perlaPlaceholder) {
        scene.remove(perlaPlaceholder);
        perlaPlaceholder = null;
      }
    }).catch(() => {});

    const letterTask = loadObjMtlModel({
      objUrl: 'images/sprites/letter-for-santa/model/letter.obj',
      mtlUrl: 'images/sprites/letter-for-santa/model/letter.mtl',
      textureBaseUrl: 'images/sprites/letter-for-santa/model',
      targetHeight: 0.42,
      relaxPose: false,
      fallbackUntexturedColor: 0xfef3c7,
      signal,
    }).then((loaded) => {
      if (!scene || !mounted || signal.aborted) {
        loaded.geometries.forEach((g) => g.dispose());
        loaded.materials.forEach((m) => m.dispose());
        loaded.textures.forEach((t) => t.dispose());
        return;
      }
      loaded.geometries.forEach(trackGeo);
      loaded.materials.forEach(trackMat);
      loaded.textures.forEach(trackTex);
      letterGroup = loaded.group;
      letterBaseY = LOWER_SHIP_CONFIG.FLOOR_Y + 0.46;
      letterGroup.position.set(-3.75, letterBaseY + letterRevealAnim * 0.46, -5.15);
      letterGroup.rotation.set(-0.22, 0.55, 0);
      scene.add(letterGroup);
      for (const child of letterGroup.children) registerInteractive(child, 'hidden_barrel');
    }).catch(() => {});

    await Promise.allSettled([aceTask, zoroTask, perlaTask, letterTask]);
  }

  function inspectTargetById(targetId) {
    const target = SHIP_TARGETS.find((t) => t.id === targetId);
    if (!target) return false;

    if (target.kind === 'portal') {
      if (!exitTriggered) {
        exitTriggered = true;
        callbacks.onExitShip?.();
      }
      return true;
    }

    if (target.kind === 'stairs_down' || target.kind === 'stairs_up') {
      toggleDeck();
      return true;
    }

    if (target.kind === 'ace' || target.kind === 'scroll') {
      openDedicationModal();
      return true;
    }

    if (target.kind === 'hidden_letter') {
      openLetterModal();
      return true;
    }

    if (target.kind === 'zoro') {
      markShipZoroMet();
      music.playDiscoverSfx();
      const lines = letterRevealed ? ZORO_LINES_FOUND : ZORO_LINES_HINT;
      const line = lines[zoroLineIdx % lines.length];
      zoroLineIdx += 1;
      callbacks.onDialogue?.('Roronoa Zoro ⚔️', line, 6.2);
      return true;
    }

    if (target.kind === 'perla') {
      markShipPerlaPetted();
      triggerPerlaReaction();
      music.playBarkSfx();
      music.playHeartSfx();
      const note = letterRevealed
        ? '«¡Guau~! 🐾» (Perla da vueltitas alegre junto a ti y a Zoro ahora que ya leíste la carta.)'
        : target.note;
      callbacks.onDialogue?.('Perla 🐶✨', note, 5.8);
      return true;
    }

    if (target.kind === 'sake') {
      music.playDiscoverSfx();
      callbacks.onDialogue?.('Barriles de Sake 🍶', target.note, 4.4);
      return true;
    }

    if (target.kind === 'flame') {
      music.playDiscoverSfx();
      callbacks.onDialogue?.('Llama Mera Mera 🔥', target.note, 5.2);
      return true;
    }

    if (target.kind === 'hat') {
      music.playBarkSfx();
      callbacks.onDialogue?.('Sombrero de Paja 🐶🏴‍☠️', target.note, 4.6);
      return true;
    }

    return false;
  }

  function inspectFocused() {
    if (!sim || !sim.focusedTargetId) {
      const inLower = sim?.player?.floor === 'lower';
      callbacks.onDialogue?.(
        inLower ? 'Bodega de los Mugiwara ⚓' : 'Camarote de los Mugiwara',
        inLower
          ? 'Habla con Zoro o Perla y busca detrás de las cajas del fondo si aún no encuentras el barril escondido.'
          : 'Acércate a Ace, a la bitácora o baja por las escaleras de madera hacia la bodega.',
        4.0
      );
      return false;
    }
    return inspectTargetById(sim.focusedTargetId);
  }

  function syncCanvasSize() {
    if (!renderer || !camera || !hostContainer) return;
    const rect = hostContainer.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
  }

  function tryTapInspect(clientX, clientY) {
    if (!canvas3d || !camera || interactiveMeshes.length === 0) return false;
    const rect = canvas3d.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects([...interactiveMeshes, ...occluderMeshes], false);
    if (hits.length > 0 && hits[0].distance <= 7.5) {
      const hitId = hits[0].object.userData.shipTargetId;
      if (hitId) return inspectTargetById(hitId);
    }
    return false;
  }

  function setupInputListeners() {
    lifecycleAbort?.abort();
    lifecycleAbort = new AbortController();
    const { signal } = lifecycleAbort;

    window.addEventListener('keydown', (e) => {
      if (!active) return;
      if (e.target.closest('input,select,textarea')) return;
      if (anyModalOpen()) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
      if (e.code === 'KeyE' && !e.repeat) inspectFocused();
    }, { signal });

    window.addEventListener('keyup', (e) => {
      keys.delete(e.code);
    }, { signal });

    window.addEventListener('blur', () => {
      clearInputMotion();
    }, { signal });

    const dedModal = document.getElementById('ace-dedication-modal');
    if (dedModal) {
      dedModal.addEventListener('click', (e) => {
        if (e.target === dedModal) closeDedicationModal();
      }, { signal });
    }

    const letModal = document.getElementById('ship-hidden-letter-modal');
    if (letModal) {
      letModal.addEventListener('click', (e) => {
        if (e.target === letModal) closeLetterModal();
      }, { signal });
    }

    if (canvas3d) {
      canvas3d.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

      canvas3d.addEventListener('pointerdown', (e) => {
        if (!active || anyModalOpen()) return;
        const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
        setInputMode(isTouch ? 'touch' : 'keyboard-mouse');
        if (!lookState.active) {
          lookState.active = true;
          lookState.pointerId = e.pointerId;
          lookState.startX = e.clientX;
          lookState.startY = e.clientY;
          lookState.lastX = e.clientX;
          lookState.lastY = e.clientY;
          lookState.moved = false;
          canvas3d.setPointerCapture?.(e.pointerId);
        }
      }, { signal });

      window.addEventListener('pointermove', (e) => {
        if (!active || anyModalOpen() || !lookState.active || e.pointerId !== lookState.pointerId) return;
        const dx = e.clientX - lookState.lastX;
        const dy = e.clientY - lookState.lastY;
        lookState.lastX = e.clientX;
        lookState.lastY = e.clientY;
        if (Math.hypot(e.clientX - lookState.startX, e.clientY - lookState.startY) > 7) {
          lookState.moved = true;
        }
        const look = computeTouchLookDelta(dx, dy, e.pointerType === 'mouse' ? 0.0038 : 0.0052);
        pendingYaw += look.yawDelta;
        pendingPitch += look.pitchDelta;
      }, { signal });

      const stopLook = (e) => {
        if (lookState.pointerId !== e.pointerId) return;
        const wasTap = !lookState.moved;
        lookState.active = false;
        lookState.pointerId = null;
        if (wasTap && active && !anyModalOpen()) {
          if (!tryTapInspect(e.clientX, e.clientY) && sim?.focusedTargetId) {
            inspectFocused();
          }
        }
      };
      window.addEventListener('pointerup', stopLook, { signal });
      window.addEventListener('pointercancel', stopLook, { signal });
    }

    const joyBase = document.getElementById('ship-joystick');
    const joyKnob = document.getElementById('ship-joystick-knob');
    if (joyBase && joyKnob) {
      const updateStick = (clientX, clientY) => {
        const r = joyBase.getBoundingClientRect();
        const stickR = Math.max(26, r.width * 0.34);
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > stickR) {
          dx = (dx / dist) * stickR;
          dy = (dy / dist) * stickR;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        const curved = applyStickCurve(dx / stickR, -dy / stickR, 0.14);
        joyVec.x = curved.x;
        joyVec.y = curved.y;
      };
      const resetStick = () => {
        joyPointerId = null;
        joyVec.x = 0;
        joyVec.y = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      };
      joyBase.addEventListener('pointerdown', (e) => {
        if (!active || anyModalOpen()) return;
        e.preventDefault();
        setInputMode('touch');
        joyPointerId = e.pointerId;
        joyBase.setPointerCapture?.(e.pointerId);
        updateStick(e.clientX, e.clientY);
      }, { signal });
      joyBase.addEventListener('pointermove', (e) => {
        if (joyPointerId === e.pointerId) updateStick(e.clientX, e.clientY);
      }, { signal });
      joyBase.addEventListener('pointerup', (e) => {
        if (joyPointerId === e.pointerId) resetStick();
      }, { signal });
      joyBase.addEventListener('pointercancel', resetStick, { signal });
    }
  }

  function mount(container) {
    if (mounted) return;
    hostContainer = container || document.querySelector('.sanctuary-stage-wrap');
    canvas3d = document.getElementById('ship3d-canvas');
    if (!canvas3d || !hostContainer) return;

    mounted = true;
    active = true;
    exitTriggered = false;
    dedicationModalOpen = false;
    letterModalOpen = false;
    lastFocusId = null;
    lastReportedFloor = 'upper';
    mobileMode = isMobileViewport();
    maxPixelRatio = mobileMode ? 1.35 : 2;
    slowFrames = 0;

    sim = createShipSimulation();

    renderer = new T.WebGLRenderer({
      canvas: canvas3d,
      antialias: !mobileMode,
      preserveDrawingBuffer: true,
      powerPreference: mobileMode ? 'default' : 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    scene = new T.Scene();
    scene.background = new T.Color(0x1f140d);
    scene.fog = new T.FogExp2(0x21140d, 0.038);

    camera = new T.PerspectiveCamera(62, 16 / 9, 0.1, 35);
    camera.rotation.order = 'YXZ';
    camera.position.set(sim.player.x, SHIP_CONFIG.EYE_HEIGHT, sim.player.z);

    // 4 luces acotadas para buen rendimiento movil e iluminacion calida en ambas plantas
    hemiLight = new T.HemisphereLight(0xfffbeb, 0x5c3419, 1.28);
    scene.add(hemiLight);

    keyLight = new T.DirectionalLight(0xffffff, 1.22);
    keyLight.position.set(1.2, 2.8, 3.8);
    scene.add(keyLight);

    flameLight = new T.PointLight(0xfb923c, 1.65, 10, 1.4);
    flameLight.position.set(0.4, 2.0, -1.2);
    scene.add(flameLight);

    lowerLight = new T.PointLight(0xfbbf24, 1.75, 12, 1.3);
    lowerLight.position.set(0.2, LOWER_SHIP_CONFIG.FLOOR_Y + 2.35, -0.8);
    scene.add(lowerLight);

    buildCabinEnvironment();
    loadShipCharacters();

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncCanvasSize);
      resizeObserver.observe(hostContainer);
    }
    syncCanvasSize();
    setupInputListeners();
    updateDeckUiState('upper');

    canvas3d.style.display = 'block';
    canvas3d.style.opacity = '1';
  }

  function update(dt) {
    if (!mounted || !active || !sim || !renderer || !scene || !camera) return;

    if (dt > 0.042 && maxPixelRatio > 1) {
      slowFrames += 1;
      if (slowFrames > 45) {
        maxPixelRatio = 1;
        syncCanvasSize();
        slowFrames = 0;
      }
    } else {
      slowFrames = 0;
    }

    let forward = joyVec.y;
    let strafe = joyVec.x;
    if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');

    const modalOpen = anyModalOpen();
    const yawDelta = modalOpen ? 0 : pendingYaw;
    const pitchDelta = modalOpen ? 0 : pendingPitch;
    pendingYaw = 0;
    pendingPitch = 0;

    if (modalOpen) {
      forward = 0;
      strafe = 0;
    }

    stepShipSimulation(sim, dt, { forward, strafe, yawDelta, pitchDelta, sprint });

    for (const ev of sim.events) {
      if (ev.type === 'exitDoor' && !exitTriggered) {
        exitTriggered = true;
        callbacks.onExitShip?.();
        return;
      }
      if (ev.type === 'floorChange') {
        updateDeckUiState(ev.floor);
      }
    }

    if (aceGroup) {
      aceGroup.position.y = aceBaseY + Math.sin(sim.simTime * 1.9) * 0.012;
      aceGroup.rotation.y = Math.sin(sim.simTime * 0.7) * 0.035;
    } else if (acePlaceholder) {
      acePlaceholder.rotation.y += dt * 1.1;
    }

    if (zoroGroup) {
      zoroGroup.position.y = zoroBaseY + Math.sin(sim.simTime * 1.55 + 1.0) * 0.010;
      zoroGroup.rotation.y = 0.28 + Math.sin(sim.simTime * 0.55) * 0.025;
    } else if (zoroPlaceholder) {
      zoroPlaceholder.rotation.y += dt * 1.1;
    }

    if (perlaMixer) {
      perlaMixer.update(dt);
    }
    if (perlaExcitedTimer > 0) {
      perlaExcitedTimer = Math.max(0, perlaExcitedTimer - dt);
      if (perlaExcitedTimer === 0) {
        const idle = perlaActions.get('Breathes_Blinks');
        if (idle && perlaActiveAction && perlaActiveAction !== idle) {
          idle.reset();
          idle.play();
          perlaActiveAction.crossFadeTo(idle, 0.25, true);
          perlaActiveAction = idle;
        }
      }
    }
    if (perlaGroup) {
      const hop = perlaExcitedTimer > 0 ? Math.abs(Math.sin(sim.simTime * 9)) * 0.065 : 0;
      perlaGroup.position.y = perlaBaseY + hop;
    } else if (perlaPlaceholder) {
      perlaPlaceholder.rotation.y += dt * 1.2;
    }

    // Animacion de revelacion del barril escondido y la carta 3D
    const targetReveal = letterRevealed ? 1 : 0;
    letterRevealAnim += (targetReveal - letterRevealAnim) * Math.min(1, dt * 6);
    if (hiddenBarrelLid) {
      hiddenBarrelLid.position.set(
        -3.72 + letterRevealAnim * 0.27,
        LOWER_SHIP_CONFIG.FLOOR_Y + 0.875 - letterRevealAnim * 0.015,
        -5.15 - letterRevealAnim * 0.17
      );
      hiddenBarrelLid.rotation.z = -0.06 - 0.28 * letterRevealAnim;
    }
    if (letterGroup) {
      const hover = letterRevealed ? Math.sin(sim.simTime * 2.2) * 0.025 : 0;
      letterGroup.position.y = letterBaseY + letterRevealAnim * 0.46 + hover;
      letterGroup.rotation.y = 0.55 + (letterRevealed ? Math.sin(sim.simTime * 1.1) * 0.12 : 0);
    }
    if (hiddenLetterSpark) {
      const nearBackNook = sim.player.floor === 'lower' && sim.player.z < -3.65;
      const baseOp = letterRevealed ? 0.55 : nearBackNook ? 0.65 : 0.12;
      hiddenLetterSpark.material.opacity = baseOp * (0.75 + 0.25 * Math.sin(sim.simTime * 4.5));
      hiddenLetterSpark.position.y = LOWER_SHIP_CONFIG.FLOOR_Y + 1.02 + Math.sin(sim.simTime * 2.4) * 0.05;
    }

    if (lanternPivot) {
      lanternPivot.rotation.z = Math.sin(sim.simTime * 1.6) * 0.05;
      lanternPivot.rotation.x = Math.cos(sim.simTime * 1.2) * 0.03;
    }
    if (lowerLanternPivot) {
      lowerLanternPivot.rotation.z = Math.sin(sim.simTime * 1.4 + 0.8) * 0.045;
      lowerLanternPivot.rotation.x = Math.cos(sim.simTime * 1.1 + 0.5) * 0.025;
    }

    if (flameLight) {
      flameLight.intensity = 1.65 + Math.sin(sim.simTime * 7.5) * 0.2 + Math.cos(sim.simTime * 11) * 0.1;
    }
    if (lowerLight) {
      lowerLight.intensity = 1.7 + Math.sin(sim.simTime * 5.8 + 1.2) * 0.14;
    }

    for (const f of flameOrbs) {
      f.mesh.position.y = f.baseY + Math.sin(sim.simTime * 5.2 + f.phase) * 0.04;
      f.mesh.rotation.y += dt * 1.8;
      f.mesh.scale.setScalar(0.92 + Math.sin(sim.simTime * 6.4 + f.phase) * 0.12);
    }

    if (emberPoints) {
      const a = emberPoints.geometry.attributes.position;
      for (let i = 1; i < a.array.length; i += 3) {
        a.array[i] += dt * 0.34;
        if (a.array[i] > 2.8) a.array[i] = 0.2;
      }
      a.needsUpdate = true;
    }

    if (aimRing) {
      const focused = SHIP_TARGETS.find((t) => t.id === sim.focusedTargetId);
      if (focused) {
        aimRing.visible = true;
        const ringY = focused.floor === 'lower' ? LOWER_SHIP_CONFIG.FLOOR_Y + 0.03 : 0.03;
        aimRing.position.set(focused.x, ringY, focused.z);
        aimRing.scale.setScalar(1 + Math.sin(sim.simTime * 5) * 0.08);
      } else {
        aimRing.visible = false;
      }
    }

    if (sim.focusedTargetId !== lastFocusId) {
      lastFocusId = sim.focusedTargetId;
      const focusEl = document.getElementById('ship-focus-pill');
      const touchBtn = document.getElementById('ship-touch-inspect');
      const target = SHIP_TARGETS.find((t) => t.id === lastFocusId);
      if (focusEl) {
        if (target) {
          const icon = target.kind === 'hidden_letter' ? '💌'
            : target.kind === 'perla' ? '🐶'
              : target.kind === 'zoro' ? '⚔️'
                : target.kind === 'stairs_down' || target.kind === 'stairs_up' ? '🪜'
                  : '🔥';
          focusEl.textContent = `${icon} ${target.name} — Toca o pulsa E`;
          focusEl.classList.add('visible');
        } else {
          focusEl.classList.remove('visible');
        }
      }
      if (touchBtn) {
        if (target?.kind === 'portal') touchBtn.textContent = '⚓ Salir';
        else if (target?.kind === 'stairs_down') touchBtn.textContent = '⬇ Bajar';
        else if (target?.kind === 'stairs_up') touchBtn.textContent = '⬆ Subir';
        else if (target?.kind === 'hidden_letter') touchBtn.textContent = '💌 Abrir carta';
        else if (target?.kind === 'perla') touchBtn.textContent = '🐾 Acariciar';
        else if (target?.kind === 'zoro') touchBtn.textContent = '⚔️ Hablar';
        else if (target) touchBtn.textContent = '✨ Inspeccionar';
        else touchBtn.textContent = sim.player.floor === 'lower' ? '⚔️ Explorar bodega' : '🔥 Hablar con Ace';
      }
    }

    const bobY = sim.player.moving ? Math.sin(sim.player.bobPhase) * 0.028 : Math.sin(sim.simTime * 1.3) * 0.008;
    camera.position.set(sim.player.x, sim.player.y + SHIP_CONFIG.EYE_HEIGHT + bobY, sim.player.z);
    camera.rotation.y = sim.player.yaw;
    camera.rotation.x = sim.player.pitch;

    renderer.render(scene, camera);
  }

  function capture() {
    if (!renderer || !scene || !camera) return null;
    renderer.render(scene, camera);
    return canvas3d.toDataURL('image/png');
  }

  function handleEscape() {
    if (letterModalOpen) {
      closeLetterModal();
      return true;
    }
    if (dedicationModalOpen) {
      closeDedicationModal();
      return true;
    }
    return false;
  }

  function dispose() {
    active = false;
    mounted = false;
    clearInputMotion();
    closeDedicationModal();
    closeLetterModal();

    modelLoadAbort?.abort();
    modelLoadAbort = null;
    interactiveMeshes.length = 0;
    occluderMeshes.length = 0;
    flameOrbs.length = 0;
    perlaMixer?.stopAllAction?.();
    perlaMixer = null;
    perlaActions.clear();
    perlaActiveAction = null;

    lifecycleAbort?.abort();
    lifecycleAbort = null;
    resizeObserver?.disconnect();
    resizeObserver = null;

    for (const g of trackedGeos) g.dispose();
    for (const m of trackedMats) m.dispose();
    for (const tx of trackedTexs) tx.dispose();
    trackedGeos.length = 0;
    trackedMats.length = 0;
    trackedTexs.length = 0;

    if (renderer) renderer.dispose();
    renderer = null;
    scene = null;
    camera = null;
    hemiLight = null;
    keyLight = null;
    flameLight = null;
    lowerLight = null;
    aceGroup = null;
    acePlaceholder = null;
    zoroGroup = null;
    zoroPlaceholder = null;
    perlaGroup = null;
    perlaPlaceholder = null;
    letterGroup = null;
    hiddenBarrelLid = null;
    hiddenLetterSpark = null;
    emberPoints = null;
    lanternPivot = null;
    lowerLanternPivot = null;
    aimRing = null;

    if (canvas3d) canvas3d.style.display = 'none';
    document.getElementById('ship-focus-pill')?.classList.remove('visible');
  }

  return {
    mount,
    update,
    dispose,
    capture,
    handleEscape,
    inspectFocused,
    openDedicationModal,
    closeDedicationModal,
    openLetterModal,
    closeLetterModal,
    toggleDeck,
    getFloor: () => sim?.player?.floor || 'upper',
    isMounted: () => mounted,
  };
}
