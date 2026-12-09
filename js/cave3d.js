// Escena 3D en primera persona (Three.js) para el Invernadero / Cueva de Zafiros
// See: docs/decisions/0011-cueva-zafiros-primera-persona.md

import * as T from '../vendor/three/three.module.js';
import { SPRITE_DATA } from './sprite-data.js?v=20261207-1';
import * as music from './ambient-music.js?v=20261207-1';
import {
  applyStickCurve,
  clamp,
  computeTouchLookDelta,
} from './maze-core.js?v=20261207-1';
import {
  CAVE_CONFIG,
  CAVE_ITEMS,
  CAVE_OBSTACLES,
  createCaveSimulation,
  stepCaveSimulation,
} from './cave-core.js?v=20261207-1';
import {
  getSharedState,
  markCaveItemInspected,
  setCaveLighting,
  setInputMode,
  toggleCaveOrnament,
} from './shared-state.js?v=20261207-1';

const CRYSTAL_THEME = {
  bg: new T.Color(0x071529),
  fog: new T.Color(0x0b1f3b),
  hemiSky: new T.Color(0x7dd3fc),
  hemiGround: new T.Color(0x081326),
  hemiIntensity: 1.05,
  poolColor: 0x0ea5e9,
  beamColor: 0x38bdf8,
};

const MOON_THEME = {
  bg: new T.Color(0x050919),
  fog: new T.Color(0x0a112a),
  hemiSky: new T.Color(0xa5b4fc),
  hemiGround: new T.Color(0x040714),
  hemiIntensity: 0.72,
  poolColor: 0x3b82f6,
  beamColor: 0x818cf8,
};

function isMobileViewport() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    window.innerWidth <= 850 ||
    window.innerHeight <= 520
  );
}

function createCaveStoneTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#0d1d33';
  g.fillRect(0, 0, size, size);
  const step = Math.max(16, size / 4);
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const shade = ((x * 13 + y * 29) & 15) + 12;
      g.fillStyle = `rgb(${shade}, ${shade + 18}, ${shade + 40})`;
      g.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }
  const dots = size <= 64 ? 90 : 240;
  for (let i = 0; i < dots; i++) {
    const px = (i * 47) % size;
    const py = (i * 83) % size;
    g.fillStyle = i % 3 === 0 ? 'rgba(125,211,252,0.08)' : 'rgba(2,6,23,0.16)';
    g.fillRect(px, py, 2, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function createGlowDiscTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.45, 'rgba(125, 211, 252, 0.45)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function createCave3DController(callbacks = {}) {
  let hostContainer = null;
  let canvas3d = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let hemiLight = null;
  let skylight = null;
  let altarLight = null;
  let poolDisc = null;
  let motes = null;

  const trackedGeos = [];
  const trackedMats = [];
  const trackedTexs = [];
  const interactiveMeshes = [];
  const itemVisuals = new Map();
  const beamMats = [];

  let resizeObserver = null;
  let lifecycleAbort = null;
  let mounted = false;
  let active = false;
  let mobileMode = false;
  let maxPixelRatio = 2;
  let slowFrames = 0;

  let sim = null;
  let exitTriggered = false;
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

  function registerInteractive(obj, itemId) {
    obj.userData.caveItemId = itemId;
    interactiveMeshes.push(obj);
  }

  function applyLightingTheme(mode) {
    const t = mode === 'moon' ? MOON_THEME : CRYSTAL_THEME;
    if (scene) {
      scene.background.copy(t.bg);
      if (scene.fog) scene.fog.color.copy(t.fog);
    }
    if (hemiLight) {
      hemiLight.color.copy(t.hemiSky);
      hemiLight.groundColor.copy(t.hemiGround);
      hemiLight.intensity = t.hemiIntensity;
    }
    if (poolDisc) {
      poolDisc.material.color.setHex(t.poolColor);
    }
    for (const bm of beamMats) {
      bm.color.setHex(t.beamColor);
      bm.opacity = mode === 'moon' ? 0.14 : 0.19;
    }
  }

  function refreshOrnamentStates() {
    const shared = getSharedState();
    const ornaments = shared.caveOrnaments;
    applyLightingTheme(ornaments.lightingMode);

    let activeCount = 0;
    let totalToggleable = 0;

    for (const item of CAVE_ITEMS) {
      const vis = itemVisuals.get(item.id);
      if (!vis) continue;
      if (item.kind === 'crystal') {
        totalToggleable += 1;
        const lit = Boolean(ornaments.crystals[item.id]);
        if (lit) activeCount += 1;
        vis.haloMat.opacity = lit ? 0.85 : 0.25;
        vis.pedestalMat.emissiveIntensity = lit ? 0.95 : 0.18;
        vis.spriteScale = lit ? 1.02 : 0.76;
      } else if (item.kind === 'orchid') {
        totalToggleable += 1;
        const bloomed = Boolean(ornaments.orchids[item.id]);
        if (bloomed) activeCount += 1;
        vis.haloMat.opacity = bloomed ? 0.78 : 0.22;
        vis.spriteScale = bloomed ? 1.24 : 0.96;
      }
    }

    const progEl = document.getElementById('cave-progress-pill');
    if (progEl) {
      progEl.textContent = `💎 ${activeCount}/${totalToggleable} luces despertadas`;
    }
    const lightBtn = document.getElementById('cave-lighting-btn');
    if (lightBtn) {
      lightBtn.textContent = ornaments.lightingMode === 'moon' ? '🌙 Luz de Luna' : '💠 Luz de Cristal';
    }
  }

  function buildCaveEnvironment() {
    const texSize = mobileMode ? 64 : 128;
    const stoneTex = trackTex(createCaveStoneTexture(texSize));
    const glowTex = trackTex(createGlowDiscTexture());

    // Suelo de la caverna
    const floorMat = trackMat(new T.MeshStandardMaterial({
      map: stoneTex,
      roughness: 0.85,
      metalness: 0.08,
    }));
    const floor = new T.Mesh(trackGeo(new T.CircleGeometry(CAVE_CONFIG.CHAMBER_RADIUS + 0.6, 40)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    // Muros/domo rocoso azul profundo + tragaluz superior
    const wallMat = trackMat(new T.MeshStandardMaterial({
      color: 0x0b1a34,
      roughness: 0.92,
      metalness: 0.05,
      side: T.BackSide,
    }));
    const wallDome = new T.Mesh(trackGeo(new T.CylinderGeometry(CAVE_CONFIG.CHAMBER_RADIUS + 0.4, CAVE_CONFIG.CHAMBER_RADIUS + 0.4, 7.6, 32, 1, true)), wallMat);
    wallDome.position.y = 3.8;
    scene.add(wallDome);

    // Anillo celeste del tragaluz del invernadero
    const skyRingMat = trackMat(new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: T.DoubleSide }));
    const skyRing = new T.Mesh(trackGeo(new T.RingGeometry(2.6, 4.4, 32)), skyRingMat);
    skyRing.rotation.x = Math.PI / 2;
    skyRing.position.y = 7.4;
    scene.add(skyRing);

    // Haces de luz celeste descendiendo desde el tragaluz
    const beamGeo = trackGeo(new T.ConeGeometry(2.8, 7.6, 20, 1, true));
    for (const [bx, bz, scale] of [[0, 0.2, 1.0], [0, -4.4, 0.85], [-2.5, -1.8, 0.52]]) {
      const bm = trackMat(new T.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        side: T.DoubleSide,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }));
      beamMats.push(bm);
      const cone = new T.Mesh(beamGeo, bm);
      cone.position.set(bx, 3.8, bz);
      cone.scale.set(scale, 1, scale);
      scene.add(cone);
    }

    // Estanque cristalino central
    const poolRimMat = trackMat(new T.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.7 }));
    const poolRim = new T.Mesh(trackGeo(new T.TorusGeometry(1.42, 0.16, 10, 32)), poolRimMat);
    poolRim.rotation.x = Math.PI / 2;
    poolRim.position.set(0, 0.08, 0.2);
    scene.add(poolRim);

    const poolMat = trackMat(new T.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    }));
    poolDisc = new T.Mesh(trackGeo(new T.CircleGeometry(1.38, 32)), poolMat);
    poolDisc.rotation.x = -Math.PI / 2;
    poolDisc.position.set(0, 0.04, 0.2);
    scene.add(poolDisc);

    // Flores celestes luminosas alrededor del estanque
    const blossomMat = trackMat(new T.MeshBasicMaterial({ color: 0x7dd3fc }));
    const stemMat = trackMat(new T.MeshBasicMaterial({ color: 0x22c55e }));
    const blossomGeo = trackGeo(new T.SphereGeometry(0.09, 6, 5));
    const stemGeo = trackGeo(new T.CylinderGeometry(0.02, 0.025, 0.24, 5));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const rad = 1.65 + (i % 2) * 0.28;
      const fx = Math.cos(a) * rad;
      const fz = 0.2 + Math.sin(a) * rad;
      const stem = new T.Mesh(stemGeo, stemMat);
      stem.position.set(fx, 0.12, fz);
      const fl = new T.Mesh(blossomGeo, blossomMat);
      fl.position.set(fx, 0.25, fz);
      scene.add(stem, fl);
    }

    // Jardineras musgosas para orquideas
    const planterMat = trackMat(new T.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 }));
    for (const obs of CAVE_OBSTACLES) {
      if (!obs.id.startsWith('planter')) continue;
      const bed = new T.Mesh(trackGeo(new T.CylinderGeometry(obs.radius, obs.radius * 1.08, 0.38, 16)), planterMat);
      bed.position.set(obs.x, 0.19, obs.z);
      scene.add(bed);
    }

    // Altar central con la ilustracion pixel-art de la gruta azul (cave_grotto.png)
    const altarBaseMat = trackMat(new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }));
    const altarBase = new T.Mesh(trackGeo(new T.CylinderGeometry(1.15, 1.35, 0.45, 24)), altarBaseMat);
    altarBase.position.set(0, 0.22, -5.0);
    scene.add(altarBase);

    new T.TextureLoader().load(SPRITE_DATA.caveGrotto.src, (tex) => {
      if (!scene) { tex.dispose(); return; }
      tex.colorSpace = T.SRGBColorSpace;
      tex.magFilter = T.NearestFilter;
      tex.minFilter = T.NearestFilter;
      trackTex(tex);
      const shrineMat = trackMat(new T.MeshBasicMaterial({ map: tex, transparent: true }));
      const shrineMesh = new T.Mesh(trackGeo(new T.PlaneGeometry(2.55, 3.4)), shrineMat);
      shrineMesh.position.set(0, 2.1, -5.35);
      scene.add(shrineMesh);
      registerInteractive(shrineMesh, 'grotto_altar');
    });

    // Portal de salida luminoso hacia el Santuario
    const archMat = trackMat(new T.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    }));
    const exitTorus = new T.Mesh(trackGeo(new T.TorusGeometry(1.1, 0.11, 10, 28, Math.PI)), archMat);
    exitTorus.position.set(CAVE_CONFIG.EXIT_PORTAL.x, 0.95, CAVE_CONFIG.EXIT_PORTAL.z);
    scene.add(exitTorus);

    const exitHitMat = trackMat(new T.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.24,
      side: T.DoubleSide,
    }));
    const exitPlane = new T.Mesh(trackGeo(new T.CircleGeometry(1.05, 24)), exitHitMat);
    exitPlane.position.set(CAVE_CONFIG.EXIT_PORTAL.x, 1.05, CAVE_CONFIG.EXIT_PORTAL.z);
    scene.add(exitPlane);
    registerInteractive(exitPlane, 'exit_portal');

    // Cargar sprite sheets de gemas y orquideas
    const pedGeo = trackGeo(new T.CylinderGeometry(0.32, 0.44, 0.72, 8));
    const haloGeo = trackGeo(new T.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0.5, blending: T.AdditiveBlending }));
    void haloGeo;

    new T.TextureLoader().load(SPRITE_DATA.caveGems.src, (baseGemTex) => {
      if (!scene) { baseGemTex.dispose(); return; }
      baseGemTex.colorSpace = T.SRGBColorSpace;
      baseGemTex.magFilter = T.NearestFilter;
      baseGemTex.minFilter = T.NearestFilter;
      trackTex(baseGemTex);

      const gemSpec = SPRITE_DATA.caveGems;
      const rowCount = Object.keys(gemSpec.rows).length;

      for (const item of CAVE_ITEMS) {
        if (item.kind !== 'crystal') continue;
        const rowIdx = gemSpec.rows[item.gemKey] ?? 0;

        const pedMat = trackMat(new T.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: item.colorHex,
          emissiveIntensity: 0.4,
          roughness: 0.45,
        }));
        const ped = new T.Mesh(pedGeo, pedMat);
        ped.position.set(item.x, 0.36, item.z);
        scene.add(ped);

        const tex = trackTex(baseGemTex.clone());
        tex.needsUpdate = true;
        tex.repeat.set(1 / gemSpec.frames, 1 / rowCount);
        tex.offset.set(0, (rowCount - 1 - rowIdx) / rowCount);

        const spMat = trackMat(new T.SpriteMaterial({ map: tex, transparent: true }));
        const sp = new T.Sprite(spMat);
        sp.position.set(item.x, item.y, item.z);
        sp.scale.set(0.86, 0.86, 1);
        scene.add(sp);
        registerInteractive(sp, item.id);
        registerInteractive(ped, item.id);

        const hMat = trackMat(new T.SpriteMaterial({
          map: glowTex,
          color: item.colorHex,
          transparent: true,
          opacity: 0.55,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }));
        const halo = new T.Sprite(hMat);
        halo.position.set(item.x, item.y, item.z);
        halo.scale.set(1.65, 1.65, 1);
        scene.add(halo);

        itemVisuals.set(item.id, {
          kind: 'crystal',
          sprite: sp,
          tex,
          frames: gemSpec.frames,
          rowIdx,
          rowCount,
          baseY: item.y,
          halo,
          haloMat: hMat,
          pedestalMat: pedMat,
          spriteScale: 0.86,
        });
      }
      refreshOrnamentStates();
    });

    new T.TextureLoader().load(SPRITE_DATA.caveFlower.src, (baseFlowerTex) => {
      if (!scene) { baseFlowerTex.dispose(); return; }
      baseFlowerTex.colorSpace = T.SRGBColorSpace;
      baseFlowerTex.magFilter = T.NearestFilter;
      baseFlowerTex.minFilter = T.NearestFilter;
      trackTex(baseFlowerTex);

      const flSpec = SPRITE_DATA.caveFlower;
      for (const item of CAVE_ITEMS) {
        if (item.kind !== 'orchid') continue;
        const tex = trackTex(baseFlowerTex.clone());
        tex.needsUpdate = true;
        tex.repeat.set(1 / flSpec.frames, 1);
        tex.offset.set(0, 0);

        const spMat = trackMat(new T.SpriteMaterial({ map: tex, transparent: true }));
        const sp = new T.Sprite(spMat);
        sp.position.set(item.x, item.y, item.z);
        sp.scale.set(0.95, 1.38, 1);
        scene.add(sp);
        registerInteractive(sp, item.id);

        const hMat = trackMat(new T.SpriteMaterial({
          map: glowTex,
          color: item.colorHex,
          transparent: true,
          opacity: 0.4,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }));
        const halo = new T.Sprite(hMat);
        halo.position.set(item.x, item.y + 0.15, item.z);
        halo.scale.set(1.6, 1.6, 1);
        scene.add(halo);

        itemVisuals.set(item.id, {
          kind: 'orchid',
          sprite: sp,
          tex,
          frames: flSpec.frames,
          baseY: item.y,
          halo,
          haloMat: hMat,
          spriteScale: 1.0,
        });
      }
      refreshOrnamentStates();
    });

    // Particulas flotantes luminosas
    const count = mobileMode ? 65 : 140;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < pos.length; i += 3) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * (CAVE_CONFIG.CHAMBER_RADIUS - 0.8);
      pos[i] = Math.cos(a) * r;
      pos[i + 1] = 0.4 + Math.random() * 5.2;
      pos[i + 2] = Math.sin(a) * r;
    }
    const mGeo = trackGeo(new T.BufferGeometry());
    mGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const mMat = trackMat(new T.PointsMaterial({
      color: 0xbae6fd,
      size: 0.08,
      transparent: true,
      opacity: 0.78,
    }));
    motes = new T.Points(mGeo, mMat);
    scene.add(motes);
  }

  function inspectItemById(itemId) {
    const item = CAVE_ITEMS.find((i) => i.id === itemId);
    if (!item) return false;

    if (item.kind === 'portal') {
      if (!exitTriggered) {
        exitTriggered = true;
        callbacks.onExitCave?.();
      }
      return true;
    }

    markCaveItemInspected(item.id);

    if (item.kind === 'crystal') {
      const nextLit = toggleCaveOrnament('crystals', item.id);
      music.playCrystalChimeSfx(item.pitchIdx);
      const status = nextLit ? 'encendido ✨' : 'en reposo suave';
      callbacks.onDialogue?.(`${item.name} (${status})`, item.note, 5.2);
    } else if (item.kind === 'orchid') {
      const bloomed = toggleCaveOrnament('orchids', item.id);
      music.playBloomSfx();
      const status = bloomed ? 'floreciendo 🌸' : 'reposando';
      callbacks.onDialogue?.(`${item.name} (${status})`, item.note, 5.2);
    } else if (item.kind === 'shrine') {
      const curMode = getSharedState().caveOrnaments.lightingMode;
      const nextMode = curMode === 'crystal' ? 'moon' : 'crystal';
      setCaveLighting(nextMode);
      music.playCrystalChimeSfx(0);
      callbacks.onDialogue?.('Altar de la Gruta Azul 💙', item.note, 6.2);
    }

    refreshOrnamentStates();
    return true;
  }

  function inspectFocused() {
    if (!sim || !sim.focusedItemId) {
      callbacks.onDialogue?.('Invernadero de Zafiros', 'Acércate o apunta hacia una gema, orquídea o al altar para tocarlo.', 3.2);
      return false;
    }
    return inspectItemById(sim.focusedItemId);
  }

  function toggleLightingMode() {
    const cur = getSharedState().caveOrnaments.lightingMode;
    const next = cur === 'crystal' ? 'moon' : 'crystal';
    setCaveLighting(next);
    music.playCrystalChimeSfx(next === 'moon' ? 4 : 1);
    refreshOrnamentStates();
    callbacks.onDialogue?.(
      'Invernadero de Zafiros',
      next === 'moon' ? 'Luz de Luna suave activada.' : 'Luz de Cristal celeste activada.',
      2.6
    );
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
    if (hits.length > 0 && hits[0].distance <= 8.5) {
      const hitId = hits[0].object.userData.caveItemId;
      if (hitId) {
        return inspectItemById(hitId);
      }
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
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
      if (e.code === 'KeyE' && !e.repeat) inspectFocused();
      if (e.code === 'KeyT' && !e.repeat) toggleLightingMode();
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

    if (canvas3d) {
      canvas3d.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

      canvas3d.addEventListener('pointerdown', (e) => {
        if (!active) return;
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
        if (wasTap && active) {
          if (!tryTapInspect(e.clientX, e.clientY) && sim?.focusedItemId) {
            inspectFocused();
          }
        }
      };
      window.addEventListener('pointerup', stopLook, { signal });
      window.addEventListener('pointercancel', stopLook, { signal });
    }

    const joyBase = document.getElementById('cave-joystick');
    const joyKnob = document.getElementById('cave-joystick-knob');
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
  }

  function mount(container) {
    if (mounted) return;
    hostContainer = container || document.querySelector('.sanctuary-stage-wrap');
    canvas3d = document.getElementById('cave3d-canvas');
    if (!canvas3d || !hostContainer) return;

    mounted = true;
    active = true;
    exitTriggered = false;
    lastFocusId = null;
    mobileMode = isMobileViewport();
    maxPixelRatio = mobileMode ? 1.35 : 2;
    slowFrames = 0;

    sim = createCaveSimulation();

    renderer = new T.WebGLRenderer({
      canvas: canvas3d,
      antialias: !mobileMode,
      preserveDrawingBuffer: true,
      powerPreference: mobileMode ? 'default' : 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.shadowMap.enabled = false;

    scene = new T.Scene();
    scene.background = CRYSTAL_THEME.bg.clone();
    scene.fog = new T.FogExp2(CRYSTAL_THEME.fog.getHex(), 0.048);

    camera = new T.PerspectiveCamera(64, 16 / 9, 0.1, 45);
    camera.rotation.order = 'YXZ';
    camera.position.set(sim.player.x, CAVE_CONFIG.EYE_HEIGHT, sim.player.z);

    hemiLight = new T.HemisphereLight(CRYSTAL_THEME.hemiSky.getHex(), CRYSTAL_THEME.hemiGround.getHex(), CRYSTAL_THEME.hemiIntensity);
    scene.add(hemiLight);

    skylight = new T.DirectionalLight(0xbae6fd, 0.9);
    skylight.position.set(0, 12, 2);
    scene.add(skylight);

    altarLight = new T.PointLight(0x38bdf8, 1.9, 11, 1.4);
    altarLight.position.set(0, 2.8, -4.3);
    scene.add(altarLight);

    buildCaveEnvironment();
    refreshOrnamentStates();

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

    const yawDelta = pendingYaw;
    const pitchDelta = pendingPitch;
    pendingYaw = 0;
    pendingPitch = 0;

    stepCaveSimulation(sim, dt, { forward, strafe, yawDelta, pitchDelta, sprint });

    for (const ev of sim.events) {
      if (ev.type === 'exitPortal' && !exitTriggered) {
        exitTriggered = true;
        callbacks.onExitCave?.();
        return;
      }
    }

    // Actualizar animaciones de gemas, orquideas y particulas
    for (const [id, vis] of itemVisuals.entries()) {
      if (vis.kind === 'crystal') {
        const fi = Math.floor(sim.simTime * 7 + vis.rowIdx) % vis.frames;
        vis.tex.offset.set(fi / vis.frames, (vis.rowCount - 1 - vis.rowIdx) / vis.rowCount);
        const bob = Math.sin(sim.simTime * 2.1 + vis.rowIdx) * 0.07;
        vis.sprite.position.y = vis.baseY + bob;
        vis.halo.position.y = vis.baseY + bob;
        const sc = vis.spriteScale;
        vis.sprite.scale.set(sc, sc, 1);
      } else if (vis.kind === 'orchid') {
        const fi = Math.floor(sim.simTime * 5) % vis.frames;
        vis.tex.offset.set(fi / vis.frames, 0);
        const sc = vis.spriteScale;
        vis.sprite.scale.set(0.95 * sc, 1.38 * sc, 1);
      }
      void id;
    }

    if (motes) {
      const a = motes.geometry.attributes.position;
      for (let i = 1; i < a.array.length; i += 3) {
        a.array[i] += dt * 0.24;
        if (a.array[i] > 5.8) a.array[i] = 0.4;
      }
      a.needsUpdate = true;
    }

    if (sim.focusedItemId !== lastFocusId) {
      lastFocusId = sim.focusedItemId;
      const focusEl = document.getElementById('cave-focus-pill');
      const inspectBtn = document.getElementById('cave-touch-inspect');
      const item = CAVE_ITEMS.find((i) => i.id === lastFocusId);
      if (focusEl) {
        if (item) {
          focusEl.textContent = `✨ ${item.name} — Toca o pulsa E`;
          focusEl.classList.add('visible');
        } else {
          focusEl.classList.remove('visible');
        }
      }
      if (inspectBtn) {
        inspectBtn.textContent = item ? `✨ ${item.kind === 'portal' ? 'Salir' : 'Tocar'}` : '✨ Inspeccionar';
      }
    }

    const bobY = sim.player.moving ? Math.sin(sim.player.bobPhase) * 0.032 : Math.sin(sim.simTime * 1.4) * 0.008;
    camera.position.set(sim.player.x, CAVE_CONFIG.EYE_HEIGHT + bobY, sim.player.z);
    camera.rotation.y = sim.player.yaw;
    camera.rotation.x = sim.player.pitch;

    renderer.render(scene, camera);
  }

  function capture() {
    if (!renderer || !scene || !camera) return null;
    renderer.render(scene, camera);
    return canvas3d.toDataURL('image/png');
  }

  function dispose() {
    active = false;
    mounted = false;
    keys.clear();
    joyVec.x = 0;
    joyVec.y = 0;
    lookState.active = false;
    interactiveMeshes.length = 0;
    itemVisuals.clear();
    beamMats.length = 0;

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
    skylight = null;
    altarLight = null;
    poolDisc = null;
    motes = null;

    if (canvas3d) canvas3d.style.display = 'none';
    const focusEl = document.getElementById('cave-focus-pill');
    if (focusEl) focusEl.classList.remove('visible');
  }

  return {
    mount,
    update,
    dispose,
    inspectFocused,
    toggleLightingMode,
    capture,
    isMounted: () => mounted,
  };
}
