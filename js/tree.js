// See: docs/decisions/0001-escenas.md & docs/decisions/0007-vendor-three-y-carga.md
import * as T from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';

let renderer, scene, camera, controls, composer, tree, lights, star, snow;
let host = null;
let resizeObserver = null;
let lifecycleAbort = null;
let raf = 0;
let active = false;
let paused = false;
let time = 0;
let last = 0;
let slow = 0;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let spinning = !reduce.matches;

const sharedGeos = [];
const sharedMats = [];
const sharedTex = [];

function trackGeo(g) {
  sharedGeos.push(g);
  return g;
}

function trackMat(m) {
  sharedMats.push(m);
  return m;
}

function mesh(geo, mat, parent = scene) {
  const m = new T.Mesh(geo, mat);
  parent.add(m);
  return m;
}

export function mount(container = document.querySelector('#tree-stage')) {
  host = container || document.querySelector('#tree-stage');
  if (renderer || !host) return;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = false;
    host.append(renderer.domElement);

    scene = new T.Scene();
    scene.background = new T.Color('#d9effc');
    scene.fog = new T.Fog('#d9effc', 16, 38);

    camera = new T.PerspectiveCamera(42, 1, 0.1, 70);
    camera.position.set(9, 7, 13);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 3, 0);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 9;
    controls.maxDistance = 23;
    controls.maxPolarAngle = Math.PI * 0.48;

    scene.add(new T.HemisphereLight(0xffffff, 0x779cb5, 2));
    const sun = new T.DirectionalLight(0xfff6e2, 2);
    sun.position.set(7, 12, 7);
    scene.add(sun);

    const whiteMat = trackMat(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.15 }));
    const island = mesh(trackGeo(new T.CylinderGeometry(4.8, 4.5, 0.65, 64)), whiteMat);
    island.position.y = -0.35;

    tree = new T.Group();
    scene.add(tree);
    const trunkMat = trackMat(new T.MeshStandardMaterial({ color: 0x98795f, roughness: 0.45, metalness: 0.15 }));
    const trunk = mesh(trackGeo(new T.CylinderGeometry(0.25, 0.35, 1.3, 16)), trunkMat, tree);
    trunk.position.y = 0.6;

    const tierMats = [
      trackMat(new T.MeshStandardMaterial({ color: 0x8fcbd3, roughness: 0.45, metalness: 0.15 })),
      trackMat(new T.MeshStandardMaterial({ color: 0x77b5c4, roughness: 0.45, metalness: 0.15 })),
    ];
    const capMat = trackMat(new T.MeshStandardMaterial({ color: 0xf5fbff, roughness: 0.45, metalness: 0.15 }));

    for (let tier = 0; tier < 7; tier++) {
      const y = 1 + tier * 0.68;
      const r = 2.5 - tier * 0.29;
      const branch = mesh(trackGeo(new T.ConeGeometry(r, 1.8, 32)), tierMats[tier % 2], tree);
      branch.position.y = y;
      const cap = mesh(trackGeo(new T.ConeGeometry(r * 0.92, 1.2, 32)), capMat, tree);
      cap.position.y = y + 0.38;
    }

    lights = new T.Group();
    tree.add(lights);
    const bulbGeo = trackGeo(new T.SphereGeometry(0.055, 8, 6));
    const bulbMatBlue = trackMat(new T.MeshStandardMaterial({
      color: 0xc6edff,
      roughness: 0.45,
      metalness: 0.15,
      emissive: 0x89d7ff,
      emissiveIntensity: 3,
    }));
    const bulbMatGold = trackMat(new T.MeshStandardMaterial({
      color: 0xffde8a,
      roughness: 0.45,
      metalness: 0.15,
      emissive: 0xffd26c,
      emissiveIntensity: 3,
    }));
    for (let i = 0; i < 160; i++) {
      const y = 0.6 + (i / 160) * 5.7;
      const a = i * 0.36;
      const r = 2.65 * (1 - y / 7);
      const bulb = mesh(bulbGeo, i % 3 ? bulbMatBlue : bulbMatGold, lights);
      bulb.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    }

    const ballGeo = trackGeo(new T.SphereGeometry(0.13, 12, 8));
    const ballMats = [0x7cbee8, 0xffffff, 0xc5d4e0].map((c) =>
      trackMat(new T.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.7 }))
    );
    for (let i = 0; i < 55; i++) {
      const y = 1 + (i % 11) * 0.42;
      const a = i * 2.4;
      const r = 2.6 * (1 - y / 7);
      const ball = mesh(ballGeo, ballMats[i % 3], tree);
      ball.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    }

    const shape = new T.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      const r = i % 2 ? 0.22 : 0.5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i) shape.lineTo(x, y);
      else shape.moveTo(x, y);
    }
    shape.closePath();
    const starMat = trackMat(new T.MeshStandardMaterial({
      color: 0xffd978,
      roughness: 0.45,
      metalness: 0.15,
      emissive: 0xffce58,
      emissiveIntensity: 2,
    }));
    star = mesh(trackGeo(new T.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false })), starMat, tree);
    star.position.set(0, 6.4, 0);

    const giftGeo = trackGeo(new T.BoxGeometry(0.6, 0.5, 0.6));
    const ribbonGeo = trackGeo(new T.BoxGeometry(0.1, 0.52, 0.62));
    const giftMats = [0xa1d6f3, 0xf2d4e1, 0xffffff].map((c) =>
      trackMat(new T.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.15 }))
    );
    for (let i = 0; i < 7; i++) {
      const gift = mesh(giftGeo, giftMats[i % 3]);
      gift.position.set(Math.cos(i) * 3, 0.25, Math.sin(i) * 3);
      mesh(ribbonGeo, whiteMat, gift);
    }

    new T.TextureLoader().load('images/hachiware-navidad.jpeg', (tex) => {
      if (!scene) {
        tex.dispose();
        return;
      }
      tex.colorSpace = T.SRGBColorSpace;
      sharedTex.push(tex);
      const spriteMat = trackMat(new T.SpriteMaterial({ map: tex }));
      const pic = new T.Sprite(spriteMat);
      pic.position.set(-3.4, 1, 1);
      pic.scale.set(1.5, 1.5, 1);
      scene.add(pic);
    });

    const count = innerWidth < 650 ? 350 : 850;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (Math.random() - 0.5) * 24;
      pos[i + 1] = Math.random() * 15;
      pos[i + 2] = (Math.random() - 0.5) * 24;
    }
    const geo = trackGeo(new T.BufferGeometry());
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const snowMat = trackMat(new T.PointsMaterial({ color: 0xffffff, size: 0.075, transparent: true, opacity: 0.85 }));
    snow = new T.Points(geo, snowMat);
    scene.add(snow);

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new T.Vector2(400, 300), 0.22, 0.35, 2));
    composer.addPass(new OutputPass());

    lifecycleAbort = new AbortController();
    document.addEventListener('visibilitychange', () => {
      if (active) show(true);
    }, { signal: lifecycleAbort.signal });

    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();
  } catch (e) {
    host.innerHTML = '<img src="images/hachiware-navidad.jpeg" alt="Hachiware navideño"><p>No se pudo iniciar el árbol 3D en este dispositivo.</p>';
    console.warn(e);
  }
}

export const init = mount;

function resize() {
  if (!renderer || !host || !host.clientWidth) return;
  const w = host.clientWidth;
  const h = host.clientHeight;
  renderer.setSize(w, h);
  composer?.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

export function update(dt) {
  if (!composer || !scene || !camera) return;
  if (!paused && !reduce.matches) time += dt;
  const t = reduce.matches ? 12 : time;
  tree.scale.setScalar(Math.max(0.001, Math.min(1, t / 5)));
  lights.visible = t > 5;
  star.visible = t > 9;
  star.material.emissiveIntensity = t > 9 ? 2 : 0;
  controls.autoRotate = false;
  controls.update(dt);
  if (!paused && spinning) tree.rotation.y += dt * 0.32;
  if (!paused && !reduce.matches) {
    const a = snow.geometry.attributes.position;
    for (let i = 1; i < a.array.length; i += 3) {
      a.array[i] -= dt * 0.8;
      if (a.array[i] < 0) a.array[i] = 15;
    }
    a.needsUpdate = true;
  }
  if (dt > 0.04 && ++slow > 90) {
    renderer.setPixelRatio(1);
    composer.passes[1].enabled = false;
    resize();
    slow = 0;
  }
  composer.render();
}

function frame(now) {
  raf = 0;
  if (!active || document.hidden || !composer) return;
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  update(dt);
  raf = requestAnimationFrame(frame);
}

export function show(value) {
  active = value;
  if (value) {
    mount();
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
  } else {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

export function dispose() {
  active = false;
  cancelAnimationFrame(raf);
  raf = 0;
  lifecycleAbort?.abort();
  lifecycleAbort = null;
  resizeObserver?.disconnect();
  resizeObserver = null;
  controls?.dispose();
  composer?.dispose();
  for (const g of sharedGeos) g.dispose();
  for (const m of sharedMats) m.dispose();
  for (const tx of sharedTex) tx.dispose();
  sharedGeos.length = 0;
  sharedMats.length = 0;
  sharedTex.length = 0;
  if (renderer) {
    renderer.dispose();
    renderer.domElement.remove();
  }
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  composer = null;
  tree = null;
  lights = null;
  star = null;
  snow = null;
}

export function pause() {
  paused = !paused;
  const btn = document.querySelector('#tree-play-btn');
  if (btn) btn.textContent = paused ? 'Reanudar' : 'Pausar';
}

export function restart() {
  time = 0;
  if (tree) tree.rotation.y = 0;
  paused = false;
  const btn = document.querySelector('#tree-play-btn');
  if (btn) btn.textContent = 'Pausar';
  reset();
}

export function reset() {
  camera?.position.set(9, 7, 13);
  controls?.target.set(0, 3, 0);
  controls?.update();
}

export function capture() {
  if (renderer) {
    const a = document.createElement('a');
    a.download = 'arbol-celeste.png';
    a.href = renderer.domElement.toDataURL();
    a.click();
  }
}

export function toggleRotation() {
  spinning = !spinning;
  const button = document.querySelector('#tree-spin-btn');
  if (button) {
    button.textContent = spinning ? 'Detener giro' : 'Girar árbol';
    button.setAttribute('aria-pressed', String(spinning));
  }
}

const spinButton = document.querySelector('#tree-spin-btn');
if (spinButton) {
  spinButton.textContent = spinning ? 'Detener giro' : 'Girar árbol';
  spinButton.setAttribute('aria-pressed', String(spinning));
}
