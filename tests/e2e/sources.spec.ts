// Plusieurs sources dans une session (un Work Item) : chacune a sa chaîne, une ligne dans la liste en haut du
// panneau, et un nom détecté sur le premier texte collé, que le relecteur peut corriger. COBOL synthétique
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

test('la liste des sources : une ligne par source, dans l’ordre, avec nom, +x −y, chevauchements et point d’alerte ; « + Source » en bas', async ({
  app,
}) => {
  await app.open();
  // PGMTST1 et son chevauchement ; une copy dont l'Après porte un autre nom (une alerte) ; une source neuve.
  await app.pasteChain(OVERLAPPING_CHAIN);
  await app.addSource();
  await app.pasteChangeSet(COPY, program('PGMAUTRE'));
  await app.addSource();

  const rows = [app.sourceRow('PGMTST1'), app.sourceRow('?BCDEFG'), app.sourceRow('Nouvelle source')];
  await expect(rows[0]!).toHaveAccessibleName('PGMTST1, +1 −1, 1 chevauchement');
  await expect(rows[0]!).toContainText('+1 −1');
  await expect(rows[0]!).toContainText('◆ 1');
  await expect(rows[1]!).toHaveAccessibleName('?BCDEFG, +25 −4, 0 chevauchement, 1 alerte');
  await expect(rows[1]!).toContainText('!');
  await expect(rows[2]!).toHaveAccessibleName('Nouvelle source');
  // La source choisie est marquée.
  await expect(rows[2]!).toHaveAttribute('aria-current', 'true');
  for (const row of rows.slice(0, 2)) await expect(row).not.toHaveAttribute('aria-current');

  // Une ligne par source, chacune sous la précédente, sur la largeur de la liste ; « + Source » sous la dernière.
  const list = (await app.sources.boundingBox())!;
  const boxes = await Promise.all([...rows, app.sources.getByRole('button', { name: 'Ajouter une source' })].map(async (row) => (await row.boundingBox())!));
  for (const [index, box] of boxes.entries()) {
    expect(box.x + box.width, `ligne ${index + 1} dans la liste`).toBeLessThanOrEqual(list.x + list.width);
    if (index === 0) continue;
    expect(box.x, `ligne ${index + 1} alignée sur la première`).toBe(boxes[0]!.x);
    expect(box.y, `ligne ${index + 1} sous la précédente`).toBeGreaterThanOrEqual(boxes[index - 1]!.y + boxes[index - 1]!.height);
  }
  for (const box of boxes.slice(0, 3)) expect(box.width).toBeGreaterThan(list.width * 0.7);
});

test('la ✕ d’une source n’apparaît qu’au survol de sa ligne et au focus clavier', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));
  await app.addSource();
  // La nouvelle ligne prend la place de « + Source », sous le pointeur : on l'en écarte.
  await page.mouse.move(0, 0);
  const remove = (name: string) => app.sources.getByRole('button', { name: `Supprimer la source ${name}`, includeHidden: true });
  await expect(remove('PGMTST1')).toHaveCount(1);
  await expect(remove('PGMTST1')).toBeHidden();
  await expect(remove('Nouvelle source')).toBeHidden();

  // Au survol de sa ligne, la ✕ de cette ligne seulement.
  await app.sourceRow('PGMTST1').hover();
  await expect(remove('PGMTST1')).toBeVisible();
  await expect(remove('Nouvelle source')).toBeHidden();
  await page.mouse.move(0, 0);
  await expect(remove('PGMTST1')).toBeHidden();

  // Au clavier : la ligne prend le focus, sa ✕ apparaît, et Tab passe dessus.
  await app.sourceRow('PGMTST1').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(app.sourceRow('PGMTST1')).toBeFocused();
  await expect(remove('PGMTST1')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(remove('PGMTST1')).toBeFocused();
  await expect(remove('PGMTST1')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(app.sourceRow('Nouvelle source')).toBeFocused();
  await expect(remove('PGMTST1')).toBeHidden();
});

test('le nom détecté sur le premier texte collé nomme la ligne de la source, avec son +x −y', async ({ app }) => {
  await app.open();

  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));

  await expect(app.sourceRow('PGMTST1')).toContainText('+1 −1');
});

test('trois sources, chacune avec sa chaîne, sa ligne dans la liste et son nom', async ({ app, page }) => {
  await app.open();
  await expect(app.sourceRow('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await expect(app.sourceName).toHaveValue('');
  await expect(page.getByText('détecté au premier collage')).toBeVisible();

  // Source 1 : un programme, nommé d'après PROGRAM-ID., avec un chevauchement.
  await app.pasteChain(OVERLAPPING_CHAIN);
  await expect(app.sourceName).toHaveValue('PGMTST1');
  await expect(page.getByText('détecté', { exact: true })).toBeVisible();
  await expect(app.sourceRow('PGMTST1')).toContainText('+1 −1');
  await expect(app.sourceRow('PGMTST1')).toContainText('◆ 1');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 1 chevauchement');

  // Source 2 : une copy, dont le nom est à compléter. Elle a sa propre chaîne, vide.
  await app.addSource();
  await expect(app.sourceRow('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await expect(app.sourceRow('PGMTST1')).not.toHaveAttribute('aria-current');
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
  await expect(app.sourceRow('ABCDEFG')).toContainText('+1 −0');
  await expect(app.sourceRow('ABCDEFG')).toContainText('◆ 0');
  await expect(app.sourceRow('ABCDEFG')).not.toContainText('!');

  // Source 3 : un texte sans nom détecté, que le relecteur nomme.
  await app.addSource();
  await app.pasteChangeSet(PGM0, text(ADD_2));
  await expect(app.sourceRow('Source sans nom')).toContainText('+1 −1');
  await expect(page.getByText('non détecté : à saisir')).toBeVisible();
  await app.sourceName.fill('PGMTST3');
  await expect(app.sourceRow('PGMTST3')).toHaveAttribute('aria-current', 'true');

  // Chaque source garde sa chaîne : PGMTST1 a deux change sets, ABCDEFG un seul.
  await app.sourceRow('PGMTST1').click();
  await expect(app.sourceName).toHaveValue('PGMTST1');
  await expect(app.timeline.getByRole('button', { name: /^Change set \d+ — / })).toHaveCount(4);
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
  await app.sourceRow('ABCDEFG').click();
  await expect(app.timeline.getByRole('button', { name: /^Change set \d+ — / })).toHaveCount(2);
  await expect(app.difference(1)).toContainText(':BCDEFG:-DATE');
});

test('un texte collé dans une source porte un autre nom : un avertissement, et un point orange sur son état et sur la ligne de la source', async ({ app, page }) => {
  const warning = 'Ce texte porte le nom PGMAUTRE, pas PGMTST1 : est-il collé dans la bonne source ?';
  await app.open();
  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');

  await app.state(1, 'Après').click();
  await app.nextChangeSet();
  await app.paste(app.zone, program('PGMAUTRE', ADD_2));

  // Le nom de la source reste celui du premier texte collé.
  await expect(app.sourceName).toHaveValue('PGMTST1');
  await expect(app.state(2, 'Avant')).toHaveAttribute('title', warning);
  await app.state(2, 'Avant').click();
  await expect(page.getByText(warning)).toBeVisible();
  await expect(page.getByText('PGMAUTRE — 25 lignes — collé ✓')).toBeVisible();
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement, 1 alerte');
  await expect(app.sourceRow('PGMTST1')).toHaveAttribute('title', new RegExp(warning.replace(/[?.]/g, '\\$&')));

  // Le texte remplacé par le bon, l'avertissement disparaît.
  await page.getByRole('button', { name: 'remplacer' }).click();
  await app.paste(app.zone, program('PGMTST1', ADD_2));
  await expect(app.state(2, 'Avant')).toHaveAttribute('title', 'Change set 2 — Avant');
  await expect(page.getByText(warning)).toHaveCount(0);
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/^PGMTST1, \+1 −1, 0 chevauchement$/);
});

test('on supprime une source par la ✕ de sa ligne, et « Annuler » la rétablit avec sa chaîne', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));
  await app.addSource();
  await app.pasteChangeSet(COPY, COPY_WITH_DATE);
  await expect(app.sourceRow('?BCDEFG')).toHaveAttribute('aria-current', 'true');

  await app.removeSource('?BCDEFG');

  await expect(app.sourceRow('?BCDEFG')).toHaveCount(0);
  await expect(app.sourceRow('PGMTST1')).toHaveAttribute('aria-current', 'true');
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
  // L'avis de la suppression, à côté de la région du résumé de l'import, toujours là.
  const removed = app.sources.getByRole('status').filter({ hasText: 'supprimée.' });
  await expect(removed).toContainText('?BCDEFG supprimée.');
  await app.sources.getByRole('button', { name: 'Annuler' }).click();
  await expect(app.sourceRow('?BCDEFG')).toContainText('+1 −0');
  await expect(app.sourceRow('?BCDEFG')).toHaveAttribute('aria-current', 'true');
  await expect(removed).toHaveCount(0);

  // La dernière source retirée laisse une source neuve.
  await app.removeSource('?BCDEFG');
  await app.removeSource('PGMTST1');
  await expect(app.sourceRow('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
});

test('au clavier, la ✕ retire la source et le focus passe sur « Annuler », qui la rétablit et lui rend le focus', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMTST1'), program('PGMTST1', ADD_2));
  await app.addSource();
  await app.pasteChangeSet(COPY, COPY_WITH_DATE);
  await app.addSource();
  await page.mouse.move(0, 0);

  // Une source qui n'est pas affichée : la page reste sur la source neuve.
  await app.sourceRow('PGMTST1').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(app.sources.getByRole('button', { name: 'Supprimer la source PGMTST1' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(app.sourceRow('PGMTST1')).toHaveCount(0);
  const undo = app.sources.getByRole('button', { name: 'Annuler' });
  await expect(undo).toBeFocused();
  await expect(app.sourceRow('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Enter');
  await expect(app.sourceRow('PGMTST1')).toBeFocused();
  await expect(app.sourceRow('PGMTST1')).toContainText('+1 −1');
  await expect(app.sourceRow('Nouvelle source')).toHaveAttribute('aria-current', 'true');

  // La source affichée : sa voisine prend sa place, et « Annuler » garde le focus.
  await app.sourceRow('?BCDEFG').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(app.sourceRow('?BCDEFG')).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(app.sourceRow('?BCDEFG')).toHaveCount(0);
  await expect(app.sourceRow('Nouvelle source')).toHaveAttribute('aria-current', 'true');
  await expect(undo).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(app.sourceRow('?BCDEFG')).toBeFocused();
  await expect(app.sourceRow('?BCDEFG')).toHaveAttribute('aria-current', 'true');
});

test('avec dix sources, toutes restent accessibles dans le panneau, qui défile, sans faire déborder la page', async ({ app, page }) => {
  await page.setViewportSize({ width: 900, height: 480 });
  await app.open();
  const panel = (await page.getByRole('banner').boundingBox())!;
  for (let n = 1; n < 10; n++) await app.addSource();

  const rows = app.sources.getByRole('button', { name: /^Nouvelle source/ });
  await expect(rows).toHaveCount(10);
  await expect(rows.last()).toHaveAttribute('aria-current', 'true');
  for (const row of [...(await rows.all()), app.sources.getByRole('button', { name: 'Ajouter une source' })]) {
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport({ ratio: 1 });
    const box = (await row.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(panel.x);
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
  }

  // La première, revenue en vue par le défilement du panneau, s'affiche d'un clic.
  await rows.first().click();
  await expect(rows.first()).toHaveAttribute('aria-current', 'true');
  // Seul le panneau défile : la page, elle, ne déborde ni en largeur ni en hauteur.
  const overflow = await page.evaluate(() => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
    return [scrollWidth - clientWidth, scrollHeight - clientHeight];
  });
  expect(overflow).toEqual([0, 0]);
});
