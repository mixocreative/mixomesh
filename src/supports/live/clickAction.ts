/**
 * What one click in Support Mode means. The decision is the shared `pickAction` of
 * `@mixo-geocore/editing`, plus mixoMesh's two shortcuts for removing a support: a right-click with any tool,
 * and Ctrl (Cmd) + click with the Add tool.
 *
 * They live here because geo core dropped them for every app (engine 69 and later: "no modifier and no right
 * button changes what a tool does", a mixoDental decision). mixoMesh keeps them, and Undo brings the support back.
 */
import { pickAction, type PickAction, type PickInput } from '@mixo-geocore/editing/pick';

export interface ClickInput extends PickInput {
  /** Ctrl or Cmd (meta) held when the button went down. */
  ctrl: boolean;
}

/** The click takes a support away whatever Add / Remove is set to. */
function removesByShortcut({ button, ctrl, tool }: Pick<ClickInput, 'button' | 'ctrl' | 'tool'>): boolean {
  return button === 'right' || (ctrl && tool === 'add');
}

/** Decides what one click means (pure). A removing shortcut acts as a left click of the Remove tool. */
export function clickAction({ ctrl, ...input }: ClickInput): PickAction {
  if (removesByShortcut({ button: input.button, ctrl, tool: input.tool })) {
    return pickAction({ ...input, button: 'left', tool: 'add', addAction: 'remove' });
  }
  return pickAction(input);
}
