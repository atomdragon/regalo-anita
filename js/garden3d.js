// Escena 3D en primera persona (Three.js) para el Vivero Acuatico de Ana
// See: docs/decisions/0013-vivero-3d-ana.md

import * as T from '../vendor/three/three.module.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { SPRITE_DATA } from './sprite-data.js?v=20261207-1';
import * as music from './ambient-music.js?v=20261207-1';
import { applyStickCurve, clamp, computeTouchLookDelta, smoothstep } from './maze-core.js?v=20261207-1';
import {
  ANA_LOVE_LETTER,
  GARDEN_CONFIG,
  GARDEN_PLOT_SLOTS,
  GARDEN_PROPS,
  GARDEN_RECORDS,
  GARDEN_SPECIES,
  GARDEN_TIME_PRESETS,
  applyToolToPlot,
  createGardenSimulation,
  interactWithTita,
  stepGardenSimulation,
} from './garden-core.js?v=20261207-1';
import {
  cycleGardenPotStyle,
  getSharedState,
  markGardenNoteRead,
  setGardenActiveRecord,
  setGardenSelectedTool,
  setGardenTimeOfDay,
  setInputMode,
  updateGardenPlot,
} from './shared-state.js?v=20261207-1';

const TAU = Math.PI * 2;

const POT_PALETTE = {
  terracotta: { body: 0xc8643c, rim: 0xb4532d },
  ceramic: { body: 0xf5efe6, rim: 0xe7dccb },
  celeste: { body: 0xbae6fd, rim: 0x7dd3fc },
};

function isMobileViewport() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    window.innerWidth <= 850 ||
    window.innerHeight <= 520
  );
}

function createWoodTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#9c6b43';
  g.fillRect(0, 0, size, size);
  const planks = 4;
  const pw = size / planks;
  for (let i = 0; i < planks; i++) {
    const shade = (i % 2 === 0 ? 8 : -7) + ((i * 11) % 7);
    g.fillStyle = `rgb(${156 + shade}, ${106 + shade}, ${66 + shade})`;
    g.fillRect(i * pw + 1, 0, pw - 2, size);
    g.fillStyle = 'rgba(58, 32, 14, 0.35)';
    g.fillRect(i * pw, 0, 2, size);
    for (let s = 0; s < 14; s++) {
      const y = (s * 29 + i * 17) % size;
      g.fillStyle = 'rgba(72, 40, 18, 0.16)';
      g.fillRect(i * pw + 3, y, pw - 6, 2);
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createSandTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#d7c39c';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 64; i++) {
    const px = (i * 37) % size;
    const py = (i * 61) % size;
    const r = 2 + (i % 4);
    g.fillStyle = i % 3 === 0 ? '#a89f91' : i % 2 === 0 ? '#bfa882' : '#78716c';
    g.beginPath();
    g.ellipse(px, py, r * 1.2, r * 0.85, (i % 5) * 0.4, 0, TAU);
    g.fill();
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(6, 5);
  return tex;
}

function createSoilTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#3e2723';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = i % 3 === 0 ? '#5d4037' : '#261714';
    g.fillRect((i * 19) % size, (i * 43) % size, 2, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  return tex;
}

function createSeedPacketTexture(sp) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#fffbeb';
  g.fillRect(0, 0, 128, 160);
  g.strokeStyle = `#${sp.colorHex.toString(16).padStart(6, '0')}`;
  g.lineWidth = 8;
  g.strokeRect(6, 6, 116, 148);
  g.fillStyle = `#${sp.colorHex.toString(16).padStart(6, '0')}22`;
  g.fillRect(14, 18, 100, 92);
  g.font = '46px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(sp.emoji, 64, 66);
  g.fillStyle = '#1e293b';
  g.font = 'bold 17px "Trebuchet MS", sans-serif';
  g.fillText(sp.name, 64, 132);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createVinylLabelTexture(record) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = record.color || '#38bdf8';
  g.beginPath();
  g.arc(64, 64, 62, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(64, 64, 54, 0, TAU);
  g.stroke();
  g.fillStyle = '#0f172a';
  g.font = 'bold 13px "Trebuchet MS", sans-serif';
  g.textAlign = 'center';
  g.fillText(record.badge || '♪', 64, 42);
  g.font = 'bold 11px "Trebuchet MS", sans-serif';
  g.fillText((record.title || '').slice(0, 14), 64, 92);
  g.fillStyle = '#1e293b';
  g.beginPath();
  g.arc(64, 64, 8, 0, TAU);
  g.fill();
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(253, 224, 71, 0.55)');
  grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createLeafGeometry() {
  const shape = new T.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.065, 0.08, 0, 0.20);
  shape.quadraticCurveTo(-0.065, 0.08, 0, 0);
  return new T.ShapeGeometry(shape, 4);
}

function colorForDogVoxel(cx, cy, cz) {
  // Paleta tricolor inspirada en la referencia voxel: blanco, negro carbon y canela calido
  if (cy < 0.055) return [0.95, 0.95, 0.94]; // patitas blancas
  if (cz < -0.185 && cy > 0.21) {
    if (cy > 0.315 || cz < -0.245) return [0.95, 0.95, 0.94]; // punta blanca de la cola
    return cy > 0.27 && cz > -0.225 ? [0.11, 0.13, 0.16] : [0.76, 0.47, 0.21];
  }
  if (cz > 0.075 && cz < 0.195 && cy >= 0.09 && cy < 0.27 && Math.abs(cx) < 0.052) {
    return [0.95, 0.95, 0.94]; // pecho blanco
  }
  if (cz > 0.21) {
    if (cz > 0.252 && cy > 0.275 && Math.abs(cx) < 0.024) return [0.11, 0.13, 0.16]; // trufa negra
    if (cy < 0.318) return [0.95, 0.95, 0.94]; // hocico blanco
  }
  if (cz > 0.155 && cy >= 0.30 && cy < 0.40 && Math.abs(cx) < 0.017) {
    return [0.95, 0.95, 0.94]; // linea blanca en la frente
  }
  if (cy >= 0.36) {
    if (cz > 0.125 && Math.abs(cx) < 0.055 && cy < 0.415) return [0.76, 0.47, 0.21]; // interior orejas
    return [0.11, 0.13, 0.16]; // orejas negras
  }
  if (cz > 0.145 && cz <= 0.215 && cy >= 0.29 && cy < 0.37 && Math.abs(cx) >= 0.017 && Math.abs(cx) < 0.068) {
    if (cy >= 0.352 && Math.abs(cx) < 0.042) return [0.76, 0.47, 0.21]; // cejitas canela
    return [0.11, 0.13, 0.16]; // ojos y antifaz negro
  }
  if (cy >= 0.205 && cy < 0.365 && cz >= -0.19 && cz <= 0.135) {
    if (cy > 0.245 || (cz > -0.11 && cz < 0.06 && Math.abs(cx) > 0.052)) {
      return [0.11, 0.13, 0.16]; // manto negro en el lomo
    }
  }
  return [0.76, 0.47, 0.21]; // pelaje canela/dorado
}

function buildColoredGeometryPart(tris, pivotX = 0, pivotY = 0, pivotZ = 0) {
  const n = tris.length;
  const positions = new Float32Array(n * 9);
  const normals = new Float32Array(n * 9);
  const colors = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const t = tris[i];
    const base = i * 9;
    for (let v = 0; v < 3; v++) {
      const idx = base + v * 3;
      positions[idx] = t.v[v * 3] - pivotX;
      positions[idx + 1] = t.v[v * 3 + 1] - pivotY;
      positions[idx + 2] = t.v[v * 3 + 2] - pivotZ;
      normals[idx] = t.n[0];
      normals[idx + 1] = t.n[1];
      normals[idx + 2] = t.n[2];
      colors[idx] = t.c[0];
      colors[idx + 1] = t.c[1];
      colors[idx + 2] = t.c[2];
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function parseBinarySTL(buffer) {
  if (!buffer || buffer.byteLength < 84) return null;
  const view = new DataView(buffer);
  const triCount = view.getUint32(80, true);
  if (84 + triCount * 50 !== buffer.byteLength) return null;

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const rawTris = new Array(triCount);

  for (let i = 0; i < triCount; i++) {
    const off = 84 + i * 50;
    // Rotacion -PI/2 en X: (x, y, z) -> (x, z, -y)
    const nx = view.getFloat32(off, true);
    const ny = view.getFloat32(off + 8, true);
    const nz = -view.getFloat32(off + 4, true);
    const verts = new Float32Array(9);
    for (let v = 0; v < 3; v++) {
      const vOff = off + 12 + v * 12;
      const vx = view.getFloat32(vOff, true);
      const vy = view.getFloat32(vOff + 8, true);
      const vz = -view.getFloat32(vOff + 4, true);
      verts[v * 3] = vx;
      verts[v * 3 + 1] = vy;
      verts[v * 3 + 2] = vz;
      if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
      if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;
    }
    rawTris[i] = { v: verts, n: [nx, ny, nz] };
  }

  const cx0 = (minX + maxX) / 2;
  const cz0 = (minZ + maxZ) / 2;
  const scale = 0.45 / Math.max(1e-4, maxY - minY);

  const groups = { body: [], fl: [], fr: [], bl: [], br: [], tail: [] };
  for (let i = 0; i < triCount; i++) {
    const t = rawTris[i];
    for (let v = 0; v < 3; v++) {
      t.v[v * 3] = (t.v[v * 3] - cx0) * scale;
      t.v[v * 3 + 1] = (t.v[v * 3 + 1] - minY) * scale;
      t.v[v * 3 + 2] = (t.v[v * 3 + 2] - cz0) * scale;
    }
    const cx = (t.v[0] + t.v[3] + t.v[6]) / 3;
    const cy = (t.v[1] + t.v[4] + t.v[7]) / 3;
    const cz = (t.v[2] + t.v[5] + t.v[8]) / 3;
    t.c = colorForDogVoxel(cx, cy, cz);

    if (cy < 0.11 && Math.abs(cx) > 0.024) {
      if (cz > 0) (cx < 0 ? groups.fl : groups.fr).push(t);
      else (cx < 0 ? groups.bl : groups.br).push(t);
    } else if (cy > 0.215 && cz < -0.185) {
      groups.tail.push(t);
    } else {
      groups.body.push(t);
    }
  }

  const legPivotY = 0.11;
  const legEntries = [groups.fl, groups.fr, groups.bl, groups.br]
    .filter((arr) => arr.length > 0)
    .map((arr, idx) => {
      let sx = 0, sz = 0;
      for (const t of arr) {
        sx += (t.v[0] + t.v[3] + t.v[6]) / 3;
        sz += (t.v[2] + t.v[5] + t.v[8]) / 3;
      }
      const px = sx / arr.length;
      const pz = sz / arr.length;
      return { geo: buildColoredGeometryPart(arr, px, legPivotY, pz), pivot: [px, legPivotY, pz], phaseSign: idx === 0 || idx === 3 ? 1 : -1, isBack: idx >= 2 };
    });

  const tailPart = groups.tail.length > 0
    ? { geo: buildColoredGeometryPart(groups.tail, 0, 0.23, -0.185), pivot: [0, 0.23, -0.185] }
    : null;

  return {
    bodyGeo: buildColoredGeometryPart(groups.body, 0, 0, 0),
    legs: legEntries,
    tail: tailPart,
  };
}

export function createGarden3DController(callbacks = {}) {
  let hostContainer = null;
  let canvas3d = null;
  let renderer = null;
  let composer = null;
  let bloomPass = null;
  let scene = null;
  let camera = null;

  let hemiLight = null;
  let dirLight = null;
  let lanternLights = [];
  let lanternBulbMats = [];
  let waterMat = null;
  let pollenPoints = null;
  let fireflyPoints = null;
  let starsPoints = null;
  let aimRing = null;

  let titaGroup = null;
  let titaParts = null;
  let turntableVinyl = null;
  let turntableLabelMesh = null;
  let turntableLabelMat = null;
  let turntableArmPivot = null;
  let queenVinylTex = null;
  const labelTexCache = new Map();

  let leafInstanced = null;
  const leafAnimData = [];
  let hangingFlowerInstanced = null;
  const hangingFlowerAnimData = [];
  const tempDummy = new T.Object3D();

  const koiFishList = [];
  const plotVisuals = new Map();
  const burstParticles = [];
  const trackedGeos = [];
  const trackedMats = [];
  const trackedTexs = [];
  const interactiveMeshes = [];

  let resizeObserver = null;
  let lifecycleAbort = null;
  let mounted = false;
  let active = false;
  let mobileMode = false;
  let maxPixelRatio = 2;
  let slowFrames = 0;

  let sim = null;
  let lastFocusId = null;
  let vinylModalOpen = false;
  let noteModalOpen = false;
  let panState = null;

  // Transicion suave de iluminacion (0.8s)
  let currentLightMode = 'day';
  let lightTransition = null;
  const colorA = new T.Color();
  const colorB = new T.Color();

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
    obj.userData.gardenTargetId = targetId;
    interactiveMeshes.push(obj);
  }

  function addBox(w, h, d, mat, x, y, z, parent = scene) {
    const m = new T.Mesh(trackGeo(new T.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  // ==================== CAPA 1: ESTANQUE Y PLATAFORMA ====================

  function buildAquaticBase(woodTex, sandTex) {
    const sandMat = trackMat(new T.MeshStandardMaterial({ map: sandTex, roughness: 0.94, metalness: 0.04 }));
    const pondFloor = new T.Mesh(trackGeo(new T.PlaneGeometry(21, 15.2)), sandMat);
    pondFloor.rotation.x = -Math.PI / 2;
    pondFloor.position.set(3.3, -1.35, 0.7);
    scene.add(pondFloor);

    // Borde perimetral de cristal del estanque
    const rimGlassMat = trackMat(new T.MeshStandardMaterial({
      color: 0xbfe6ff,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.32,
      side: T.DoubleSide,
    }));
    const frameMat = trackMat(new T.MeshStandardMaterial({ color: 0x2f4d40, roughness: 0.55, metalness: 0.35 }));
    const basinSpecs = [
      [21, 1.05, 0.08, 3.3, -0.82, -6.9],
      [21, 1.05, 0.08, 3.3, -0.82, 8.3],
      [0.08, 1.05, 15.2, -7.2, -0.82, 0.7],
      [0.08, 1.05, 15.2, 13.8, -0.82, 0.7],
    ];
    for (const [w, h, d, x, y, z] of basinSpecs) {
      addBox(w, h, d, rimGlassMat, x, y, z);
      addBox(w + 0.08, 0.08, d + 0.08, frameMat, x, -0.28, z);
    }

    // Superficie de agua translucida
    waterMat = trackMat(new T.MeshStandardMaterial({
      color: GARDEN_TIME_PRESETS.day.waterHex,
      emissive: GARDEN_TIME_PRESETS.day.waterEmissiveHex,
      emissiveIntensity: 0.25,
      roughness: 0.12,
      metalness: 0.28,
      transparent: true,
      opacity: 0.72,
    }));
    const waterMesh = new T.Mesh(trackGeo(new T.PlaneGeometry(20.9, 15.1)), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(3.3, -0.45, 0.7);
    scene.add(waterMesh);

    // Nenufares flotantes + flores de loto
    const padGeo = trackGeo(new T.CircleGeometry(0.42, 16, 0.25, Math.PI * 1.82));
    const padMat = trackMat(new T.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65, side: T.DoubleSide }));
    const lotusMat = trackMat(new T.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.45 }));
    const lotusGeo = trackGeo(new T.ConeGeometry(0.11, 0.14, 6));
    const padPositions = [
      [-5.6, -2.5], [-5.2, 3.2], [-3.8, 5.8], [3.1, 6.0], [5.8, -4.4],
      [7.8, 4.4], [10.4, -3.9], [12.3, 1.2], [2.2, -5.4], [-1.4, -5.5],
    ];
    padPositions.forEach(([px, pz], idx) => {
      const pad = new T.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = idx * 0.9;
      pad.position.set(px, -0.43, pz);
      const sc = 0.75 + (idx % 3) * 0.25;
      pad.scale.set(sc, sc, 1);
      scene.add(pad);
      if (idx % 3 === 0) {
        const lotus = new T.Mesh(lotusGeo, lotusMat);
        lotus.rotation.x = Math.PI;
        lotus.position.set(px, -0.37, pz);
        scene.add(lotus);
      }
    });

    // 8 peces dorados y koi nadando bajo la plataforma y alrededor del vivero
    const koiPalettes = [
      [0xf97316, 0xffffff],
      [0xfacc15, 0xfef08a],
      [0xef4444, 0xffffff],
      [0xfb923c, 0x1e293b],
    ];
    const bodyGeo = trackGeo(new T.SphereGeometry(0.12, 10, 8));
    bodyGeo.scale(0.65, 0.62, 1.85);
    const tailGeo = trackGeo(new T.ConeGeometry(0.08, 0.18, 4));
    tailGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 8; i++) {
      const [bodyCol, finCol] = koiPalettes[i % koiPalettes.length];
      const fish = new T.Group();
      const bMat = trackMat(new T.MeshStandardMaterial({ color: bodyCol, roughness: 0.35 }));
      const fMat = trackMat(new T.MeshStandardMaterial({ color: finCol, roughness: 0.45 }));
      const body = new T.Mesh(bodyGeo, bMat);
      const tailPivot = new T.Group();
      tailPivot.position.set(0, 0, -0.2);
      const tail = new T.Mesh(tailGeo, fMat);
      tail.position.z = -0.07;
      tailPivot.add(tail);
      const spot = new T.Mesh(trackGeo(new T.SphereGeometry(0.06, 6, 6)), fMat);
      spot.position.set(0, 0.04, 0.05);
      fish.add(body, spot, tailPivot);

      const cx = i < 4 ? (i - 1.5) * 2.1 : 6.2 + (i - 4) * 1.4;
      const cz = i % 2 === 0 ? -1.4 : 2.1;
      const rx = 1.6 + (i % 3) * 0.85;
      const rz = 1.2 + ((i + 1) % 3) * 0.9;
      fish.position.set(cx, -0.78 - (i % 3) * 0.12, cz);
      scene.add(fish);
      koiFishList.push({
        group: fish,
        tailPivot,
        cx,
        cz,
        rx,
        rz,
        baseY: fish.position.y,
        speed: 0.38 + (i % 4) * 0.09,
        phase: i * 0.95,
      });
    }

    // Plataforma de madera calida sobre pilotes + ventana de piso acristalada para ver los peces
    const woodMat = trackMat(new T.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.04 }));
    const darkWoodMat = trackMat(new T.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.82 }));
    const floorGlassMat = trackMat(new T.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
    }));

    // Secciones de piso alrededor de la ventana acristalada central (x in [1.8, 3.6], z in [-1.1, 1.1])
    addBox(6.1, 0.14, 7.6, woodMat, -1.25, -0.07, -0.45);
    addBox(2.5, 0.14, 2.6, woodMat, 3.05, -0.07, -2.95);
    addBox(2.5, 0.14, 2.3, woodMat, 3.05, -0.07, 2.20);
    addBox(0.7, 0.14, 2.2, woodMat, 3.95, -0.07, 0.0);
    // Ventana acristalada para admirar los koi nadando justo debajo
    addBox(1.8, 0.04, 2.2, floorGlassMat, 2.7, -0.04, 0.0);
    addBox(1.88, 0.08, 0.08, frameMat, 2.7, -0.04, -1.1);
    addBox(1.88, 0.08, 0.08, frameMat, 2.7, -0.04, 1.1);

    // Piso del tunel de cristal y terraza frontal con escalones
    addBox(7.0, 0.14, 3.6, woodMat, 7.8, -0.07, 0.0);
    addBox(4.3, 0.14, 2.15, woodMat, 0.0, -0.07, 4.42);
    // Dos escalones suaves en el borde de la terraza hacia el estanque
    addBox(2.8, 0.12, 0.38, darkWoodMat, 0.0, -0.18, 5.62);
    addBox(2.8, 0.12, 0.38, darkWoodMat, 0.0, -0.30, 5.95);

    // Barandales del porche frontal
    for (const side of [-1, 1]) {
      const rx = side * 2.08;
      addBox(0.1, 0.72, 0.1, darkWoodMat, rx, 0.36, 3.5);
      addBox(0.1, 0.72, 0.1, darkWoodMat, rx, 0.36, 5.38);
      addBox(0.08, 0.08, 1.98, darkWoodMat, rx, 0.70, 4.44);
    }

    // Pilotes bajo el muelle sumergidos en el agua
    const postGeo = trackGeo(new T.CylinderGeometry(0.12, 0.13, 1.35, 8));
    for (const [px, pz] of [
      [-4.1, -4.1], [4.1, -4.1], [-4.1, 3.1], [4.1, 3.1],
      [-2.0, 5.3], [2.0, 5.3], [7.6, -1.6], [7.6, 1.6], [11.1, -1.6], [11.1, 1.6],
    ]) {
      const p = new T.Mesh(postGeo, darkWoodMat);
      p.position.set(px, -0.72, pz);
      scene.add(p);
    }
  }

  // ==================== CAPA 2: ESTRUCTURA PRINCIPAL Y TUNEL ====================

  function buildGreenhouseStructure(woodTex, soilTex) {
    const metalMat = trackMat(new T.MeshStandardMaterial({ color: 0x2f4d40, roughness: 0.5, metalness: 0.38 }));
    const glassMat = trackMat(new T.MeshStandardMaterial({
      color: 0xdff6ff,
      roughness: 0.15,
      metalness: 0.08,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: T.DoubleSide,
    }));
    const woodDoorMat = trackMat(new T.MeshStandardMaterial({ map: woodTex, roughness: 0.68 }));
    const soilMat = trackMat(new T.MeshStandardMaterial({ map: soilTex, roughness: 0.92 }));

    // Postes verticales de la nave principal (x in [-4.3, 4.3], z in [-4.3, 3.35], alero y = 2.85)
    for (const x of [-4.25, -1.4, 1.4, 4.25]) {
      addBox(0.11, 2.85, 0.11, metalMat, x, 1.425, -4.25);
    }
    for (const z of [-4.25, -1.7, 0.85, 3.35]) {
      addBox(0.11, 2.85, 0.11, metalMat, -4.25, 1.425, z);
    }
    for (const z of [-4.25, -1.55, 1.55, 3.35]) {
      addBox(0.11, 2.85, 0.11, metalMat, 4.25, 1.425, z);
    }
    for (const x of [-4.25, -1.2, 1.2, 4.25]) {
      addBox(0.11, 2.85, 0.11, metalMat, x, 1.425, 3.35);
    }

    // Zocalos bajos y largueros horizontales
    addBox(8.6, 0.35, 0.14, metalMat, 0, 0.17, -4.25);
    addBox(8.6, 0.09, 0.12, metalMat, 0, 2.85, -4.25);
    addBox(0.14, 0.35, 7.65, metalMat, -4.25, 0.17, -0.45);
    addBox(0.12, 0.09, 7.65, metalMat, -4.25, 2.85, -0.45);
    addBox(3.1, 0.35, 0.14, metalMat, -2.72, 0.17, 3.35);
    addBox(3.1, 0.35, 0.14, metalMat, 2.72, 0.17, 3.35);
    addBox(8.6, 0.09, 0.12, metalMat, 0, 2.85, 3.35);
    addBox(0.12, 0.09, 7.65, metalMat, 4.25, 2.85, -0.45);

    // Paños de vidrio de muros principales
    const northGlass = new T.Mesh(trackGeo(new T.PlaneGeometry(8.5, 2.5)), glassMat);
    northGlass.position.set(0, 1.6, -4.25);
    const westGlass = new T.Mesh(trackGeo(new T.PlaneGeometry(7.6, 2.5)), glassMat);
    westGlass.rotation.y = Math.PI / 2;
    westGlass.position.set(-4.25, 1.6, -0.45);
    const frontLeftGlass = new T.Mesh(trackGeo(new T.PlaneGeometry(3.05, 2.5)), glassMat);
    frontLeftGlass.position.set(-2.72, 1.6, 3.35);
    const frontRightGlass = new T.Mesh(trackGeo(new T.PlaneGeometry(3.05, 2.5)), glassMat);
    frontRightGlass.position.set(2.72, 1.6, 3.35);
    const eastNorthGlass = new T.Mesh(trackGeo(new T.PlaneGeometry(2.7, 2.5)), glassMat);
    eastNorthGlass.rotation.y = Math.PI / 2;
    eastNorthGlass.position.set(4.25, 1.6, -2.9);
    const eastSouthGlass = new T.Mesh(trackGeo(new T.PlaneGeometry(1.8, 2.5)), glassMat);
    eastSouthGlass.rotation.y = Math.PI / 2;
    eastSouthGlass.position.set(4.25, 1.6, 2.45);
    scene.add(northGlass, westGlass, frontLeftGlass, frontRightGlass, eastNorthGlass, eastSouthGlass);

    // Puerta doble de madera calida abierta en la entrada (z = 3.35)
    for (const side of [-1, 1]) {
      const doorPivot = new T.Group();
      doorPivot.position.set(side * 1.18, 0, 3.35);
      doorPivot.rotation.y = side * -1.18; // abiertas hacia el porche
      const leaf = new T.Mesh(trackGeo(new T.BoxGeometry(1.06, 2.42, 0.08)), woodDoorMat);
      leaf.position.set(side * -0.53, 1.24, 0);
      const pane = new T.Mesh(trackGeo(new T.PlaneGeometry(0.68, 1.1)), glassMat);
      pane.position.set(side * -0.53, 1.68, 0.045);
      doorPivot.add(leaf, pane);
      scene.add(doorPivot);
    }

    // Techo a dos aguas (ridge en y = 4.65 a lo largo del eje Z, pendiente hacia -X y +X)
    const halfSpan = 4.35;
    const rise = 1.8;
    const slopeLen = Math.hypot(halfSpan, rise);
    const slopeAngle = Math.atan2(rise, halfSpan);
    addBox(0.12, 0.14, 7.85, metalMat, 0, 4.65, -0.45); // cumbrera central

    for (const side of [-1, 1]) {
      const roofPane = new T.Mesh(trackGeo(new T.PlaneGeometry(slopeLen, 7.8)), glassMat);
      roofPane.rotation.set(-Math.PI / 2, side * slopeAngle, 0);
      roofPane.position.set(side * (halfSpan / 2), 2.85 + rise / 2, -0.45);
      scene.add(roofPane);

      for (const z of [-4.25, -1.7, 0.85, 3.35]) {
        const rafter = new T.Mesh(trackGeo(new T.BoxGeometry(slopeLen, 0.09, 0.09)), metalMat);
        rafter.rotation.z = side * -slopeAngle;
        rafter.position.set(side * (halfSpan / 2), 2.85 + rise / 2, z);
        scene.add(rafter);
      }
    }

    // Triangulos de vidrio en los hastiales norte y sur del techo a dos aguas
    const gableShape = new T.Shape();
    gableShape.moveTo(-halfSpan, 0);
    gableShape.lineTo(halfSpan, 0);
    gableShape.lineTo(0, rise);
    gableShape.closePath();
    const gableGeo = trackGeo(new T.ShapeGeometry(gableShape));
    for (const gz of [-4.25, 3.35]) {
      const gable = new T.Mesh(gableGeo, glassMat);
      gable.position.set(0, 2.85, gz);
      scene.add(gable);
    }

    // Ala lateral: Tunel curvo de cristal (x = 4.3 .. 11.3, z in [-1.8, 1.8])
    const tunnelLen = 7.0;
    const archR = 1.82;
    const archGlass = new T.Mesh(
      trackGeo(new T.CylinderGeometry(archR, archR, tunnelLen, 20, 1, true, 0, Math.PI)),
      glassMat
    );
    archGlass.rotation.set(0, 0, Math.PI / 2);
    archGlass.position.set(7.8, 1.35, 0);
    scene.add(archGlass);

    // Paños bajos rectos del tunel y arcos parabolicos metalicos
    for (const side of [-1, 1]) {
      const lowWall = new T.Mesh(trackGeo(new T.PlaneGeometry(tunnelLen, 1.35)), glassMat);
      lowWall.position.set(7.8, 0.68, side * archR);
      scene.add(lowWall);

      // Jardineras elevadas interiores del tunel
      addBox(6.8, 0.52, 0.72, woodDoorMat, 7.8, 0.26, side * 1.38);
      addBox(6.64, 0.08, 0.58, soilMat, 7.8, 0.53, side * 1.38);
    }

    const archRingGeo = trackGeo(new T.TorusGeometry(archR, 0.055, 6, 22, Math.PI));
    for (let i = 0; i < 6; i++) {
      const ax = 4.35 + (i / 5) * 6.95;
      const rib = new T.Mesh(archRingGeo, metalMat);
      rib.rotation.y = Math.PI / 2;
      rib.position.set(ax, 1.35, 0);
      scene.add(rib);
      addBox(0.08, 1.35, 0.08, metalMat, ax, 0.675, -archR);
      addBox(0.08, 1.35, 0.08, metalMat, ax, 0.675, archR);
    }
    // Cierre acristalado al fondo del tunel (x = 11.3)
    const tunnelEndGlass = new T.Mesh(trackGeo(new T.CircleGeometry(archR, 20, 0, Math.PI)), glassMat);
    tunnelEndGlass.rotation.y = -Math.PI / 2;
    tunnelEndGlass.position.set(11.3, 1.35, 0);
    scene.add(tunnelEndGlass);
    const tunnelLowEnd = new T.Mesh(trackGeo(new T.PlaneGeometry(3.64, 1.35)), glassMat);
    tunnelLowEnd.rotation.y = -Math.PI / 2;
    tunnelLowEnd.position.set(11.3, 0.68, 0);
    scene.add(tunnelLowEnd);

    // 4 Linternas esfericas colgantes (2 en nave principal + 2 en el tunel)
    const lanternPositions = [
      [0.2, 2.75, -2.95, true],
      [-2.1, 2.75, 0.55, false],
      [6.4, 2.55, 0.0, true],
      [9.6, 2.55, 0.0, false],
    ];
    const bulbGeo = trackGeo(new T.SphereGeometry(0.18, 14, 10));
    const capGeo = trackGeo(new T.CylinderGeometry(0.06, 0.11, 0.09, 10));
    const cordGeo = trackGeo(new T.CylinderGeometry(0.015, 0.015, 0.9, 6));

    for (const [lx, ly, lz, hasLight] of lanternPositions) {
      const cord = new T.Mesh(cordGeo, metalMat);
      cord.position.set(lx, ly + 0.48, lz);
      const cap = new T.Mesh(capGeo, metalMat);
      cap.position.set(lx, ly + 0.16, lz);
      const bMat = trackMat(new T.MeshStandardMaterial({
        color: 0xfff3d1,
        emissive: 0xffb35c,
        emissiveIntensity: 0.06,
        roughness: 0.25,
      }));
      lanternBulbMats.push(bMat);
      const bulb = new T.Mesh(bulbGeo, bMat);
      bulb.position.set(lx, ly, lz);
      scene.add(cord, cap, bulb);

      if (hasLight) {
        const pl = new T.PointLight(0xffbe73, 0.0, 9.5, 1.5);
        pl.position.set(lx, ly - 0.12, lz);
        scene.add(pl);
        lanternLights.push(pl);
      }
    }
  }

  // ==================== CAPA 3: ENREDADERAS Y ATMOSFERA ====================

  function buildVinesAndAtmosphere() {
    const stemMat = trackMat(new T.MeshStandardMaterial({ color: 0x2d5a3c, roughness: 0.85 }));
    const vineSpecs = [
      [[-4.22, 0.05, 3.3], [-4.2, 1.5, 2.9], [-4.15, 2.85, 2.1], [-2.5, 3.6, 1.2], [-0.2, 4.5, 0.5]],
      [[4.22, 0.05, 3.3], [4.18, 1.6, 2.6], [3.9, 2.9, 1.5], [1.9, 3.8, -0.5], [0.1, 4.55, -2.5]],
      [[-4.22, 0.05, -4.2], [-3.8, 1.9, -4.15], [-2.2, 2.85, -3.9], [-0.4, 3.7, -3.6], [1.6, 4.1, -3.5]],
      [[4.22, 0.05, -4.2], [3.7, 1.8, -4.1], [2.4, 2.9, -3.8], [0.8, 3.9, -3.2]],
      [[-1.25, 0.05, 3.32], [-1.32, 1.9, 3.30], [-0.6, 2.75, 3.28], [0.6, 2.78, 3.28], [1.3, 1.8, 3.30]],
      [[4.35, 0.1, -1.78], [4.4, 1.8, -1.7], [5.1, 3.0, 0.0], [5.8, 1.8, 1.7]],
      [[7.1, 0.1, -1.78], [7.15, 2.1, -1.55], [7.2, 3.05, 0.0], [7.25, 2.0, 1.65]],
      [[9.9, 0.1, -1.78], [9.95, 2.1, -1.55], [10.0, 3.05, 0.0], [10.05, 1.9, 1.65]],
      // Cortinas colgantes naturales alrededor de la entrada y mesa
      [[-0.85, 2.82, 3.25], [-0.88, 2.25, 3.22], [-0.82, 1.75, 3.26]],
      [[0.92, 2.82, 3.25], [0.95, 2.15, 3.22], [0.90, 1.68, 3.25]],
      [[-0.95, 4.15, -2.9], [-0.92, 3.35, -2.85], [-0.95, 2.65, -2.88]],
      [[1.25, 4.1, -2.9], [1.28, 3.25, -2.85], [1.22, 2.55, -2.88]],
    ];

    const leafPositions = [];
    const flowerPositions = [];

    vineSpecs.forEach((pts, vIdx) => {
      const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)));
      const tubeGeo = trackGeo(new T.TubeGeometry(curve, 16, 0.036, 5, false));
      scene.add(new T.Mesh(tubeGeo, stemMat));

      const leavesPerVine = mobileMode ? 18 : 34;
      for (let i = 0; i < leavesPerVine; i++) {
        const t = i / leavesPerVine;
        const pos = curve.getPointAt(t);
        const jx = Math.sin(i * 12.7 + vIdx) * 0.16;
        const jy = Math.cos(i * 7.3 + vIdx) * 0.12;
        const jz = Math.sin(i * 5.1 - vIdx) * 0.16;
        leafPositions.push({
          x: pos.x + jx,
          y: pos.y + jy,
          z: pos.z + jz,
          rx: (i % 5) * 0.45 - 0.8,
          ry: (i * 1.7 + vIdx) % TAU,
          rz: Math.sin(i + vIdx) * 0.5,
          scale: 0.78 + (i % 4) * 0.22,
          phase: i * 0.45 + vIdx,
          tone: (i + vIdx) % 3,
        });
        if (i % 4 === 1 && pos.y > 1.45) {
          flowerPositions.push({
            x: pos.x + jx * 0.8,
            y: pos.y - 0.11,
            z: pos.z + jz * 0.8,
            scale: 0.75 + (i % 3) * 0.22,
            phase: i * 0.6 + vIdx,
            lilac: (i + vIdx) % 3 !== 0,
          });
        }
      }
    });

    const leafGeo = trackGeo(createLeafGeometry());
    const leafMat = trackMat(new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      side: T.DoubleSide,
    }));
    leafInstanced = new T.InstancedMesh(leafGeo, leafMat, leafPositions.length);
    const greenTones = [new T.Color(0x15803d), new T.Color(0x4d7c5b), new T.Color(0x84cc16)];
    leafPositions.forEach((lf, idx) => {
      tempDummy.position.set(lf.x, lf.y, lf.z);
      tempDummy.rotation.set(lf.rx, lf.ry, lf.rz);
      tempDummy.scale.setScalar(lf.scale);
      tempDummy.updateMatrix();
      leafInstanced.setMatrixAt(idx, tempDummy.matrix);
      leafInstanced.setColorAt(idx, greenTones[lf.tone]);
      leafAnimData.push(lf);
    });
    leafInstanced.instanceMatrix.needsUpdate = true;
    if (leafInstanced.instanceColor) leafInstanced.instanceColor.needsUpdate = true;
    scene.add(leafInstanced);

    if (flowerPositions.length > 0) {
      const flGeo = trackGeo(new T.DodecahedronGeometry(0.065, 0));
      const flMat = trackMat(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48 }));
      hangingFlowerInstanced = new T.InstancedMesh(flGeo, flMat, flowerPositions.length);
      const lilacCol = new T.Color(0xd8b4fe);
      const whiteCol = new T.Color(0xf8fafc);
      flowerPositions.forEach((fl, idx) => {
        tempDummy.position.set(fl.x, fl.y, fl.z);
        tempDummy.rotation.set(0, idx * 0.7, 0);
        tempDummy.scale.set(fl.scale, fl.scale * 1.45, fl.scale);
        tempDummy.updateMatrix();
        hangingFlowerInstanced.setMatrixAt(idx, tempDummy.matrix);
        hangingFlowerInstanced.setColorAt(idx, fl.lilac ? lilacCol : whiteCol);
        hangingFlowerAnimData.push(fl);
      });
      hangingFlowerInstanced.instanceMatrix.needsUpdate = true;
      if (hangingFlowerInstanced.instanceColor) hangingFlowerInstanced.instanceColor.needsUpdate = true;
      scene.add(hangingFlowerInstanced);
    }

    const glowTex = trackTex(createGlowTexture());
    // Polen dorado en rayos de sol (dia/atardecer)
    const pollenCount = mobileMode ? 55 : 110;
    const pollenPos = new Float32Array(pollenCount * 3);
    for (let i = 0; i < pollenPos.length; i += 3) {
      pollenPos[i] = -3.8 + Math.random() * 14.5;
      pollenPos[i + 1] = 0.5 + Math.random() * 3.4;
      pollenPos[i + 2] = -3.8 + Math.random() * 8.2;
    }
    const pollenGeo = trackGeo(new T.BufferGeometry());
    pollenGeo.setAttribute('position', new T.BufferAttribute(pollenPos, 3));
    pollenPoints = new T.Points(pollenGeo, trackMat(new T.PointsMaterial({
      color: 0xfef08a,
      size: 0.06,
      transparent: true,
      opacity: 0.65,
    })));
    scene.add(pollenPoints);

    // Luciernagas nocturnas
    const fireCount = mobileMode ? 36 : 75;
    const firePos = new Float32Array(fireCount * 3);
    for (let i = 0; i < firePos.length; i += 3) {
      firePos[i] = -5.5 + Math.random() * 17.5;
      firePos[i + 1] = 0.2 + Math.random() * 2.8;
      firePos[i + 2] = -5.5 + Math.random() * 11.5;
    }
    const fireGeo = trackGeo(new T.BufferGeometry());
    fireGeo.setAttribute('position', new T.BufferAttribute(firePos, 3));
    fireflyPoints = new T.Points(fireGeo, trackMat(new T.PointsMaterial({
      map: glowTex,
      color: 0xfde047,
      size: 0.22,
      transparent: true,
      opacity: 0.0,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })));
    scene.add(fireflyPoints);

    // Estrellas sutiles nocturnas en el cielo
    const starPos = new Float32Array(120 * 3);
    for (let i = 0; i < starPos.length; i += 3) {
      starPos[i] = -26 + Math.random() * 56;
      starPos[i + 1] = 12 + Math.random() * 14;
      starPos[i + 2] = -26 + Math.random() * 52;
    }
    const starGeo = trackGeo(new T.BufferGeometry());
    starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3));
    starsPoints = new T.Points(starGeo, trackMat(new T.PointsMaterial({
      color: 0xe0f2fe,
      size: 0.16,
      transparent: true,
      opacity: 0.0,
    })));
    scene.add(starsPoints);
  }

  // ==================== CAPA 4: FLORES, INSUMOS, TOCADISCOS, TITA Y CARTA ====================

  function createFlowerStageMesh(speciesId, stage) {
    const g = new T.Group();
    if (!speciesId || stage <= 0) return g;
    const sp = GARDEN_SPECIES[speciesId];
    if (!sp) return g;

    const leafMat = trackMat(new T.MeshStandardMaterial({ color: sp.leafHex, roughness: 0.65 }));
    const petalMat = trackMat(new T.MeshStandardMaterial({ color: sp.colorHex, roughness: 0.42 }));
    const accentMat = trackMat(new T.MeshStandardMaterial({ color: sp.accentHex, roughness: 0.45 }));

    if (speciesId === 'cactus') {
      const h = stage === 1 ? 0.14 : stage === 2 ? 0.25 : 0.34;
      const body = new T.Mesh(trackGeo(new T.CylinderGeometry(0.065, 0.075, h, 9)), leafMat);
      body.position.y = h / 2;
      const cap = new T.Mesh(trackGeo(new T.SphereGeometry(0.065, 9, 6)), leafMat);
      cap.position.y = h;
      g.add(body, cap);
      if (stage >= 2) {
        const arm = new T.Mesh(trackGeo(new T.CylinderGeometry(0.032, 0.035, 0.12, 7)), leafMat);
        arm.position.set(0.075, h * 0.62, 0);
        arm.rotation.z = -0.65;
        g.add(arm);
      }
      if (stage >= 3) {
        const fl = new T.Mesh(trackGeo(new T.DodecahedronGeometry(0.055, 0)), accentMat);
        fl.position.y = h + 0.08;
        g.add(fl);
      }
      return g;
    }

    // Etapa 1: brote verde tierno
    if (stage === 1) {
      const stem = new T.Mesh(trackGeo(new T.CylinderGeometry(0.012, 0.015, 0.11, 6)), leafMat);
      stem.position.y = 0.055;
      g.add(stem);
      for (const s of [-1, 1]) {
        const cot = new T.Mesh(trackGeo(new T.SphereGeometry(0.032, 6, 5)), leafMat);
        cot.scale.set(1.4, 0.45, 0.8);
        cot.position.set(s * 0.035, 0.11, 0);
        cot.rotation.z = s * -0.4;
        g.add(cot);
      }
      return g;
    }

    // Etapas 2 y 3: tallo, hojas y capullo / floracion
    const stemH = speciesId === 'sunflower' ? (stage === 2 ? 0.34 : 0.56) : (stage === 2 ? 0.24 : 0.36);
    const stem = new T.Mesh(trackGeo(new T.CylinderGeometry(0.014, 0.018, stemH, 7)), leafMat);
    stem.position.y = stemH / 2;
    g.add(stem);

    for (const [side, ly] of [[-1, stemH * 0.38], [1, stemH * 0.62]]) {
      const leaf = new T.Mesh(trackGeo(new T.SphereGeometry(0.05, 6, 5)), leafMat);
      leaf.scale.set(1.55, 0.28, 0.85);
      leaf.position.set(side * 0.06, ly, 0);
      leaf.rotation.z = side * -0.45;
      g.add(leaf);
    }

    if (stage === 2) {
      const bud = new T.Mesh(trackGeo(new T.ConeGeometry(0.045, 0.09, 7)), petalMat);
      bud.position.y = stemH + 0.04;
      g.add(bud);
      return g;
    }

    // Etapa 3: Floracion completa especifica por especie
    if (speciesId === 'rose') {
      const core = new T.Mesh(trackGeo(new T.DodecahedronGeometry(0.055, 0)), accentMat);
      core.position.y = stemH + 0.04;
      g.add(core);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const p = new T.Mesh(trackGeo(new T.SphereGeometry(0.045, 6, 5)), petalMat);
        p.scale.set(1.0, 1.15, 0.42);
        p.position.set(Math.cos(a) * 0.045, stemH + 0.04, Math.sin(a) * 0.045);
        p.rotation.y = -a + Math.PI / 2;
        g.add(p);
      }
    } else if (speciesId === 'tulip') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const cup = new T.Mesh(trackGeo(new T.SphereGeometry(0.042, 6, 5)), i % 2 ? petalMat : accentMat);
        cup.scale.set(0.85, 1.55, 0.35);
        cup.position.set(Math.cos(a) * 0.034, stemH + 0.055, Math.sin(a) * 0.034);
        cup.rotation.y = -a + Math.PI / 2;
        cup.rotation.x = 0.24;
        g.add(cup);
      }
    } else if (speciesId === 'sunflower') {
      const head = new T.Group();
      head.position.set(0, stemH + 0.04, 0.02);
      head.rotation.x = -0.35;
      const disk = new T.Mesh(trackGeo(new T.CylinderGeometry(0.075, 0.075, 0.032, 12)), accentMat);
      disk.rotation.x = Math.PI / 2;
      head.add(disk);
      const rayGeo = trackGeo(new T.SphereGeometry(0.028, 5, 4));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        const ray = new T.Mesh(rayGeo, petalMat);
        ray.scale.set(0.55, 1.65, 0.3);
        ray.position.set(Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0);
        ray.rotation.z = a - Math.PI / 2;
        head.add(ray);
      }
      g.add(head);
    } else if (speciesId === 'orchid') {
      for (let b = 0; b < 3; b++) {
        const by = stemH - 0.04 + b * 0.075;
        const bz = 0.025 * (b + 1);
        const bloom = new T.Group();
        bloom.position.set((b - 1) * 0.035, by, bz);
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * TAU;
          const pet = new T.Mesh(trackGeo(new T.SphereGeometry(0.032, 5, 5)), p % 2 ? accentMat : petalMat);
          pet.scale.set(1.15, 0.85, 0.35);
          pet.position.set(Math.cos(a) * 0.032, Math.sin(a) * 0.032, 0);
          bloom.add(pet);
        }
        g.add(bloom);
      }
    }

    return g;
  }

  function syncPlotVisual(plotData) {
    const vis = plotVisuals.get(plotData.id);
    if (!vis) return;
    const pal = POT_PALETTE[plotData.potStyle] || POT_PALETTE.terracotta;
    vis.potMat.color.setHex(pal.body);
    vis.rimMat.color.setHex(pal.rim);
    vis.soilMesh.visible = Boolean(plotData.hasSoil);

    while (vis.flowerMount.children.length > 0) {
      vis.flowerMount.remove(vis.flowerMount.children[0]);
    }
    if (plotData.species && plotData.stage > 0) {
      const fl = createFlowerStageMesh(plotData.species, plotData.stage);
      vis.flowerMount.add(fl);
    }
  }

  function refreshAllPlotsFromState() {
    const plots = getSharedState().garden3d.plots;
    for (const p of plots) {
      syncPlotVisual(p);
    }
  }

  function buildInteractiveZones(woodTex, soilTex) {
    const woodMat = trackMat(new T.MeshStandardMaterial({ map: woodTex, roughness: 0.72 }));
    const soilMat = trackMat(new T.MeshStandardMaterial({ map: soilTex, roughness: 0.94 }));
    const metalMat = trackMat(new T.MeshStandardMaterial({ color: 0x64748b, roughness: 0.36, metalness: 0.65 }));

    // 1. Estacion de jardineria (mesa de trabajo oeste + repisa + saco tierra + regadera + pila macetas + 5 semillas)
    addBox(1.15, 0.88, 3.45, woodMat, -3.55, 0.44, 0.0);
    // Saco de tierra fertil
    const sackGroup = new T.Group();
    sackGroup.position.set(-3.45, 0, 2.22);
    const sackMat = trackMat(new T.MeshStandardMaterial({ color: 0xb68d5c, roughness: 0.9 }));
    const sack = new T.Mesh(trackGeo(new T.CylinderGeometry(0.28, 0.32, 0.56, 12)), sackMat);
    sack.position.y = 0.28;
    const sackSoil = new T.Mesh(trackGeo(new T.SphereGeometry(0.26, 10, 6)), soilMat);
    sackSoil.scale.set(1, 0.45, 1);
    sackSoil.position.y = 0.55;
    sackGroup.add(sack, sackSoil);
    scene.add(sackGroup);
    registerInteractive(sack, 'tool_soil');
    registerInteractive(sackSoil, 'tool_soil');

    // Regadera metalica vintage
    const canGroup = new T.Group();
    canGroup.position.set(-3.22, 0.88, -1.25);
    const canBody = new T.Mesh(trackGeo(new T.CylinderGeometry(0.11, 0.13, 0.24, 12)), metalMat);
    canBody.position.y = 0.12;
    const canSpout = new T.Mesh(trackGeo(new T.CylinderGeometry(0.018, 0.032, 0.26, 8)), metalMat);
    canSpout.position.set(0.14, 0.17, 0);
    canSpout.rotation.z = -0.82;
    const canHandle = new T.Mesh(trackGeo(new T.TorusGeometry(0.09, 0.016, 6, 12, Math.PI * 1.2)), metalMat);
    canHandle.position.set(-0.1, 0.16, 0);
    canHandle.rotation.z = Math.PI * 0.4;
    canGroup.add(canBody, canSpout, canHandle);
    scene.add(canGroup);
    registerInteractive(canBody, 'tool_water');
    registerInteractive(canSpout, 'tool_water');

    // Pila de macetas de terracota y ceramica
    const stackGroup = new T.Group();
    stackGroup.position.set(-3.55, 0, -2.25);
    [0xc8643c, 0xf5efe6, 0xbae6fd].forEach((hex, idx) => {
      const m = new T.Mesh(
        trackGeo(new T.CylinderGeometry(0.16, 0.12, 0.22, 12)),
        trackMat(new T.MeshStandardMaterial({ color: hex, roughness: 0.72 }))
      );
      m.position.y = 0.11 + idx * 0.14;
      stackGroup.add(m);
      registerInteractive(m, 'pot_stack');
    });
    scene.add(stackGroup);

    // 5 paquetes ilustrados de semillas sobre cajon de madera
    addBox(0.32, 0.08, 1.95, woodMat, -3.20, 0.90, 0.25);
    for (const prop of GARDEN_PROPS) {
      if (prop.kind !== 'seed') continue;
      const sp = GARDEN_SPECIES[prop.species];
      const tex = trackTex(createSeedPacketTexture(sp));
      const pkt = new T.Mesh(
        trackGeo(new T.BoxGeometry(0.16, 0.21, 0.03)),
        trackMat(new T.MeshStandardMaterial({ map: tex, roughness: 0.55 }))
      );
      pkt.position.set(prop.x, prop.y + 0.06, prop.z);
      pkt.rotation.y = Math.PI / 2;
      pkt.rotation.x = -0.22;
      scene.add(pkt);
      registerInteractive(pkt, prop.id);
    }

    // 12 macetas / parcelas en 3D
    const potGeo = trackGeo(new T.CylinderGeometry(0.16, 0.12, 0.22, 12));
    const rimGeo = trackGeo(new T.TorusGeometry(0.16, 0.024, 6, 14));
    const soilDiscGeo = trackGeo(new T.CylinderGeometry(0.145, 0.145, 0.05, 12));

    for (const slot of GARDEN_PLOT_SLOTS) {
      const potGroup = new T.Group();
      potGroup.position.set(slot.x, slot.y - 0.04, slot.z);

      const potMat = trackMat(new T.MeshStandardMaterial({ color: POT_PALETTE.terracotta.body, roughness: 0.72 }));
      const rimMat = trackMat(new T.MeshStandardMaterial({ color: POT_PALETTE.terracotta.rim, roughness: 0.72 }));
      const potMesh = new T.Mesh(potGeo, potMat);
      potMesh.position.y = 0.11;
      const rimMesh = new T.Mesh(rimGeo, rimMat);
      rimMesh.rotation.x = Math.PI / 2;
      rimMesh.position.y = 0.215;

      const soilMesh = new T.Mesh(soilDiscGeo, soilMat);
      soilMesh.position.y = 0.205;
      soilMesh.visible = false;

      const flowerMount = new T.Group();
      flowerMount.position.y = 0.22;

      const hitMesh = new T.Mesh(
        trackGeo(new T.CylinderGeometry(0.22, 0.20, 0.65, 8)),
        trackMat(new T.MeshBasicMaterial({ visible: false }))
      );
      hitMesh.position.y = 0.34;

      potGroup.add(potMesh, rimMesh, soilMesh, flowerMount, hitMesh);
      scene.add(potGroup);
      registerInteractive(potMesh, slot.id);
      registerInteractive(hitMesh, slot.id);

      plotVisuals.set(slot.id, {
        slot,
        group: potGroup,
        potMat,
        rimMat,
        soilMesh,
        flowerMount,
      });
    }

    // 2. Tocadiscos 3D interactivo (esquina noroeste)
    const cabinetMat = trackMat(new T.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.52 }));
    addBox(1.85, 0.82, 0.92, cabinetMat, -3.05, 0.41, -3.55);
    const ttBase = addBox(0.76, 0.10, 0.62, trackMat(new T.MeshStandardMaterial({ color: 0x5c341d, roughness: 0.42 })), -3.05, 0.87, -3.55);
    registerInteractive(ttBase, 'turntable');

    const platter = new T.Mesh(
      trackGeo(new T.CylinderGeometry(0.25, 0.25, 0.025, 24)),
      trackMat(new T.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.25 }))
    );
    platter.position.set(-3.12, 0.93, -3.55);
    scene.add(platter);

    turntableVinyl = new T.Group();
    turntableVinyl.position.set(-3.12, 0.95, -3.55);
    const disc = new T.Mesh(
      trackGeo(new T.CylinderGeometry(0.23, 0.23, 0.012, 28)),
      trackMat(new T.MeshStandardMaterial({ color: 0x111827, roughness: 0.28, metalness: 0.35 }))
    );
    turntableLabelMat = trackMat(new T.MeshBasicMaterial({ color: 0xffffff }));
    turntableLabelMesh = new T.Mesh(trackGeo(new T.CircleGeometry(0.095, 20)), turntableLabelMat);
    turntableLabelMesh.rotation.x = -Math.PI / 2;
    turntableLabelMesh.position.y = 0.008;
    turntableVinyl.add(disc, turntableLabelMesh);
    scene.add(turntableVinyl);
    registerInteractive(disc, 'turntable');

    turntableArmPivot = new T.Group();
    turntableArmPivot.position.set(-2.76, 0.96, -3.76);
    const armRod = new T.Mesh(trackGeo(new T.CylinderGeometry(0.009, 0.009, 0.34, 8)), metalMat);
    armRod.rotation.x = Math.PI / 2;
    armRod.position.set(0, 0.02, 0.17);
    const stylusHead = addBox(0.032, 0.022, 0.048, metalMat, 0, 0.012, 0.34, turntableArmPivot);
    void stylusHead;
    turntableArmPivot.add(armRod);
    scene.add(turntableArmPivot);

    // 3. Tita (perrita mestiza ~6 kg, ~32 cm altura al lomo)
    titaGroup = new T.Group();
    const furCream = trackMat(new T.MeshStandardMaterial({ color: 0xf4cfa4, roughness: 0.78 }));
    const furCinnamon = trackMat(new T.MeshStandardMaterial({ color: 0xc68b59, roughness: 0.78 }));
    const darkMat = trackMat(new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 }));
    const collarMat = trackMat(new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.45 }));
    const tagMat = trackMat(new T.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.25 }));

    const torso = new T.Mesh(trackGeo(new T.CapsuleGeometry(0.11, 0.24, 6, 10)), furCream);
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.24, 0);

    const headGroup = new T.Group();
    headGroup.position.set(0, 0.34, 0.19);
    const skull = new T.Mesh(trackGeo(new T.SphereGeometry(0.105, 10, 8)), furCream);
    const snout = new T.Mesh(trackGeo(new T.SphereGeometry(0.055, 8, 6)), furCinnamon);
    snout.scale.set(0.9, 0.75, 1.25);
    snout.position.set(0, -0.02, 0.09);
    const nose = new T.Mesh(trackGeo(new T.SphereGeometry(0.018, 6, 6)), darkMat);
    nose.position.set(0, 0.0, 0.145);
    for (const s of [-1, 1]) {
      const eye = new T.Mesh(trackGeo(new T.SphereGeometry(0.015, 6, 6)), darkMat);
      eye.position.set(s * 0.045, 0.025, 0.085);
      const ear = new T.Mesh(trackGeo(new T.BoxGeometry(0.045, 0.11, 0.055)), furCinnamon);
      ear.position.set(s * 0.095, 0.01, -0.01);
      ear.rotation.z = s * -0.28;
      headGroup.add(eye, ear);
    }
    headGroup.add(skull, snout, nose);

    const collar = new T.Mesh(trackGeo(new T.TorusGeometry(0.085, 0.016, 6, 14)), collarMat);
    collar.rotation.x = Math.PI / 2.4;
    collar.position.set(0, 0.29, 0.13);
    const tag = new T.Mesh(trackGeo(new T.SphereGeometry(0.022, 6, 6)), tagMat);
    tag.position.set(0, 0.23, 0.21);

    const legGeo = trackGeo(new T.CylinderGeometry(0.026, 0.022, 0.16, 8));
    const legs = [];
    for (const [lx, lz] of [[-0.065, 0.11], [0.065, 0.11], [-0.065, -0.11], [0.065, -0.11]]) {
      const leg = new T.Mesh(legGeo, furCinnamon);
      leg.position.set(lx, 0.09, lz);
      titaGroup.add(leg);
      legs.push(leg);
    }

    const tailPivot = new T.Group();
    tailPivot.position.set(0, 0.27, -0.17);
    const tail = new T.Mesh(trackGeo(new T.CapsuleGeometry(0.022, 0.12, 4, 8)), furCinnamon);
    tail.rotation.x = -0.65;
    tail.position.set(0, 0.06, -0.05);
    tailPivot.add(tail);

    titaGroup.add(torso, headGroup, collar, tag, tailPivot);
    scene.add(titaGroup);
    registerInteractive(torso, 'tita');
    registerInteractive(skull, 'tita');
    titaParts = { torso, headGroup, legs, tailPivot, stlMesh: null };

    // Reemplazo asincrono con el modelo STL tricolor articulado de Tita (images/sprites/dog-pixel.stl)
    fetch('images/sprites/dog-pixel.stl')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf || !scene || !titaGroup) return;
        const parsed = parseBinarySTL(buf);
        if (!parsed) return;
        const stlMat = trackMat(new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.78,
          metalness: 0.04,
        }));
        while (titaGroup.children.length > 0) {
          titaGroup.remove(titaGroup.children[0]);
        }

        const rig = new T.Group();
        trackGeo(parsed.bodyGeo);
        const bodyMesh = new T.Mesh(parsed.bodyGeo, stlMat);
        rig.add(bodyMesh);
        registerInteractive(bodyMesh, 'tita');

        const stlLegs = parsed.legs.map((leg) => {
          trackGeo(leg.geo);
          const pivot = new T.Group();
          pivot.position.set(...leg.pivot);
          const mesh = new T.Mesh(leg.geo, stlMat);
          pivot.add(mesh);
          rig.add(pivot);
          registerInteractive(mesh, 'tita');
          return { pivot, phaseSign: leg.phaseSign, isBack: leg.isBack };
        });

        let stlTail = null;
        if (parsed.tail) {
          trackGeo(parsed.tail.geo);
          stlTail = new T.Group();
          stlTail.position.set(...parsed.tail.pivot);
          const tailMesh = new T.Mesh(parsed.tail.geo, stlMat);
          stlTail.add(tailMesh);
          rig.add(stlTail);
        }

        titaGroup.add(rig);
        titaParts = { stlRig: rig, stlLegs, stlTail };
      })
      .catch(() => {
        // Mantiene el respaldo procedural si falla la lectura local
      });

    // 4. La Mesa de la Nota Romantica (bajo lampara colgante, con cancha y sobre sellado)
    const tableGroup = new T.Group();
    tableGroup.position.set(0.2, 0, -3.05);
    const tableTop = new T.Mesh(trackGeo(new T.CylinderGeometry(0.68, 0.68, 0.06, 24)), woodMat);
    tableTop.position.y = 0.78;
    const tablePed = new T.Mesh(trackGeo(new T.CylinderGeometry(0.08, 0.14, 0.76, 12)), cabinetMat);
    tablePed.position.y = 0.38;
    const tableFoot = new T.Mesh(trackGeo(new T.CylinderGeometry(0.32, 0.35, 0.05, 16)), cabinetMat);
    tableFoot.position.y = 0.025;
    // Silla acogedora junto a la mesa
    addBox(0.42, 0.05, 0.42, cabinetMat, -0.78, 0.44, 0.05, tableGroup);
    addBox(0.06, 0.44, 0.42, cabinetMat, -0.96, 0.66, 0.05, tableGroup);
    for (const [cx, cz] of [[-0.95, -0.12], [-0.95, 0.22], [-0.61, -0.12], [-0.61, 0.22]]) {
      addBox(0.05, 0.44, 0.05, cabinetMat, cx, 0.22, cz, tableGroup);
    }

    // Tazon con cancha dorada y mantequilla
    const bowlMat = trackMat(new T.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.35 }));
    const bowl = new T.Mesh(trackGeo(new T.CylinderGeometry(0.13, 0.08, 0.09, 14)), bowlMat);
    bowl.position.set(-0.22, 0.85, -0.12);
    tableGroup.add(bowl);
    const cornMat = trackMat(new T.MeshStandardMaterial({ color: 0xfde047, roughness: 0.55 }));
    for (let k = 0; k < 12; k++) {
      const a = k * 0.9;
      const r = (k % 3) * 0.032;
      const kernel = new T.Mesh(trackGeo(new T.SphereGeometry(0.024, 5, 5)), cornMat);
      kernel.position.set(-0.22 + Math.cos(a) * r, 0.89 + (k % 2) * 0.015, -0.12 + Math.sin(a) * r);
      tableGroup.add(kernel);
    }

    // Sobre color crema con sello lacrado rojo
    const envMat = trackMat(new T.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65 }));
    const envelope = new T.Mesh(trackGeo(new T.BoxGeometry(0.28, 0.018, 0.20)), envMat);
    envelope.position.set(0.14, 0.825, 0.10);
    envelope.rotation.y = 0.18;
    const seal = new T.Mesh(
      trackGeo(new T.CylinderGeometry(0.032, 0.032, 0.014, 12)),
      trackMat(new T.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32 }))
    );
    seal.position.set(0.14, 0.838, 0.10);
    tableGroup.add(tableTop, tablePed, tableFoot, envelope, seal);
    scene.add(tableGroup);
    registerInteractive(envelope, 'love_letter');
    registerInteractive(seal, 'love_letter');
    registerInteractive(tableTop, 'love_letter');

    // Letrero de salida al Santuario en el porche frontal
    const signPost = addBox(0.07, 1.0, 0.07, cabinetMat, 1.55, 0.5, 4.95);
    const signBoard = addBox(0.55, 0.24, 0.06, woodMat, 1.55, 1.02, 4.95);
    registerInteractive(signPost, 'exit_door');
    registerInteractive(signBoard, 'exit_door');
  }

  function updateTurntableArt(recordId) {
    const track = music.resolveVinylTrack(recordId);
    if (!turntableLabelMat) return;
    const isQueen = track.id === 'spread-your-wings' || track.id === 'under-pressure';
    if (isQueen && queenVinylTex) {
      turntableLabelMat.map = queenVinylTex;
      turntableLabelMat.needsUpdate = true;
      return;
    }
    if (!labelTexCache.has(track.id)) {
      const rec = GARDEN_RECORDS.find((r) => r.id === track.id) || GARDEN_RECORDS[0];
      labelTexCache.set(track.id, trackTex(createVinylLabelTexture(rec)));
    }
    turntableLabelMat.map = labelTexCache.get(track.id);
    turntableLabelMat.needsUpdate = true;
  }

  function spawnBurst(x, y, z, colorHex, count = 10, kind = 'sparkle') {
    const geo = trackGeo(new T.SphereGeometry(kind === 'drop' ? 0.018 : 0.024, 6, 5));
    const mat = trackMat(new T.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 }));
    for (let i = 0; i < count; i++) {
      const m = new T.Mesh(geo, mat);
      m.position.set(
        x + (Math.random() - 0.5) * 0.22,
        y + (kind === 'drop' ? 0.35 + Math.random() * 0.22 : 0.1 + Math.random() * 0.15),
        z + (Math.random() - 0.5) * 0.22
      );
      scene.add(m);
      burstParticles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 0.45,
        vy: kind === 'drop' ? -0.9 - Math.random() * 0.6 : 0.45 + Math.random() * 0.65,
        vz: (Math.random() - 0.5) * 0.45,
        life: 0.85,
        maxLife: 0.85,
      });
    }
  }

  // ==================== ILUMINACION DINAMICA ====================

  function applyLightingValues(p) {
    if (!scene) return;
    scene.background.setHex(p.bgHex);
    scene.fog.color.setHex(p.fogHex);
    if (hemiLight) {
      hemiLight.color.setHex(p.hemiSkyHex);
      hemiLight.groundColor.setHex(p.hemiGroundHex);
      hemiLight.intensity = p.hemiIntensity;
    }
    if (dirLight) {
      dirLight.color.setHex(p.dirColorHex);
      dirLight.intensity = p.dirIntensity;
      dirLight.position.set(...p.dirPos);
    }
    if (waterMat) {
      waterMat.color.setHex(p.waterHex);
      waterMat.emissive.setHex(p.waterEmissiveHex);
      waterMat.opacity = p.waterOpacity;
    }
    for (const pl of lanternLights) pl.intensity = p.lanternIntensity;
    for (const bm of lanternBulbMats) bm.emissiveIntensity = p.lanternEmissive;
    if (fireflyPoints) fireflyPoints.material.opacity = p.fireflyOpacity;
    if (pollenPoints) pollenPoints.material.opacity = p.pollenOpacity;
    if (starsPoints) starsPoints.material.opacity = p.id === 'night' ? 0.82 : 0.0;
    if (bloomPass) bloomPass.strength = p.bloomStrength;
  }

  function startLightingTransition(targetMode) {
    const nextPreset = GARDEN_TIME_PRESETS[targetMode] || GARDEN_TIME_PRESETS.day;
    const prevPreset = GARDEN_TIME_PRESETS[currentLightMode] || GARDEN_TIME_PRESETS.day;
    currentLightMode = nextPreset.id;
    lightTransition = {
      elapsed: 0,
      duration: GARDEN_CONFIG.LIGHT_TRANSITION_S,
      from: prevPreset,
      to: nextPreset,
    };
  }

  function stepLightingTransition(dt) {
    if (!lightTransition || !scene) return;
    lightTransition.elapsed = Math.min(lightTransition.duration, lightTransition.elapsed + dt);
    const t = smoothstep(lightTransition.elapsed / lightTransition.duration);
    const a = lightTransition.from;
    const b = lightTransition.to;

    colorA.setHex(a.bgHex);
    colorB.setHex(b.bgHex);
    scene.background.copy(colorA).lerp(colorB, t);

    colorA.setHex(a.fogHex);
    colorB.setHex(b.fogHex);
    scene.fog.color.copy(colorA).lerp(colorB, t);

    if (hemiLight) {
      colorA.setHex(a.hemiSkyHex);
      colorB.setHex(b.hemiSkyHex);
      hemiLight.color.copy(colorA).lerp(colorB, t);
      colorA.setHex(a.hemiGroundHex);
      colorB.setHex(b.hemiGroundHex);
      hemiLight.groundColor.copy(colorA).lerp(colorB, t);
      hemiLight.intensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t;
    }
    if (dirLight) {
      colorA.setHex(a.dirColorHex);
      colorB.setHex(b.dirColorHex);
      dirLight.color.copy(colorA).lerp(colorB, t);
      dirLight.intensity = a.dirIntensity + (b.dirIntensity - a.dirIntensity) * t;
      dirLight.position.set(
        a.dirPos[0] + (b.dirPos[0] - a.dirPos[0]) * t,
        a.dirPos[1] + (b.dirPos[1] - a.dirPos[1]) * t,
        a.dirPos[2] + (b.dirPos[2] - a.dirPos[2]) * t
      );
    }
    if (waterMat) {
      colorA.setHex(a.waterHex);
      colorB.setHex(b.waterHex);
      waterMat.color.copy(colorA).lerp(colorB, t);
      colorA.setHex(a.waterEmissiveHex);
      colorB.setHex(b.waterEmissiveHex);
      waterMat.emissive.copy(colorA).lerp(colorB, t);
      waterMat.opacity = a.waterOpacity + (b.waterOpacity - a.waterOpacity) * t;
    }
    const lanI = a.lanternIntensity + (b.lanternIntensity - a.lanternIntensity) * t;
    const lanE = a.lanternEmissive + (b.lanternEmissive - a.lanternEmissive) * t;
    for (const pl of lanternLights) pl.intensity = lanI;
    for (const bm of lanternBulbMats) bm.emissiveIntensity = lanE;
    if (fireflyPoints) fireflyPoints.material.opacity = a.fireflyOpacity + (b.fireflyOpacity - a.fireflyOpacity) * t;
    if (pollenPoints) pollenPoints.material.opacity = a.pollenOpacity + (b.pollenOpacity - a.pollenOpacity) * t;
    if (starsPoints) starsPoints.material.opacity = (a.id === 'night' ? 0.82 : 0) * (1 - t) + (b.id === 'night' ? 0.82 : 0) * t;
    if (bloomPass) bloomPass.strength = a.bloomStrength + (b.bloomStrength - a.bloomStrength) * t;

    if (lightTransition.elapsed >= lightTransition.duration) {
      lightTransition = null;
    }
  }

  // ==================== INTERACCION Y MODALES ====================

  function syncHudUi() {
    const g = getSharedState().garden3d;
    const bloomedCount = g.plots.filter((p) => p.stage >= 3).length;
    const plantedCount = g.plots.filter((p) => Boolean(p.species)).length;

    const progressEl = document.getElementById('garden-progress-pill');
    if (progressEl) {
      progressEl.textContent = `🌿 ${bloomedCount}/12 florecidas · ${plantedCount}/12 sembradas`;
    }

    document.querySelectorAll('[data-garden-time]').forEach((btn) => {
      const activeTime = btn.dataset.gardenTime === g.timeOfDay;
      btn.classList.toggle('active', activeTime);
      btn.setAttribute('aria-pressed', String(activeTime));
    });

    document.querySelectorAll('[data-garden-tool]').forEach((btn) => {
      const activeTool = btn.dataset.gardenTool === g.selectedTool;
      btn.classList.toggle('active', activeTool);
      btn.setAttribute('aria-pressed', String(activeTool));
    });

    const recordBtn = document.getElementById('garden-vinyl-btn');
    if (recordBtn) {
      const track = music.resolveVinylTrack(g.activeRecord);
      recordBtn.textContent = `💿 ${track.shortLabel}`;
    }

    document.querySelectorAll('[data-garden-record]').forEach((btn) => {
      const isCur = btn.dataset.gardenRecord === music.resolveVinylTrack(g.activeRecord).id;
      btn.classList.toggle('active', isCur);
      btn.setAttribute('aria-pressed', String(isCur));
    });
  }

  function setTimeOfDay(mode) {
    const next = setGardenTimeOfDay(mode);
    startLightingTransition(next);
    syncHudUi();
    callbacks.onDialogue?.('Vivero Acuático 3D', `Ambiente cambiado a ${GARDEN_TIME_PRESETS[next].label}.`, 2.4);
  }

  function selectTool(toolId) {
    const cur = getSharedState().garden3d.selectedTool;
    const next = cur === toolId ? null : toolId;
    setGardenSelectedTool(next);
    syncHudUi();
    if (next === 'soil') {
      music.playSoilSfx();
      callbacks.onDialogue?.('Saco de Tierra Fértil 🪴', 'Tierra seleccionada. Toca cualquier maceta vacía para llenarla.', 3.2);
    } else if (next === 'water') {
      music.playWaterSfx();
      callbacks.onDialogue?.('Regadera Vintage 🚿', 'Regadera lista. Toca tus brotes sembrados para hacerlos crecer.', 3.2);
    } else if (next?.startsWith('seed:')) {
      const sp = GARDEN_SPECIES[next.slice(5)];
      music.playPlantSeedSfx();
      callbacks.onDialogue?.(`Semillas de ${sp.name} ${sp.emoji}`, `Seleccionadas. Toca una maceta con tierra para sembrar ${sp.name}.`, 3.2);
    }
  }

  function selectRecord(recordId) {
    const track = music.resolveVinylTrack(recordId);
    setGardenActiveRecord(track.id);
    music.playVinylClickSfx();
    music.playVinylTrack(track.id);
    updateTurntableArt(track.id);
    syncHudUi();
    callbacks.onDialogue?.('Tocadiscos 💿', `Reproduciendo: ${track.label}.`, 3.6);
  }

  function toggleAudio() {
    if (music.getState().playing) {
      music.pause();
    } else {
      const rec = getSharedState().garden3d.activeRecord;
      music.playVinylTrack(rec);
    }
    syncHudUi();
  }

  function openVinylModal() {
    vinylModalOpen = true;
    noteModalOpen = false;
    document.getElementById('garden-note-modal')?.classList.add('hidden');
    document.getElementById('garden-vinyl-modal')?.classList.remove('hidden');
    syncHudUi();
  }

  function closeVinylModal() {
    vinylModalOpen = false;
    document.getElementById('garden-vinyl-modal')?.classList.add('hidden');
  }

  function openNoteModal(withPan = true) {
    if (withPan && sim) {
      const dx = 0.2 - sim.player.x;
      const dz = -3.05 - sim.player.z;
      const targetYaw = Math.atan2(-dx, -dz);
      panState = {
        elapsed: 0,
        duration: GARDEN_CONFIG.PAN_DURATION_S,
        fromYaw: sim.player.yaw,
        toYaw: targetYaw,
        fromPitch: sim.player.pitch,
        toPitch: -0.26,
      };
    }
    noteModalOpen = true;
    vinylModalOpen = false;
    document.getElementById('garden-vinyl-modal')?.classList.add('hidden');
    const titleEl = document.getElementById('garden-note-title');
    const bodyEl = document.getElementById('garden-note-body');
    if (titleEl) titleEl.textContent = ANA_LOVE_LETTER.title;
    if (bodyEl) bodyEl.textContent = ANA_LOVE_LETTER.body;
    document.getElementById('garden-note-modal')?.classList.remove('hidden');
    markGardenNoteRead();
    music.playLetterOpenSfx();
  }

  function closeNoteModal() {
    noteModalOpen = false;
    document.getElementById('garden-note-modal')?.classList.add('hidden');
  }

  function interactById(targetId) {
    if (!sim || !targetId) return false;

    if (targetId === 'exit_door') {
      callbacks.onExitGarden?.();
      return true;
    }

    if (targetId === 'turntable') {
      openVinylModal();
      return true;
    }

    if (targetId === 'love_letter') {
      openNoteModal(true);
      return true;
    }

    if (targetId === 'tita') {
      const res = interactWithTita(sim.tita);
      music.playBarkSfx();
      music.playHeartSfx();
      spawnBurst(sim.tita.x, 0.55, sim.tita.z, 0xf472b6, 12, 'sparkle');
      callbacks.onDialogue?.('Tita 🐾', res.message, 3.8);
      return true;
    }

    if (targetId === 'pot_stack') {
      const nextStyle = cycleGardenPotStyle();
      refreshAllPlotsFromState();
      music.playSoilSfx();
      const label = nextStyle === 'ceramic' ? 'cerámica crema' : nextStyle === 'celeste' ? 'cerámica celeste' : 'terracota';
      callbacks.onDialogue?.('Pila de Macetas 🪴', `Estilo de macetas vacías cambiado a ${label}.`, 3.0);
      return true;
    }

    const prop = GARDEN_PROPS.find((p) => p.id === targetId);
    if (prop && prop.tool) {
      selectTool(prop.tool);
      return true;
    }

    if (targetId.startsWith('pot_')) {
      const g = getSharedState().garden3d;
      const plot = g.plots.find((p) => p.id === targetId);
      const slot = GARDEN_PLOT_SLOTS.find((s) => s.id === targetId);
      if (!plot || !slot) return false;

      const res = applyToolToPlot(plot, g.selectedTool);
      if (res.changed) {
        updateGardenPlot(plot.id, res.plot);
        syncPlotVisual(res.plot);
        syncHudUi();

        if (res.action === 'soil_added') {
          music.playSoilSfx();
          spawnBurst(slot.x, slot.y + 0.16, slot.z, 0x78350f, 10, 'sparkle');
        } else if (res.action === 'planted') {
          music.playPlantSeedSfx();
          spawnBurst(slot.x, slot.y + 0.18, slot.z, 0x4ade80, 10, 'sparkle');
        } else if (res.action === 'watered' || res.action === 'refreshed') {
          music.playWaterSfx();
          spawnBurst(slot.x, slot.y + 0.25, slot.z, 0x38bdf8, 12, 'drop');
        } else if (res.action === 'bloomed') {
          music.playWaterSfx();
          music.playBloomSfx();
          const sp = GARDEN_SPECIES[res.plot.species];
          spawnBurst(slot.x, slot.y + 0.35, slot.z, sp?.colorHex || 0xfde047, 18, 'sparkle');
        }
      }
      callbacks.onDialogue?.(slot.label, res.message, 4.0);
      return true;
    }

    return false;
  }

  function inspectFocused() {
    if (!sim || !sim.focusedTarget) {
      callbacks.onDialogue?.('Vivero de Ana 🌿', 'Acércate o apunta hacia una maceta, herramienta, Tita, el tocadiscos o la carta.', 3.2);
      return false;
    }
    return interactById(sim.focusedTarget.id);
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
      const id = hits[0].object.userData.gardenTargetId;
      if (id) return interactById(id);
    }
    return false;
  }

  // ==================== LISTENERS Y CONTROLES ====================

  function syncCanvasSize() {
    if (!renderer || !camera || !hostContainer) return;
    const rect = hostContainer.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(w, h, false);
    composer?.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function setupListeners() {
    lifecycleAbort?.abort();
    lifecycleAbort = new AbortController();
    const { signal } = lifecycleAbort;

    window.addEventListener('keydown', (e) => {
      if (!active || vinylModalOpen || noteModalOpen) return;
      if (e.target.closest('input,select,textarea')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
      if (e.code === 'KeyE' && !e.repeat) inspectFocused();
      if (e.code === 'KeyT' && !e.repeat) {
        setTimeOfDay(getNextTimeOfDay(getSharedState().garden3d.timeOfDay));
      }
    }, { signal });

    window.addEventListener('keyup', (e) => keys.delete(e.code), { signal });
    window.addEventListener('blur', () => {
      keys.clear();
      joyVec.x = 0;
      joyVec.y = 0;
      lookState.active = false;
    }, { signal });

    if (canvas3d) {
      canvas3d.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
      canvas3d.addEventListener('pointerdown', (e) => {
        if (!active || vinylModalOpen || noteModalOpen) return;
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
        if (!active || !lookState.active || e.pointerId !== lookState.pointerId) return;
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
        if (wasTap && active && !vinylModalOpen && !noteModalOpen) {
          if (!tryTapInspect(e.clientX, e.clientY) && sim?.focusedTarget) {
            inspectFocused();
          }
        }
      };
      window.addEventListener('pointerup', stopLook, { signal });
      window.addEventListener('pointercancel', stopLook, { signal });
    }

    const joyBase = document.getElementById('garden-joystick');
    const joyKnob = document.getElementById('garden-joystick-knob');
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
        if (!active) return;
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

    for (const [id, fn] of [['garden-vinyl-modal', closeVinylModal], ['garden-note-modal', closeNoteModal]]) {
      const m = document.getElementById(id);
      if (m) {
        m.addEventListener('click', (e) => {
          if (e.target === m) fn();
        }, { signal });
      }
    }
  }

  // ==================== CICLO PRINCIPAL MOUNT / UPDATE / DISPOSE ====================

  function mount(container) {
    if (mounted) return;
    hostContainer = container || document.querySelector('.sanctuary-stage-wrap');
    canvas3d = document.getElementById('garden3d-canvas');
    if (!canvas3d || !hostContainer) return;

    mounted = true;
    active = true;
    vinylModalOpen = false;
    noteModalOpen = false;
    lastFocusId = null;
    mobileMode = isMobileViewport();
    maxPixelRatio = mobileMode ? 1.35 : 2;
    slowFrames = 0;

    sim = createGardenSimulation();
    const sharedGarden = getSharedState().garden3d;
    currentLightMode = sharedGarden.timeOfDay;
    lightTransition = null;

    renderer = new T.WebGLRenderer({
      canvas: canvas3d,
      antialias: !mobileMode,
      preserveDrawingBuffer: true,
      powerPreference: mobileMode ? 'default' : 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;

    scene = new T.Scene();
    scene.background = new T.Color(GARDEN_TIME_PRESETS.day.bgHex);
    scene.fog = new T.FogExp2(GARDEN_TIME_PRESETS.day.fogHex, 0.022);

    camera = new T.PerspectiveCamera(62, 16 / 9, 0.1, 65);
    camera.rotation.order = 'YXZ';
    camera.position.set(sim.player.x, GARDEN_CONFIG.EYE_HEIGHT, sim.player.z);

    hemiLight = new T.HemisphereLight(0xf0f9ff, 0x86efac, 1.15);
    scene.add(hemiLight);
    dirLight = new T.DirectionalLight(0xfff8e7, 1.35);
    dirLight.position.set(8, 14, 9);
    scene.add(dirLight);

    const texSize = mobileMode ? 64 : 128;
    const woodTex = trackTex(createWoodTexture(texSize));
    const sandTex = trackTex(createSandTexture(texSize));
    const soilTex = trackTex(createSoilTexture(64));

    buildAquaticBase(woodTex, sandTex);
    buildGreenhouseStructure(woodTex, soilTex);
    buildVinesAndAtmosphere();
    buildInteractiveZones(woodTex, soilTex);
    refreshAllPlotsFromState();

    // Anillo sutil sobre el objetivo en mira
    aimRing = new T.Mesh(
      trackGeo(new T.RingGeometry(0.18, 0.22, 20)),
      trackMat(new T.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.72, side: T.DoubleSide }))
    );
    aimRing.rotation.x = -Math.PI / 2;
    aimRing.visible = false;
    scene.add(aimRing);

    new T.TextureLoader().load(SPRITE_DATA.queenVinyl.src, (tex) => {
      if (!scene) { tex.dispose(); return; }
      tex.colorSpace = T.SRGBColorSpace;
      queenVinylTex = trackTex(tex);
      updateTurntableArt(getSharedState().garden3d.activeRecord);
    });
    updateTurntableArt(sharedGarden.activeRecord);

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new T.Vector2(320, 200), 0.14, 0.45, 0.92);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    applyLightingValues(GARDEN_TIME_PRESETS[currentLightMode] || GARDEN_TIME_PRESETS.day);

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncCanvasSize);
      resizeObserver.observe(hostContainer);
    }
    syncCanvasSize();
    setupListeners();
    syncHudUi();

    canvas3d.style.display = 'block';
    canvas3d.style.opacity = '1';
    music.playVinylTrack(sharedGarden.activeRecord);
    callbacks.onDialogue?.(
      'Vivero Acuático de Ana 🌿',
      'Explora el vivero sobre el estanque: toma tierra, siembra tus flores, acaricia a Tita, cambia de disco o lee tu carta.',
      5.4
    );
  }

  function update(dt) {
    if (!mounted || !active || !sim || !renderer || !scene || !camera) return;

    if (dt > 0.042 && maxPixelRatio > 1) {
      slowFrames += 1;
      if (slowFrames > 45) {
        maxPixelRatio = 1;
        if (bloomPass) bloomPass.enabled = false;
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

    const yawDelta = vinylModalOpen || noteModalOpen ? 0 : pendingYaw;
    const pitchDelta = vinylModalOpen || noteModalOpen ? 0 : pendingPitch;
    pendingYaw = 0;
    pendingPitch = 0;

    if (vinylModalOpen || noteModalOpen) {
      forward = 0;
      strafe = 0;
    }

    stepGardenSimulation(sim, dt, { forward, strafe, yawDelta, pitchDelta, sprint });
    stepLightingTransition(dt);

    // Paneo suave hacia la mesa al abrir la carta
    if (panState) {
      panState.elapsed = Math.min(panState.duration, panState.elapsed + dt);
      const e = smoothstep(panState.elapsed / panState.duration);
      sim.player.yaw = panState.fromYaw + (panState.toYaw - panState.fromYaw) * e;
      sim.player.pitch = panState.fromPitch + (panState.toPitch - panState.fromPitch) * e;
      if (panState.elapsed >= panState.duration) panState = null;
    }

    // Animar 8 peces koi
    for (const f of koiFishList) {
      const t = sim.simTime * f.speed + f.phase;
      const nx = f.cx + Math.cos(t) * f.rx;
      const nz = f.cz + Math.sin(t * 1.15) * f.rz;
      const vx = -Math.sin(t) * f.rx * f.speed;
      const vz = Math.cos(t * 1.15) * f.rz * f.speed * 1.15;
      f.group.position.set(nx, f.baseY + Math.sin(t * 2.2) * 0.04, nz);
      f.group.rotation.y = Math.atan2(vx, vz);
      f.tailPivot.rotation.y = Math.sin(sim.simTime * 8.5 + f.phase) * 0.42;
    }

    // Oscilacion suave de hojas colgantes y flores de enredadera
    if (leafInstanced) {
      const swayCount = Math.min(leafAnimData.length, mobileMode ? 90 : 180);
      for (let i = 0; i < swayCount; i++) {
        const lf = leafAnimData[i];
        const w = Math.sin(sim.simTime * 1.65 + lf.phase) * 0.14;
        tempDummy.position.set(lf.x, lf.y, lf.z);
        tempDummy.rotation.set(lf.rx + w, lf.ry, lf.rz + w * 0.6);
        tempDummy.scale.setScalar(lf.scale);
        tempDummy.updateMatrix();
        leafInstanced.setMatrixAt(i, tempDummy.matrix);
      }
      leafInstanced.instanceMatrix.needsUpdate = true;
    }
    if (hangingFlowerInstanced) {
      for (let i = 0; i < hangingFlowerAnimData.length; i++) {
        const fl = hangingFlowerAnimData[i];
        const w = Math.sin(sim.simTime * 1.45 + fl.phase) * 0.08;
        tempDummy.position.set(fl.x + w * 0.12, fl.y, fl.z);
        tempDummy.rotation.set(w, i * 0.7, w * 0.5);
        tempDummy.scale.set(fl.scale, fl.scale * 1.45, fl.scale);
        tempDummy.updateMatrix();
        hangingFlowerInstanced.setMatrixAt(i, tempDummy.matrix);
      }
      hangingFlowerInstanced.instanceMatrix.needsUpdate = true;
    }

    // Tocadiscos girando
    const audioPlaying = music.getState().playing;
    if (turntableVinyl && audioPlaying) {
      turntableVinyl.rotation.y -= dt * 1.85;
    }
    if (turntableArmPivot) {
      const targetArm = audioPlaying ? -0.52 : -0.04;
      turntableArmPivot.rotation.y += (targetArm - turntableArmPivot.rotation.y) * Math.min(1, dt * 6);
    }

    // Animar Tita (patrulla con patitas y cola, sentarse a acompanar y salto feliz)
    if (titaGroup && titaParts) {
      const sitting = sim.tita.pose === 'sit';
      if (titaParts.stlRig) {
        const walkBob = sitting ? 0 : Math.abs(Math.sin(sim.tita.walkPhase)) * 0.014;
        titaGroup.position.set(sim.tita.x, sim.tita.hopOffsetY + walkBob, sim.tita.z);
        titaGroup.rotation.y = sim.tita.yaw;
        titaParts.stlRig.rotation.x = sitting ? -0.18 : 0;
        titaParts.stlRig.position.y = sitting ? -0.025 : 0;
        for (const leg of titaParts.stlLegs) {
          if (sitting && leg.isBack) {
            leg.pivot.rotation.x = 0.72;
          } else {
            leg.pivot.rotation.x = sitting ? 0 : Math.sin(sim.tita.walkPhase) * 0.44 * leg.phaseSign;
          }
        }
        if (titaParts.stlTail) {
          titaParts.stlTail.rotation.y = Math.sin(sim.tita.wagPhase) * 0.48;
        }
      } else {
        titaGroup.position.set(sim.tita.x, sim.tita.hopOffsetY, sim.tita.z);
        titaGroup.rotation.y = sim.tita.yaw;
        titaParts.tailPivot.rotation.y = Math.sin(sim.tita.wagPhase) * 0.55;
        titaParts.torso.position.y = sitting ? 0.18 : 0.24;
        titaParts.torso.rotation.x = sitting ? Math.PI / 2 - 0.32 : Math.PI / 2;
        titaParts.headGroup.position.y = sitting ? 0.33 : 0.34;
        titaParts.legs.forEach((leg, idx) => {
          if (sitting && idx >= 2) {
            leg.rotation.x = 1.1;
            leg.position.y = 0.05;
          } else {
            leg.rotation.x = sitting ? 0 : Math.sin(sim.tita.walkPhase + (idx % 2) * Math.PI) * 0.38;
            leg.position.y = 0.09;
          }
        });
      }
    }

    // Particulas de polen, luciernagas y chorros de agua/floracion
    if (pollenPoints) {
      const a = pollenPoints.geometry.attributes.position;
      for (let i = 1; i < a.array.length; i += 3) {
        a.array[i] += Math.sin(sim.simTime + i) * dt * 0.08;
      }
      a.needsUpdate = true;
    }
    if (fireflyPoints && fireflyPoints.material.opacity > 0.02) {
      const a = fireflyPoints.geometry.attributes.position;
      for (let i = 0; i < a.array.length; i += 3) {
        a.array[i] += Math.cos(sim.simTime * 0.8 + i) * dt * 0.16;
        a.array[i + 1] += Math.sin(sim.simTime * 1.4 + i) * dt * 0.12;
      }
      a.needsUpdate = true;
    }
    for (let i = burstParticles.length - 1; i >= 0; i--) {
      const p = burstParticles[i];
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.life -= dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.maxLife));
      if (p.life <= 0) {
        scene.remove(p.mesh);
        burstParticles.splice(i, 1);
      }
    }

    // Anillo resaltador y UI de foco
    const focusId = sim.focusedTarget?.id || null;
    if (aimRing) {
      const slot = focusId ? GARDEN_PLOT_SLOTS.find((s) => s.id === focusId) : null;
      const prop = !slot && focusId ? GARDEN_PROPS.find((p) => p.id === focusId) : null;
      if (slot) {
        aimRing.visible = true;
        aimRing.position.set(slot.x, slot.y + 0.19, slot.z);
        aimRing.scale.setScalar(1 + Math.sin(sim.simTime * 5) * 0.08);
      } else if (prop) {
        aimRing.visible = true;
        aimRing.position.set(prop.x, Math.max(0.04, prop.y - 0.12), prop.z);
        aimRing.scale.setScalar(1.25 + Math.sin(sim.simTime * 5) * 0.08);
      } else {
        aimRing.visible = false;
      }
    }

    if (focusId !== lastFocusId) {
      lastFocusId = focusId;
      const focusEl = document.getElementById('garden-focus-pill');
      const touchBtn = document.getElementById('garden-touch-interact');
      if (focusEl) {
        if (sim.focusedTarget) {
          focusEl.textContent = `✨ ${sim.focusedTarget.name} — Toca o pulsa E`;
          focusEl.classList.add('visible');
        } else {
          focusEl.classList.remove('visible');
        }
      }
      if (touchBtn) {
        touchBtn.textContent = sim.focusedTarget ? `✨ ${sim.focusedTarget.name.split(' ')[0]}` : '✨ Usar / Tocar';
      }
    }

    const bobY = sim.player.moving ? Math.sin(sim.player.bobPhase) * 0.026 : Math.sin(sim.simTime * 1.4) * 0.006;
    camera.position.set(sim.player.x, GARDEN_CONFIG.EYE_HEIGHT + bobY, sim.player.z);
    camera.rotation.y = sim.player.yaw;
    camera.rotation.x = sim.player.pitch;

    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function capture() {
    if (!renderer || !scene || !camera) return null;
    if (composer) composer.render();
    else renderer.render(scene, camera);
    return canvas3d.toDataURL('image/png');
  }

  function handleEscape() {
    if (vinylModalOpen) {
      closeVinylModal();
      return true;
    }
    if (noteModalOpen) {
      closeNoteModal();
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
    closeVinylModal();
    closeNoteModal();

    interactiveMeshes.length = 0;
    plotVisuals.clear();
    koiFishList.length = 0;
    lanternLights.length = 0;
    lanternBulbMats.length = 0;
    leafAnimData.length = 0;
    hangingFlowerAnimData.length = 0;
    burstParticles.length = 0;
    labelTexCache.clear();

    lifecycleAbort?.abort();
    lifecycleAbort = null;
    resizeObserver?.disconnect();
    resizeObserver = null;

    composer?.dispose();
    composer = null;
    bloomPass = null;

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
    dirLight = null;
    waterMat = null;
    pollenPoints = null;
    fireflyPoints = null;
    starsPoints = null;
    aimRing = null;
    titaGroup = null;
    titaParts = null;
    turntableVinyl = null;
    turntableLabelMesh = null;
    turntableLabelMat = null;
    turntableArmPivot = null;
    queenVinylTex = null;
    leafInstanced = null;
    hangingFlowerInstanced = null;

    music.stopVinylTrack(200);
    if (canvas3d) canvas3d.style.display = 'none';
    document.getElementById('garden-focus-pill')?.classList.remove('visible');
  }

  return {
    mount,
    update,
    dispose,
    capture,
    handleEscape,
    setTimeOfDay,
    selectTool,
    selectRecord,
    toggleAudio,
    openVinylModal,
    closeVinylModal,
    openNoteModal,
    closeNoteModal,
    inspectFocused,
    isMounted: () => mounted,
  };
}
