import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `vite --mode mock` (pnpm dev, the browser tests) uses the built-in example data; the default
// build talks to the local server's API on the same origin (CA-05 serves the built files).
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
