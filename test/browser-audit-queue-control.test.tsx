import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { LimitsCards } from '../src/pages/control/queue/LimitsCards';
import {
  byName,
  change,
  installStableFixHooks,
  render,
} from './control-pages-stable-fixes.helpers';

installStableFixHooks();

const alertText = (host: ParentNode) =>
  [...host.querySelectorAll('[role="alert"]')].map((node) => node.textContent).join(' ');

describe('Queue Control rate-limit validation', () => {
  test('the prefilled window alone never shows a validation error', () => {
    const view = render(
      createElement(LimitsCards, { queue: 'orders', busy: false, run: () => undefined })
    );
    expect(alertText(view.host)).not.toContain('Limit and window are required');

    change(byName(view.host, 'rate-duration'), '');
    expect(alertText(view.host)).toContain('Limit and window are required');

    change(byName(view.host, 'rate-duration'), '60000');
    change(byName(view.host, 'rate-limit'), '0');
    expect(alertText(view.host)).toContain('Limit and window are required');

    change(byName(view.host, 'rate-limit'), '25');
    expect(alertText(view.host)).toBe('');
  });
});
