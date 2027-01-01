// Lift height 0 in headless Chrome: the model stands on the plate itself. Driven through the real panel and judged
// on the drawn build and the real export:
//   - Lift height 0 is accepted, drops the model onto the bed and explains itself; Undo lifts it again
//   - the raft goes around the model, the supports stand on the bed, the check is clear
//   - the supports-only export holds the drawn build, and the full export's lowest point is the bed
//   - warnings: a base too small, resin the model may trap
//   - low slopes no support can reach are marked, and Show looks at them from below
//   - the supports of a deleted object or an earlier model are not drawn
//   - a model the plate alone holds says so, draws nothing and exports without a warning
//   screenshots: .tmp/lift0/
//
//   node tests/browser-supports-lift0-smoke.mjs [--swiftshader]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootSupportApp, ROOT, sleep, waitFor } from './support-browser-kit.mjs';

const OUT = join(ROOT, '.tmp/lift0');
const J = JSON.stringify;
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

/** Binary STL of axis-aligned boxes [x0,x1,y0,y1,z0,z1] (mm, z up), counter-clockwise outward. */
function boxesStl(boxes) {
  const tris = [];
  for (const [x0, x1, y0, y1, z0, z1] of boxes) {
    const c = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const [a, b, d, e] of [[0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3], [0, 1, 3, 2], [4, 6, 7, 5]]) tris.push([c(a), c(d), c(b)], [c(a), c(e), c(d)]);
  }
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach((t, k) => t.forEach((p, q) => p.forEach((x, i) => buf.writeFloatLE(x, 84 + k * 50 + 12 + q * 12 + i * 4))));
  return buf;
}
mkdirSync(OUT, { recursive: true });
const MODELS = {
  tee: [[-4, 4, -4, 4, 0, 10], [-14, 14, -4, 4, 10, 14]],
  pin: [[-0.4, 0.4, -0.4, 0.4, 0, 10], [-10, 10, -10, 10, 10, 14]],
  cup: [[-10, -9, -10, 10, 0, 10], [9, 10, -10, 10, 0, 10], [-9, 9, -10, -9, 0, 10], [-9, 9, 9, 10, 0, 10], [-10, 10, -10, 10, 10, 11]],
  cube: [[-10, 10, -10, 10, 0, 20]],
};
/** A block with a shallow slope that starts at the plate (20 mm out, 4 mm up), as a binary STL. */
function slopeStl() {
  const o = [[-8, 0], [0, 0], [20, 4], [20, 10], [-8, 10]], n = o.length, tris = [];
  const p = (i, y) => [o[i % n][0], y, o[i % n][1]];
  for (let i = 0; i < n; i++) tris.push([p(i, -5), p(i + 1, 5), p(i + 1, -5)], [p(i, -5), p(i, 5), p(i + 1, 5)]);
  for (let i = 1; i + 1 < n; i++) tris.push([p(0, -5), p(i, -5), p(i + 1, -5)], [p(0, 5), p(i + 1, 5), p(i, 5)]);
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach((t, k) => t.forEach((q, c) => q.forEach((x, i) => buf.writeFloatLE(x, 84 + k * 50 + 12 + c * 12 + i * 4))));
  return buf;
}
writeFileSync(join(OUT, 'slope.stl'), slopeStl());
for (const [name, boxes] of Object.entries(MODELS)) writeFileSync(join(OUT, `${name}.stl`), boxesStl(boxes));

const app = await bootSupportApp({ prefix: 'mixomesh-lift0-', swiftshader: process.argv.includes('--swiftshader') });
const { run, w } = app;
let id;
const settle = () => waitFor(() => w(`idle(${J(id)})`), 120000, 'idle');
const rendered = () => run('window.__mxSupportLive.stats.rendered');
const verdict = () => run(`window.__w.m.ui.supportUi.get().verdicts[${J(id)}] ?? null`);
const text = (css) => run(`document.querySelector(${J(css)})?.textContent ?? ''`);
/** Lowest world height of the model, mm. */
const modelFloor = () => run(`(() => { const m = window.__w.m.al.AssetLoader.getBabylonMesh(${J(id)}); m.computeWorldMatrix(true); return m.getBoundingInfo().boundingBox.minimumWorld.y * 1000; })()`);
/** Facts of the drawn build: parts, triangles, lowest point under the model's floor, and the raft's nearest distance to the 8 mm stem. */
const build = () => run(`(async () => {
  const layers = await window.__w.m.layers.appSupportLayers();
  const b = layers.supportLayer(${J(id)})?.built;
  if (!b) return null;
  let raftGap = Infinity;
  for (const c of b.components) if (c.part === 'raft') for (let i = c.start; i < c.start + c.count; i++) {
    const v = b.indices[i] * 3;
    raftGap = Math.min(raftGap, Math.hypot(Math.max(0, Math.abs(b.positions[v]) - 4), Math.max(0, Math.abs(b.positions[v + 2]) - 4)));
  }
  return { parts: [...new Set(b.components.map(c => c.part))], tris: b.indices.length / 3, raftGap };
})()`);
/** World height (mm) of the lowest point of the DRAWN supports: they stand on the bed, wherever the model was before. */
const drawnFloor = () => run(`(async () => {
  const layers = await window.__w.m.layers.appSupportLayers();
  const mesh = layers.supportLayer(${J(id)})?.drawnMesh();
  if (!mesh) return null;
  mesh.computeWorldMatrix(true); mesh.refreshBoundingInfo();
  return mesh.getBoundingInfo().boundingBox.minimumWorld.y * 1000; })()`);
/** Triangles marked as out of reach. */
const marks = () => run(`(async () => (await window.__w.m.layers.appSupportLayers()).unreachedMesh(${J(id)})?.getTotalIndices() / 3 || 0)()`);
/** Support meshes the view really draws, of any object. */
const visibleSupports = () => run(`(async () => (await window.__w.m.layers.appSupportLayers()).meshes().filter((m) => m.metadata?.supportLayer === 'supports' && m.isEnabled() && m.isVisible && m.getTotalIndices() > 0).length)()`);
/** The real STL export: facets, lowest z (mm) and the warnings it showed. */
const exportStl = (mode) => run(`(async () => {
  const { PrintManager } = await import('/src/core/PrintManager.js');
  const r = await PrintManager.collectExportFiles(['stl'], { acknowledgeWarnings: true, includeSupports: ${J(mode)} });
  if (r.blocked) return { blocked: r.code };
  const b = r.files[0].bytes, d = new DataView(b.buffer, b.byteOffset), n = d.getUint32(80, true);
  let floor = Infinity;
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) floor = Math.min(floor, d.getFloat32(84 + t * 50 + 12 + k * 12 + 8, true));
  return { facets: n, floor, warned: document.body.textContent.includes('could not confirm watertight') };
})()`);
async function setLift(mm) {
  const before = await rendered();
  if (!(await app.typeField('Lift height', String(mm)))) return false;
  await waitFor(async () => (await rendered()) > before, 90000, `rebuild at lift ${mm}`);
  await settle();
  return true;
}
/** Load, generate at the default lift, then set Lift height 0 in the panel. */
async function standOnPlate(name) {
  id = await run(`window.__w.load('/.tmp/lift0/${name}.stl', '${name}.stl')`);
  await run('window.__w.m.mode.supportMode.enter()');
  await sleep(600);
  const before = await rendered();
  await app.pressButton('Generate supports');
  await waitFor(async () => (await rendered()) > before, 90000, 'first generation');
  await settle();
  const lifted = await build();
  check(`${name}: Lift height 0 is accepted`, await setLift(0));
  return lifted;
}

try {
  const lifted = await standOnPlate('tee');
  const floor = await modelFloor();
  check('tee: the model stands on the bed', Math.abs(floor) < 0.01, String(floor));
  check('tee: the drawn supports stand on the bed too', Math.abs(await drawnFloor()) < 0.02, String(await drawnFloor()));
  check('tee: the record holds 0', (await w(`rec(${J(id)})`)).settings.liftHeight === 0);
  check('tee: the panel explains lift 0', (await text('[data-lift-zero]')).startsWith('At 0 the model stands on the plate'));
  const zero = await build();
  check('tee: fewer supports than when lifted, with a raft', zero.tris < lifted.tris && zero.parts.includes('raft') && zero.parts.includes('pillar'), J([lifted.tris, zero]));
  check('tee: the raft keeps about 1 mm from the model', zero.raftGap > 0.9 && zero.raftGap < 3, String(zero.raftGap));
  check('tee: no support crosses the model', (await verdict())?.status === 'clear', J(await verdict()));
  check('tee: no lift 0 warning', !(await run(`!!document.querySelector('[data-on-plate]')`)));
  const only = await exportStl('supportsOnly');
  check('tee: the supports export holds the drawn build', only.facets === zero.tris, J([only, zero.tris]));
  const all = await exportStl('printable');
  check('tee: the full export stands on the bed', all.facets > only.facets && Math.abs(all.floor) < 0.02 && !all.warned, J(all));
  await app.pressButton('Fit view');
  await sleep(1200);
  await app.shot(OUT, 'tee-lift0.png');
  const undone = await rendered();
  await app.key('z', { ctrl: true });
  await waitFor(async () => (await rendered()) > undone, 90000, 'rebuild after undo');
  await settle();
  check('tee: the drawn supports stand on the bed after Undo', Math.abs(await drawnFloor()) < 0.02, String(await drawnFloor()));
  check('tee: Undo lifts the model again', Math.abs((await modelFloor()) - 5) < 0.01 && (await w(`rec(${J(id)})`)).settings.liftHeight === 5, String(await modelFloor()));

  await standOnPlate('pin');
  check('pin: warns that the base is too small', (await text('[data-on-plate="poor-base"]')).includes('Only a small area touches the plate'), J(await verdict()));
  check('pin: the drawn supports stand on the bed', Math.abs(await drawnFloor()) < 0.02, String(await drawnFloor()));
  await app.pressButton('Fit view');
  await sleep(1200);
  await app.shot(OUT, 'pin-poor-base.png');
  await standOnPlate('cup');
  check('cup: warns that resin may stay trapped', (await text('[data-on-plate="sealed"]')).includes('resin may stay trapped'), J(await verdict()));

  await standOnPlate('slope');
  check('slope: warns about the low slope and marks it', (await text('[data-on-plate="unreached"]')).includes('low slope near the plate') && (await marks()) > 0, J([await marks(), await verdict()]));
  await app.pressButton('Show', '[data-on-plate="unreached"]');
  await sleep(1200);
  await app.shot(OUT, 'slope-unreached.png');
  check('slope: the test model is watertight', (await run('document.body.textContent')).includes('✓ watertight'));
  check('slope: Show looks at it from below', await run('window.__w.m.ui.supportUi.get().bottomView'));
  check('only this model has supports in the view, not the ones before it', (await visibleSupports()) === 1, String(await visibleSupports()));
  await run(`(async () => { const { DeleteCommand } = await import('/src/core/commands/HierarchyCommands.js'); const { push } = await import('/src/core/HistoryManager.js'); push(new DeleteCommand([${J(id)}])); return true; })()`);
  await sleep(500);
  check('slope: deleting it takes its supports away', (await visibleSupports()) === 0, String(await visibleSupports()));

  await standOnPlate('cube');
  check('cube: says the plate holds it', (await text('.sp-verdict')).includes('The plate holds this model') && (await verdict())?.status === 'plate-holds', J(await verdict()));
  check('cube: draws no supports', (await w(`drawn(${J(id)})`)).tris === 0);
  const plain = await exportStl('printable');
  check('cube: exports the model alone, without a warning', plain.facets === 12 && !plain.warned, J(plain));
  await app.shot(OUT, 'cube-plate-holds.png');
  check('cube: lifting it again builds supports', (await setLift(5)) && (await build()).tris > 0 && (await verdict())?.status === 'clear');

  const issues = app.problems.filter((p) => !/Download the React DevTools/.test(p));
  check('no console errors or exceptions', issues.length === 0, issues.slice(0, 3).join(' | '));
} catch (error) {
  failures.push(`crashed: ${error?.stack ?? error}`);
  console.error(error);
} finally {
  await app.close();
}
if (failures.length) { console.error(`\n${failures.length} failure(s): ${failures.join('; ')}`); process.exit(1); }
console.log('\nall lift 0 checks passed');
