import { describe, expect, it } from 'vitest';
import { clickAction, type ClickInput } from './clickAction';

const click = (patch: Partial<ClickInput>): string => clickAction({
  hit: 'support', button: 'left', ctrl: false, shift: false, travel: 0, mode: 'edit',
  tool: 'add', selectStyle: 'click', addAction: 'add', active: true, contact: true, ...patch,
}).type;

describe('clickAction: removing without the Remove tool', () => {
  it('a right-click removes a support with every tool', () => {
    expect(click({ button: 'right' })).toBe('removeContact');
    expect(click({ button: 'right', tool: 'select' })).toBe('removeContact');
    expect(click({ button: 'right', tool: 'select', selectStyle: 'brush' })).toBe('removeContact');
  });
  it('a right-click on the model erases the support nearest to it', () => {
    expect(click({ button: 'right', hit: 'model', contact: false })).toBe('erase');
    expect(click({ button: 'right', hit: 'model', contact: false, tool: 'select' })).toBe('erase');
  });
  it('Ctrl+click removes with Add, and still selects with Select', () => {
    expect(click({ ctrl: true })).toBe('removeContact');
    expect(click({ ctrl: true, hit: 'model', contact: false })).toBe('erase');
    expect(click({ ctrl: true, tool: 'select' })).toBe('toggle');
    expect(click({ ctrl: true, tool: 'select', selectStyle: 'brush' })).toBe('pass');
  });
  it('an orbit drag, the raft and the zone brush are left alone', () => {
    expect(click({ button: 'right', travel: 20 })).toBe('pass');
    expect(click({ button: 'right', contact: false })).toBe('pass');
    expect(click({ button: 'right', mode: 'zones' })).toBe('pass');
    expect(click({ button: 'right', mode: 'zones', hit: 'model' })).toBe('none');
  });
  it('plain clicks follow the tool', () => {
    expect(click({})).toBe('pass');
    expect(click({ hit: 'model', contact: false })).toBe('add');
    expect(click({ addAction: 'remove' })).toBe('removeContact');
    expect(click({ tool: 'select' })).toBe('toggle');
    expect(click({ tool: 'select', hit: 'model', contact: false })).toBe('miss');
  });
});
