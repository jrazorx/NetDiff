// Point de test 2 de la spec : l'application construite (dist/index.html), pilotée dans Edge et Chrome.
// Lancer `npm run build` avant `npm run test:e2e`.

import { chromium, defineConfig, devices, type PlaywrightWorkerOptions } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Un port par worktree (E2E_PORT) quand plusieurs copies du dépôt lancent leurs tests en même temps :
// sinon `reuseExistingServer` ferait tourner les tests sur le build d'une autre copie.
const PORT = Number(process.env.E2E_PORT ?? 4173);

/** Les emplacements où Playwright cherche Chrome stable pour `channel: 'chrome'`. */
const CHROME_PATHS: Partial<Record<NodeJS.Platform, string[]>> = {
  win32: ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap((root) => {
    const dir = process.env[root];
    return dir ? [join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe')] : [];
  }),
  linux: ['/opt/google/chrome/chrome'],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
};

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Aucun service worker ne doit pouvoir masquer une requête.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
    { name: 'chrome', use: { ...devices['Desktop Chrome'], ...chrome() } },
  ],
  // Le fichier construit, servi tel quel, comme sur GitHub Pages.
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});

/**
 * Chrome stable (`channel: 'chrome'`), toujours en CI, où les runners GitHub l'installent.
 * En local, si Chrome n'est pas installé, on se rabat sur le Chromium de Playwright : celui de cette
 * version s'il est téléchargé, sinon le plus récent déjà présent dans le cache de Playwright.
 */
function chrome(): Partial<PlaywrightWorkerOptions> {
  if (process.env.CI || CHROME_PATHS[process.platform]?.some((path) => existsSync(path))) return { channel: 'chrome' };

  return { launchOptions: { executablePath: cachedChromium() } };
}

function cachedChromium(): string {
  const expected = chromium.executablePath();
  if (existsSync(expected)) return expected;
  // …/ms-playwright/chromium-<révision>/chrome-win64/chrome.exe
  const [, cacheDir, inside] = /^(.*)[\\/]chromium-\d+[\\/](.*)$/.exec(expected) ?? [];
  if (!cacheDir || !inside) return expected;
  const revisions = readdirSync(cacheDir)
    .map((name) => Number(/^chromium-(\d+)$/.exec(name)?.[1]))
    .filter((revision) => revision > 0)
    .sort((a, b) => b - a);
  for (const revision of revisions) {
    const path = join(cacheDir, `chromium-${revision}`, inside);
    if (existsSync(path)) return path;
  }
  return expected;
}
