// Le lien « Version hors-ligne » (ADR-0002) : la seule requête permise, sur clic explicite.
// Partout ailleurs, la fixture `guard` vérifie qu'aucune requête n'est émise, lien affiché compris.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, noSignals, test } from './fixtures.ts';

const PUBLISHED = fileURLToPath(new URL('../../dist/netdiff.html', import.meta.url));

test('le lien « Version hors-ligne » télécharge le fichier publié, jamais une copie de la page affichée', async ({
  app,
  page,
  guard,
  baseURL,
}) => {
  await app.open();
  await app.pasteChangeSet(PGM0, text(replaceLine(14, "              MOVE 'E010' TO WS-ERR")));
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
  expect(guard.drain(), 'aucune requête avant le clic').toEqual(noSignals());

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Version hors-ligne' }).click();
  const downloaded = await download;

  expect(downloaded.suggestedFilename()).toBe('netdiff.html');
  const content = readFileSync(await downloaded.path());
  expect(content.equals(readFileSync(PUBLISHED)), 'le fichier publié, octet pour octet').toBe(true);
  expect(content.toString('utf8')).not.toContain("MOVE 'E010' TO WS-ERR");
  // Le clic n'a émis qu'une requête : le téléchargement du fichier publié…
  expect(guard.drain()).toEqual({ ...noSignals(), downloads: [new URL('/netdiff.html', baseURL).href] });
  // … et la saisie est toujours là : le téléchargement n'a pas quitté la page.
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
});

test('le lien « Version hors-ligne » ne porte pas le fragment de l’adresse, même quand les réglages y sont retenus', async ({
  app,
  page,
  guard,
  baseURL,
}) => {
  await app.open('/#guides=8,4&theme=clair');
  await app.themeButton.click();
  expect(await app.address()).toMatch(/#guides=8,4$/);
  const link = page.getByRole('link', { name: 'Version hors-ligne' });
  expect(await link.evaluate((a: HTMLAnchorElement) => a.href)).toBe(new URL('/netdiff.html', baseURL).href);

  const download = page.waitForEvent('download');
  await link.click();
  expect((await download).url()).toBe(new URL('/netdiff.html', baseURL).href);
  expect(guard.drain()).toEqual({ ...noSignals(), downloads: [new URL('/netdiff.html', baseURL).href] });
});
