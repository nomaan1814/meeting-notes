import { defineConfig } from 'electron-vite';

// Uses the default entry points:
// src/main/index.ts, src/preload/index.ts and src/renderer/index.html
export default defineConfig({
  main: {},
  preload: {},
  renderer: { server: { port: 5001, strictPort: true } },
});
