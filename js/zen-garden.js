// Escena interactiva del Jardin Zen celeste (rastrillar arena, brotes de gustos y cierre emocional)
// See: docs/decisions/0012-jardin-zen-interactivo.md

import { SPRITE_DATA } from './sprite-data.js?v=20261207-1';
import * as music from './ambient-music.js?v=20261207-1';
import {
  ZEN_CONFIG,
  ZEN_THEMES,
  createSandGrid,
  getZenThemeById,
  isInsideZenPond,
  placeZenSprout,
  smoothSandGrid,
  stampRakeSegment,
} from './zen-core.js?v=20261207-1';
import {
  getSharedState,
  setInputMode,
  updateZenGarden,
} from './shared-state.js?v=20261207-1';

const TAU = Math.PI * 2;

export function createZenGardenController(callbacks = {}) {
  let hostContainer = null;
  let canvas = null;
  let ctx = null;
  let sandCanvas = null;
  let sandCtx = null;
  let sandImageData = null;

  let resizeObserver = null;
  let lifecycleAbort = null;
  let unsubscribeMusic = null;
  let mounted = false;
  let active = false;
  let simTime = 0;

  let tool = 'rake'; // 'rake' | 'sprout'
  let selectedThemeId = 'celeste';
  let queenAltIndex = 0;
  let dedicationOpen = false;
  let autoOpenedOnce = false;

  let sandGrid = createSandGrid();
  let sandDirty = true;
  let strokeHistory = [];
  let activeStroke = null;
  let dragging = false;
  let lastNorm = null;

  let sprouts = [];
  let exploredThemes = [];
  let activeTheme = null;
  let dedicationUnlocked = false;
  const particles = [];

  const images = {};
  let viewW = 960;
  let viewH = 600;

  function loadZenImages() {
    const specs = [
      ['forlorn', SPRITE_DATA.zenForlorn.src],
      ['queenVinyl', SPRITE_DATA.queenVinyl.src],
      ['hachiware', 'images/hachiware-flores.jpeg'],
      ['gems', SPRITE_DATA.caveGems.src],
    ];
    for (const [key, src] of specs) {
      if (images[key]) continue;
      const img = new Image();
      img.src = src;
      images[key] = img;
    }
  }

  function hydrateFromShared() {
    const shared = getSharedState();
    const zg = shared.zenGarden;
    sprouts = zg.sprouts.map((s) => ({ ...s }));
    exploredThemes = [...zg.exploredThemes];
    activeTheme = zg.activeTheme || 'celeste';
    selectedThemeId = activeTheme;
    dedicationUnlocked = Boolean(zg.dedicationUnlocked);
    autoOpenedOnce = dedicationUnlocked;
    strokeHistory = zg.rakes.map((st) => st.map((pt) => ({ ...pt })));

    sandGrid = createSandGrid();
    for (const stroke of strokeHistory) {
      for (let i = 1; i < stroke.length; i++) {
        stampRakeSegment(sandGrid, stroke[i - 1].x, stroke[i - 1].y, stroke[i].x, stroke[i].y);
      }
    }
    sandDirty = true;
  }

  function persistZen() {
    updateZenGarden({
      sprouts,
      rakes: strokeHistory.slice(-40),
      exploredThemes,
      activeTheme,
      dedicationUnlocked,
    });
  }

  function rebuildSandImage() {
    if (!sandImageData || !sandCtx) return;
    const w = ZEN_CONFIG.GRID_W;
    const h = ZEN_CONFIG.GRID_H;
    const data = sandImageData.data;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        const left = x > 0 ? sandGrid[idx - 1] : sandGrid[idx];
        const up = y > 0 ? sandGrid[idx - w] : sandGrid[idx];
        const cur = sandGrid[idx];

        // Relieve direccional suave sobre arena celeste
        const slope = (cur - up) * 0.68 + (cur - left) * 0.42;
        const r = Math.max(150, Math.min(252, Math.round(218 + slope * 58 + cur * 10)));
        const g = Math.max(198, Math.min(255, Math.round(240 + slope * 42 + cur * 8)));
        const b = Math.max(222, Math.min(255, Math.round(253 + slope * 22)));
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = 255;
      }
    }
    sandCtx.putImageData(sandImageData, 0, 0);
    sandDirty = false;
  }

  function syncCanvasSize() {
    if (!canvas || !hostContainer) return;
    const rect = hostContainer.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    viewW = Math.round(rect.width);
    viewH = Math.round(rect.height);
    const cw = Math.round(viewW * dpr);
    const ch = Math.round(viewH * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnZenNotes(x, y, color = '#38bdf8', symbol = '♪', count = 7) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      const sp = 24 + Math.random() * 44;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.9 + Math.random() * 0.5,
        color,
        symbol,
      });
    }
  }

  function activateThemeMusic(themeId, x, y, showNote = true) {
    const theme = getZenThemeById(themeId);
    selectedThemeId = theme.id;
    activeTheme = theme.id;
    if (!exploredThemes.includes(theme.id)) {
      exploredThemes.push(theme.id);
    }

    let trackKey = theme.trackKey;
    if (theme.id === 'queen') {
      trackKey = queenAltIndex % 2 === 0 ? theme.trackKey : theme.altTrackKey;
    }
    music.playZenThemeTrack(trackKey);

    if (Number.isFinite(x) && Number.isFinite(y)) {
      const sym = theme.id === 'celeste' ? '✦' : '♪';
      spawnZenNotes(x, y, theme.color, sym, 8);
    }

    const wasUnlocked = dedicationUnlocked;
    if (exploredThemes.length >= ZEN_CONFIG.DEDICATION_THRESHOLD) {
      dedicationUnlocked = true;
    }
    persistZen();
    syncToolbarUi();

    if (showNote) {
      callbacks.onDialogue?.(`${theme.emoji} ${theme.label}`, theme.note, 4.6);
    }
    if (!wasUnlocked && dedicationUnlocked && !autoOpenedOnce) {
      autoOpenedOnce = true;
      setTimeout(() => {
        if (active) openDedication();
      }, 950);
    }
  }

  function syncToolbarUi() {
    document.querySelectorAll('[data-zen-tool]').forEach((btn) => {
      const isSel = btn.dataset.zenTool === tool;
      btn.classList.toggle('active', isSel);
      btn.setAttribute('aria-pressed', String(isSel));
    });
    document.querySelectorAll('[data-zen-theme]').forEach((btn) => {
      const id = btn.dataset.zenTheme;
      const isSel = id === selectedThemeId;
      const isExp = exploredThemes.includes(id);
      btn.classList.toggle('active', isSel);
      btn.classList.toggle('explored', isExp);
      btn.setAttribute('aria-pressed', String(isSel));
    });
    const queenBtn = document.getElementById('zen-queen-alt-btn');
    if (queenBtn) {
      queenBtn.style.display = activeTheme === 'queen' ? 'inline-flex' : 'none';
      queenBtn.textContent = queenAltIndex % 2 === 0 ? '💿 Spread Your Wings' : '💿 Under Pressure';
    }
    const dedBtn = document.getElementById('zen-dedication-btn');
    if (dedBtn) {
      dedBtn.style.display = dedicationUnlocked ? 'inline-flex' : 'none';
    }
    const trackEl = document.getElementById('zen-track-label');
    if (trackEl) {
      const s = music.getState();
      trackEl.textContent = s.activeTrackLabel || getZenThemeById(activeTheme || 'celeste').label;
    }
    const audioBtn = document.getElementById('zen-audio-btn');
    if (audioBtn) {
      audioBtn.textContent = music.getState().playing ? '⏸ Música' : '▶ Música';
    }
  }

  function selectTool(nextTool) {
    tool = nextTool === 'sprout' ? 'sprout' : 'rake';
    syncToolbarUi();
  }

  function selectTheme(themeId) {
    const theme = getZenThemeById(themeId);
    selectedThemeId = theme.id;
    activateThemeMusic(theme.id, viewW * 0.5, viewH * 0.48, true);
  }

  function nextQueenTrack() {
    queenAltIndex = (queenAltIndex + 1) % 2;
    activateThemeMusic('queen', viewW * 0.5, viewH * 0.48, true);
  }

  function toggleAudio() {
    if (music.getState().playing) {
      music.pause();
    } else {
      const theme = getZenThemeById(activeTheme || 'celeste');
      const key = theme.id === 'queen' && queenAltIndex % 2 === 1 ? theme.altTrackKey : theme.trackKey;
      music.playZenThemeTrack(key);
    }
    syncToolbarUi();
  }

  function clearSand() {
    smoothSandGrid(sandGrid);
    strokeHistory = [];
    sandDirty = true;
    music.playBloomSfx();
    persistZen();
    callbacks.onDialogue?.('Jardín Zen 🎋', 'Arena alisada suavemente. Puedes volver a rastrillar cuando quieras.', 2.8);
  }

  function openDedication() {
    dedicationOpen = true;
    const modal = document.getElementById('zen-dedication-modal');
    if (modal) modal.classList.remove('hidden');
    music.playDedicationSfx();
  }

  function closeDedication() {
    dedicationOpen = false;
    const modal = document.getElementById('zen-dedication-modal');
    if (modal) modal.classList.add('hidden');
  }

  function canvasClientToNorm(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const xNorm = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const yNorm = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { xNorm, yNorm, px: xNorm * viewW, py: yNorm * viewH };
  }

  function findSproutNear(px, py) {
    for (let i = sprouts.length - 1; i >= 0; i--) {
      const sp = sprouts[i];
      const sx = sp.xNorm * viewW;
      const sy = sp.yNorm * viewH;
      if (Math.hypot(px - sx, py - sy) <= 34) {
        return sp;
      }
    }
    return null;
  }

  function setupListeners() {
    lifecycleAbort?.abort();
    lifecycleAbort = new AbortController();
    const { signal } = lifecycleAbort;

    window.addEventListener('resize', syncCanvasSize, { signal });

    canvas.addEventListener('pointerdown', (e) => {
      if (!active || dedicationOpen) return;
      e.preventDefault();
      setInputMode(e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'keyboard-mouse');
      const { xNorm, yNorm, px, py } = canvasClientToNorm(e.clientX, e.clientY);

      // Tocar el oasis del estanque (dream-8bit-forlorn)
      if (isInsideZenPond(xNorm, yNorm)) {
        music.playSplashSfx();
        spawnZenNotes(px, py, '#bae6fd', '✦', 8);
        if (dedicationUnlocked && yNorm > 0.24 && xNorm < 0.78) {
          openDedication();
        } else {
          callbacks.onDialogue?.(
            'Oasis del Estanque 🌿',
            'La ranita y la piedra serena cuidan este estanque celeste. Explora los brotes para desbloquear tu dedicatoria.',
            4.2
          );
        }
        return;
      }

      // Tocar cualquier brote ya colocado lo activa y suena su musica
      const hitSprout = findSproutNear(px, py);
      if (hitSprout) {
        activateThemeMusic(hitSprout.theme, hitSprout.xNorm * viewW, hitSprout.yNorm * viewH, true);
        return;
      }

      if (tool === 'sprout') {
        const next = placeZenSprout(
          { sprouts, exploredThemes, activeTheme, dedicationUnlocked },
          selectedThemeId,
          xNorm,
          yNorm
        );
        sprouts = next.sprouts;
        exploredThemes = next.exploredThemes;
        activeTheme = next.activeTheme;
        dedicationUnlocked = next.dedicationUnlocked;
        music.playBloomSfx();
        activateThemeMusic(selectedThemeId, px, py, true);
        return;
      }

      dragging = true;
      canvas.setPointerCapture?.(e.pointerId);
      lastNorm = { x: xNorm, y: yNorm };
      activeStroke = [lastNorm];
      stampRakeSegment(sandGrid, xNorm, yNorm, xNorm + 0.002, yNorm + 0.002);
      sandDirty = true;
    }, { signal });

    canvas.addEventListener('pointermove', (e) => {
      if (!active || !dragging || !lastNorm) return;
      const { xNorm, yNorm } = canvasClientToNorm(e.clientX, e.clientY);
      if (Math.hypot(xNorm - lastNorm.x, yNorm - lastNorm.y) < 0.005) return;
      stampRakeSegment(sandGrid, lastNorm.x, lastNorm.y, xNorm, yNorm);
      sandDirty = true;
      lastNorm = { x: xNorm, y: yNorm };
      if (activeStroke && activeStroke.length < 110) {
        activeStroke.push(lastNorm);
      }
    }, { signal });

    const finishRake = () => {
      if (!dragging) return;
      dragging = false;
      lastNorm = null;
      if (activeStroke && activeStroke.length >= 2) {
        strokeHistory.push(activeStroke);
        if (strokeHistory.length > 40) strokeHistory.shift();
        persistZen();
      }
      activeStroke = null;
    };
    canvas.addEventListener('pointerup', finishRake, { signal });
    canvas.addEventListener('pointercancel', finishRake, { signal });

    const modal = document.getElementById('zen-dedication-modal');
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeDedication();
      }, { signal });
    }

    unsubscribeMusic = music.onStateChange(() => syncToolbarUi());
  }

  function drawPondOasis() {
    const pondCx = viewW * 0.83;
    const pondCy = viewH * 0.24;
    const pondR = Math.max(58, Math.min(viewW, viewH) * 0.20);

    // Aura de agua serena
    const waterGrad = ctx.createRadialGradient(pondCx, pondCy, pondR * 0.2, pondCx, pondCy, pondR * 1.15);
    waterGrad.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    waterGrad.addColorStop(0.7, 'rgba(125, 211, 252, 0.35)');
    waterGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.arc(pondCx, pondCy, pondR * 1.15, 0, TAU);
    ctx.fill();

    // Sprite animado de dream-8bit-forlorn.gif
    const img = images.forlorn;
    const spec = SPRITE_DATA.zenForlorn;
    if (img && img.complete && img.naturalWidth > 0) {
      const fIdx = Math.floor(simTime * 5) % spec.frames;
      const sx = fIdx * spec.cellW;
      const drawSize = pondR * 1.85;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        sx, 0, spec.cellW, spec.cellH,
        Math.round(pondCx - drawSize / 2),
        Math.round(pondCy - drawSize / 2),
        Math.round(drawSize),
        Math.round(drawSize)
      );
      ctx.restore();
    }

    // Ondas sutiles alrededor del oasis
    const waveR = pondR * (0.94 + Math.sin(simTime * 1.8) * 0.04);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pondCx, pondCy, waveR, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = '#0c4a6e';
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(dedicationUnlocked ? '💌 Toca el oasis' : '🌿 Oasis del estanque', pondCx, pondCy + pondR + 14);
    ctx.textAlign = 'left';
  }

  function drawSprout(sp, idx) {
    const theme = getZenThemeById(sp.theme);
    const x = sp.xNorm * viewW;
    const y = sp.yNorm * viewH;
    const bob = Math.sin(simTime * 2.2 + idx) * 2.2;
    const isCurrent = activeTheme === theme.id;
    const r = isCurrent ? 25 : 21;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y + bob));

    // Halo
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.75);
    aura.addColorStop(0, isCurrent ? theme.glow : 'rgba(255,255,255,0.6)');
    aura.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.75, 0, TAU);
    ctx.fill();

    // Base piedra musgosa zen
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.72, r * 0.95, 7, 0, 0, TAU);
    ctx.fill();

    // Medallon segun gusto
    if (theme.id === 'queen' && images.queenVinyl?.complete && images.queenVinyl.naturalWidth > 0) {
      ctx.save();
      if (isCurrent) ctx.rotate(simTime * 0.6);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.clip();
      ctx.drawImage(images.queenVinyl, -r, -r, r * 2, r * 2);
      ctx.restore();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
    } else if (theme.id === 'chiikawa' && images.hachiware?.complete && images.hachiware.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.clip();
      ctx.drawImage(images.hachiware, -r, -r, r * 2, r * 2);
      ctx.restore();
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = theme.color;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(theme.emoji, 0, 1);
      ctx.textBaseline = 'alphabetic';
    }

    ctx.fillStyle = '#1e3a5f';
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(theme.label, 0, r + 15);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  function render() {
    if (!ctx || !canvas) return;
    if (sandDirty) rebuildSandImage();

    ctx.clearRect(0, 0, viewW, viewH);

    // Marco suave madera celeste
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(0, 0, viewW, viewH);

    if (sandCanvas) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sandCanvas, 8, 8, viewW - 16, viewH - 16);
      ctx.restore();
    }

    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, viewW - 16, viewH - 16);

    drawPondOasis();

    for (let i = 0; i < sprouts.length; i++) {
      drawSprout(sprouts[i], i);
    }

    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = p.color;
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(p.symbol, p.x, p.y);
      ctx.restore();
    }
  }

  function update(dt) {
    if (!mounted || !active) return;
    simTime += dt;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    render();
  }

  function mount(container) {
    if (mounted) return;
    hostContainer = container || document.querySelector('.sanctuary-stage-wrap');
    canvas = document.getElementById('zen-canvas');
    const layer = document.getElementById('zen-garden-layer');
    if (!canvas || !hostContainer || !layer) return;

    mounted = true;
    active = true;
    dedicationOpen = false;
    loadZenImages();

    sandCanvas = document.createElement('canvas');
    sandCanvas.width = ZEN_CONFIG.GRID_W;
    sandCanvas.height = ZEN_CONFIG.GRID_H;
    sandCtx = sandCanvas.getContext('2d');
    sandImageData = sandCtx.createImageData(ZEN_CONFIG.GRID_W, ZEN_CONFIG.GRID_H);

    hydrateFromShared();
    layer.classList.add('active');

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncCanvasSize);
      resizeObserver.observe(hostContainer);
    }
    syncCanvasSize();
    setupListeners();
    syncToolbarUi();
    activateThemeMusic(activeTheme || 'celeste', undefined, undefined, false);
    callbacks.onDialogue?.(
      'Jardín Zen Celeste 🎋',
      'Desliza para rastrillar la arena celeste o cambia a «Colocar brote» para despertar música de tus gustos.',
      5.2
    );
  }

  function capture() {
    if (!canvas) return null;
    render();
    return canvas.toDataURL('image/png');
  }

  function handleEscape() {
    if (dedicationOpen) {
      closeDedication();
      return true;
    }
    return false;
  }

  function dispose() {
    active = false;
    mounted = false;
    dragging = false;
    lastNorm = null;
    closeDedication();
    const layer = document.getElementById('zen-garden-layer');
    if (layer) layer.classList.remove('active');
    lifecycleAbort?.abort();
    lifecycleAbort = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    if (unsubscribeMusic) {
      unsubscribeMusic();
      unsubscribeMusic = null;
    }
    music.stopZenThemeTrack(200);
    sandCanvas = null;
    sandCtx = null;
    sandImageData = null;
  }

  return {
    mount,
    update,
    dispose,
    selectTool,
    selectTheme,
    clearSand,
    toggleAudio,
    nextQueenTrack,
    openDedication,
    closeDedication,
    handleEscape,
    capture,
  };
}
