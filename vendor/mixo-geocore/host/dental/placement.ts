import type { PlacementResult, SupportPoint } from '../core/analysis/types';
import { withDentalMesh } from './dentalEngine';
import { defaultDentalStructure, isManualArea, type DentalPolicy } from './dentalPolicy';
import { tuningArray } from './dentalRegion';
import type { DentalPlacementJob, JobTransform } from '../core/jobs';
import { positionIds } from '../supports/contactEdits';
import { frameArray, type MakePolicy } from '../supports/generateSupports';
import type { DentalSession } from './dentalEngine';
import { orientationOnly } from '../core/jobs';
import { legacyDentalPlacement, stampRows } from './legacyArea';
import { defaultDentalTuning } from './tuning';
import { partsOf, type FileParts } from './dentureParts';

/*
 * Host side of the dental policy: the saved policy of a unit is packed as numbers and handed to Rust
 * `dental_policy`, which recomputes the area from the STL, gates the candidates, adds their repair
 * alternates and rings, and returns the `PolicyResult` handle `generate` takes. Nothing about the
 * policy is decided here (docs/SHIP-PLAN.md rules 1-3).
 */

export { orientationOnly };

/**
 * `dental_policy` area kinds: 0 older saved policy, 1 painted from scratch, 2 two-contour, 3 two-contour cut along a
 * drawn rim - checked by cutting it again, never by detecting, which would never reproduce it (engine 72).
 */
const areaKind = (policy: DentalPolicy) => (policy.kind === 'two-contour' ? (policy.origin === 'drawn-rim' ? 3 : 2) : isManualArea(policy) ? 1 : 0);

/**
 * The unit's dental policy made in Rust from its saved data, expressed in `frame`. `manual` are the
 * unit's manual tips (unit-local): no suggested tip is offered next to one.
 */
export function makeDentalPolicy(session: Pick<DentalSession, 'dental_policy'>, model: number, policy: DentalPolicy, frame: JobTransform,
  manual: readonly Pick<SupportPoint, 'position'>[] = []) {
  const region = policy.kind === 'two-contour' ? policy.region : undefined;
  const tuning = (policy.kind === 'two-contour' ? policy.tuning : undefined) ?? defaultDentalTuning(policy.profileId);
  const structure = (policy.kind === 'two-contour' ? policy.structure : undefined) ?? defaultDentalStructure;
  return session.dental_policy(model, policy.profileId, areaKind(policy), tuningArray(tuning), stampRows(policy),
    region?.allowedFaces ?? new Uint8Array(), region?.contactFaces ?? new Uint8Array(),
    region?.outerEdges ?? new Uint32Array(), region?.openingEdges ?? new Uint32Array(),
    Uint8Array.of(Number(structure.treeEnabled), Number(structure.bracesEnabled)), frameArray(frame),
    Float64Array.from(manual.flatMap((point) => point.position)));
}

/** `makeDentalPolicy` for `generateSupports`. */
export const dentalPolicy = (policy: DentalPolicy, frame: JobTransform, manual: readonly Pick<SupportPoint, 'position'>[] = []): MakePolicy =>
  (session, model) => makeDentalPolicy(session as unknown as Pick<DentalSession, 'dental_policy'>, model, policy, frame, manual);

/** Points (xyz then normal xyz each) with position ids; a repeated spot counts once when `unique`. */
function pointsOf(flat: Float64Array, unique: boolean): SupportPoint[] {
  const count = flat.length / 6;
  const at = (k: number, offset: number): [number, number, number] => [flat[k * 6 + offset]!, flat[k * 6 + offset + 1]!, flat[k * 6 + offset + 2]!];
  const ids = positionIds(Array.from({ length: count }, (_, k) => at(k, 0)));
  const seen = new Set<string>();
  const points: SupportPoint[] = [];
  for (let k = 0; k < count; k += 1) {
    if (unique && seen.has(ids[k]!)) continue;
    seen.add(ids[k]!);
    points.push({ id: ids[k]!, regionId: -1, position: at(k, 0), normal: at(k, 3), source: 'interior' });
  }
  return points;
}

const EMPTY: PlacementResult = { points: [], regions: [], contactPositions: new Float32Array(), contactNormals: new Float32Array() };

/**
 * A dental placement with the file's parts (engine 56): the aligner policy's part list and per-face part ids; absent for a legacy area.
 * `areaUnmatched`: the saved two-contour area did not reproduce on this file (`reproduced()` false), which is WHY the
 * placement is empty. Without it every consumer sees only "0 points" and cannot tell a stale saved area (an older
 * engine's detection, an edited file) from an area that simply has no safe tip - mixoDental's UX-SWEEP-2026-12-08 H2.
 */
export type DentalPlacementResult = PlacementResult & { parts?: FileParts; areaUnmatched?: true };

/**
 * Automatic contacts of a dental policy, in the frame of the turned model. Two-contour placement is
 * the policy's own candidates (Rust: recomputed strip, face gate, never saved contacts); a saved
 * area that detection does not reproduce gives none. A legacy policy (painted from scratch, or an
 * older saved project) keeps the generic contacts its area permits and fills the allowed downward
 * faces (Rust). A two-contour placement also reports the file's parts (`parts`: the aligner, fused attachments, free add-ons with
 * their generic tips, debris).
 */
export function filterDentalPlacement(job: DentalPlacementJob, placement: PlacementResult): DentalPlacementResult {
  const { mesh, orientation, dental: policy } = job;
  if (policy.kind !== 'two-contour') return legacyDentalPlacement({ ...job, dental: policy }, placement);
  const { candidates, suggestions, parts, unmatched } = withDentalMesh(mesh, (session, model) => {
    const handle = makeDentalPolicy(session, model, policy, orientationOnly(orientation), job.manual);
    try {
      const parts = partsOf(handle);
      return handle.reproduced() ? { candidates: handle.candidate_points(), suggestions: handle.suggested_points(), parts, unmatched: false }
        : { candidates: new Float64Array(), suggestions: new Float64Array(), parts, unmatched: true };
    } finally {
      handle.free();
    }
  });
  if (candidates.length === 0) return { ...EMPTY, regions: placement.regions, parts, ...(unmatched ? { areaUnmatched: true as const } : {}) };
  const points = pointsOf(candidates, true);
  return { points, regions: placement.regions,
    contactPositions: new Float32Array(points.flatMap((point) => point.position)),
    contactNormals: new Float32Array(points.flatMap((point) => point.normal)),
    suggested: pointsOf(suggestions, false), parts };
}
