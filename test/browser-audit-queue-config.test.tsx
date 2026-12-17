import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueueConfig } from '../src/pages/queue/QueueConfig';

describe('classic queue config placeholders', () => {
  test('empty limit fields never show a number that reads as a value', () => {
    const html = renderToStaticMarkup(createElement(QueueConfig, { queue: 'orders' }));
    const placeholders = [...html.matchAll(/placeholder="([^"]*)"/g)].map((match) => match[1]);
    expect(placeholders).toEqual(['max per window', 'Not sent', 'max in-flight']);
    for (const value of placeholders) expect(value).not.toMatch(/^\d+$/);
  });
});
