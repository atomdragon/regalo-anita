// Escena 3D en primera persona (Three.js) para el Camarote del Barco de los Mugiwara con Portgaz D. Ace
// See: docs/decisions/0014-camarote-mugiwara-ace-3d.md

import * as T from '../vendor/three/three.module.js';
import * as music from './ambient-music.js?v=20261207-1';
import {
  applyStickCurve,
  clamp,
  computeTouchLookDelta,
} from './maze-core.js?v=20261207-1';
import { loadObjMtlModel } from './obj-mtl-loader.js?v=20261207-1';
import {
  ACE_DEDICATION,
  SHIP_CONFIG,
  SHIP_TARGETS,
  createShipSimulation,
  stepShipSimulation,
} from './ship-core.js?v=20261207-1';
import {
  markShipAceMet,
  markShipDedicationRead,
  setInputMode,
} from './shared-state.js?v=20261207-1';

const TAU = Math.PI * 2;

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

function createRugTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7f1d1d';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#f59e0b';
  g.lineWidth = 10;
  g.strokeRect(12, 12, 232, 232);
  g.strokeStyle = '#fde68a';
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

  // Huesos cruzados estilizados
  g.strokeStyle = '#f8fafc';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(74, 52);
  g.lineTo(182, 142);
  g.moveTo(182, 52);
  g.lineTo(74, 142);
  g.stroke();

  // Calavera + sombrero de paja Mugiwara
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

  // Sombrero dorado y cinta roja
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

  let aceGroup = null;
  let aceBaseY = 0.03;
  let acePlaceholder = null;
  let flameOrbs = [];
  let emberPoints = null;
  let lanternPivot = null;
  let aimRing = null;

  const trackedGeos = [];
  const trackedMats = [];
  const trackedTexs = [];
  const interactiveMeshes = [];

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
  let lastFocusId = null;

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

  function openDedicationModal() {
    dedicationModalOpen = true;
    keys.clear();
    joyVec.x = 0;
    joyVec.y = 0;
    lookState.active = false;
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

  function buildCabinEnvironment() {
    const texSize = mobileMode ? 64 : 128;
    const floorTex = trackTex(createShipWoodTexture(texSize, [122, 74, 40], [5, 6]));
    const wallTex = trackTex(createShipWoodTexture(texSize, [98, 58, 32], [4, 2]));
    const rugTex = trackTex(createRugTexture());
    const bannerTex = trackTex(createJollyBannerTexture());
    const sparkTex = trackTex(createFlameSparkTexture());

    const hw = SHIP_CONFIG.HALF_W;
    const hz = SHIP_CONFIG.HALF_Z;
    const ceilingY = 3.25;

    // Piso de tablones de madera
    const floorMat = trackMat(new T.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.05 }));
    const floor = new T.Mesh(trackGeo(new T.PlaneGeometry(hw * 2 + 0.4, hz * 2 + 0.4)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    // Techo con vigas de madera
    const ceilMat = trackMat(new T.MeshStandardMaterial({ color: 0x452714, roughness: 0.9 }));
    const ceiling = new T.Mesh(trackGeo(new T.PlaneGeometry(hw * 2 + 0.4, hz * 2 + 0.4)), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ceilingY;
    scene.add(ceiling);

    const beamGeo = trackGeo(new T.BoxGeometry(hw * 2 + 0.2, 0.18, 0.24));
    const beamMat = trackMat(new T.MeshStandardMaterial({ color: 0x3b200f, roughness: 0.88 }));
    for (let bz = -4.2; bz <= 4.2; bz += 2.1) {
      const beam = new T.Mesh(beamGeo, beamMat);
      beam.position.set(0, ceilingY - 0.09, bz);
      scene.add(beam);
    }

    // Paredes del camarote
    const wallMat = trackMat(new T.MeshStandardMaterial({ map: wallTex, roughness: 0.86, metalness: 0.04 }));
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

    // Ojos de buey en las paredes laterales con brillo celeste del lago
    const brassMat = trackMat(new T.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.72 }));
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

    // Estandarte Jolly Roger Mugiwara en la pared trasera detras de Ace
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

    // Hitbox interactivo alrededor de Ace (funciona incluso mientras termina de cargar el OBJ)
    const aceHitMat = trackMat(new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    const aceHitBox = new T.Mesh(trackGeo(new T.CylinderGeometry(0.55, 0.55, 1.9, 12)), aceHitMat);
    aceHitBox.position.set(0, 0.96, -2.55);
    scene.add(aceHitBox);
    registerInteractive(aceHitBox, 'portgaz_ace');

    // Silueta luminosa temporal mientras carga el modelo OBJ de Ace
    const phMat = trackMat(new T.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.35, wireframe: true }));
    acePlaceholder = new T.Mesh(trackGeo(new T.CylinderGeometry(0.28, 0.34, 1.65, 12)), phMat);
    acePlaceholder.position.set(0, 0.85, -2.55);
    scene.add(acePlaceholder);

    // Mesa de madera pirata con bitacora / pergamino de dedicatoria
    const darkWoodMat = trackMat(new T.MeshStandardMaterial({ color: 0x5c3419, roughness: 0.8 }));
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

    // Brasero con llama Mera Mera
    const ironMat = trackMat(new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.7 }));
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

    // Barriles a la izquierda + sombrero de paja de Luffy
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

    // Cofre trasero izquierdo
    const chestBody = new T.Mesh(trackGeo(new T.BoxGeometry(1.15, 0.56, 0.68)), darkWoodMat);
    chestBody.position.set(-2.65, 0.28, -4.3);
    const chestTrim = new T.Mesh(trackGeo(new T.BoxGeometry(1.18, 0.12, 0.71)), brassMat);
    chestTrim.position.set(-2.65, 0.52, -4.3);
    scene.add(chestBody, chestTrim);

    // Farol colgante central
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

    // Puerta de salida a cubierta en la pared frontal (+Z)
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

    // Anillo resaltador bajo el objetivo en mira
    aimRing = new T.Mesh(
      trackGeo(new T.RingGeometry(0.32, 0.38, 24)),
      trackMat(new T.MeshBasicMaterial({ color: 0xfdba74, transparent: true, opacity: 0.75, side: T.DoubleSide }))
    );
    aimRing.rotation.x = -Math.PI / 2;
    aimRing.visible = false;
    scene.add(aimRing);

    // Chispas flotantes Mera Mera alrededor de Ace y el camarote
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

  async function loadAceCharacter() {
    modelLoadAbort?.abort();
    modelLoadAbort = new AbortController();
    const { signal } = modelLoadAbort;

    try {
      const loaded = await loadObjMtlModel({
        objUrl: 'images/sprites/portgaz-d-ace/model/ace.obj',
        mtlUrl: 'images/sprites/portgaz-d-ace/model/ace.mtl',
        textureBaseUrl: 'images/sprites/portgaz-d-ace/textures',
        targetHeight: 1.84,
        relaxPose: true,
        fallbackUntexturedColor: 0x1f242d,
        signal,
      });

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

      for (const child of aceGroup.children) {
        registerInteractive(child, 'portgaz_ace');
      }

      if (acePlaceholder) {
        scene.remove(acePlaceholder);
        acePlaceholder = null;
      }
      markShipAceMet();
    } catch (err) {
      if (err?.name !== 'AbortError') {
        callbacks.onDialogue?.(
          'Camarote de los Mugiwara',
          'Ace te envía un abrazo cálido desde cubierta.',
          3.5
        );
      }
    }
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

    if (target.kind === 'ace' || target.kind === 'scroll') {
      openDedicationModal();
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
      callbacks.onDialogue?.(
        'Camarote de los Mugiwara',
        'Acércate a Portgaz D. Ace o a la bitácora y pulsa E o tócalo para leer tu mensaje.',
        3.4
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
    const hits = raycaster.intersectObjects(interactiveMeshes, false);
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
      if (dedicationModalOpen) return;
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
      keys.clear();
      joyVec.x = 0;
      joyVec.y = 0;
      lookState.active = false;
    }, { signal });

    const modal = document.getElementById('ace-dedication-modal');
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeDedicationModal();
      }, { signal });
    }

    if (canvas3d) {
      canvas3d.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

      canvas3d.addEventListener('pointerdown', (e) => {
        if (!active || dedicationModalOpen) return;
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
        if (!active || dedicationModalOpen || !lookState.active || e.pointerId !== lookState.pointerId) return;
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
        if (wasTap && active && !dedicationModalOpen) {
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
        if (!active || dedicationModalOpen) return;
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
    lastFocusId = null;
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
    scene.fog = new T.FogExp2(0x21140d, 0.042);

    camera = new T.PerspectiveCamera(62, 16 / 9, 0.1, 35);
    camera.rotation.order = 'YXZ';
    camera.position.set(sim.player.x, SHIP_CONFIG.EYE_HEIGHT, sim.player.z);

    // 3 luces acotadas para buen rendimiento movil e iluminacion clara de Ace
    hemiLight = new T.HemisphereLight(0xfffbeb, 0x5c3419, 1.28);
    scene.add(hemiLight);

    keyLight = new T.DirectionalLight(0xffffff, 1.38);
    keyLight.position.set(1.2, 2.8, 3.8);
    scene.add(keyLight);

    flameLight = new T.PointLight(0xfb923c, 1.75, 10, 1.4);
    flameLight.position.set(0.4, 2.0, -1.2);
    scene.add(flameLight);

    buildCabinEnvironment();
    loadAceCharacter();

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncCanvasSize);
      resizeObserver.observe(hostContainer);
    }
    syncCanvasSize();
    setupInputListeners();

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

    const yawDelta = dedicationModalOpen ? 0 : pendingYaw;
    const pitchDelta = dedicationModalOpen ? 0 : pendingPitch;
    pendingYaw = 0;
    pendingPitch = 0;

    if (dedicationModalOpen) {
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
    }

    // Respiracion sutil de Ace y oscilacion del barco sobre el lago
    if (aceGroup) {
      aceGroup.position.y = aceBaseY + Math.sin(sim.simTime * 1.9) * 0.012;
      aceGroup.rotation.y = Math.sin(sim.simTime * 0.7) * 0.035;
    } else if (acePlaceholder) {
      acePlaceholder.rotation.y += dt * 1.1;
    }

    if (lanternPivot) {
      lanternPivot.rotation.z = Math.sin(sim.simTime * 1.6) * 0.05;
      lanternPivot.rotation.x = Math.cos(sim.simTime * 1.2) * 0.03;
    }

    if (flameLight) {
      flameLight.intensity = 1.65 + Math.sin(sim.simTime * 7.5) * 0.2 + Math.cos(sim.simTime * 11) * 0.1;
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
        aimRing.position.set(focused.x, 0.03, focused.z);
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
          focusEl.textContent = `🔥 ${target.name} — Toca o pulsa E`;
          focusEl.classList.add('visible');
        } else {
          focusEl.classList.remove('visible');
        }
      }
      if (touchBtn) {
        touchBtn.textContent = target ? `✨ ${target.kind === 'portal' ? 'Salir' : 'Hablar'}` : '🔥 Hablar con Ace';
      }
    }

    const bobY = sim.player.moving ? Math.sin(sim.player.bobPhase) * 0.028 : Math.sin(sim.simTime * 1.3) * 0.008;
    camera.position.set(sim.player.x, SHIP_CONFIG.EYE_HEIGHT + bobY, sim.player.z);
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
    if (dedicationModalOpen) {
      closeDedicationModal();
      return true;
    }
    return false;
  }

  function dispose() {
    active = false;
    mounted = false;
    keys.clear();
    joyVec.x = 0;
    joyVec.y = 0;
    lookState.active = false;
    closeDedicationModal();

    modelLoadAbort?.abort();
    modelLoadAbort = null;
    interactiveMeshes.length = 0;
    flameOrbs.length = 0;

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
    aceGroup = null;
    acePlaceholder = null;
    emberPoints = null;
    lanternPivot = null;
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
    isMounted: () => mounted,
  };
}
