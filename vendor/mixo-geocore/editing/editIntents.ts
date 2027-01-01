import type { SupportPoint } from '../host/core/analysis/types';
import type { Vector } from '../host/core/vec3';

/*
 * WHAT AN EDIT DOES TO THE HAND WORK, in no app's vocabulary. Geocore owns the rule (which edits, in which order,
 * with which settings carried); an app turns each intent into its own command and adds what only it knows (its unit
 * id, its undo step). Nothing here names a scene, a unit type or a command: that is the app's, and the line is D11.
 * `S` is the app's per-contact settings type.
 */
export type EditIntent<S = never> =
  /** A hand-added contact goes. */
  | { kind: 'removeManual'; id: string }
  /** Automatic contacts, recorded as deleted (the placement re-derives them on every build, so removing is not enough). */
  | { kind: 'markDeleted'; ids: readonly string[] }
  /** In place: the id and its settings stay. */
  | { kind: 'moveManual'; id: string; position: Vector; normal: Vector }
  | { kind: 'addManual'; point: SupportPoint }
  | { kind: 'setSettings'; ids: readonly string[]; patch: S };

/**
 * Manual ids are removed outright, each once; the rest become ONE `markDeleted`. Removals come first.
 * The parameter names the one field this reads, so a caller holding less than a whole unit can ask without inventing one.
 */
export function removalIntents(unit: { manual: readonly { id: string }[] }, ids: readonly string[]): EditIntent[] {
  const manualIds = new Set(unit.manual.map((point) => point.id));
  const intents: EditIntent[] = [];
  const autoIds: string[] = [];
  for (const id of new Set(ids)) {
    if (manualIds.has(id)) intents.push({ kind: 'removeManual', id });
    else autoIds.push(id);
  }
  if (autoIds.length > 0) intents.push({ kind: 'markDeleted', ids: autoIds });
  return intents;
}
