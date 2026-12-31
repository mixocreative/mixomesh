import type { SupportProblem } from '../host/core/analysis/supportCheck';
import type { GeneratedSupportMesh } from '../host/core/supports/mesh';
import type { Vector } from '../host/core/vec3';

/**
 * The "Supports left out" entry of the check: every support the build was asked for and did not make, because it
 * would cross the model, broke a placement rule, or the repair took it out. Two lists feed it:
 * - `dropped`: AUTOMATIC supports only (the engine never puts a hand-placed one there);
 * - `leftOut`: every support the build could not make, hand-placed ones included, each with its reason.
 *
 * THE TRAP this reads both for: until 2026-12-03 it read `dropped` alone, so a support the operator added by hand and
 * the build left out was marked nowhere, while the add status told them "It is marked on the model". A hand-added
 * support that is not built is the one the operator is looking for; it must be on this list.
 *
 * Supports that a no-support zone caused (`droppedByZones`) are the user's own choice and are counted elsewhere, not
 * here, whichever list names them. Informational: no count as a spot.
 *
 * `contacts` are the unit's contacts before the build's drops (`unitContacts(unit, undefined)`), in the unit frame like
 * every other finding (the `leftOut` positions are in the plate frame, so they are not used). No current build lists
 * nothing.
 */
export function omittedProblems(
  contacts: readonly { id: string; position: Vector }[],
  built: Pick<GeneratedSupportMesh, 'dropped' | 'droppedByZones' | 'leftOut'> | undefined,
): SupportProblem[] {
  if (!built) return [];
  const byZone = new Set(built.droppedByZones);
  const left = new Set([...built.dropped, ...(built.leftOut ?? []).map((entry) => entry.id)].filter((id) => !byZone.has(id)));
  const points = contacts.filter((contact) => left.has(contact.id)).map((contact) => contact.position);
  return points.length === 0 ? [] : [{ kind: 'omitted', position: points[0]!, area: 0, points }];
}
