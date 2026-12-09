// Escena procedural Sunset Bridge Halftone en HTML5 Canvas 2D
// Ver: docs/decisions/0004-sunset-bridge.md

const W = 720;
const H = 840;
const HZ_RATIO = 0.60;
const TAU = Math.PI * 2;
const LEVELS = 32;

const SKY_LOW = [
  [0.00, [0.04, 0.03, 0.11]],
  [0.32, [0.13, 0.07, 0.24]],
  [0.60, [0.36, 0.14, 0.31]],
  [0.82, [0.86, 0.30, 0.35]],
  [1.00, [0.98, 0.56, 0.28]],
];

const SKY_HIGH = [
  [0.00, [0.09, 0.07, 0.20]],
  [0.32, [0.21, 0.13, 0.34]],
  [0.60, [0.48, 0.22, 0.38]],
  [0.82, [0.94, 0.44, 0.42]],
  [1.00, [1.00, 0.72, 0.42]],
];

const HT_BG = [16, 11, 26];
const FALLBACK_DURATION = 246.26;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

let canvas, ctx, imageData, glowCanvas, glowCtx, audio;
let active = false;
let paused = reduceMotion.matches;
let glowEnabled = true;
let raf = 0;
let lastNow = 0;
let simTime = 0;
let frameIdx = 0;
let cell = 8;
let gw = W / cell;
let gh = H / cell;
let world = null;
let sunX = 0;
let sunY = 0;
let dragging = false;
let lifecycleAbort = null;

const maskCache = new Map();

function createRng(seed = 7) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStops(stops, t) {
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (t <= t1) {
      const u = (t - t0) / Math.max(1e-6, t1 - t0);
      return [
        c0[0] + (c1[0] - c0[0]) * u,
        c0[1] + (c1[1] - c0[1]) * u,
        c0[2] + (c1[2] - c0[2]) * u,
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function buildSkyRows(hz, sunElev) {
  const rows = new Float32Array(hz * 3);
  const mix = Math.max(0, Math.min(1, sunElev));
  const denom = Math.max(1, hz - 1);
  for (let y = 0; y < hz; y++) {
    const t = y / denom;
    const low = sampleStops(SKY_LOW, t);
    const high = sampleStops(SKY_HIGH, t);
    const off = y * 3;
    rows[off] = low[0] * (1 - mix) + high[0] * mix;
    rows[off + 1] = low[1] * (1 - mix) + high[1] * mix;
    rows[off + 2] = low[2] * (1 - mix) + high[2] * mix;
  }
  return rows;
}

function getHalftoneMasks(c) {
  let table = maskCache.get(c);
  if (table) return table;
  table = [];
  const half = (c - 1) / 2;
  const maxR = c * 0.48;
  const minR = 0.5;
  for (let lvl = 0; lvl < LEVELS; lvl++) {
    const r = minR + (maxR - minR) * (lvl / (LEVELS - 1));
    const arr = new Uint16Array(c * c);
    for (let dy = 0; dy < c; dy++) {
      for (let dx = 0; dx < c; dx++) {
        const dist = Math.hypot(dx - half, dy - half);
        const alpha = Math.max(0, Math.min(1, r - dist + 0.6));
        arr[dy * c + dx] = Math.round(alpha * 256);
      }
    }
    table.push(arr);
  }
  maskCache.set(c, table);
  return table;
}

function buildWorld(w, h, seed = 7) {
  const rng = createRng(seed);
  const hz = Math.max(12, Math.floor(h * HZ_RATIO));
  const deck = Math.max(6, hz - 4);
  const baseSky = buildSkyRows(hz, 0.15);

  const starCount = Math.max(14, Math.floor((w * hz) / 150));
  const starMaxY = Math.max(2, Math.floor(hz * 0.58));
  const stars = [];
  for (let i = 0; i < starCount; i++) {
    stars.push({
      x: Math.floor(rng() * w),
      y: Math.floor(rng() * starMaxY),
      phase: rng() * TAU,
    });
  }

  const cityMask = new Uint8Array(hz * w);
  const cityCol = new Float32Array(hz * w * 3);
  const windows = [];

  function addLayer(hmin, hmax, color, haze, lit) {
    let x = -2;
    while (x < w) {
      const bw = 4 + Math.floor(rng() * Math.max(2, Math.floor(w / 12) - 4));
      const bh = hmin + Math.floor(rng() * Math.max(2, hmax - hmin));
      const top = Math.max(0, hz - bh);
      const x0 = Math.max(0, x);
      const x1 = Math.min(w, x + bw);
      for (let py = top; py < hz; py++) {
        const skyOff = py * 3;
        const r = color[0] * (1 - haze) + baseSky[skyOff] * haze;
        const g = color[1] * (1 - haze) + baseSky[skyOff + 1] * haze;
        const b = color[2] * (1 - haze) + baseSky[skyOff + 2] * haze;
        for (let px = x0; px < x1; px++) {
          const idx = py * w + px;
          if (!cityMask[idx] || lit) {
            cityMask[idx] = 1;
            const cOff = idx * 3;
            cityCol[cOff] = r;
            cityCol[cOff + 1] = g;
            cityCol[cOff + 2] = b;
            if (lit && (px % 2 === 0) && (py % 2 === 0) && py > top + 1 && rng() < 0.55) {
              windows.push({ x: px, y: py, phase: Math.floor(rng() * 150) });
            }
          }
        }
      }
      x += bw + Math.floor(rng() * 2);
    }
  }

  addLayer(Math.max(4, Math.floor(hz / 8)), Math.max(8, Math.floor(hz / 3)), [0.20, 0.10, 0.26], 0.45, false);
  addLayer(Math.max(4, Math.floor(hz / 10)), Math.max(10, Math.floor(hz * 0.36)), [0.09, 0.05, 0.13], 0.0, true);

  const bridgeMask = new Uint8Array(h * w);
  const bridgeCol = new Float32Array(h * w * 3);

  function putBridge(y, x, c) {
    if (y >= 0 && y < h && x >= 0 && x < w) {
      const idx = y * w + x;
      bridgeMask[idx] = 1;
      const off = idx * 3;
      bridgeCol[off] = c[0];
      bridgeCol[off + 1] = c[1];
      bridgeCol[off + 2] = c[2];
    }
  }

  const tLeft = Math.floor(w * 0.22);
  const tRight = Math.floor(w * 0.78);
  const towerTop = Math.max(4, deck - Math.max(12, Math.floor(hz / 3)));

  for (const tx of [tLeft, tRight]) {
    for (let ty = towerTop; ty < Math.min(h, hz + 18); ty++) {
      putBridge(ty, tx - 1, [0.42, 0.16, 0.22]);
      putBridge(ty, tx, [0.34, 0.15, 0.22]);
      putBridge(ty, tx + 1, [0.22, 0.10, 0.16]);
    }
  }

  const mid = 0.5 * (tLeft + tRight);
  const span = Math.max(1, 0.5 * (tRight - tLeft));
  for (let x = 0; x < w; x++) {
    let cy;
    if (x <= tLeft) {
      const norm = (tLeft - x) / Math.max(1, tLeft);
      cy = Math.floor(towerTop + (deck - towerTop) * Math.pow(norm, 1.4));
    } else if (x >= tRight) {
      const norm = (x - tRight) / Math.max(1, w - 1 - tRight);
      cy = Math.floor(towerTop + (deck - towerTop) * Math.pow(norm, 1.4));
    } else {
      const norm = Math.pow((x - mid) / span, 2);
      cy = Math.floor(towerTop + (deck - towerTop - 4) * norm);
    }
    putBridge(cy, x, [0.72, 0.28, 0.24]);
    if (x % 2 === 0 && cy < deck) {
      for (let hy = cy + 1; hy < deck; hy++) {
        putBridge(hy, x, [0.50, 0.20, 0.22]);
      }
    }
  }

  for (let x = 0; x < w; x++) {
    putBridge(deck, x, [0.62, 0.30, 0.28]);
    putBridge(deck + 1, x, [0.14, 0.07, 0.14]);
  }

  const cars = [];
  for (let i = 0; i < 14; i++) {
    cars.push({
      pos: rng() * w,
      speed: rng() < 0.5 ? -0.45 : 0.45,
      lane: i % 2,
    });
  }

  return {
    gw: w,
    gh: h,
    hz,
    deck,
    tLeft,
    tRight,
    towerTop,
    rng,
    stars,
    cityMask,
    cityCol,
    windows,
    bridgeMask,
    bridgeCol,
    cars,
    boatX: -10,
    boatBoost: 0,
    buf: new Float32Array(h * w * 3),
  };
}

function stepWorld(wObj, dt) {
  const w = wObj.gw;
  for (const car of wObj.cars) {
    car.pos = (((car.pos + car.speed * dt * 30) % w) + w) % w;
  }
  const span = w + 20;
  wObj.boatX = ((((wObj.boatX + 10 + (14 + wObj.boatBoost) * dt) % span) + span) % span) - 10;
  if (dt > 0) wObj.boatBoost *= Math.exp(-dt * 2.5);
}

function renderScene(wObj) {
  const { gw: w, gh: h, hz, deck, buf } = wObj;
  const sunElev = Math.max(0, Math.min(1, 1 - sunY / Math.max(1, deck)));
  const tau = simTime * 0.65;
  const skyRows = buildSkyRows(hz, sunElev);
  const wh = h - hz;

  const cloudR = 0.16 + 0.06 * sunElev;
  const cloudG = 0.09 + 0.03 * sunElev;
  const cloudB = 0.24 + 0.04 * sunElev;
  const haloG = 0.35 + 0.14 * sunElev;
  const haloB = 0.10 + 0.06 * sunElev;
  const haloScale = 1 / Math.max(4, w * 0.07);
  const coreScale = 1 / Math.max(2.5, w * 0.045);

  const cloudMask = new Uint8Array(hz * w);
  for (let y = 0; y < hz; y++) {
    const sr = skyRows[y * 3];
    const sg = skyRows[y * 3 + 1];
    const sb = skyRows[y * 3 + 2];
    const inCloudBand = y < hz * 0.65;
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const off = idx * 3;
      let r = sr;
      let g = sg;
      let b = sb;
      if (inCloudBand) {
        const cw =
          Math.sin(x * 0.13 + tau * 2.0) * Math.cos(y * 0.42 + 0.6 * Math.sin(x * 0.08 + tau)) +
          0.45 * Math.sin(x * 0.29 - tau * 2.5 + y * 0.20);
        if (cw > 0.28) {
          cloudMask[idx] = 1;
          r = cloudR;
          g = cloudG;
          b = cloudB;
        }
      }
      buf[off] = r;
      buf[off + 1] = g;
      buf[off + 2] = b;
    }
  }

  // Estrellas en cielo despejado
  const starVis = 1 - 0.65 * sunElev;
  if (starVis > 0.05) {
    for (const s of wObj.stars) {
      const idx = s.y * w + s.x;
      if (!cloudMask[idx]) {
        const tw = (0.45 + 0.55 * Math.sin(simTime * 3.2 + s.phase)) * starVis;
        const off = idx * 3;
        buf[off] += tw * 0.75;
        buf[off + 1] += tw * 0.80;
        buf[off + 2] += tw * 0.95;
      }
    }
  }

  // Sol + halo
  for (let y = 0; y < hz; y++) {
    const dy = (y - sunY) * 1.2;
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - sunX, dy);
      const halo = Math.exp(-d * haloScale) * 0.55;
      const core = Math.max(0, Math.min(1, 1 - d * coreScale));
      const off = (y * w + x) * 3;
      let r = buf[off] + halo * 0.85;
      let g = buf[off + 1] + halo * haloG;
      let b = buf[off + 2] + halo * haloB;
      if (core > 0) {
        r = r * (1 - core) + core * 1.0;
        g = g * (1 - core) + core * 0.94;
        b = b * (1 - core) + core * 0.72;
      }
      buf[off] = r;
      buf[off + 1] = g;
      buf[off + 2] = b;
    }
  }

  // Ciudad y ventanas parpadeantes
  for (let i = 0; i < hz * w; i++) {
    if (wObj.cityMask[i]) {
      const off = i * 3;
      buf[off] = wObj.cityCol[off];
      buf[off + 1] = wObj.cityCol[off + 1];
      buf[off + 2] = wObj.cityCol[off + 2];
    }
  }
  let litWindows = 0;
  for (const win of wObj.windows) {
    if ((frameIdx + win.phase) % 150 < 118) {
      litWindows++;
      const off = (win.y * w + win.x) * 3;
      buf[off] = 1.0;
      buf[off + 1] = 0.78;
      buf[off + 2] = 0.38;
    }
  }

  // Puente + balizas
  for (let i = 0; i < hz * w; i++) {
    if (wObj.bridgeMask[i]) {
      const off = i * 3;
      buf[off] = wObj.bridgeCol[off];
      buf[off + 1] = wObj.bridgeCol[off + 1];
      buf[off + 2] = wObj.bridgeCol[off + 2];
    }
  }
  const beaconOn = 0.5 + 0.5 * Math.sin(simTime * 3.8);
  const byBeacon = Math.max(0, wObj.towerTop - 1);
  if (byBeacon < hz) {
    for (const txB of [wObj.tLeft, wObj.tRight]) {
      if (txB >= 0 && txB < w) {
        const off = (byBeacon * w + txB) * 3;
        buf[off] = 0.95 * beaconOn + 0.20;
        buf[off + 1] = 0.16 * beaconOn + 0.05;
        buf[off + 2] = 0.22 * beaconOn + 0.05;
      }
    }
  }

  // Coches con destello sutil
  for (const car of wObj.cars) {
    const cx = ((Math.floor(car.pos) % w) + w) % w;
    const cy = car.lane === 0 ? deck - 1 : deck;
    if (cy >= 0 && cy < hz) {
      const off = (cy * w + cx) * 3;
      const fwd = car.speed > 0;
      const r = 1.0;
      const g = fwd ? 0.92 : 0.24;
      const b = fwd ? 0.55 : 0.22;
      buf[off] = r;
      buf[off + 1] = g;
      buf[off + 2] = b;
      const hx = (cx + (fwd ? 1 : -1) + w) % w;
      const hOff = (cy * w + hx) * 3;
      buf[hOff] = Math.min(1, buf[hOff] + r * 0.28);
      buf[hOff + 1] = Math.min(1, buf[hOff + 1] + g * 0.28);
      buf[hOff + 2] = Math.min(1, buf[hOff + 2] + b * 0.28);
    }
  }

  // Agua con reflejo ondulado y reflejo solar
  const sunWaterBoost = 0.75 + 0.25 * (1 - sunElev);
  const whDecay = 1 / Math.max(8, wh * 0.65);
  for (let r = 0; r < wh; r++) {
    const yOut = hz + r;
    const src = hz - 1 - Math.floor(r * 0.85);
    const shift = Math.round(Math.sin(r * 0.75 + tau * 5.0) * (0.4 + r * 0.03));
    const fade = 0.52 * (1 - 0.65 * (r / Math.max(1, wh)));
    const wid = 2.5 + r * 0.22;
    const env = Math.exp(-r * whDecay) * sunWaterBoost;

    for (let x = 0; x < w; x++) {
      let vr = 0.05;
      let vg = 0.03;
      let vb = 0.10;
      if (src >= 0) {
        const sx = (((x - shift) % w) + w) % w;
        const sOff = (src * w + sx) * 3;
        vr += buf[sOff] * fade;
        vg += buf[sOff + 1] * fade;
        vb += buf[sOff + 2] * fade;
      }
      const dx = (x - sunX) / wid;
      const stripe = 0.5 + 0.5 * Math.sin(r * 1.25 + tau * 5.0 + Math.sin(x * 0.4) * 2.0);
      const gl = Math.exp(-(dx * dx)) * env * (0.35 + 0.65 * stripe);
      vr += gl * 1.0;
      vg += gl * 0.55;
      vb += gl * 0.22;

      const idx = yOut * w + x;
      if (wObj.bridgeMask[idx]) {
        const pOff = idx * 3;
        vr = wObj.bridgeCol[pOff] * 0.8;
        vg = wObj.bridgeCol[pOff + 1] * 0.8;
        vb = wObj.bridgeCol[pOff + 2] * 0.8;
      }

      const oOff = idx * 3;
      buf[oOff] = vr;
      buf[oOff + 1] = vg;
      buf[oOff + 2] = vb;
    }
  }

  // Lancha y estela
  const bx = Math.floor(wObj.boatX);
  const by = hz + Math.min(wh - 2, Math.max(2, Math.floor(wh * 0.45) + Math.round(Math.sin(tau * 4.0) * 0.6)));
  for (let k = 1; k < 16; k++) {
    const wx = bx - k;
    if (wx >= 0 && wx < w && by >= 0 && by < h) {
      const a = (1 - k / 16) * 0.48;
      const off = (by * w + wx) * 3;
      buf[off] = Math.min(1, buf[off] + a);
      buf[off + 1] = Math.min(1, buf[off + 1] + a);
      buf[off + 2] = Math.min(1, buf[off + 2] + a);
      if (k > 3 && k % 3 === 0) {
        for (const dy of [-1, 1]) {
          if (by + dy >= hz && by + dy < h) {
            const wOff = ((by + dy) * w + wx) * 3;
            buf[wOff] = Math.min(1, buf[wOff] + a * 0.35);
            buf[wOff + 1] = Math.min(1, buf[wOff + 1] + a * 0.35);
            buf[wOff + 2] = Math.min(1, buf[wOff + 2] + a * 0.35);
          }
        }
      }
    }
  }
  if (bx >= 0 && bx < w && by >= 0 && by < h) {
    const off = (by * w + bx) * 3;
    buf[off] = 1.0;
    buf[off + 1] = 0.95;
    buf[off + 2] = 0.85;
  }
  if (bx - 1 >= 0 && bx - 1 < w && by - 1 >= hz && by - 1 < h) {
    const off = ((by - 1) * w + (bx - 1)) * 3;
    buf[off] = 1.0;
    buf[off + 1] = 0.78;
    buf[off + 2] = 0.42;
  }

  return litWindows;
}

function renderHalftone(wObj) {
  const { gw: w, gh: h, buf } = wObj;
  const masks = getHalftoneMasks(cell);
  const data = imageData.data;
  const c = cell;
  const maxR = c * 0.48;
  const rBase = 0.18 * c;
  const rSpan = maxR * 0.82;
  const minR = 0.5;
  const invSpan = (LEVELS - 1) / Math.max(1e-5, maxR - minR);

  for (let gy = 0; gy < h; gy++) {
    const y0 = gy * c;
    for (let gx = 0; gx < w; gx++) {
      const off = (gy * w + gx) * 3;
      const r0 = Math.max(0, Math.min(1, buf[off]));
      const g0 = Math.max(0, Math.min(1, buf[off + 1]));
      const b0 = Math.max(0, Math.min(1, buf[off + 2]));

      const lum = r0 * 0.299 + g0 * 0.587 + b0 * 0.114;
      const rad = Math.max(minR, Math.min(maxR, rBase + rSpan * Math.min(1, lum * 1.35)));
      const lvl = Math.max(0, Math.min(LEVELS - 1, Math.round((rad - minR) * invSpan)));
      const mask = masks[lvl];

      const cr = Math.min(255, Math.round(r0 * 306));
      const cg = Math.min(255, Math.round(g0 * 306));
      const cb = Math.min(255, Math.round(b0 * 306));
      const x0 = gx * c;

      for (let dy = 0; dy < c; dy++) {
        let p = ((y0 + dy) * W + x0) * 4;
        const mRow = dy * c;
        for (let dx = 0; dx < c; dx++) {
          const a = mask[mRow + dx];
          const ia = 256 - a;
          data[p] = (HT_BG[0] * ia + cr * a) >> 8;
          data[p + 1] = (HT_BG[1] * ia + cg * a) >> 8;
          data[p + 2] = (HT_BG[2] * ia + cb * a) >> 8;
          data[p + 3] = 255;
          p += 4;
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  if (glowEnabled && glowCtx) {
    glowCtx.clearRect(0, 0, glowCanvas.width, glowCanvas.height);
    glowCtx.drawImage(canvas, 0, 0, glowCanvas.width, glowCanvas.height);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.25;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(glowCanvas, 0, 0, W, H);
    ctx.restore();
  }
}

function formatTime(t) {
  const safe = Number.isFinite(t) ? Math.max(0, t) : 0;
  const mins = Math.floor(safe / 60).toString().padStart(2, '0');
  const secs = Math.floor(safe % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

function updateAudioTimeline() {
  if (!audio) return;
  const curEl = document.querySelector('#bridge-current-time');
  const durEl = document.querySelector('#bridge-duration');
  const seekEl = document.querySelector('#bridge-seek');
  const dur = Number.isFinite(audio.duration) ? audio.duration : FALLBACK_DURATION;
  if (curEl) curEl.textContent = formatTime(audio.currentTime);
  if (durEl) durEl.textContent = Number.isFinite(audio.duration) ? formatTime(audio.duration) : '--:--';
  if (seekEl) {
    seekEl.max = dur;
    seekEl.value = Math.min(dur, audio.currentTime);
  }
}

function setAudioStatus(msg) {
  const el = document.querySelector('#bridge-audio-status');
  if (el) el.textContent = msg;
}

function startWebAudio() {
  if (!audio || !active || paused || document.hidden) return;
  audio.play()
    .then(() => {
      if (!active || paused || document.hidden) audio.pause();
      else setAudioStatus('');
    })
    .catch(() => {
      setAudioStatus('Haz clic en el lienzo o pulsa Reanudar para activar la música.');
    });
}

function updateMeta(litWindows) {
  const el = document.querySelector('#bridge-meta');
  if (!el || !world) return;
  const stateLabel = paused ? 'Pausa' : 'Activo';
  el.textContent = `${stateLabel} · Celda ${cell}px · Glow ${glowEnabled ? 'ON' : 'OFF'} · Coches: ${world.cars.length} · Ventanas: ${litWindows}`;
}

function drawFrame() {
  if (!world || !ctx) return;
  const lit = renderScene(world);
  renderHalftone(world);
  updateMeta(lit);
  updateAudioTimeline();
}

function moveSunFromPointer(e) {
  if (!canvas || !world) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const xCanvas = ((e.clientX - rect.left) / rect.width) * W;
  const yCanvas = ((e.clientY - rect.top) / rect.height) * H;
  sunX = Math.max(2, Math.min(gw - 3, xCanvas / cell));
  sunY = Math.max(3, Math.min(world.deck, yCanvas / cell));
  if (paused) drawFrame();
}

function syncPlayButton() {
  const label = paused ? '▶ Reanudar' : '⏸ Pausar';
  for (const sel of ['#bridge-play-btn', '#bridge-audio-play-btn']) {
    const btn = document.querySelector(sel);
    if (btn) btn.textContent = label;
  }
}

function loop(now) {
  raf = 0;
  if (!active || document.hidden || !ctx) return;
  const dt = Math.min((now - lastNow) / 1000, 0.08);
  lastNow = now;
  if (!paused) {
    simTime += dt;
    frameIdx += 1;
    stepWorld(world, dt);
  }
  drawFrame();
  if (!paused) {
    raf = requestAnimationFrame(loop);
  }
}

function clearImageDataBg() {
  if (!imageData) return;
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = HT_BG[0];
    d[i + 1] = HT_BG[1];
    d[i + 2] = HT_BG[2];
    d[i + 3] = 255;
  }
}

function init() {
  if (ctx) return;
  canvas = document.querySelector('#bridge-canvas');
  if (!canvas) return;
  audio = document.querySelector('#bridge-audio');
  canvas.width = W;
  canvas.height = H;
  ctx = canvas.getContext('2d');
  imageData = ctx.createImageData(W, H);
  clearImageDataBg();

  glowCanvas = document.createElement('canvas');
  glowCanvas.width = Math.floor(W / 4);
  glowCanvas.height = Math.floor(H / 4);
  glowCtx = glowCanvas.getContext('2d');

  world = buildWorld(gw, gh);
  sunX = gw * 0.62;
  sunY = world.deck - 3;

  lifecycleAbort?.abort();
  lifecycleAbort = new AbortController();
  const { signal } = lifecycleAbort;

  if (audio) {
    audio.addEventListener('loadedmetadata', updateAudioTimeline, { signal });
    audio.addEventListener('timeupdate', updateAudioTimeline, { signal });
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    canvas.setPointerCapture?.(e.pointerId);
    moveSunFromPointer(e);
    if (audio && audio.paused && !paused) startWebAudio();
  }, { signal });
  canvas.addEventListener('pointermove', (e) => {
    if (dragging) moveSunFromPointer(e);
  }, { signal });
  canvas.addEventListener('pointerup', () => {
    dragging = false;
  }, { signal });
  canvas.addEventListener('pointercancel', () => {
    dragging = false;
  }, { signal });
  document.addEventListener('visibilitychange', onVisibilityChange, { signal });

  syncPlayButton();
  drawFrame();
}

export function mount() {
  init();
}

export function dispose() {
  active = false;
  dragging = false;
  audio?.pause();
  cancelAnimationFrame(raf);
  raf = 0;
  lifecycleAbort?.abort();
  lifecycleAbort = null;
  ctx = null;
  glowCtx = null;
  glowCanvas = null;
  imageData = null;
}

export function show(value) {
  active = value;
  if (value) {
    init();
    lastNow = performance.now();
    drawFrame();
    if (!paused) {
      if (!raf) raf = requestAnimationFrame(loop);
      startWebAudio();
    }
  } else {
    audio?.pause();
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

export function pause() {
  paused = !paused;
  syncPlayButton();
  drawFrame();
  if (active && !paused) {
    if (!raf) {
      lastNow = performance.now();
      raf = requestAnimationFrame(loop);
    }
    startWebAudio();
  } else if (paused) {
    audio?.pause();
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

export function restart() {
  simTime = 0;
  frameIdx = 0;
  world = buildWorld(gw, gh);
  sunX = gw * 0.62;
  sunY = world.deck - 3;
  paused = false;
  syncPlayButton();
  if (audio) {
    audio.currentTime = 0;
    startWebAudio();
  }
  drawFrame();
  if (active && !raf) {
    lastNow = performance.now();
    raf = requestAnimationFrame(loop);
  }
}

export function mute() {
  if (!audio) return;
  audio.muted = !audio.muted;
  const btn = document.querySelector('#bridge-mute-btn');
  if (btn) btn.textContent = audio.muted ? '🔇 Activar sonido' : '🔊 Sonido';
}

export function seek(val) {
  if (!audio) return;
  const dur = Number.isFinite(audio.duration) ? audio.duration : FALLBACK_DURATION;
  audio.currentTime = Math.max(0, Math.min(Number(val) || 0, dur));
  updateAudioTimeline();
}

export function toggleGlow() {
  glowEnabled = !glowEnabled;
  const btn = document.querySelector('#bridge-glow-btn');
  if (btn) btn.textContent = glowEnabled ? '✨ Glow: ON' : '✨ Glow: OFF';
  drawFrame();
}

export function addCar() {
  if (!world) return;
  world.cars.push({
    pos: world.rng() * gw,
    speed: world.rng() < 0.5 ? -0.55 : 0.55,
    lane: world.cars.length % 2,
  });
  drawFrame();
}

export function boostBoat() {
  if (!world) return;
  world.boatBoost = Math.min(60, world.boatBoost + 28);
  if (paused) {
    stepWorld(world, 0.08);
    drawFrame();
  }
}

export function changeCell(delta) {
  const next = Math.max(4, Math.min(16, cell + delta));
  if (next === cell || !world) return;
  const rx = sunX / Math.max(1, gw);
  const ry = sunY / Math.max(1, world.deck);
  cell = next;
  gw = Math.floor(W / cell);
  gh = Math.floor(H / cell);
  clearImageDataBg();
  world = buildWorld(gw, gh);
  sunX = Math.max(2, Math.min(gw - 3, rx * gw));
  sunY = Math.max(3, Math.min(world.deck, ry * world.deck));
  drawFrame();
}

export function capture() {
  if (!canvas) return;
  drawFrame();
  const link = document.createElement('a');
  link.download = 'sunset-bridge-halftone.png';
  link.href = canvas.toDataURL();
  link.click();
}

function onVisibilityChange() {
  if (document.hidden) {
    audio?.pause();
    return;
  }
  if (active && !paused) {
    if (!raf) {
      lastNow = performance.now();
      raf = requestAnimationFrame(loop);
    }
    startWebAudio();
  }
}
