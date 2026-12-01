// Confidentialité (ADR-0002) : le code collé ne quitte pas le navigateur, n'y reste pas,
// et n'est jamais interprété comme HTML.

import { PGM0, PGM0_LINES, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, noSignals, test, type NetDiffPage } from './fixtures.ts';

const AFTER = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

/**
 * Change les réglages d'affichage, la seule mémoire permise, dans le fragment de l'adresse : le thème, le pas
 * et la colonne de départ des guides, puis « Aucun guide ».
 */
async function changeSettings(app: NetDiffPage): Promise<void> {
  await app.themeButton.click();
  await app.openSettings();
  await app.guideStep.fill('4');
  await app.guideStart.fill('8');
  await app.noGuides.check();
  expect(await app.address()).toMatch(/#guides=aucun&theme=clair$/);
}

test.describe('aucune requête', () => {
  test('un parcours complet, réglages compris, n’émet aucune requête, aucun WebSocket et aucune violation de CSP', async ({
    app,
    guard,
  }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, AFTER);
    await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
    await changeSettings(app);

    expect(guard.drain()).toEqual(noSignals());
  });

  test('témoin positif : la CSP livrée rejette un fetch, avec une violation connect-src', async ({
    app,
    page,
    guard,
  }) => {
    await app.open();

    const outcome = await page.evaluate(() =>
      fetch('https://example.com/').then(
        () => 'envoyé',
        (error: Error) => error.name,
      ),
    );

    expect(outcome).toBe('TypeError');
    await expect
      .poll(() => guard.signals.cspViolations)
      .toEqual([{ directive: 'connect-src', blockedURI: 'https://example.com/' }]);
    const signals = guard.drain();
    expect(signals.console.length).toBeGreaterThan(0);
    expect(signals.console.every((message) => message.includes('https://example.com/'))).toBe(true);
    expect({ ...signals, cspViolations: [], console: [] }).toEqual(noSignals());
  });
});

test('après un parcours qui change les réglages, rien n’est conservé : ni localStorage, ni sessionStorage, ni IndexedDB, ni cookie', async ({
  app,
  page,
  context,
}) => {
  await app.open();
  await app.pasteChangeSet(PGM0, AFTER);
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
  await changeSettings(app);

  expect(await storedData(page)).toEqual({ localStorage: 0, sessionStorage: 0, indexedDB: [], cookie: '' });
  expect(await context.cookies()).toEqual([]);
});

test.describe('Trusted Types', () => {
  test('le code collé n’est jamais inséré comme HTML', async ({ app }) => {
    const hostile = '      * <img src=x onerror="document.title=1"><b>gras</b>';
    await app.open();

    await app.pasteChangeSet(PGM0, text([hostile, ...PGM0_LINES]));

    await expect(app.line('* <img src=x onerror="document.title=1"><b>gras</b>')).toBeVisible();
    await expect(app.diff.locator('img, b')).toHaveCount(0);
  });

  test('la page refuse innerHTML avec une simple chaîne', async ({ app, page, guard }) => {
    await app.open();

    const outcome = await page.evaluate(() => {
      try {
        document.createElement('div').innerHTML = '<b>gras</b>';
        return 'inséré';
      } catch (error) {
        return (error as Error).name;
      }
    });

    expect(outcome).toBe('TypeError');
    await expect.poll(() => guard.signals.cspViolations.map((v) => v.directive)).toEqual(['require-trusted-types-for']);
    guard.drain();
  });

  test('la politique default n’accepte que les URL blob: du Worker', async ({ app, page, guard }) => {
    await app.open();

    const outcome = await page.evaluate(() => {
      const attempt = (url: string) => {
        try {
          new Worker(url).terminate();
          return 'créé';
        } catch (error) {
          return (error as Error).name;
        }
      };
      return {
        blob: attempt(URL.createObjectURL(new Blob([''], { type: 'text/javascript' }))),
        data: attempt('data:text/javascript,'),
        https: attempt('https://example.com/worker.js'),
      };
    });

    expect(outcome).toEqual({ blob: 'créé', data: 'TypeError', https: 'TypeError' });
    await expect
      .poll(() => guard.signals.cspViolations.map((v) => v.directive))
      .toEqual(['require-trusted-types-for', 'require-trusted-types-for']);
    guard.drain();
  });
});

test.describe('alerte avant fermeture', () => {
  test('une alerte prévient avant la fermeture de l’onglet dès qu’un texte est collé', async ({ app, page }) => {
    await app.open();
    await app.paste(app.before, PGM0);

    const dialog = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });

    const alert = await dialog;
    expect(alert.type()).toBe('beforeunload');
    // Le relecteur confirme : l'onglet se ferme.
    await alert.accept();
    await expect.poll(() => page.isClosed()).toBe(true);
  });

  test('sans texte collé, l’onglet se ferme sans alerte', async ({ app, page }) => {
    await app.open();

    // Sans écouteur, Playwright refuserait l'alerte et l'onglet resterait ouvert.
    await page.close({ runBeforeUnload: true });

    await expect.poll(() => page.isClosed()).toBe(true);
  });
});

async function storedData(page: import('@playwright/test').Page) {
  return page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((database) => database.name),
    cookie: document.cookie,
  }));
}
