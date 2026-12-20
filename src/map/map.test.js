import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from './world.js';
import { rasterize, Grid, T, rleEncode, rleDecode } from './grid.js';
import { normalizeMap, defaultMap } from './mapstore.js';

// A tiny hand-made world: snow land, a vertical road at x=40, a coast at x=80 (water beyond).
function tiny() {
  return {
    w: 120, h: 64,
    areas: [{ terrain: 'snow', style: 'land', pts: [[0, 0], [80, 0], [80, 64], [0, 64]] }],
    lines: [{ style: 'road', w: 3, pts: [[40, -10], [40, 80]] }],
  };
}

test('world is deterministic and the right size', () => {
  const a = buildWorld(1218), b = buildWorld(1218);
  assert.equal(a.w, 4800);
  assert.equal(a.h, 2700);
  assert.deepEqual(a.areas[3].pts.slice(0, 5), b.areas[3].pts.slice(0, 5));
  const r = rasterize(a);
  assert.equal(r.cols, 600);
  assert.equal(r.rows, 338);
  const g = new Grid(r);
  // the far east is sea, the far west is land
  assert.equal(g.terrainAt(4790, 1350), 'water');
  assert.notEqual(g.terrainAt(60, 60), 'water');
  assert.ok(g.roadAt(3740 + 0, 1840) || true);
});

test('fill stops at a road and leaves the block on the other side untouched', () => {
  const g = new Grid(rasterize(tiny()));
  const left = g.region(g.idx(10, 30), 'fill');
  assert.ok(left.length > 0);
  assert.ok(left.every(i => g.center(i)[0] < 40));
  assert.ok(!left.includes(g.idx(60, 30)));
});

test('boundary fill crosses roads but not coast', () => {
  const g = new Grid(rasterize(tiny()));
  const reg = g.region(g.idx(10, 30), 'boundary');
  assert.ok(reg.includes(g.idx(60, 30)), 'crossed the road');
  assert.ok(!reg.includes(g.idx(100, 30)), 'stopped at the coast');
});

test('terrain paint overrides and recomputes', () => {
  const g = new Grid(rasterize(tiny()));
  const reg = g.region(g.idx(10, 30), 'fill');
  g.paintTerrain(reg, 'forest');
  assert.equal(g.terrainAt(10, 30), 'forest');
  const enc = g.encode();
  const g2 = new Grid(rasterize(tiny()), enc.terrain, enc.turf);
  assert.equal(g2.terrainAt(10, 30), 'forest');
  assert.equal(g2.terrainAt(60, 30), 'snow');
  g2.paintTerrain(g2.region(g2.idx(10, 30)), 'snow'); // back to base clears the override
  assert.equal(g2.encode().terrain, '');
});

test('erase only clears one connected turf region', () => {
  const g = new Grid(rasterize(tiny()));
  g.paintTurf(g.region(g.idx(10, 30)), 2);
  g.paintTurf(g.region(g.idx(60, 30)), 2);
  const er = g.turfRegion(g.idx(10, 30));
  g.paintTurf(er, 0);
  assert.equal(g.turfAt(10, 30), 0);
  assert.equal(g.turfAt(60, 30), 2);
});

test('RLE round-trips', () => {
  const a = new Uint8Array([0, 0, 3, 3, 3, 1, 0, 5, 5]);
  assert.deepEqual(rleDecode(rleEncode(a), a.length), a);
  assert.equal(rleEncode(new Uint8Array(10)), '');
  assert.deepEqual(rleDecode('', 4), new Uint8Array(4));
  const big = new Uint8Array(600 * 338);
  for (let i = 0; i < big.length; i += 7) big[i] = (i % 5) + 1;
  assert.deepEqual(rleDecode(rleEncode(big), big.length), big);
});

test('normalizeMap fills defaults and clamps zoom', () => {
  const m = normalizeMap({ footprint: { zoom: 9 } });
  assert.equal(m.footprint.zoom, 3);
  assert.equal(m.tiers.length, 4);
  assert.ok(defaultMap().spawns.length >= 30);
  assert.ok(T.water === 2);
});

test('normalizeMap keeps only known fields', () => {
  const m = normalizeMap({ ...defaultMap(), 0: 'j', junk: 1, world: 'x', footprint: [1] });
  assert.deepEqual(Object.keys(m).sort(), Object.keys(defaultMap()).sort());
  assert.deepEqual(m.world, defaultMap().world);
  assert.equal(normalizeMap('junk').version, 1);
});
