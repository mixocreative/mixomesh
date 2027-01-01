/**
 * Lift 0: the model stands on the plate itself (geo core `supports::on_plate`, engine 77). The plate
 * and the base then hold part of the contacts, so an empty build can be the right answer. Pure reads
 * of the engine's build, no scene: what the panel says and what an export does with such a build.
 */
import type { GeneratedSupportMesh } from '@mixo-geocore/host/core/supports/mesh';

type Built = Pick<GeneratedSupportMesh, 'indices' | 'dropped' | 'onPlate'>;

/** What the panel tells the user about a model that stands on the plate; a field is absent when there is nothing to say. */
export interface OnPlateInfo {
  /** The area on the plate is too small to hold the model. */
  poorBase?: true;
  /** Plate area (mm2, whole) the model encloses, where resin may stay trapped. */
  sealedMm2?: number;
  /** Tips so near the plate that no support fits under them. */
  tooLow?: number;
  /** Low slopes no support can reach: their area (mm2, whole) and a point on the largest triangle (support frame). */
  unreached?: { areaMm2: number; at: [number, number, number] };
}

function unreachedInfo(triangles: ArrayLike<number>): OnPlateInfo['unreached'] {
  let total = 0;
  let largest = -1;
  let at: [number, number, number] = [0, 0, 0];
  for (let t = 0; t + 8 < triangles.length; t += 9) {
    const v = (corner: number, axis: number) => triangles[t + corner * 3 + axis]!;
    const u = [0, 1, 2].map((k) => v(1, k) - v(0, k));
    const w = [0, 1, 2].map((k) => v(2, k) - v(0, k));
    const area = Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
    total += area;
    if (area <= largest) continue;
    largest = area;
    at = [0, 1, 2].map((k) => (v(0, k) + v(1, k) + v(2, k)) / 3) as typeof at;
  }
  return total > 0 ? { areaMm2: Math.max(1, Math.round(total)), at } : undefined;
}

/** The plate holds every contact: nothing was built because nothing is needed. */
export function plateHoldsAll(built: Built): boolean {
  return built.indices.length === 0 && built.dropped.length === 0 && (built.onPlate?.touching.length ?? 0) > 0;
}

/** The warnings of a build at lift 0; undefined when the model is lifted or there is nothing to say. */
export function onPlateInfo(built: Built): OnPlateInfo | undefined {
  const on = built.onPlate;
  if (!on) return undefined;
  const unreached = unreachedInfo(on.unreached);
  const info: OnPlateInfo = {
    ...(on.poorBase ? { poorBase: true } : {}),
    ...(on.sealedMm2 > 0 ? { sealedMm2: Math.max(1, Math.round(on.sealedMm2)) } : {}),
    ...(on.tooLow.length > 0 ? { tooLow: on.tooLow.length } : {}),
    ...(unreached ? { unreached } : {}),
  };
  return Object.keys(info).length > 0 ? info : undefined;
}
