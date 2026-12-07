// Shared Video-to-Canvas ASCII player synchronized to an HTMLAudioElement clock.
// See: docs/decisions/0001-escenas.md and docs/decisions/0002-ascii-source.md

export function createAsciiPlayer({
  audioSelector,
  canvasSelector,
  statusSelector,
  videoSrc,
  crop,
  loopDuration,
  fallbackDuration,
  playBtnSelectors,
  muteBtnSelector,
  timeSelector,
  durationSelector,
  seekSelector,
  downloadName,
  onUpdate,
  onPause,
}) {
  const audio = document.querySelector(audioSelector);
  const canvas = document.querySelector(canvasSelector);
  const ctx = canvas.getContext('2d');
  const status = document.querySelector(statusSelector);
  const clip = document.createElement('video');

  let active = false;
  let loading = null;
  let raf = 0;

  clip.muted = true;
  clip.loop = true;
  clip.playsInline = true;
  clip.preload = 'none';

  canvas.width = crop.width;
  canvas.height = crop.height;

  function clipDuration() {
    return Number.isFinite(clip.duration) ? Math.min(loopDuration, clip.duration) : loopDuration;
  }

  function audioDuration() {
    return Number.isFinite(audio.duration) ? audio.duration : fallbackDuration;
  }

  async function load() {
    if (clip.readyState >= 2) return;
    if (!clip.getAttribute('src')) {
      clip.src = videoSrc;
      clip.preload = 'auto';
    }
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const cleanup = () => {
          clip.removeEventListener('loadeddata', ready);
          clip.removeEventListener('error', failed);
        };
        const ready = () => {
          cleanup();
          if (audio.paused) clip.pause();
          resolve();
        };
        const failed = () => {
          cleanup();
          loading = null;
          reject(new Error('No se pudo cargar la animación.'));
        };
        clip.addEventListener('loadeddata', ready, { once: true });
        clip.addEventListener('error', failed, { once: true });
        clip.load();
        clip.play().catch(() => {});
      });
    }
    await loading;
  }

  function draw() {
    if (clip.readyState < 2) return;
    const duration = clipDuration();
    const target = audio.currentTime % duration;
    if (!clip.seeking && Math.abs(clip.currentTime - target) > 0.12) {
      clip.currentTime = target;
    }
    ctx.drawImage(
      clip,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      crop.width,
      crop.height
    );
  }

  function formatTime(t) {
    const mins = Math.floor(t / 60).toString().padStart(2, '0');
    const secs = Math.floor(t % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function update() {
    draw();
    if (onUpdate) onUpdate({ audio, active });
    document.querySelector(timeSelector).textContent = formatTime(audio.currentTime);
    document.querySelector(durationSelector).textContent = formatTime(
      Number.isFinite(audio.duration) ? audio.duration : 0
    );
    const seekbar = document.querySelector(seekSelector);
    seekbar.max = audioDuration();
    seekbar.value = audio.currentTime;
  }

  function loop() {
    raf = 0;
    if (!active || document.hidden || audio.paused) return;
    update();
    raf = requestAnimationFrame(loop);
  }

  function updateButtons() {
    const label = audio.ended
      ? 'Volver a escuchar'
      : audio.paused
        ? 'Reproducir'
        : 'Pausar';
    for (const selector of playBtnSelectors) {
      const btn = document.querySelector(selector);
      if (btn) btn.textContent = label;
    }
  }

  async function show(value) {
    active = value;
    if (!value) {
      clip.pause();
      audio.pause();
      cancelAnimationFrame(raf);
      raf = 0;
      return;
    }
    try {
      await load();
      await document.fonts.ready;
      update();
    } catch (e) {
      status.textContent = e.message;
    }
  }

  async function play() {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      await load();
      if (!active || document.hidden) return;
      await audio.play();
      if (!active || document.hidden) {
        audio.pause();
        return;
      }
      status.textContent = '';
    } catch {
      status.textContent = 'No se pudo iniciar. Pulsa Reproducir para intentarlo otra vez.';
    }
  }

  function seek(t) {
    audio.currentTime = Math.max(0, Math.min(Number(t) || 0, audioDuration()));
    if (clip.readyState >= 2) {
      clip.currentTime = audio.currentTime % clipDuration();
    }
    update();
  }

  function restart() {
    audio.pause();
    seek(0);
    play();
  }

  function mute() {
    audio.muted = !audio.muted;
    const btn = document.querySelector(muteBtnSelector);
    if (btn) btn.textContent = audio.muted ? 'Activar sonido' : 'Silenciar';
  }

  function capture() {
    if (clip.readyState < 2) return;
    draw();
    const link = document.createElement('a');
    link.download = downloadName;
    link.href = canvas.toDataURL();
    link.click();
  }

  const lifecycle = new AbortController();
  const { signal } = lifecycle;

  clip.addEventListener('seeked', () => {
    if (active) draw();
  }, { signal });
  clip.addEventListener('loadeddata', () => {
    if (active) draw();
  }, { signal });

  audio.addEventListener('play', () => {
    if (active) {
      clip.currentTime = audio.currentTime % clipDuration();
      clip.play().catch(() => {});
    }
    updateButtons();
    if (!raf) loop();
  }, { signal });

  audio.addEventListener('pause', () => {
    clip.pause();
    if (onPause) onPause();
    updateButtons();
    cancelAnimationFrame(raf);
    raf = 0;
    update();
  }, { signal });

  audio.addEventListener('ended', () => {
    updateButtons();
    status.textContent = 'Fin de la canción. Puedes volver a escucharla.';
  }, { signal });

  audio.addEventListener('loadedmetadata', update, { signal });
  audio.addEventListener('seeked', update, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.pause();
  }, { signal });

  function dispose() {
    show(false);
    cancelAnimationFrame(raf);
    raf = 0;
    lifecycle.abort();
    loading = null;
    if (clip.getAttribute('src')) {
      clip.pause();
      clip.removeAttribute('src');
      clip.load();
    }
  }

  return { audio, show, play, restart, seek, mute, capture, update, dispose };
}
