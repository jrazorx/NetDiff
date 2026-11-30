import type { Worker } from '@playwright/test';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

const AFTER = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

test('le calcul tourne dans un Web Worker, et l’interface reste réactive pendant le calcul', async ({ app, page }) => {
  const created = page.waitForEvent('worker');
  await app.open();
  const worker = await created;
  expect(worker.url()).toMatch(/^blob:/);

  // On occupe le Worker trois secondes, comme le ferait un très gros calcul.
  const busy = worker.evaluate(() => {
    const end = Date.now() + 3000;
    while (Date.now() < end);
  });
  await expect.poll(() => state(worker)).toBe('occupé');

  await app.paste(app.before, PGM0);
  await app.paste(app.after, AFTER);

  // La page répond pendant que le Worker calcule : l'assistant a pris les deux textes, le calcul est signalé…
  await expect(page.getByText('23 lignes — collé ✓')).toBeVisible();
  await app.showNetDiff();
  await expect(app.status).toHaveText('Calcul en cours…');
  // … et le diff attend le Worker.
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toHaveCount(0);

  await busy;
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
  await expect(app.status).toHaveText('');
});

/** « occupé » si le Worker ne répond pas en 100 ms. */
async function state(worker: Worker): Promise<'libre' | 'occupé'> {
  const timeout = new Promise<'occupé'>((resolve) => setTimeout(() => resolve('occupé'), 100));
  return Promise.race([worker.evaluate(() => 'libre' as const), timeout]);
}
