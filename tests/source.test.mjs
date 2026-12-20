// Checks on the page's own code. Run from the project folder: node --test tests/source.test.mjs
// Two functions with the same name in one scope don't raise an error in the browser: the later one silently
// replaces the earlier one everywhere. That once turned a route step's "recent trades" text into
// "1 Divine Orb for NaN [object Object]", so this test refuses any repeated name at the same level of a file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const SRC = new URL('../src/', import.meta.url);

test('no file declares the same function name twice at the same level', () => {
  for (const f of readdirSync(SRC).filter((n) => n.endsWith('.js'))) {
    const seen = new Map();
    readFileSync(new URL(f, SRC), 'utf8').split(/\r?\n/).forEach((line, i) => {
      const m = /^(\s*)function\s+([A-Za-z0-9_$]+)\s*\(/.exec(line);
      if (!m) return;
      const key = m[1].length + ' ' + m[2];
      assert.ok(!seen.has(key), `${f}: function ${m[2]} on line ${i + 1} repeats the one on line ${seen.get(key)}`);
      seen.set(key, i + 1);
    });
  }
});
