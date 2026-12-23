import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// The import table of docs/ARCHITECTURE.md, checked against the real eslint.config.js.
const ALLOWED = {
  core: ['core'],
  bot: ['bot', 'core'],
  input: ['input', 'core'],
  render: ['render', 'core', 'three'],
};
const PARTS = ['core', 'bot', 'input', 'render', 'main', 'loop'];
const PACKAGES = [
  'three',
  'three/addons/sample.js',
  'three-evil',
  'vitest',
  'vitest-evil',
  'node:fs',
  'bot/sample',
];
const BROWSER_FREE = ['core', 'bot'];
const IMPURE = {
  'Math.random': 'no-restricted-properties',
  ...Object.fromEntries(
    [
      'window',
      'document',
      'navigator',
      'performance',
      'Date',
      'setTimeout',
      'setInterval',
      'requestAnimationFrame',
      'globalThis',
      'fetch',
      'localStorage',
      'self',
      'crypto',
    ].map((name) => [name, 'no-restricted-globals']),
  ),
};

const eslint = new ESLint();

/** Every problem ESLint finds in `code`, as if it were the file `path` of `src/`. */
async function problems(path: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath: `src/${path}` });
  return result?.messages.map((m) => m.ruleId ?? m.message);
}

/** The import paths among `paths` that ESLint accepts in the file `file`. */
async function accepted(file: string, paths: string[]) {
  const found = await Promise.all(
    paths.map((path) => problems(file, `export { x } from ${JSON.stringify(path)};\n`)),
  );
  for (const rules of found) expect([[], ['no-restricted-imports']]).toContainEqual(rules);
  return paths.filter((_, i) => found[i]?.length === 0);
}

/** Every way to write the import of `part`, a folder or a file of `src/`. */
const forms = (up: string, part: string) =>
  ['', '/sample', '/sample.ts', '/deep/sample', '.js', '.ts'].map((end) => up + part + end);

describe.each(Object.entries(ALLOWED))('layer %s', (layer, allowed) => {
  describe.each([
    ['its folder', `${layer}/sample.ts`, '../'],
    ['a subfolder', `${layer}/deep/sample.ts`, '../../'],
    ['a deeper subfolder', `${layer}/deep/er/sample.ts`, '../../../'],
    ['a test', `${layer}/sample.test.ts`, '../'],
    ['a test in a subfolder', `${layer}/deep/sample.test.ts`, '../../'],
    ['a JavaScript file', `${layer}/sample.js`, '../'],
    ['a JSX file', `${layer}/sample.jsx`, '../'],
  ])('from %s', (_, file, up) => {
    it.each(PARTS)('import of %s', async (part) => {
      const inside = [`${up}${part}/sample`, `${up}${part}/deep/sample.ts`];
      if (allowed.includes(part)) expect(await accepted(file, inside)).toEqual(inside);
      else
        expect(await accepted(file, [...forms(up, part), ...forms(`./${up}`, part)])).toEqual([]);
    });

    it('import of its own files, but no way out through them', async () => {
      const own = ['./sample', './sample.ts', './deep/sample'];
      const out = [
        '.',
        '..',
        './..',
        `./deep/../${up}bot`,
        `${up}core/../loop`,
        `${up}other/sample`,
        // Windows also reads a backslash as a separator.
        './..\\render\\world',
        './..\\main',
        './deep\\sample',
        `${up}core/..\\loop`,
        // Nor does a line break or a line separator hide what follows it.
        `./sample\n/../${up}loop`,
        `./sample\u2028/../${up}loop`,
        './deep\n\\sample',
      ];
      expect(await accepted(file, [...own, ...out])).toEqual(own);
    });

    it('import of packages', async () => {
      const packages = [
        ...(allowed.includes('three') ? ['three', 'three/addons/sample.js'] : []),
        ...(file.endsWith('.test.ts') ? ['vitest'] : []),
      ];
      expect(await accepted(file, PACKAGES)).toEqual(packages);
    });

    it('refuses dynamic imports', async () => {
      const code = "export const x = import('./sample');\n";
      expect(await problems(file, code)).toEqual(['no-restricted-syntax']);
    });
  });

  it('refuses a file of its own named like main or three, and a folder named like a layer', async () => {
    const other = layer === 'input' ? 'render' : 'input';
    const names = ['./main', './main.ts', './three', `./${other}/sample`];
    expect(await accepted(`${layer}/sample.ts`, names)).toEqual(
      allowed.includes('three') ? ['./three'] : [],
    );
  });

  it('refuses an import hidden in a type', async () => {
    const code = "export type X = import('./sample').X;\n";
    expect(await problems(`${layer}/sample.ts`, code)).toEqual(['no-restricted-syntax']);
  });
});

it('src/loop.ts imports only core', async () => {
  const paths = [
    './core/sample',
    './core',
    './bot/sample',
    './input',
    './render',
    './main',
    'three',
  ];
  expect(await accepted('loop.ts', paths)).toEqual(['./core/sample', './core']);
  expect(await problems('loop.ts', "export const x = import('./main');\n")).toEqual([
    'no-restricted-syntax',
  ]);
});

describe.each(BROWSER_FREE)('layer %s is deterministic and runs without a browser', (layer) => {
  it.each(Object.entries(IMPURE))('refuses %s', async (expression, rule) => {
    const code = `export const x = ${expression};\n`;
    expect(await problems(`${layer}/sample.ts`, code)).toEqual([rule]);
    expect(await problems(`${layer}/deep/sample.ts`, code)).toEqual([rule]);
    // In JavaScript, `no-undef` may also report it.
    expect(await problems(`${layer}/sample.js`, code)).toContain(rule);
    expect(await problems(`${layer}/sample.jsx`, code)).toContain(rule);
  });
});

it.each([
  '/* eslint-disable */',
  '/* eslint-disable no-restricted-imports */',
  '// eslint-disable-next-line no-restricted-imports',
  '/* eslint no-restricted-imports: "off" */',
])('a comment cannot switch off a rule: %s', async (comment) => {
  const code = `${comment}\nexport { x } from '../bot/sample';\n`;
  expect(await problems('core/sample.ts', code)).toContain('no-restricted-imports');
});
