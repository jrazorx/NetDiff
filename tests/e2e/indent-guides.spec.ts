// Les guides d'indentation (spec #20, stories 38 à 43) : de petites barres verticales tous les 3
// caractères à partir de la Colonne B (colonnes 12, 15, 18…), dessinées seulement dans les blancs en tête
// de ligne. Un guide en colonne c se dessine sur une ligne dont le premier caractère non blanc des
// colonnes 8 à 72 est à droite de c ; la colonne 7 (`D`, `*`, `-`) ne compte pas. Une ligne blanche prend
// l'indentation la plus grande de ses deux voisines non blanches les plus proches, ou celle de sa seule
// voisine en début ou en fin de source. Les traits des colonnes 8, 12 et 72 restent ; un guide qui tombe
// sur l'un d'eux s'y confond.
//
// Ce que le relecteur voit : les traits verticaux peints dans chaque cellule de code (guides.ts).

import { PGM0, PGM0_LINES, text as pgm0Text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';
import { AFTER, at, BEFORE, captureRows, expectGuides, text, type Guides } from './guides.ts';

/**
 * Côte à côte, tout déplié, au réglage par défaut (un guide tous les 3 caractères à partir de la colonne 12) :
 * les guides de chaque rangée, côté base et côté Après ; null pour une ligne de remplissage.
 */
const SIDE_BY_SIDE: readonly (readonly [Guides | null, Guides | null])[] = [
  [[12, 15], [12, 15]], // ligne blanche en tête de source : l'indentation de sa seule voisine
  [[12, 15], [12, 15]], // commentaire en colonne 18 : la colonne 7 ne compte pas
  [[], []], // PROCEDURE DIVISION.
  [[], []], // paragraphe en zone A
  [[], []], // IF en Colonne B : aucun guide à gauche de la colonne 12
  [[12], [12]], // imbrication en 15
  [[12, 15], [12, 15]], // imbrication en 18
  [[12, 15, 18], [12, 15, 18]], // ligne blanche entre 18 et 21 : la plus grande
  [[12, 15, 18], [12, 15, 18]], // la modification, en colonne 21
  [[12, 15], [12, 15]], // ligne D en colonne 18
  [null, [12, 15, 18]], // l'ajout, en colonne 21
  [[12], [12]], // END-IF en colonne 15
  [[12], [12]], // ligne faite de blancs, entre 15 et 12 : la plus grande
  [[], []], // END-IF en Colonne B
  [[], []], // .
  [[], []], // paragraphe en zone A
  [[], []], // IF en Colonne B
  [[12, 15], null], // la suppression, en colonne 18
  [[12, 15], []], // lignes blanches en fin de source : l'indentation de leur seule voisine
  [[12, 15], []],
];

/**
 * En vue unifiée, tout déplié : les guides de chaque rangée. Une ligne inchangée y montre l'Après ; une
 * différence, ses lignes de la base, puis ses lignes de l'Après.
 */
const UNIFIED: readonly (readonly [Guides])[] = [
  [[12, 15]], // ligne blanche en tête de source
  [[12, 15]], // commentaire en colonne 18
  [[]], // PROCEDURE DIVISION.
  [[]], // paragraphe en zone A
  [[]], // IF en Colonne B
  [[12]], // imbrication en 15
  [[12, 15]], // imbrication en 18
  [[12, 15, 18]], // ligne blanche entre 18 et 21
  [[12, 15, 18]], // la modification : la ligne de la base…
  [[12, 15, 18]], // … puis celle de l'Après
  [[12, 15]], // ligne D en colonne 18
  [[12, 15, 18]], // l'ajout, en colonne 21
  [[12]], // END-IF en colonne 15
  [[12]], // ligne faite de blancs, entre 15 et 12
  [[]], // END-IF en Colonne B
  [[]], // .
  [[]], // paragraphe en zone A
  [[]], // IF en Colonne B
  [[12, 15]], // la suppression, en colonne 18
  [[]], // lignes blanches en fin de l'Après, sous l'IF en Colonne B
  [[]],
];

test.use({ viewport: { width: 1600, height: 1200 } });

test('côte à côte, chaque ligne a ses guides des deux côtés, différences comprises', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await app.expandAll.click();
  await page.mouse.move(0, 0);

  // Le commentaire est sur la deuxième rangée, des deux côtés.
  expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, SIDE_BY_SIDE.length), SIDE_BY_SIDE);
});

test('en vue unifiée, chaque ligne a ses guides, différences comprises', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await app.unified.click();
  await app.expandAll.click();
  await page.mouse.move(0, 0);

  expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, UNIFIED.length), UNIFIED);
});

test('les guides ne sont pas du texte : un lecteur d’écran, une copie ou Ctrl+F lisent la ligne telle quelle, haute de 20 px', async ({
  app,
}) => {
  await app.open();
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await app.expandAll.click();

  // MOVE 1, en colonne 18, a un guide en colonne 15 des deux côtés.
  const line = BEFORE[6]!;
  for (const cell of await app.line('MOVE 1 TO WS-RC').all()) {
    expect(await cell.ariaSnapshot()).toBe(`- text: ${line.trim()}`);
    // Le texte de la cellule est celui des colonnes 7 à 72, blancs de tête compris : ce que copie le
    // presse-papiers et ce que cherche Ctrl+F.
    expect(await cell.evaluate((element) => element.textContent)).toBe(line.slice(6));
    expect((await cell.boundingBox())!.height).toBe(20);
  }
});

test('les lignes d’un bandeau de chevauchement ont leurs guides, une fois le bandeau ouvert', async ({ app, page }) => {
  // Le change set 1 ajoute DISPLAY 'TRACE' en colonne 18 dans l'IF ; un tiers le supprime ; le change set 2
  // change ADD 1 en ADD 2. La ligne du Work Item supprimée par le tiers est dans un bandeau.
  const trace = [...PGM0_LINES.slice(0, 15), at(18, "DISPLAY 'TRACE'"), ...PGM0_LINES.slice(15)];
  await app.open();
  await app.pasteChain([
    { before: PGM0, after: pgm0Text(trace) },
    { before: PGM0, after: pgm0Text(PGM0_LINES.map((line) => line.replace('ADD 1', 'ADD 2'))) },
  ]);
  // La barre du bandeau ; le losange du ruban porte le même début de nom, suivi de « · » et non de « : ».
  await app.diff.getByRole('button', { name: /^Chevauchement 1 \/ \d+ — [^·:]+ : / }).click();
  await page.mouse.move(0, 0);

  // Une ligne barrée, côté base, face à une ligne de remplissage.
  expectGuides(await captureRows(page, app.line("DISPLAY 'TRACE'"), 0, 1), [[[12, 15], null]]);
});
