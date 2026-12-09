// See: docs/decisions/0003-escena-lago.md
import { createAsciiPlayer } from './ascii-player.js?v=20261201-1';

// Top 864px hold the lakeside ASCII scene; the code editor starts at y=864.
const player = createAsciiPlayer({
  audioSelector: '#lakeside-audio',
  canvasSelector: '#lakeside-canvas',
  statusSelector: '#lakeside-status',
  videoSrc: 'video/30278.mp4',
  crop: { x: 0, y: 0, width: 720, height: 864 },
  loopDuration: 21,
  fallbackDuration: 274.2,
  playBtnSelectors: ['#lakeside-play-btn', '#lakeside-canvas-play-btn'],
  muteBtnSelector: '#lakeside-mute-btn',
  timeSelector: '#lakeside-current-time',
  durationSelector: '#lakeside-duration',
  seekSelector: '#lakeside-seek',
  downloadName: 'spread-your-wings-ascii.png',
});

export const { show, play, restart, seek, mute, capture, dispose } = player;
export function mount() { return show(true); }
