import {
  act,
  CommandPalette,
  createElement,
  describe,
  expect,
  installTestHooks,
  MemoryRouter,
  render,
  settle,
  test,
} from './frontend-a11y-fixes.helpers';

installTestHooks();

describe('modal focus and background isolation', () => {
  test('CommandPalette traps Tab, makes siblings inert, and restores focus', async () => {
    const { host, unmount } = render(
      createElement(
        MemoryRouter,
        {},
        createElement(
          'div',
          {},
          createElement('button', { id: 'palette-opener', type: 'button' }, 'Open'),
          createElement(CommandPalette)
        )
      )
    );
    const opener = host.querySelector<HTMLButtonElement>('#palette-opener') as HTMLButtonElement;
    opener.focus();
    act(() => window.dispatchEvent(new window.Event('command-palette:open')));
    await settle(5);

    const dialog = host.querySelector<HTMLElement>('[role="dialog"]') as HTMLElement;
    const input = dialog.querySelector<HTMLInputElement>('input') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-controls')).toBe('command-palette-results');
    const listbox = dialog.querySelector<HTMLElement>('[role="listbox"]');
    const options = dialog.querySelectorAll<HTMLElement>('[role="option"]');
    expect(listbox).not.toBeNull();
    expect(options.length).toBeGreaterThan(1);
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(options[0]?.id);

    act(() =>
      input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    );
    expect(options[0]?.getAttribute('aria-selected')).toBe('false');
    expect(options[1]?.getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(options[1]?.id);
    expect(opener.inert).toBe(true);
    expect(opener.getAttribute('aria-hidden')).toBe('true');

    const focusables = dialog.querySelectorAll<HTMLElement>('input, button:not([disabled])');
    const last = focusables[focusables.length - 1];
    last.focus();
    act(() =>
      document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    );
    expect(document.activeElement).toBe(input);

    act(() =>
      document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    );
    await settle(2);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(opener.inert).toBe(false);
    expect(opener.getAttribute('aria-hidden')).toBeNull();
    expect(document.activeElement).toBe(opener);
    unmount();
  });
});
