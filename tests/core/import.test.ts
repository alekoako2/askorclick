import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const core = new URL('../../src/core/', import.meta.url);

it('keeps React and every other framework out of the core', () => {
  const allowed = /^(\.\/[a-z]+\.js|@standard-schema\/spec)$/;
  for (const file of readdirSync(core)) {
    const text = readFileSync(new URL(file, core), 'utf8');
    for (const [, from] of text.matchAll(/from '([^']+)'/g)) expect(from).toMatch(allowed);
  }
});

it('never makes a request or reads the page by itself', () => {
  for (const file of readdirSync(core)) {
    const text = readFileSync(new URL(file, core), 'utf8');
    expect(text).not.toMatch(
      /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|innerHTML|innerText/,
    );
  }
});
