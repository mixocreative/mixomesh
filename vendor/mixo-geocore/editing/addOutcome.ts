import type { LeftOut } from '../host/core/supports/mesh';

// ONE JOB: what a support added by a click has come to, once the build that holds it has landed - or that it has not
// landed yet. Pure: the unit's hand-added ids and the build in, one answer out (tested in addOutcome.test.ts).

/*
 * WHY THIS EXISTS (owner's review, 2026-12-02: "adding support was very slow, user may think it is not responding and
 * click more and more"). Measured on the reference aligner: a click is in the scene in ~40 ms, but the build that draws
 * the new support lands ~5 s later - and twice of three it was LEFT OUT there ("the neck would leave the surface
 * inward"), so nothing new appeared at all, while the status already said "Support added.". The click's ring now
 * stays open until the build that holds it lands, and only then says what came of it.
 */

/** What the build said about one support it was asked to make: the id and the reason (`LeftOut` carries a position too). */
type Said = Pick<LeftOut, 'id' | 'reason'>;

export type AddOutcome =
  /** The build that holds it has not landed yet: keep the ring open, say nothing more. */
  | { kind: 'waiting' }
  /** The support is no longer asked for (Undo, Remove, the unit left): close the ring quietly. */
  | { kind: 'gone' }
  /** Built: it is drawn. */
  | { kind: 'built' }
  /** The build left it out: nothing new is drawn, so the operator must be told why. */
  | { kind: 'left-out'; reason: string }
  /** The build of the unit as it stands now failed: its own status already says so; close the ring quietly. */
  | { kind: 'failed' };

/**
 * `failed`: the build of the unit as it stands now failed (the host's record of failed builds holds this very unit). Without it a
 * failed build left the ring held open and breathing for good - a click that never resolves, which is what the ring
 * exists to prevent.
 */
export function addOutcome(added: { contactId: string }, scene: { manualIds: readonly string[] } | undefined,
  build: { manualIds: readonly string[]; leftOut: readonly Said[] } | undefined, failed = false): AddOutcome {
  if (!scene || !scene.manualIds.includes(added.contactId)) return { kind: 'gone' };
  // A build of an older version of the unit does not answer this click: only one that was asked to make it does.
  if (!build || !build.manualIds.includes(added.contactId)) return failed ? { kind: 'failed' } : { kind: 'waiting' };
  const left = build.leftOut.find((entry) => entry.id === added.contactId);
  return left ? { kind: 'left-out', reason: left.reason } : { kind: 'built' };
}

/**
 * The hand-added supports of the unit as it stands that its build left out (round 42 step 2): the ones the Edit supports
 * block offers to remove. Only ids the unit still asks for count, so an Undo or a remove since the build lists nothing.
 */
export function notBuiltByHand(manualIds: readonly string[], leftOut: readonly Said[] | undefined): string[] {
  const wanted = new Set(manualIds);
  return [...new Set((leftOut ?? []).map((entry) => entry.id).filter((id) => wanted.has(id)))];
}

/**
 * The status sentence for a support the build left out, from the engine's reason. The reason reads
 * `step:part - words` (geocore `generate/repair.rs`, `LeftOut::describe`); the words after ` - ` are the engine's
 * English and are not shown. Only the `step:part` code is read, and an unknown one still gets a true sentence.
 *
 * Until 2026-12-03 every reason got one sentence ending "Details says why", and nothing on screen said why.
 */
export function leftOutSentence(reason: string): string {
  switch (reason.split(' - ')[0]) {
    case 'leave-out:pillar':
      return 'No support was built there: its pillar would cross the model. The spot is marked on the model.';
    case 'leave-out:neck':
    case 'tip-check:neck-inward':
      return 'No support was built there: its neck would run into the model. The spot is marked on the model.';
    case 'tip-check:inside':
      return 'No support was built there: its path would run inside the model. The spot is marked on the model.';
    case 'tip-check:cone':
      return 'No support was built there: its tip would cut into the surface beside it. The spot is marked on the model.';
    case 'tip-check:facing':
    case 'tip-check:fold':
      return 'No support was built there: the surface gives the tip nothing to push on. The spot is marked on the model.';
    default:
      return 'No support was built there: no safe way down to the plate was found. The spot is marked on the model.';
  }
}
