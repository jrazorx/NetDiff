import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    // Le polyfill de modulepreload contient un fetch() : il n'a rien à faire dans un fichier unique.
    modulePreload: { polyfill: false },
  },
  test: {
    projects: [
      {
        // Point de test 1 : le moteur du diff net et son analyseur lexical COBOL, sous Node ; et les scripts
        // de build et les workflows.
        test: {
          name: 'unit',
          environment: 'node',
          include: [
            'tests/engine/**/*.test.ts',
            'tests/cobol-lexer/**/*.test.ts',
            'scripts/**/*.test.ts',
            'tests/workflows/**/*.test.ts',
          ],
        },
      },
      {
        // Le fichier construit (dist/index.html), inspecté sous Node : lancer `npm run build` avant.
        test: {
          name: 'build',
          environment: 'node',
          include: ['tests/build/**/*.test.ts'],
        },
      },
      {
        // Hors CI : le diff ligne à ligne comparé à `git diff --histogram` (git 2.54 ou ultérieur).
        test: {
          name: 'oracle',
          environment: 'node',
          include: ['tests/oracle/**/*.test.ts'],
          testTimeout: 300_000,
          hookTimeout: 300_000,
        },
      },
    ],
  },
});
