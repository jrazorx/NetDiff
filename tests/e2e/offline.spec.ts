import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { FILE_URL, expect, test } from './fixtures.ts';

test.use({ offline: true });

test('le fichier construit, ouvert en file:// réseau coupé, fonctionne, Worker compris', async ({ app, page }) => {
  const created = page.waitForEvent('worker');
  await app.open(FILE_URL);
  expect((await created).url()).toMatch(/^blob:null\//);

  await app.paste(app.before, PGM0);
  await app.paste(app.after, text(replaceLine(14, "              MOVE 'E010' TO WS-ERR")));

  await expect(app.line("MOVE 'E001' TO WS-ERR")).toBeVisible();
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
  // localStorage fonctionne en file:// : rien n'y est écrit pour autant.
  expect(
    await page.evaluate(async () => ({
      localStorage: localStorage.length,
      sessionStorage: sessionStorage.length,
      indexedDB: (await indexedDB.databases()).length,
    })),
  ).toEqual({ localStorage: 0, sessionStorage: 0, indexedDB: 0 });
});
