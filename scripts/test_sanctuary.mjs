import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELL_FREE,
  CELL_SOLID,
  COL_COLS,
  COL_TILE,
  DOGHOUSE_MATEO,
  MATEO_BUSH,
  MATEO_TRUST,
  buildSanctuaryCollisionGrid,
  createMateoState,
  interactMateo,
  stepMateo,
} from '../js/sanctuary.js';
import * as music from '../js/ambient-music.js';

test('Mateo starts shy/hidden with 0 trust', () => {
  const m = createMateoState();
  assert.equal(m.trust, 0);
  assert.equal(m.mood, 'hidden');
  assert.equal(m.cardOpened, false);
});

test('Rapid taps trigger gentle startled reaction without harsh lockout', () => {
  const m = createMateoState();
  const r1 = interactMateo(m, 10.0, 'tap');
  assert.equal(r1.outcome, 'calm');
  assert.equal(m.trust, 18);

  // Tap again too fast (< 0.55s)
  const r2 = interactMateo(m, 10.25, 'tap');
  assert.equal(r2.outcome, 'startled');
  assert.equal(m.mood, 'startled');
  assert.equal(m.trust, 12);
  assert.equal(r2.openCard, false);

  // Stepping 1.2s recovers smoothly back to normal mood
  stepMateo(m, 1.2, { x: m.x + 80, y: m.y, moving: false, z: 0 });
  assert.equal(m.mood, 'hidden');
});

test('Calm spaced taps and gentle hold raise trust to curious and unlock happy card', () => {
  const m = createMateoState();
  let t = 5.0;
  // Two spaced calm taps -> 36 trust (curious >= 35)
  interactMateo(m, t, 'tap');
  t += 1.0;
  interactMateo(m, t, 'tap');
  assert.ok(m.trust >= MATEO_TRUST.CURIOUS_THRESHOLD);
  assert.equal(m.mood, 'curious');

  // Step forward so curious Mateo steps out from behind the bush
  const startX = m.x;
  for (let i = 0; i < 20; i++) {
    stepMateo(m, 0.05, { x: m.x + 90, y: m.y, moving: false, z: 0 });
  }
  assert.ok(m.x > startX, 'Curious Mateo should step out toward the player');

  // Hold ticks push Mateo over HAPPY_THRESHOLD (80)
  for (let i = 0; i < 4; i++) {
    const res = interactMateo(m, t + i, 'hold');
    if (res.openCard) {
      assert.equal(res.outcome, 'unlocked');
      assert.equal(res.mood, 'happy');
      break;
    }
  }
  assert.ok(m.trust >= MATEO_TRUST.HAPPY_THRESHOLD);
  assert.equal(m.mood, 'happy');
  assert.equal(m.cardPending, true);
});

test('Sanctuary collision grid marks Mateo shelter and bush solid while surrounding meadow is walkable', () => {
  const grid = buildSanctuaryCollisionGrid();
  const cellAt = (wx, wy) => {
    const gx = Math.floor(wx / COL_TILE);
    const gy = Math.floor(wy / COL_TILE);
    return grid[gy * COL_COLS + gx];
  };

  assert.equal(cellAt(DOGHOUSE_MATEO.x + 20, DOGHOUSE_MATEO.y - 16), CELL_SOLID);
  assert.equal(cellAt(MATEO_BUSH.x, MATEO_BUSH.y - 10), CELL_SOLID);
  assert.equal(cellAt(MATEO_BUSH.x + 60, MATEO_BUSH.y + 24), CELL_FREE);
});

test('ambient-music onStateChange returns working unsubscribe and clean dispose', () => {
  let count = 0;
  const unsub = music.onStateChange(() => {
    count += 1;
  });
  assert.equal(count, 1);
  music.toggleSfx();
  assert.equal(count, 2);
  unsub();
  music.toggleSfx();
  assert.equal(count, 2, 'Unsubscribed listener must not fire again');
  music.dispose();
  assert.equal(music.getState().playing, false);
});
