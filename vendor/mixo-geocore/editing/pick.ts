import type { AddAction, EditMode, EditTool, SelectStyle } from './types';

/** Pointer travel (px) above which a click is treated as an orbit drag and ignored. */
export const CLICK_TOLERANCE = 4;

/**
 * One click (left) or context click (right) on an object's model or on its supports, nearest hit
 * first. `contact`: the support triangle hit belongs to a contact's support (braces, raft and
 * labels do not; on the tips view only tips are drawn and picked). `travel` is how far the pointer
 * moved between press and release, in px.
 *
 * NO MODIFIER AND NO RIGHT BUTTON CHANGES WHAT A TOOL DOES (mixodental round 42, Fable + Codex, 2026-12-03). A right-click
 * or a Ctrl+click used to remove a support in every tool, a second, buttonless way to destroy work beside the Remove
 * tool. The Remove tool is now the one way, and Undo the way back. Ctrl is not read at all; Shift only adds to the
 * OBJECT selection outside the modes.
 */
export interface PickInput {
  hit: 'model' | 'support';
  button: 'left' | 'right';
  shift: boolean;
  travel: number;
  mode: EditMode;
  tool: EditTool;
  selectStyle: SelectStyle;
  addAction: AddAction;
  /** The hit object is the active one. */
  active: boolean;
  contact: boolean;
}

/**
 * The tool a canvas click acts with. The canvas renders a step behind the DOM, so a click right
 * after a tool switch reads the session as it is now (`live`); without one it falls back to what
 * the canvas last rendered.
 */
export function clickTool(live: Pick<PickInput, 'tool' | 'selectStyle' | 'addAction'> | undefined, rendered: { tool: EditTool; brush: boolean; remove: boolean }): Pick<PickInput, 'tool' | 'selectStyle' | 'addAction'> {
  if (live) return { tool: live.tool, selectStyle: live.selectStyle, addAction: live.addAction };
  return { tool: rendered.tool, selectStyle: rendered.brush ? 'brush' : 'click', addAction: rendered.remove ? 'remove' : 'add' };
}

/**
 * What a click means. `pass`: this hit does not take it, the object behind gets the click (or
 * none does). `none`: taken, nothing happens. `select`: pick the object (`additive` with Shift).
 * `add` a contact at the model point; `erase` the contact nearest the point within Click reach;
 * `removeContact`: remove that support's contact; `toggle` its selection; `miss`: tell the
 * user what to click instead.
 */
export type PickAction =
  | { type: 'pass' | 'none' | 'add' | 'erase' | 'removeContact' | 'toggle' | 'miss' }
  | { type: 'select'; additive: boolean };

/** Decides what one click means (pure); the host runs the returned action. */
export function pickAction(input: PickInput): PickAction {
  const { hit, mode, tool, active } = input;
  if (input.travel > CLICK_TOLERANCE) return { type: 'pass' };
  const right = input.button === 'right';
  // Select supports → Click picks supports; Drag over owns the left button.
  const clickSelecting = tool === 'select' && input.selectStyle === 'click';
  const removing = tool === 'add' && input.addAction === 'remove';
  if (hit === 'support') {
    // Supports take clicks only on the object being edited, never while painting zones.
    if (mode !== 'edit' || !active) return { type: 'pass' };
    // Taken, and nothing happens: a right-click removes nothing (see PickInput).
    if (right) return { type: 'none' };
    // Braces, raft and labels belong to no contact: the model behind gets the click.
    if (!input.contact) return { type: 'pass' };
    if (clickSelecting) return { type: 'toggle' };
    if (removing) return { type: 'removeContact' };
    // Add and Drag over: the click passes through to the model behind.
    return { type: 'pass' };
  }
  if (mode === 'off') return right ? { type: 'none' } : { type: 'select', additive: input.shift };
  // Painting zones: the zone brush owns the active model; clicks never select, add or remove.
  if (mode === 'zones') return { type: 'none' };
  if (!active) return { type: 'select', additive: false };
  if (right) return { type: 'none' };
  // Selecting never adds: Click says to click a support; Drag over owns the left button.
  if (tool === 'select') return { type: clickSelecting ? 'miss' : 'none' };
  return { type: removing ? 'erase' : 'add' };
}

/** A click that hit no object: what to click in a mode; outside them a left click clears the object selection. */
export function missAction(input: { mode: EditMode; button: 'left' | 'right' | 'middle'; gizmoDragging: boolean }): { type: 'miss' | 'deselect' | 'none' } {
  if (input.gizmoDragging) return { type: 'none' };
  if (input.mode !== 'off') return { type: 'miss' };
  return { type: input.button === 'left' ? 'deselect' : 'none' };
}
