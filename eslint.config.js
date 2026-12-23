import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Import rules of docs/ARCHITECTURE.md. They list what is accepted: anything else is refused.
const LAYERS = ['core', 'bot', 'input', 'render'];

// Paths into `folders` of src/, plus those starting with one of `others` (regular expressions).
// After its start, a path never climbs back up, enters another layer, or names main or (outside
// render) three. No backslash either: Windows reads it as a slash. `[^]` is any character, line
// breaks included.
const importOnly = (folders, others = []) => {
  const starts = [`(\\.\\.?/)+(${folders.join('|')})(/|$)`, ...others].join('|');
  const layers = LAYERS.filter((layer) => !folders.includes(layer)).join('|');
  const three = folders.includes('render') ? '' : '|three';
  return {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex: `^(?!(${starts})(?![^]*\\\\|([^]*/)?((\\.\\.|main(\\.ts)?${three})(/|$)|(${layers})/)))`,
            message:
              'Not allowed here. Write ./file, or ../<layer>/file for a layer that docs/ARCHITECTURE.md allows.',
          },
        ],
      },
    ],
  };
};

const NO_DYNAMIC_IMPORT = {
  selector: 'ImportExpression',
  message: 'No dynamic import in a layer: it escapes the import rules.',
};
const NO_IMPORT_TYPE = {
  selector: 'TSImportType',
  message: 'Use `import type` at the top of the file: this form escapes the import rules.',
};

// `src/<layer>/**` and not `**/*.ts`, so that no file extension escapes the rules.
const layer = (name, folders, packages = []) => {
  const others = ['\\./', ...packages.map((p) => `${p}(/|$)`)];
  return [
    {
      files: [`src/${name}/**`],
      rules: {
        ...importOnly([name, ...folders], others),
        'no-restricted-syntax': ['error', NO_DYNAMIC_IMPORT, NO_IMPORT_TYPE],
      },
    },
    {
      // Tests may also use Vitest, whose mocks need `typeof import('...')`.
      files: [`src/${name}/**/*.test.ts`],
      rules: {
        ...importOnly([name, ...folders], [...others, 'vitest$']),
        'no-restricted-syntax': ['error', NO_DYNAMIC_IMPORT],
      },
    },
  ];
};

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'playwright-report', 'test-results'] },
  // A comment such as `eslint-disable` changes nothing, and is reported.
  { linterOptions: { noInlineConfig: true } },
  // ESLint checks .js and .ts files by itself, but not .jsx.
  { files: ['src/**/*.jsx'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...layer('core', []),
  ...layer('bot', ['core']),
  ...layer('input', ['core']),
  ...layer('render', ['core'], ['three']),
  {
    files: ['src/loop.ts'],
    rules: {
      ...importOnly(['core']),
      'no-restricted-syntax': ['error', NO_DYNAMIC_IMPORT, NO_IMPORT_TYPE],
    },
  },
  {
    // core and bot are deterministic and run without a browser.
    files: ['src/core/**', 'src/bot/**'],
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
        'fetch',
        'localStorage',
        'self',
        'crypto',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded generator passed in.' },
      ],
    },
  },
);
