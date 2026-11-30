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
    // Many tests use real git (merges, worktrees, clones) and real HTTP servers: in a full parallel
    // run on Windows a single test can pass the default 5 s although it takes ~2 s alone.
    testTimeout: 20_000,
  },
});
