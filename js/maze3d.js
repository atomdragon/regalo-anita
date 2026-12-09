// Escena 3D en primera persona (Three.js) para el laberinto dificil estilo FNAF,
// encuentro con Mew y transicion gradual smoothstep al Santuario Celeste.
// Ver: docs/decisions/0007-vendor-three-y-carga.md & 0009-laberinto-fnaf-y-transicion.md

import * as T from '../vendor/three/three.module.js';
import { SPRITE_DATA } from './sprite-data.js?v=20261207-1';
import * as music from './ambient-music.js?v=20261207-1';
import {
  MAZE_CONFIG,
  MAZE_PHASE_STATES,
  applyStickCurve,
  clamp,
  computeTouchLookDelta,
  createMazeSimulation,
  stepMazeSimulation,
  toggleSimulationFlashlight,
  triggerSimulationHint,
} from './maze-core.js?v=20261207-1';
import { setInputMode, setMazeProgress } from './shared-state.js?v=20261207-1';

const HORROR_BG = new T.Color(0x05070e);
const SANCTUARY_BG = new T.Color(0xbae6fd);
const HORROR_AMB = new T.Color(0x1a2642);
const SANCTUARY_AMB = new T.Color(0xf0f9ff);

function isMobileViewport() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)')?.matches ||
    window.innerWidth <= 850 ||
    window.innerHeight <= 520
  );
}

function createProceduralBrickTexture(size = 128) {
  const scale = size / 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#182436';
  g.fillRect(0, 0, size, size);
  for (let row = 0; row < 4; row++) {
    const y = Math.round(row * 32 * scale);
    const offset = row % 2 === 0 ? 0 : Math.round(32 * scale);
    for (let col = -1; col < 3; col++) {
      const x = Math.round(col * 64 * scale) + offset;
      const shade = 20 + ((row * 7 + col * 13) & 15);
      g.fillStyle = `rgb(${shade}, ${shade + 12}, ${shade + 22})`;
      g.fillRect(x + 1, y + 1, Math.round(60 * scale), Math.round(28 * scale));
      g.fillStyle = 'rgba(0, 0, 0, 0.28)';
      g.fillRect(x + 1, y + Math.round(24 * scale), Math.round(60 * scale), Math.max(2, Math.round(6 * scale)));
    }
  }
  const specks = size <= 64 ? 140 : 420;
  for (let i = 0; i < specks; i++) {
    const px = (i * 53) % size;
    const py = (i * 97) % size;
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    g.fillRect(px, py, 2, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  return tex;
}

function createProceduralFloorTexture(repeatX, repeatZ, size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const half = size / 2;
  g.fillStyle = '#101826';
  g.fillRect(0, 0, size, size);
  g.strokeStyle = '#1b293d';
  g.lineWidth = size <= 64 ? 2 : 3;
  g.strokeRect(1, 1, half - 2, half - 2);
  g.strokeRect(half + 1, 1, half - 2, half - 2);
  g.strokeRect(1, half + 1, half - 2, half - 2);
  g.strokeRect(half + 1, half + 1, half - 2, half - 2);
  const specks = size <= 64 ? 120 : 360;
  for (let i = 0; i < specks; i++) {
    const px = (i * 41) % size;
    const py = (i * 73) % size;
    g.fillStyle = i % 3 ? 'rgba(148,163,184,0.03)' : 'rgba(0,0,0,0.1)';
    g.fillRect(px, py, 2, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatZ);
  return tex;
}

export function createMaze3DController(callbacks = {}) {
  let hostContainer = null;
  let canvas3d = null;
  let staticCanvas = null;
  let staticCtx = null;
  let vignetteEl = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let hemiLight = null;
  let dirLight = null;
  let flashlight = null;
  let mewLight = null;
  let mewSprite = null;
  let mewTex = null;
  let stalkerGroup = null;
  let stalkerEyeLight = null;
  let hintGroup = null;

  const trackedGeos = [];
  const trackedMats = [];
  const trackedTexs = [];

  let resizeObserver = null;
  let lifecycleAbort = null;
  let mounted = false;
  let active = false;
  let pausedInput = false;

  let sim = null;
  let seedCounter = 1987;
  let transitionStartedFired = false;
  let mewFoundFired = false;
  let sanctuaryCompleteFired = false;
  let lastHudState = '';
  let lastReportedBattery = -1;
  let mobileMode = false;
  let maxPixelRatio = 2;
  let slowFrames = 0;

  const camStartPos = new T.Vector3();
  const camEndPos = new T.Vector3();
  const camStartQuat = new T.Quaternion();
  const camEndQuat = new T.Quaternion();
  const tempLookCam = new T.Object3D();

  // Entrada de controles FPS
  const keys = new Set();
  const joyVec = { x: 0, y: 0 };
  let virtualSprint = false;
  let pendingYaw = 0;
  let pendingPitch = 0;
  let dragLook = { active: false, pointerId: null, lastX: 0, lastY: 0 };
  let touchLook = { active: false, pointerId: null, lastX: 0, lastY: 0 };
  let joyPointerId = null;
  let pointerLockExitAt = 0;
  let wasPointerLocked = false;

  function trackGeo(g) {
    trackedGeos.push(g);
    return g;
  }
  function trackMat(m) {
    trackedMats.push(m);
    return m;
  }
  function trackTex(t) {
    trackedTexs.push(t);
    return t;
  }

  function buildMazeGeometry() {
    const cs = sim.cellSize;
    const wh = MAZE_CONFIG.WALL_HEIGHT;
    const worldW = sim.cols * cs;
    const worldH = sim.rows * cs;

    // Suelo y techo compartidos (sin shadow maps)
    const texSize = mobileMode ? 64 : 128;
    const floorTex = trackTex(createProceduralFloorTexture(sim.cols, sim.rows, texSize));
    const floorMat = trackMat(new T.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.92,
      metalness: 0.04,
    }));
    const floorGeo = trackGeo(new T.PlaneGeometry(worldW, worldH));
    const floor = new T.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(worldW / 2, 0, worldH / 2);
    scene.add(floor);

    const ceilMat = trackMat(new T.MeshStandardMaterial({
      color: 0x090e18,
      roughness: 0.98,
      metalness: 0.0,
    }));
    const ceilGeo = trackGeo(new T.PlaneGeometry(worldW, worldH));
    const ceil = new T.Mesh(ceilGeo, ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(worldW / 2, wh, worldH / 2);
    scene.add(ceil);

    // Muros del laberinto en un unico InstancedMesh (1 draw call)
    const wallCells = [];
    for (let gz = 0; gz < sim.rows; gz++) {
      for (let gx = 0; gx < sim.cols; gx++) {
        if (sim.grid[gz][gx] === 1) wallCells.push([gx, gz]);
      }
    }
    const wallTex = trackTex(createProceduralBrickTexture(mobileMode ? 64 : 128));
    const wallGeo = trackGeo(new T.BoxGeometry(cs, wh, cs));
    const wallMat = trackMat(new T.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.88,
      metalness: 0.06,
    }));
    const inst = new T.InstancedMesh(wallGeo, wallMat, wallCells.length);
    const dummy = new T.Object3D();
    wallCells.forEach(([gx, gz], idx) => {
      dummy.position.set((gx + 0.5) * cs, wh / 2, (gz + 0.5) * cs);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);

    // Pedestal celeste y entidad Mew en la meta
    const pedGeo = trackGeo(new T.CylinderGeometry(0.75, 0.95, 0.24, 24));
    const pedMat = trackMat(new T.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      roughness: 0.35,
    }));
    const ped = new T.Mesh(pedGeo, pedMat);
    ped.position.set(sim.goal.x, 0.12, sim.goal.z);
    scene.add(ped);

    mewLight = new T.PointLight(0x93c5fd, 0.85, 8.5, 1.4);
    mewLight.position.set(sim.goal.x, 1.85, sim.goal.z);
    scene.add(mewLight);

    new T.TextureLoader().load(SPRITE_DATA.mew.src, (tex) => {
      if (!scene) {
        tex.dispose();
        return;
      }
      tex.colorSpace = T.SRGBColorSpace;
      tex.magFilter = T.NearestFilter;
      tex.minFilter = T.NearestFilter;
      tex.repeat.set(1 / SPRITE_DATA.mew.frames, 1);
      tex.offset.set(0, 0);
      mewTex = trackTex(tex);
      const spMat = trackMat(new T.SpriteMaterial({ map: tex, transparent: true }));
      mewSprite = new T.Sprite(spMat);
      mewSprite.scale.set(1.35, 1.35, 1);
      mewSprite.position.set(sim.goal.x, 1.25, sim.goal.z);
      scene.add(mewSprite);
    });

    // Amenaza estilizada FNAF (silueta sombria + ojos brillantes)
    stalkerGroup = new T.Group();
    const bodyMat = trackMat(new T.MeshStandardMaterial({
      color: 0x0b0d14,
      roughness: 0.85,
      metalness: 0.2,
    }));
    const torso = new T.Mesh(trackGeo(new T.CylinderGeometry(0.32, 0.38, 1.35, 12)), bodyMat);
    torso.position.y = 0.85;
    stalkerGroup.add(torso);

    const head = new T.Mesh(trackGeo(new T.BoxGeometry(0.52, 0.56, 0.48)), bodyMat);
    head.position.y = 1.76;
    stalkerGroup.add(head);

    const earGeo = trackGeo(new T.ConeGeometry(0.11, 0.28, 6));
    const earL = new T.Mesh(earGeo, bodyMat);
    earL.position.set(-0.2, 2.12, 0);
    earL.rotation.z = 0.25;
    const earR = new T.Mesh(earGeo, bodyMat);
    earR.position.set(0.2, 2.12, 0);
    earR.rotation.z = -0.25;
    stalkerGroup.add(earL, earR);

    const eyeGeo = trackGeo(new T.SphereGeometry(0.055, 8, 6));
    const eyeMat = trackMat(new T.MeshBasicMaterial({ color: 0xff2e43 }));
    const eyeL = new T.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.11, 1.8, 0.24);
    const eyeR = new T.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.11, 1.8, 0.24);
    stalkerGroup.add(eyeL, eyeR);

    stalkerEyeLight = new T.PointLight(0xff2238, 1.25, 5.2, 1.8);
    stalkerEyeLight.position.set(0, 1.78, 0.38);
    stalkerGroup.add(stalkerEyeLight);

    stalkerGroup.position.set(sim.stalker.x, 0, sim.stalker.z);
    scene.add(stalkerGroup);

    // Grupo de particulas guia de Mew (tecla H)
    hintGroup = new T.Group();
    hintGroup.visible = false;
    scene.add(hintGroup);
  }

  function rebuildHintDots() {
    if (!hintGroup) return;
    while (hintGroup.children.length > 0) {
      const child = hintGroup.children.pop();
      hintGroup.remove(child);
    }
    const dotGeo = trackGeo(new T.SphereGeometry(0.12, 8, 6));
    const dotMat = trackMat(new T.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.85,
    }));
    const path = sim.hint.path;
    for (let i = 1; i < path.length; i++) {
      const [gx, gz] = path[i];
      const dot = new T.Mesh(dotGeo, dotMat);
      dot.position.set((gx + 0.5) * sim.cellSize, 0.48, (gz + 0.5) * sim.cellSize);
      hintGroup.add(dot);
    }
    hintGroup.visible = path.length > 1;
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

  function drawStaticOverlay() {
    if (!staticCtx || !staticCanvas || !sim) return;
    const w = staticCanvas.width;
    const h = staticCanvas.height;

    const isFail = sim.state === MAZE_PHASE_STATES.JUMPSCARE_FAIL;
    const isClear =
      sim.state === MAZE_PHASE_STATES.MEW_FOUND ||
      sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY ||
      sim.state === MAZE_PHASE_STATES.SANCTUARY_ACTIVE;

    if (isClear) {
      staticCtx.clearRect(0, 0, w, h);
      staticCanvas.style.opacity = '0';
      if (vignetteEl) {
        const vigAlpha =
          sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY
            ? 1 - sim.transition.eased
            : 0;
        vignetteEl.style.opacity = String(clamp(vigAlpha * 0.6, 0, 1));
      }
      return;
    }

    const intensity = isFail ? 0.92 : sim.stalker.proximity * 0.52;
    staticCanvas.style.opacity = String(clamp(intensity + (sim.state === MAZE_PHASE_STATES.INTRO_TENSION ? 0.16 : 0.04), 0, 0.95));

    if (vignetteEl) {
      vignetteEl.style.opacity = String(0.75 + sim.stalker.proximity * 0.25);
    }

    staticCtx.clearRect(0, 0, w, h);
    if (intensity < 0.04 && sim.state !== MAZE_PHASE_STATES.INTRO_TENSION) return;

    const rawCount = isFail ? 950 : Math.floor(140 + intensity * 500);
    const count = mobileMode ? Math.floor(rawCount * 0.45) : rawCount;
    for (let i = 0; i < count; i++) {
      const rx = Math.random() * w;
      const ry = Math.random() * h;
      const rw = 2 + Math.random() * (isFail ? 22 : 12);
      const rh = 1 + Math.random() * 2;
      const lum = Math.floor(140 + Math.random() * 115);
      staticCtx.fillStyle = `rgba(${lum}, ${lum + 10}, ${lum + 20}, ${isFail ? 0.55 : 0.28})`;
      staticCtx.fillRect(rx, ry, rw, rh);
    }

    // Franjas horizontales de interferencia VHS
    if (isFail || sim.stalker.proximity > 0.32) {
      const bands = isFail ? 6 : 2;
      for (let b = 0; b < bands; b++) {
        const by = Math.random() * h;
        const bh = 3 + Math.random() * 10;
        staticCtx.fillStyle = isFail ? 'rgba(255, 45, 75, 0.34)' : 'rgba(186, 230, 253, 0.14)';
        staticCtx.fillRect(0, by, w, bh);
      }
    }

    // Silueta fugaz con ojos brillantes en el instante del jumpscare
    if (isFail) {
      const jitterX = (Math.random() - 0.5) * 18;
      const jitterY = (Math.random() - 0.5) * 14;
      staticCtx.fillStyle = 'rgba(5, 7, 14, 0.72)';
      staticCtx.beginPath();
      staticCtx.arc(w / 2 + jitterX, h * 0.44 + jitterY, 54, 0, Math.PI * 2);
      staticCtx.fill();
      staticCtx.fillStyle = 'rgba(255, 42, 68, 0.96)';
      staticCtx.beginPath();
      staticCtx.arc(w / 2 - 18 + jitterX, h * 0.42 + jitterY, 7, 0, Math.PI * 2);
      staticCtx.arc(w / 2 + 18 + jitterX, h * 0.42 + jitterY, 7, 0, Math.PI * 2);
      staticCtx.fill();
    }
  }

  function updateHudBindings() {
    if (!sim) return;
    const batFill = document.getElementById('maze-battery-fill');
    const batLabel = document.getElementById('maze-battery-label');
    const threatEl = document.getElementById('maze-threat-badge');
    const lightBtn = document.getElementById('maze-touch-flashlight');

    const pct = Math.round(sim.flashlight.battery);
    if (batFill && Math.abs(pct - lastReportedBattery) >= 1) {
      lastReportedBattery = pct;
      batFill.style.width = `${pct}%`;
      batFill.style.background =
        sim.flashlight.emergencyDim || pct < 22 ? '#fb7185' : pct < 50 ? '#fbbf24' : '#38bdf8';
    }
    if (batLabel) {
      batLabel.textContent = sim.flashlight.emergencyDim
        ? `⚡ Recarga (${pct}%)`
        : sim.flashlight.on
          ? `🔦 ${pct}%`
          : `🌑 Apagada (${pct}%)`;
    }
    if (lightBtn) {
      lightBtn.textContent = sim.flashlight.on ? '🔦 Apagar' : '🔦 Encender';
    }
    if (threatEl) {
      if (sim.state === MAZE_PHASE_STATES.ALERT_PROXIMITY) {
        threatEl.textContent = '⚠ Presencia cerca';
        threatEl.classList.add('alert');
      } else if (sim.state === MAZE_PHASE_STATES.JUMPSCARE_FAIL) {
        threatEl.textContent = '💥 ¡Te encontró!';
        threatEl.classList.add('alert');
      } else if (sim.state === MAZE_PHASE_STATES.MEW_FOUND || sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY) {
        threatEl.textContent = '✨ ¡Mew encontrado!';
        threatEl.classList.remove('alert');
      } else {
        threatEl.textContent = '👁 En penumbra';
        threatEl.classList.remove('alert');
      }
    }

    setMazeProgress({
      state: sim.state,
      attempts: sim.attempts,
      battery: Math.round(sim.flashlight.battery),
      emergencyDim: sim.flashlight.emergencyDim,
      flashlightOn: sim.flashlight.on,
      threatProximity: Number(sim.stalker.proximity.toFixed(2)),
      alertActive: sim.state === MAZE_PHASE_STATES.ALERT_PROXIMITY,
      hintCooldown: Math.ceil(sim.hint.cooldown),
      completed: sim.completed,
      transitionProgress: Number(sim.transition.eased.toFixed(3)),
    });
  }

  function setupInputListeners() {
    if (lifecycleAbort) lifecycleAbort.abort();
    lifecycleAbort = new AbortController();
    const { signal } = lifecycleAbort;

    const onKeyDown = (e) => {
      if (!active || pausedInput) return;
      if (e.target.closest('input,select,textarea')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
      if (e.code === 'KeyF' && !e.repeat) {
        toggleFlashlight();
      }
      if (e.code === 'KeyH' && !e.repeat) {
        triggerHint();
      }
    };

    const onKeyUp = (e) => {
      keys.delete(e.code);
    };

    window.addEventListener('keydown', onKeyDown, { signal });
    window.addEventListener('keyup', onKeyUp, { signal });
    window.addEventListener('blur', () => {
      keys.clear();
      joyVec.x = 0;
      joyVec.y = 0;
      virtualSprint = false;
      dragLook.active = false;
      touchLook.active = false;
    }, { signal });

    if (canvas3d) {
      canvas3d.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

      canvas3d.addEventListener('pointerdown', (e) => {
        if (!active || pausedInput) return;
        if (e.pointerType === 'touch' || e.pointerType === 'pen') {
          setInputMode('touch');
          if (!touchLook.active) {
            touchLook.active = true;
            touchLook.pointerId = e.pointerId;
            touchLook.lastX = e.clientX;
            touchLook.lastY = e.clientY;
            canvas3d.setPointerCapture?.(e.pointerId);
          }
          return;
        }
        setInputMode('keyboard-mouse');
        if (e.button === 2) {
          toggleFlashlight();
          return;
        }
        if (e.button === 0) {
          if (document.pointerLockElement !== canvas3d) {
            try {
              const p = canvas3d.requestPointerLock?.();
              if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch {
              // Fallback a arrastre de raton
            }
          }
          dragLook.active = true;
          dragLook.pointerId = e.pointerId;
          dragLook.lastX = e.clientX;
          dragLook.lastY = e.clientY;
        }
      }, { signal });

      window.addEventListener('pointermove', (e) => {
        if (!active || pausedInput) return;
        if (document.pointerLockElement === canvas3d) return;
        if (touchLook.active && e.pointerId === touchLook.pointerId) {
          const dx = e.clientX - touchLook.lastX;
          const dy = e.clientY - touchLook.lastY;
          touchLook.lastX = e.clientX;
          touchLook.lastY = e.clientY;
          const look = computeTouchLookDelta(dx, dy, 0.0054);
          pendingYaw += look.yawDelta;
          pendingPitch += look.pitchDelta;
          return;
        }
        if (dragLook.active && e.pointerId === dragLook.pointerId) {
          const dx = e.clientX - dragLook.lastX;
          const dy = e.clientY - dragLook.lastY;
          dragLook.lastX = e.clientX;
          dragLook.lastY = e.clientY;
          pendingYaw -= dx * 0.0036;
          pendingPitch -= dy * 0.003;
        }
      }, { signal });

      const stopPointer = (e) => {
        if (dragLook.pointerId === e.pointerId) {
          dragLook.active = false;
          dragLook.pointerId = null;
        }
        if (touchLook.pointerId === e.pointerId) {
          touchLook.active = false;
          touchLook.pointerId = null;
        }
      };
      window.addEventListener('pointerup', stopPointer, { signal });
      window.addEventListener('pointercancel', stopPointer, { signal });

      document.addEventListener('pointerlockchange', () => {
        const locked = document.pointerLockElement === canvas3d;
        if (wasPointerLocked && !locked) {
          pointerLockExitAt = performance.now();
        }
        wasPointerLocked = locked;
      }, { signal });

      document.addEventListener('mousemove', (e) => {
        if (!active || pausedInput) return;
        if (document.pointerLockElement !== canvas3d) return;
        pendingYaw -= (e.movementX || 0) * 0.0024;
        pendingPitch -= (e.movementY || 0) * 0.002;
      }, { signal });
    }

    // Joystick tactil virtual en esquina inferior izquierda
    const joyBase = document.getElementById('maze-joystick');
    const joyKnob = document.getElementById('maze-joystick-knob');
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
        if (!active || pausedInput) return;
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

    const sprintBtn = document.getElementById('maze-touch-sprint');
    if (sprintBtn) {
      const syncSprintBtn = () => {
        sprintBtn.setAttribute('aria-pressed', String(virtualSprint));
        sprintBtn.textContent = virtualSprint ? '⚡ Corriendo' : '⚡ Correr';
        sprintBtn.classList.toggle('primary', virtualSprint);
      };
      syncSprintBtn();
      sprintBtn.addEventListener('click', (e) => {
        e.preventDefault();
        setInputMode('touch');
        virtualSprint = !virtualSprint;
        syncSprintBtn();
      }, { signal });
    }

    const turnBtn = document.getElementById('maze-touch-turn');
    if (turnBtn) {
      turnBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (!active || pausedInput) return;
        pendingYaw += Math.PI;
      }, { signal });
    }

    const hintBtnTouch = document.getElementById('maze-touch-hint');
    if (hintBtnTouch) {
      hintBtnTouch.addEventListener('click', () => triggerHint(), { signal });
    }
  }

  function mount(container, sharedState, options = {}) {
    if (mounted) return;
    hostContainer = container || document.querySelector('.sanctuary-stage-wrap');
    canvas3d = document.getElementById('maze3d-canvas');
    staticCanvas = document.getElementById('maze3d-static-canvas');
    vignetteEl = document.getElementById('maze3d-vignette');
    if (!canvas3d || !hostContainer) return;

    if (typeof options.seed === 'number') {
      seedCounter = options.seed;
    }

    mounted = true;
    active = true;
    mobileMode = isMobileViewport();
    maxPixelRatio = mobileMode ? 1.35 : 2;
    slowFrames = 0;
    transitionStartedFired = false;
    mewFoundFired = false;
    sanctuaryCompleteFired = false;
    wasPointerLocked = false;
    pointerLockExitAt = 0;

    if (staticCanvas) {
      staticCanvas.width = mobileMode ? 160 : 320;
      staticCanvas.height = mobileMode ? 90 : 180;
      staticCtx = staticCanvas.getContext('2d');
    }

    sim = createMazeSimulation({
      seed: seedCounter,
      completed: Boolean(sharedState?.mazeProgress?.completed),
    });

    renderer = new T.WebGLRenderer({
      canvas: canvas3d,
      antialias: !mobileMode,
      preserveDrawingBuffer: true,
      powerPreference: mobileMode ? 'default' : 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.shadowMap.enabled = false;

    scene = new T.Scene();
    scene.background = HORROR_BG.clone();
    scene.fog = new T.FogExp2(HORROR_BG.getHex(), 0.19);

    camera = new T.PerspectiveCamera(68, 16 / 9, 0.1, 75);
    camera.rotation.order = 'YXZ';
    camera.position.set(sim.player.x, MAZE_CONFIG.EYE_HEIGHT, sim.player.z);

    hemiLight = new T.HemisphereLight(HORROR_AMB.getHex(), 0x04060c, 0.24);
    scene.add(hemiLight);

    dirLight = new T.DirectionalLight(0xfffbeb, 0.0);
    dirLight.position.set(12, 24, 14);
    scene.add(dirLight);

    flashlight = new T.SpotLight(0xfff1d4, 5.2, 21, 0.45, 0.58, 1.35);
    flashlight.position.set(0.16, -0.14, 0.05);
    flashlight.target.position.set(0, -0.04, -6);
    camera.add(flashlight);
    camera.add(flashlight.target);
    scene.add(camera);

    buildMazeGeometry();

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncCanvasSize);
      resizeObserver.observe(hostContainer);
    }
    syncCanvasSize();
    setupInputListeners();

    canvas3d.style.display = 'block';
    canvas3d.style.opacity = '1';
    if (staticCanvas) staticCanvas.style.display = 'block';
    if (vignetteEl) vignetteEl.style.display = 'block';

    updateHudBindings();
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
    if (!pausedInput) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) forward += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) strafe -= 1;
    }
    const sprint = !pausedInput && (virtualSprint || keys.has('ShiftLeft') || keys.has('ShiftRight'));
    const yawDelta = pausedInput ? 0 : pendingYaw;
    const pitchDelta = pausedInput ? 0 : pendingPitch;
    pendingYaw = 0;
    pendingPitch = 0;

    stepMazeSimulation(sim, dt, {
      forward,
      strafe,
      yawDelta,
      pitchDelta,
      sprint,
    });

    // Procesar eventos de audio/UI generados durante la simulacion
    for (const ev of sim.events) {
      if (ev.type === 'batteryDepleted') {
        music.playBatteryLowSfx();
        callbacks.onDialogue?.('Sailor Venus', '¡Se agotó la batería de la linterna! Apágala unos segundos para recargar.', 3.4);
      } else if (ev.type === 'jumpscare') {
        music.playJumpscareSting();
        if (document.pointerLockElement === canvas3d) {
          document.exitPointerLock?.();
        }
      } else if (ev.type === 'attemptReset') {
        callbacks.onDialogue?.('Sailor Venus', 'Respira... escucha los pasos en la oscuridad y apaga la linterna si se acerca.', 4.0);
      }
    }

    if (hintGroup && sim.hint.timer <= 0 && hintGroup.visible) {
      hintGroup.visible = false;
    }

    // Audio direccional segun proximidad de amenaza
    if (
      sim.state === MAZE_PHASE_STATES.EXPLORING ||
      sim.state === MAZE_PHASE_STATES.ALERT_PROXIMITY ||
      sim.state === MAZE_PHASE_STATES.INTRO_TENSION
    ) {
      music.setThreatProximityAudio(sim.stalker.proximity, sim.stalker.pan);
    }

    // Animar sprite de Mew en 3D
    if (mewSprite && mewTex) {
      const sp = SPRITE_DATA.mew;
      const seq = sim.state === MAZE_PHASE_STATES.MEW_FOUND || sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY
        ? sp.anims.happy
        : sp.anims.float_down;
      const idx = seq[Math.floor(sim.simTime * 6) % seq.length];
      mewTex.offset.set(idx / sp.frames, 0);
      mewSprite.position.y = 1.28 + Math.sin(sim.simTime * 3.2) * 0.14;
    }

    // Actualizar entidad acechadora
    if (stalkerGroup) {
      if (sim.state === MAZE_PHASE_STATES.JUMPSCARE_FAIL) {
        const fwdX = -Math.sin(sim.player.yaw);
        const fwdZ = -Math.cos(sim.player.yaw);
        stalkerGroup.position.set(
          sim.player.x + fwdX * 0.92 + (Math.random() - 0.5) * 0.08,
          (Math.random() - 0.5) * 0.06,
          sim.player.z + fwdZ * 0.92 + (Math.random() - 0.5) * 0.08
        );
        stalkerGroup.lookAt(sim.player.x, 1.5, sim.player.z);
        if (stalkerEyeLight) stalkerEyeLight.intensity = 3.2;
      } else if (
        sim.state === MAZE_PHASE_STATES.MEW_FOUND ||
        sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY ||
        sim.state === MAZE_PHASE_STATES.SANCTUARY_ACTIVE
      ) {
        stalkerGroup.visible = false;
      } else {
        stalkerGroup.visible = true;
        stalkerGroup.position.set(sim.stalker.x, Math.abs(Math.sin(sim.simTime * 5.2)) * 0.05, sim.stalker.z);
        stalkerGroup.rotation.y = sim.stalker.yaw;
        if (stalkerEyeLight) {
          stalkerEyeLight.intensity = 1.0 + sim.stalker.proximity * 2.1;
        }
      }
    }

    // Actualizar linterna
    if (flashlight) {
      if (
        sim.state === MAZE_PHASE_STATES.MEW_FOUND ||
        sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY
      ) {
        flashlight.intensity = Math.max(0, flashlight.intensity - dt * 5);
      } else if (sim.flashlight.emergencyDim) {
        flashlight.intensity = 0.65 * sim.flashlight.flicker;
        flashlight.distance = 7.5;
      } else if (sim.flashlight.on) {
        flashlight.intensity = 5.4 * sim.flashlight.flicker;
        flashlight.distance = 21;
      } else {
        flashlight.intensity = 0;
      }
    }

    // Camara, iluminacion y estados de Mew / Transicion
    if (sim.state === MAZE_PHASE_STATES.MEW_FOUND) {
      if (!mewFoundFired) {
        mewFoundFired = true;
        music.stopMazeTension(350);
        music.playMeetMewSfx();
        if (document.pointerLockElement === canvas3d) {
          document.exitPointerLock?.();
        }
        callbacks.onMewFound?.();
      }
      const p = clamp(sim.stateTimer / MAZE_CONFIG.MEW_REVEAL_DURATION_S, 0, 1);
      scene.fog.density = 0.19 - p * 0.13;
      if (mewLight) {
        mewLight.color.setHex(0xf9a8d4);
        mewLight.intensity = 1.2 + p * 3.4;
      }
      hemiLight.intensity = 0.24 + p * 0.45;
      camera.position.set(sim.player.x, MAZE_CONFIG.EYE_HEIGHT, sim.player.z);
      tempLookCam.position.copy(camera.position);
      tempLookCam.lookAt(sim.goal.x, 1.25, sim.goal.z);
      camera.quaternion.slerp(tempLookCam.quaternion, Math.min(1, dt * 4.5));
    } else if (sim.state === MAZE_PHASE_STATES.TRANSITION_TO_SANCTUARY) {
      if (!transitionStartedFired) {
        transitionStartedFired = true;
        camStartPos.copy(camera.position);
        camStartQuat.copy(camera.quaternion);
        camEndPos.set(sim.goal.x - 1.6, 12.5, sim.goal.z + 7.2);
        tempLookCam.position.copy(camEndPos);
        tempLookCam.lookAt(sim.goal.x, 0.4, sim.goal.z);
        camEndQuat.copy(tempLookCam.quaternion);
        music.crossfadeMazeToSanctuary(MAZE_CONFIG.TRANSITION_DURATION_S * 1000);
        callbacks.onTransitionStart?.();
      }

      const u = sim.transition.eased;
      camera.position.lerpVectors(camStartPos, camEndPos, u);
      camera.quaternion.slerpQuaternions(camStartQuat, camEndQuat, u);

      scene.background.copy(HORROR_BG).lerp(SANCTUARY_BG, u);
      scene.fog.color.copy(HORROR_BG).lerp(SANCTUARY_BG, u);
      scene.fog.density = 0.06 + (0.004 - 0.06) * u;

      hemiLight.color.copy(HORROR_AMB).lerp(SANCTUARY_AMB, u);
      hemiLight.intensity = 0.69 + (1.85 - 0.69) * u;
      dirLight.intensity = 1.45 * u;
      if (mewLight) mewLight.intensity = 4.6 * (1 - u * 0.4);

      if (canvas3d) {
        canvas3d.style.opacity = u < 0.58 ? '1' : String(clamp(1 - (u - 0.58) / 0.42, 0, 1));
      }
      callbacks.onTransitionProgress?.(u);
    } else if (sim.state === MAZE_PHASE_STATES.SANCTUARY_ACTIVE) {
      if (!sanctuaryCompleteFired) {
        sanctuaryCompleteFired = true;
        callbacks.onTransitionComplete?.();
      }
      return;
    } else {
      const bobY = sim.player.moving ? Math.sin(sim.player.bobPhase) * 0.045 : Math.sin(sim.simTime * 1.8) * 0.008;
      const shake = sim.state === MAZE_PHASE_STATES.JUMPSCARE_FAIL
        ? 0.075
        : sim.stalker.proximity > 0.45
          ? (sim.stalker.proximity - 0.45) * 0.025
          : 0;
      camera.position.set(
        sim.player.x + (Math.random() - 0.5) * shake,
        MAZE_CONFIG.EYE_HEIGHT + bobY + (Math.random() - 0.5) * shake,
        sim.player.z + (Math.random() - 0.5) * shake
      );
      camera.rotation.y = sim.player.yaw;
      camera.rotation.x = sim.player.pitch;
      if (scene.fog) {
        scene.fog.density = 0.18 + sim.stalker.proximity * 0.045;
      }
    }

    drawStaticOverlay();
    if (sim.state !== lastHudState || Math.abs(sim.flashlight.battery - lastReportedBattery) >= 1) {
      lastHudState = sim.state;
      updateHudBindings();
    } else {
      setMazeProgress({
        threatProximity: Number(sim.stalker.proximity.toFixed(2)),
        hintCooldown: Math.ceil(sim.hint.cooldown),
      });
    }

    renderer.render(scene, camera);
  }

  function startAudio() {
    music.startMazeTension();
  }

  function toggleFlashlight() {
    if (!sim) return false;
    const res = toggleSimulationFlashlight(sim);
    music.playFlashlightClickSfx(res);
    updateHudBindings();
    return res;
  }

  function triggerHint() {
    if (!sim) return false;
    const ok = triggerSimulationHint(sim);
    if (!ok && sim.hint.cooldown > 0) {
      callbacks.onDialogue?.('Mew ✨', `Espera ${Math.ceil(sim.hint.cooldown)} s para otro destello guía.`, 2.4);
    } else if (ok) {
      music.playHeartSfx();
      rebuildHintDots();
      callbacks.onDialogue?.('Mew ✨', '¡Sigue mis destellos celestes hacia la salida!', 3.2);
    }
    return ok;
  }

  function restart(newSeed = true, container = hostContainer, sharedState = null) {
    if (newSeed) seedCounter += 19;
    const targetContainer = container || hostContainer || document.querySelector('.sanctuary-stage-wrap');
    const prevCompleted = Boolean(sharedState?.mazeProgress?.completed ?? sim?.completed);
    transitionStartedFired = false;
    mewFoundFired = false;
    sanctuaryCompleteFired = false;
    dispose();
    mount(targetContainer, { mazeProgress: { completed: prevCompleted } });
    startAudio();
  }

  function setPausedInput(val) {
    pausedInput = Boolean(val);
    if (pausedInput) {
      keys.clear();
      joyVec.x = 0;
      joyVec.y = 0;
      virtualSprint = false;
      if (document.pointerLockElement === canvas3d) {
        document.exitPointerLock?.();
      }
    }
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
    virtualSprint = false;
    dragLook.active = false;
    touchLook.active = false;

    if (canvas3d && document.pointerLockElement === canvas3d) {
      document.exitPointerLock?.();
    }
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

    if (renderer) {
      renderer.dispose();
    }
    renderer = null;
    scene = null;
    camera = null;
    hemiLight = null;
    dirLight = null;
    flashlight = null;
    mewLight = null;
    mewSprite = null;
    mewTex = null;
    stalkerGroup = null;
    stalkerEyeLight = null;
    hintGroup = null;

    if (canvas3d) canvas3d.style.display = 'none';
    if (staticCanvas) staticCanvas.style.display = 'none';
    if (vignetteEl) vignetteEl.style.display = 'none';
  }

  function renderIdle(dt) {
    if (!mounted || !sim || !renderer || !scene || !camera) return;
    sim.simTime += clamp(dt, 0, 0.05);
    camera.position.set(sim.player.x, MAZE_CONFIG.EYE_HEIGHT + Math.sin(sim.simTime * 1.4) * 0.01, sim.player.z);
    camera.rotation.y = sim.player.yaw + Math.sin(sim.simTime * 0.45) * 0.04;
    camera.rotation.x = sim.player.pitch;
    drawStaticOverlay();
    renderer.render(scene, camera);
  }

  return {
    mount,
    update,
    renderIdle,
    dispose,
    startAudio,
    toggleFlashlight,
    triggerHint,
    restart,
    setPausedInput,
    capture,
    wasRecentlyPointerLocked: () => wasPointerLocked || (performance.now() - pointerLockExitAt < 400),
    getSim: () => sim,
    isMounted: () => mounted,
  };
}
