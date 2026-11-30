import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import noLiteralUiText from './packages/web/lint/no-literal-ui-text.js';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      // The bundled package from pnpm release:pack (CA-41).
      'packages/cli/release/**',
      '**/dist-e2e/**',
      '**/dist-live/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Every UI text comes from src/i18n (main plan §5, CA-06).
    files: ['packages/web/src/**/*.tsx'],
    plugins: { coop: { rules: { 'no-literal-ui-text': noLiteralUiText } } },
    rules: { 'coop/no-literal-ui-text': 'error' },
  },
);
