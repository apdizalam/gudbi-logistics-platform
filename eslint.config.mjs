import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/.next/**',
      'mobile/**',
      // The Next.js apps lint themselves (eslint-config-next); see each app's lint script.
      'web/company-dashboard/**',
      'web/super-admin-dashboard/**',
      'web/e2e/test-results/**',
      'web/e2e/playwright-report/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [...tseslint.configs.recommended],
    rules: {
      // Arguments prefixed with "_" are intentionally unused (e.g. Express error handler signature).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Repository scripts run in Node.js.
    files: ['scripts/**/*.mjs', 'web/e2e/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', URL: 'readonly' } },
  },
);
