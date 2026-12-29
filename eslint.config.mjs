import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const EXPRESS = { name: 'express', message: 'Only app, routes, controllers and middleware may know about HTTP.' };
const INTERNAL = {
  group: ['**/domain/*/internal/*'],
  message: 'Use the public functions of the domain area instead of its internals.',
};

/** Forbids imports that cross the layers described in docs/ARCHITECTURE.md. */
const layer = (files, { paths = [], patterns = [] }) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { paths, patterns }] },
});

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', '.serverless'] },
  js.configs.recommended,
  { files: ['**/*.mjs', '**/*.mts'], languageOptions: { globals: globals.node } },
  {
    files: ['src/**/*.ts', 'api/**/*.ts', 'tests/**/*.ts'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 15],
      'max-params': ['error', 5],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
    },
  },
  {
    files: ['src/utils/logger.ts'],
    rules: { 'no-console': 'off' },
  },
  layer(['src/{app,index,handler}.ts', 'src/{routes,middleware,jobs}/**/*.ts', 'api/**/*.ts'], { patterns: [INTERNAL] }),
  layer(['src/controllers/**/*.ts'], {
    patterns: [
      INTERNAL,
      { group: ['**/models/*', '**/integrations/*'], message: 'Controllers call services or domain functions only.' },
    ],
  }),
  layer(['src/services/**/*.ts'], {
    paths: [EXPRESS],
    patterns: [INTERNAL, { group: ['**/controllers/*', '**/routes/*'], message: 'Services do not know about HTTP.' }],
  }),
  layer(['src/domain/**/*.ts'], {
    paths: [EXPRESS],
    patterns: [
      { group: ['**/controllers/*', '**/routes/*', '**/middleware/*'], message: 'The domain does not know about HTTP.' },
    ],
  }),
  layer(['src/{models,integrations,validations,utils,config,constants,types}/**/*.ts'], {
    patterns: [
      { group: ['**/domain/**', '**/services/*', '**/controllers/*'], message: 'Lower layers do not import higher ones.' },
    ],
  }),
  {
    files: ['tests/**/*.ts'],
    rules: { 'max-lines-per-function': 'off', '@typescript-eslint/no-unsafe-assignment': 'off' },
  },
);
