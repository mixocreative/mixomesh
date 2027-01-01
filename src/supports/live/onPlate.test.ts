import '../testEnv';
// Lift 0 through the app's job path: the model stands on the plate (plate = the model's lowest point),
// the raft goes around it, and what the plate alone holds is not an empty build that failed.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { configureGeometry, geometryReady } from '@mixo-geocore/host/workers/geometryClient';
import { placeGeneric } from '@mixo-geocore/host/supports/genericPlacement';
import { runSupportJob } from '@mixo-geocore/host/supports/jobRunner';
import { defaultSupportSettings, toPlacementSettings } from '@mixo-geocore/host/core/supports/settings';
import type { GeneratedSupportMesh } from '@mixo-geocore/host/core/supports/mesh';
import type { TriangleMesh } from '@mixo-geocore/host/core/analysis/types';
import { emptySupports } from '../model';
import { toLocal } from '../supportJob';
import { buildJob } from './jobInputs';
import { onPlateInfo, plateHoldsAll } from './onPlate';

const VENDOR = fileURLToPath(new URL('../../../public/vendor/mixo-geocore/', import.meta.url));
beforeAll(async () => {
  configureGeometry(pathToFileURL(VENDOR + 'mixo_geometry_wasm.js').href, readFileSync(VENDOR + 'mixo_geometry_wasm_bg.wasm'));
  await geometryReady();
});

type Box = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
function boxes(list: readonly Box[]): TriangleMesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [x0, x1, y0, y1, z0, z1] of list) {
    const o = positions.length / 3;
    for (const y of [y0, y1]) for (const z of [z0, z1]) for (const x of [x0, x1]) positions.push(x, y, z);
    const f = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
    for (const [a, b, c, d] of f) indices.push(o + a!, o + c!, o + b!, o + a!, o + d!, o + c!);
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** Built as the app builds an object that stands on the bed with Lift height 0. */
function build(list: readonly Box[] | TriangleMesh, removeAll = false): { built: GeneratedSupportMesh | null; floor: number } {
  const settings = { ...defaultSupportSettings, roofSeededModes: [], liftHeight: 0 };
  const model = toLocal('positions' in list ? list : boxes(list));
  const { points } = placeGeneric(model.local, toPlacementSettings(settings));
  const inputs = { points, manual: [], deleted: removeAll ? points.map((p) => p.id) : [], zones: [], contactSettings: {} };
  const built = runSupportJob(buildJob(model, { ...emptySupports(settings), settings }, inputs, 'Part'), undefined, 1);
  return { built: built ?? null, floor: model.minY - model.center[1] };
}

/** A block with a shallow slope that starts at the plate: 20 mm out, 4 mm up. */
function slope(): TriangleMesh {
  const outline = [[-8, 0], [0, 0], [20, 4], [20, 10], [-8, 10]];
  const n = outline.length;
  const positions = [-5, 5].flatMap((z) => outline.flatMap(([x, y]) => [x!, y!, z]));
  const indices: number[] = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, j, i + n, j, j + n, i + n); }
  for (let i = 1; i + 1 < n; i++) indices.push(0, i + 1, i, n, n + i, n + i + 1);
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

const TEE: Box[] = [[-4, 4, 0, 10, -4, 4], [-14, 14, 10, 14, -4, 4]];
const CUBE: Box[] = [[-10, 10, 0, 20, -10, 10]];

describe('lift 0', () => {
  it('supports only what the plate does not hold, and the raft keeps clear of the model', () => {
    const { built, floor } = build(TEE);
    expect(built!.verdict?.status).toBe('clear');
    expect(built!.onPlate!.touching.length).toBeGreaterThan(0);
    expect(built!.parts).toContain('raft');
    expect(plateHoldsAll(built!)).toBe(false);
    expect(onPlateInfo(built!)).toBeUndefined();
    let nearest = Infinity;
    let lowest = Infinity;
    for (const c of built!.components) {
      for (let i = c.start; i < c.start + c.count; i++) {
        const v = built!.indices[i]! * 3;
        lowest = Math.min(lowest, built!.positions[v + 1]!);
        if (c.part !== 'raft') continue;
        nearest = Math.min(nearest, Math.hypot(Math.max(0, Math.abs(built!.positions[v]!) - 4), Math.max(0, Math.abs(built!.positions[v + 2]!) - 4)));
      }
    }
    expect(nearest).toBeGreaterThan(0.9);
    expect(lowest).toBeCloseTo(floor, 3);
  });

  it('a model the plate holds alone needs no supports; one whose supports were all removed is not that', () => {
    expect(plateHoldsAll(build(CUBE).built!)).toBe(true);
    const { built } = build(TEE, true);
    expect(!!built && plateHoldsAll(built)).toBe(false);
  });

  it('warns about a base too small to hold the model, and about resin the model may trap', () => {
    expect(onPlateInfo(build([[-0.4, 0.4, 0, 10, -0.4, 0.4], [-10, 10, 10, 14, -10, 10]]).built!)?.poorBase).toBe(true);
    const cup: Box[] = [[-10, -9, 0, 10, -10, 10], [9, 10, 0, 10, -10, 10], [-9, 9, 0, 10, -10, -9], [-9, 9, 0, 10, 9, 10], [-10, 10, 10, 11, -10, 10]];
    expect(onPlateInfo(build(cup).built!)?.sealedMm2).toBeGreaterThan(200);
  });

  it('marks a low slope no support can reach, with a point on it to show', () => {
    const { built, floor } = build(slope());
    const spot = onPlateInfo(built!)?.unreached;
    expect(spot?.areaMm2).toBeGreaterThan(10);
    expect(spot!.at[1] - floor).toBeLessThan(4);
    expect(built!.onPlate!.unreached.length % 9).toBe(0);
  });
});
