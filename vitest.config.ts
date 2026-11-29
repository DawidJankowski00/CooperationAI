import { defineConfig } from 'vitest/config';

// Workspace packages resolve to their sources through the "source" export condition, so typecheck
// and tests never depend on a previous build (tsconfig.json sets the same condition).
export default defineConfig({
  resolve: {
    conditions: ['source'],
  },
  ssr: {
    resolve: {
      conditions: ['source'],
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'packages/*/lint/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
