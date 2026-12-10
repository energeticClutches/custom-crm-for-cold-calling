import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { buildCsp } from './electron/main/csp';

const alias = {
  '@shared': resolve(__dirname, 'shared'),
  '@database': resolve(__dirname, 'database'),
  '@renderer': resolve(__dirname, 'src'),
};

/** Replaces the CSP placeholder in index.html with the policy for the current mode. */
function cspPlugin(): Plugin {
  let dev = false;
  return {
    name: 'ald-csp',
    configResolved(config) {
      dev = config.command === 'serve';
    },
    transformIndexHtml(html) {
      return html.replace('%APP_CSP%', buildCsp({ dev }));
    },
  };
}

export default defineConfig({
  main: {
    resolve: { alias },
    build: {
      outDir: 'out/main',
      rolldownOptions: {
        input: { index: resolve(__dirname, 'electron/main/index.ts') },
      },
    },
  },
  preload: {
    resolve: { alias },
    build: {
      outDir: 'out/preload',
      // Sandboxed preload scripts must be a single CommonJS file with no runtime requires.
      externalizeDeps: false,
      rolldownOptions: {
        input: { index: resolve(__dirname, 'electron/preload/index.ts') },
        output: { format: 'cjs' },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src'),
    resolve: { alias },
    plugins: [react(), tailwindcss(), cspPlugin()],
    build: {
      outDir: resolve(__dirname, 'out/renderer'),
      minify: true,
      rolldownOptions: {
        input: { index: resolve(__dirname, 'src/index.html') },
      },
    },
  },
});
