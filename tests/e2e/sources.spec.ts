// Plusieurs sources dans une session (un Work Item) : chacune a sa chaîne, une pastille dans l'en-tête,
// et un nom détecté sur le premier texte collé, que le relecteur peut corriger. COBOL synthétique
// uniquement (ADR-0002) : programmes et copys fictifs.

import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

const B = '           ';

/** Un programme fictif : PGM0, ou les lignes données, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[] = PGM0_LINES): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** PGM0 dont `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`. */
const ADD_2 = PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));

/**
 * Une chaîne de deux change sets avec un chevauchement : le change set 1 ajoute `MOVE ZERO TO WS-TOTAL`,
 * qu'un tiers réécrit en `INITIALIZE WS-TOTAL` ; le change set 2 change `ADD 1` en `ADD 2`. Le diff net
 * ne montre que ce dernier, et la ligne tierce en contexte, avec son chevauchement.
 */
const WITH_TOTAL = [...PGM0_LINES.slice(0, 10), `${B}MOVE ZERO TO WS-TOTAL`, ...PGM0_LINES.slice(10)];
const REWRITTEN = WITH_TOTAL.map((line) => line.replace('MOVE ZERO TO WS-TOTAL', 'INITIALIZE WS-TOTAL'));
const OVERLAPPING_CHAIN = [
  { before: program('PGMTST1'), after: program('PGMTST1', WITH_TOTAL) },
  { before: program('PGMTST1', REWRITTEN), after: program('PGMTST1', REWRITTEN.map((line) => line.replace('ADD 1', 'ADD 2'))) },
];

/** Une copy fictive dont le nom vient du marqueur :BCDEFG: : le programme appelant en fournit le premier caractère. */
const COPY_LINES = [
  '      * COPY FICTIVE : ENREGISTREMENT CLIENT',
  '       01  :BCDEFG:-ENREG.',
  '           05  :BCDEFG:-CODE      PIC X(4).',
  '           05  :BCDEFG:-LIBELLE   PIC X(30).',
];
const COPY = text(COPY_LINES);
const COPY_WITH_DATE = text([...COPY_LINES, '           05  :BCDEFG:-DATE      PIC X(8).']);

test('le nom détecté sur le premier texte collé nomme la pastille de la source, avec son +x / −y', async ({ app }) => {
  await app.open();

  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));

  await expect(app.pill('PGMTST1')).toContainText('+1 / −1');
});

test('trois sources, chacune avec sa chaîne, sa pastille et son nom', async ({ app, page }) => {
  await app.open();
  await expect(app.pill('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await expect(app.sourceName).toHaveValue('');
  await expect(page.getByText('détecté au premier collage')).toBeVisible();

  // Source 1 : un programme, nommé d'après PROGRAM-ID., avec un chevauchement.
  await app.pasteChain(OVERLAPPING_CHAIN);
  await expect(app.sourceName).toHaveValue('PGMTST1');
  await expect(page.getByText('détecté', { exact: true })).toBeVisible();
  await expect(app.pill('PGMTST1')).toContainText('+1 / −1');
  await expect(app.pill('PGMTST1')).toContainText('◆ 1');
  await expect(app.pill('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 / −1, 1 chevauchement');

  // Source 2 : une copy, dont le nom est à compléter. Elle a sa propre chaîne, vide.
  await app.addSource();
  await expect(app.pill('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await expect(app.pill('PGMTST1')).not.toHaveAttribute('aria-current');
  await expect(app.timeline.getByRole('button', { name: /^Change set \d+ — / })).toHaveCount(2);
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
  await expect(app.zone).toBeFocused();
  await app.paste(app.zone, COPY);
  await expect(app.sourceName).toHaveValue('?BCDEFG');
  await expect(page.getByText('à compléter')).toBeVisible();
  await app.paste(app.zone, COPY_WITH_DATE);
  await expect(page.getByText('?BCDEFG — 5 lignes — collé ✓')).toBeVisible();
  // Le relecteur complète le nom : les textes nommés ?BCDEFG ne portent pas un autre nom.
  await app.sourceName.fill('abcdefg');
  await expect(app.sourceName).toHaveValue('abcdefg');
  await expect(page.getByText('à compléter')).toHaveCount(0);
  await app.showNetDiff();
  await expect(app.pill('ABCDEFG')).toContainText('+1 / −0');
  await expect(app.pill('ABCDEFG')).toContainText('◆ 0');
  await expect(app.pill('ABCDEFG')).not.toContainText('!');

  // Source 3 : un texte sans nom détecté, que le relecteur nomme.
  await app.addSource();
  await app.pasteChangeSet(PGM0, text(ADD_2));
  await expect(app.pill('Source sans nom')).toContainText('+1 / −1');
  await expect(page.getByText('non détecté : à saisir')).toBeVisible();
  await app.sourceName.fill('PGMTST3');
  await expect(app.pill('PGMTST3')).toHaveAttribute('aria-current', 'true');

  // Chaque source garde sa chaîne : PGMTST1 a deux change sets, ABCDEFG un seul.
  await app.pill('PGMTST1').click();
  await expect(app.sourceName).toHaveValue('PGMTST1');
  await expect(app.timeline.getByRole('button', { name: /^Change set \d+ — / })).toHaveCount(4);
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
  await app.pill('ABCDEFG').click();
  await expect(app.timeline.getByRole('button', { name: /^Change set \d+ — / })).toHaveCount(2);
  await expect(app.difference(1)).toContainText(':BCDEFG:-DATE');
});

test('un texte collé dans une source porte un autre nom : un avertissement, et un point orange sur son état et sa pastille', async ({ app, page }) => {
  const warning = 'Ce texte porte le nom PGMAUTRE, pas PGMTST1 : est-il collé dans la bonne source ?';
  await app.open();
  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));
  await expect(app.pill('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 / −1, 0 chevauchement');

  await app.state(1, 'Après').click();
  await app.nextChangeSet();
  await app.paste(app.zone, program('PGMAUTRE', ADD_2));

  // Le nom de la source reste celui du premier texte collé.
  await expect(app.sourceName).toHaveValue('PGMTST1');
  await expect(app.state(2, 'Avant')).toHaveAttribute('title', warning);
  await app.state(2, 'Avant').click();
  await expect(page.getByText(warning)).toBeVisible();
  await expect(page.getByText('PGMAUTRE — 25 lignes — collé ✓')).toBeVisible();
  await expect(app.pill('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 / −1, 0 chevauchement, 1 alerte');
  await expect(app.pill('PGMTST1')).toHaveAttribute('title', new RegExp(warning.replace(/[?.]/g, '\\$&')));

  // Le texte remplacé par le bon, l'avertissement disparaît.
  await page.getByRole('button', { name: 'remplacer' }).click();
  await app.paste(app.zone, program('PGMTST1', ADD_2));
  await expect(app.state(2, 'Avant')).toHaveAttribute('title', 'Change set 2 — Avant');
  await expect(page.getByText(warning)).toHaveCount(0);
  await expect(app.pill('PGMTST1')).toHaveAccessibleName(/^PGMTST1, \+1 \/ −1, 0 chevauchement$/);
});

test('on supprime une source, et « Annuler » la rétablit avec sa chaîne', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));
  await app.addSource();
  await app.pasteChangeSet(COPY, COPY_WITH_DATE);
  await expect(app.pill('?BCDEFG')).toHaveAttribute('aria-current', 'true');

  await page.getByRole('button', { name: 'Supprimer la source ?BCDEFG' }).click();

  await expect(app.pill('?BCDEFG')).toHaveCount(0);
  await expect(app.pill('PGMTST1')).toHaveAttribute('aria-current', 'true');
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
  await expect(app.sources.getByRole('status')).toContainText('?BCDEFG supprimée.');
  await app.sources.getByRole('button', { name: 'Annuler' }).click();
  await expect(app.pill('?BCDEFG')).toContainText('+1 / −0');
  await expect(app.sources.getByRole('status')).toHaveCount(0);

  // La dernière source retirée laisse une source neuve.
  await page.getByRole('button', { name: 'Supprimer la source ?BCDEFG' }).click();
  await page.getByRole('button', { name: 'Supprimer la source PGMTST1' }).click();
  await expect(app.pill('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
});

test('dix pastilles passent à la ligne quand elles ne tiennent plus sur la largeur, l’en-tête gardant une hauteur entière', async ({ app, page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  const header = page.getByRole('banner');
  await app.open();
  expect((await header.boundingBox())!.height).toBe(44);
  for (let n = 1; n < 10; n++) await app.addSource();

  const pills = app.sources.getByRole('button', { name: /^Nouvelle source/ });
  await expect(pills).toHaveCount(10);
  const rows = new Set(await Promise.all((await pills.all()).map(async (pill) => Math.round((await pill.boundingBox())!.y))));
  expect(rows.size).toBeGreaterThan(1);
  // Une hauteur fractionnaire décalerait d'un demi-pixel tout ce qui suit : 30 px par rangée de plus.
  expect((await header.boundingBox())!.height).toBe(44 + 30 * (rows.size - 1));
  for (const pill of await pills.all()) await expect(pill).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Aide' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
