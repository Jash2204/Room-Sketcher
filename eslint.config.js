import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}', 'src/engine/**/*.{ts,tsx}', 'src/App.tsx', 'src/main.tsx'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // The sacred boundary: /core and /shared are framework-agnostic.
    files: ['src/core/**/*.ts', 'src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['three', 'three/*'], message: '/core must not import three.js' },
            { group: ['react', 'react-dom', 'react/*'], message: '/core must not import react' },
            { group: ['@react-three/*'], message: '/core must not import react-three' },
            { group: ['zustand', 'zustand/*'], message: '/core must not import zustand' },
            { group: ['@engine/*', '@ui/*', '@persistence/*'], message: '/core depends on nothing above it' },
          ],
        },
      ],
    },
  },
);
