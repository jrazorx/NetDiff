import type { Worker } from '@playwright/test';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { syntheticChangeSet } from '../cobol/volume.ts';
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

test('un calcul qui échoue dans le Worker est signalé, sans rester « en cours » : le suivant repart', async ({ app, page }) => {
  const created = page.waitForEvent('worker');
  await app.open();
  const worker = await created;
  await app.pasteChangeSet(PGM0, AFTER);
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();

  // La prochaine allocation d'un tableau typé échoue dans le Worker, comme quand la mémoire manque près de 100 Mo.
  await worker.evaluate(() => {
    const original = Int32Array;
    globalThis.Int32Array = class extends original {
      constructor(...args: ConstructorParameters<Int32ArrayConstructor>) {
        globalThis.Int32Array = original;
        throw new RangeError('Array buffer allocation failed');
        super(...args);
      }
    } as Int32ArrayConstructor;
  });
  await app.ignoreCase.click();

  await expect(app.status).toHaveText(/^Le calcul du diff net a échoué/);
  // Rien ne bloque : un toggle relance le calcul, qui aboutit.
  await app.ignoreCase.click();
  await expect(app.status).toHaveText('');
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
});

test('un état identique au précédent ne passe qu’une fois au Worker, et un toggle ne lui renvoie aucun texte', async ({ app, page }) => {
  // Les caractères des textes envoyés au Worker, message par message : une copie par texte envoyé, comme
  // le clonage structuré de postMessage, qui ne partage pas deux chaînes égales.
  await page.addInitScript(() => {
    const sent: number[] = [];
    Object.assign(window, { __sentToWorker: sent });
    const characters = (value: unknown): number =>
      typeof value === 'string' ? value.length : value && typeof value === 'object' ? Object.values(value).reduce((n: number, v) => n + characters(v), 0) : 0;
    const { prototype } = globalThis.Worker;
    const post = prototype.postMessage;
    prototype.postMessage = function (this: typeof prototype, message: unknown, ...rest: [StructuredSerializeOptions?]) {
      sent.push(characters(message));
      return post.call(this, message, ...rest);
    } as typeof post;
  });
  const sentSince = async (mark: number) =>
    page.evaluate((mark) => (window as unknown as { __sentToWorker: number[] }).__sentToWorker.slice(mark).reduce((a, b) => a + b, 0), mark);
  const messages = () => page.evaluate(() => (window as unknown as { __sentToWorker: number[] }).__sentToWorker.length);
  const idle = () => expect(app.netDiffStep).not.toHaveAttribute('aria-busy', 'true');
  const { before, after } = syntheticChangeSet(3_000, 7);
  await app.open();
  await app.paste(app.zone, PGM0);
  await app.paste(app.zone, before);
  await idle();

  // L'Avant 2, identique à l'Après 1 : les deux change sets sont connectés, et le texte ne passe pas une seconde fois.
  await app.nextChangeSet();
  let mark = await messages();
  await app.paste(app.zone, before);
  await idle();
  expect(await messages()).toBeGreaterThan(mark);
  expect(await sentSince(mark)).toBeLessThan(1_000);
  await app.paste(app.zone, after);
  await app.showNetDiff();
  await expect(app.gap(1)).toHaveText('connectés');
  await idle();

  // Un toggle relance le calcul sur les mêmes textes : aucun ne repasse.
  mark = await messages();
  await app.ignoreCase.click();
  await idle();
  expect(await messages()).toBeGreaterThan(mark);
  expect(await sentSince(mark)).toBeLessThan(1_000);
});

/** « occupé » si le Worker ne répond pas en 100 ms. */
async function state(worker: Worker): Promise<'libre' | 'occupé'> {
  const timeout = new Promise<'occupé'>((resolve) => setTimeout(() => resolve('occupé'), 100));
  return Promise.race([worker.evaluate(() => 'libre' as const), timeout]);
}
