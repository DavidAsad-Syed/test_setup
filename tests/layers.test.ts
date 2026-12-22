import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// The import table of docs/ARCHITECTURE.md, checked against the real eslint.config.js.
const ALLOWED = {
  core: ['core'],
  bot: ['bot', 'core'],
  input: ['input', 'core'],
  render: ['render', 'core', 'three'],
};
const TARGETS = {
  core: '../core/sample',
  bot: '../bot/sample',
  input: '../input/sample',
  render: '../render/sample',
  main: '../main',
  three: 'three',
};
const BROWSER_FREE = ['core', 'bot'];
const IMPURE = {
  'Math.random': 'no-restricted-properties',
  'Date.now': 'no-restricted-globals',
  'window.innerWidth': 'no-restricted-globals',
  'document.title': 'no-restricted-globals',
};

const eslint = new ESLint();

/** Every problem ESLint finds in `code`, as if it were a file of `layer`. */
async function problems(layer: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath: `src/${layer}/sample.ts` });
  return result?.messages.map((m) => m.ruleId ?? m.message);
}

describe.each(Object.entries(ALLOWED))('layer %s', (layer, allowed) => {
  it.each(Object.entries(TARGETS))('import of %s', async (target, path) => {
    const expected = allowed.includes(target) ? [] : ['no-restricted-imports'];
    expect(await problems(layer, `export { x } from '${path}';\n`)).toEqual(expected);
  });
});

describe.each(BROWSER_FREE)('layer %s is deterministic and runs without a browser', (layer) => {
  it.each(Object.entries(IMPURE))('refuses %s', async (expression, rule) => {
    expect(await problems(layer, `export const x = ${expression};\n`)).toEqual([rule]);
  });
});
