// ESLint: catches mistakes such as unused or misspelled names. Run with: npm run lint
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'public/vendor/', 'data/', '.cache/', 'playwright-report/', 'test-results/', '.vercel/'] },
  js.configs.recommended,
  {
    // Server, scripts and tests: ES modules in Node
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    rules: {
      // A leading _ marks a name left unused on purpose (e.g. { [file]: _gone, ...rest })
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
    },
  },
  {
    // The page: plain browser scripts that share top-level names (see the note at the top of
    // public/app.js), so a name from another file looks undefined or unused to ESLint.
    // Names inside functions are still checked.
    files: ['public/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, marked: 'readonly', DOMPurify: 'readonly', TableExport: 'readonly' },
    },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }],
    },
  },
  {
    // Playwright tests run some code inside the page
    files: ['tests/e2e/**/*.js', 'scripts/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
