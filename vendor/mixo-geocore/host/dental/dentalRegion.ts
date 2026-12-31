import type { TriangleMesh } from '../core/analysis/types';
import { withDentalMesh, type DentalRegionResultLike, type DentalSession } from './dentalEngine';
import type { DentalTuning } from './dentalTuning';
import { decodeContacts, type DiagnosticContourContact } from './dentalContourContacts';

/**
 * The two-contour support region of an aligner (unit-local per-face masks and the contour edge
 * lists), or why it was not found.
 */
export type DentalRegionProposal =
  | { kind: 'proposal'; allowedFaces: Uint8Array; outerEdges: Uint32Array; outerRidgeEdges: Uint32Array;
    outerConnectorEdges: Uint32Array; openingEdges: Uint32Array;
    /** Narrow ridge-side candidate; absent in old saved policies, which must fail closed. */
    contactFaces?: Uint8Array; contacts?: DiagnosticContourContact[];
    diagnostics: { regionFaces: [number, number]; connectorLengths: [number, number] } }
  | { kind: 'inconclusive'; reason: string };

/** The tuning as the Rust calls take it (Rust validates it against the profile's limits). */
export const tuningArray = ({ positionMm, stripWidthMm, density }: DentalTuning): Float64Array => Float64Array.of(positionMm, stripWidthMm, density);

/** The strip and contacts of a result (the part `retune` replaces); rim labels as the host expects. */
function contactsOf(result: DentalRegionResultLike) {
  return { contactFaces: result.take_contact_faces(),
    contacts: decodeContacts(result.contact_faces_of(), result.contact_points(), result.contact_distances(), result.contact_rims()) };
}

/**
 * Two-contour face proposal and its narrow contact strip (Rust `propose_dental_region`). The
 * broad opening-facing region (`allowedFaces`) is not an exterior contact band; the permitted
 * strip is `contactFaces`. A failure is an `inconclusive` with its reason, never an empty area.
 */
export function proposeDentalSupportRegion(mesh: TriangleMesh, tuning: DentalTuning, profile: string): DentalRegionProposal {
  return withDentalMesh(mesh, (session, model) => proposalOf(session.propose_dental_region(model, tuningArray(tuning), profile)));
}

/** Loops the operator drew, unit-local, three floats a point in loop order: one outer loop and the holes inside it. */
export interface DrawnLoops {
  outer: Float32Array;
  holes: readonly Float32Array[];
}

/**
 * The two-contour region the drawn loops cut (Rust `dental_region_from_loops`, request
 * `docs/requests/area-from-outline.md`): the engine routes each loop onto mesh edges and cuts with detection's own face
 * classification, so the result has the same shape as `proposeDentalSupportRegion`'s and every reader of a detected area
 * reads it unchanged. `prefer` is vertex pairs the routes follow where both ends of a span lie on them - the detected
 * contour, when the loops redraw it; empty for none. Takes a session the caller already holds, because the caller that
 * needs this (Edit rim's Done) builds the drawn rim on the same loaded mesh in the same press.
 *
 * TRAP: on a RING aligner the opening must be passed as a hole. Measured on mixodental's two real ring scans
 * (2026-12-08; 11 open-arch scans rebuilt 100% from their outer loop alone): the outer loop alone is refused `loops-bound-no-region` with
 * the preference and without it - the loops no longer cut the surface in two. A refusal comes back as `inconclusive`
 * with the engine's reason code, never a partial area.
 */
export function regionFromLoops(session: Pick<DentalSession, 'dental_region_from_loops'>, model: number, loops: DrawnLoops,
  prefer: Uint32Array, tuning: DentalTuning, profile: string): DentalRegionProposal {
  const holes = new Float32Array(loops.holes.reduce((sum, hole) => sum + hole.length, 0));
  let at = 0;
  for (const hole of loops.holes) {
    holes.set(hole, at);
    at += hole.length;
  }
  const holeCounts = Uint32Array.from(loops.holes, (hole) => hole.length / 3);
  return proposalOf(session.dental_region_from_loops(model, loops.outer, holeCounts, holes, prefer, tuningArray(tuning), profile));
}

function proposalOf(result: DentalRegionResultLike): DentalRegionProposal {
  try {
    if (!result.ok()) return { kind: 'inconclusive', reason: result.reason() };
    const faces = result.region_faces();
    const lengths = result.connector_lengths();
    return { kind: 'proposal', allowedFaces: result.take_allowed_faces(), outerEdges: result.take_outer_edges(),
      outerRidgeEdges: result.take_outer_ridge_edges(), outerConnectorEdges: result.take_outer_connector_edges(),
      openingEdges: result.take_opening_edges(), ...contactsOf(result),
      diagnostics: { regionFaces: [faces[0]!, faces[1]!], connectorLengths: [lengths[0]!, lengths[1]!] } };
  } finally {
    result.free();
  }
}

/** Recomputes only the narrow strip and exact contacts after operator tuning (Rust `retune_dental_region`). */
export function retuneDentalSupportRegion(mesh: TriangleMesh,
  region: Extract<DentalRegionProposal, { kind: 'proposal' }>, tuning: DentalTuning, profile: string): DentalRegionProposal {
  return withDentalMesh(mesh, (session, model) => {
    const result = session.retune_dental_region(model, region.allowedFaces, region.outerEdges, region.openingEdges, tuningArray(tuning), Number.NaN, profile);
    try {
      if (!result.ok()) return { kind: 'inconclusive', reason: result.reason() };
      return { ...region, ...contactsOf(result) };
    } finally {
      result.free();
    }
  });
}
