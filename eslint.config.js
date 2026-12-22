import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Layer rules of docs/ARCHITECTURE.md. Each layer lists the folders it must not import.
const forbid = (folders, packages = []) => [
  'error',
  {
    patterns: [
      ...folders.map((f) => ({
        group: [`**/${f}/**`],
        message: `This layer must not import ${f}/ (docs/ARCHITECTURE.md).`,
      })),
      ...packages.map((p) => ({
        group: [p, `${p}/**`],
        message: `This layer must not import ${p} (docs/ARCHITECTURE.md).`,
      })),
      { group: ['**/main', '**/main.ts'], message: 'Nothing imports main.ts.' },
    ],
  },
];

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['src/core/**/*.ts'],
    rules: { 'no-restricted-imports': forbid(['bot', 'input', 'render'], ['three']) },
  },
  {
    files: ['src/bot/**/*.ts'],
    rules: { 'no-restricted-imports': forbid(['input', 'render'], ['three']) },
  },
  {
    files: ['src/input/**/*.ts'],
    rules: { 'no-restricted-imports': forbid(['bot', 'render'], ['three']) },
  },
  {
    files: ['src/render/**/*.ts'],
    rules: { 'no-restricted-imports': forbid(['bot', 'input']) },
  },
  {
    // core and bot are deterministic and run without a browser.
    files: ['src/core/**/*.ts', 'src/bot/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'navigator',
        'performance',
        'Date',
        'setTimeout',
        'setInterval',
        'requestAnimationFrame',
        'globalThis',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded generator passed in.' },
      ],
    },
  },
);
