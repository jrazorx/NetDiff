// La vue côte à côte du diff net (variante A du prototype d'affichage) : base reconstituée à gauche,
// Après à droite, chaque différence encadrée des deux côtés et reliée par une liaison.

import type { Locator } from '@playwright/test';
import { PGM0, PGM0_LINES, insertBefore, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';
import { colorsIn, cssColor } from './pixels.ts';

/** PGM0 dont le change set remplace `MOVE 'E001'` (ligne 15) par `MOVE 'E010'`. */
const E010 = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

/** PGM0 dont le change set insère `MOVE 'E000'` avant `MOVE 'E001'` (ligne 15). */
const E000 = text(insertBefore(14, "              MOVE 'E000' TO WS-ERR"));

/**
 * PGM0 dont le change set supprime `MOVE SPACES TO WS-LIB` (ligne 9), remplace `MOVE 'E001'` (ligne 15)
 * par `MOVE 'E010'` et ajoute `DISPLAY WS-RC` après `DISPLAY WS-ERR` (ligne 22).
 */
const THREE_KINDS = text([
  ...PGM0_LINES.slice(0, 8),
  ...PGM0_LINES.slice(9, 14),
  "              MOVE 'E010' TO WS-ERR",
  ...PGM0_LINES.slice(15, 22),
  '           DISPLAY WS-RC',
  ...PGM0_LINES.slice(22),
]);

/** Une ligne inchangée, présente des deux côtés : visible des deux côtés, ou cachée des deux côtés. */
async function expectOnBothSides(lines: Locator, state: 'visible' | 'hidden'): Promise<void> {
  await expect(lines).toHaveCount(2);
  for (const line of await lines.all()) {
    await (state === 'visible' ? expect(line).toBeVisible() : expect(line).toBeHidden());
  }
}

test.describe('zones inchangées', () => {
  test('elles sont repliées, avec 5 lignes de contexte de part et d’autre de chaque différence', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);

    // Lignes 10 à 14 et 16 à 20 : le contexte de la différence.
    await expectOnBothSides(app.line('MOVE ZERO TO WS-CPT'), 'visible');
    await expectOnBothSides(app.line('ADD 1 TO WS-CPT'), 'visible');
    // Lignes 1 à 9 et 21 à 23 : repliées, mais toujours dans la page.
    await expectOnBothSides(app.line('1000-INIT.'), 'hidden');
    await expectOnBothSides(app.line('9000-ERREUR.'), 'hidden');
    await expect(app.folds).toHaveText([
      '⋯ 9 lignes inchangées · base 1–9 · Après 1–9 — cliquer pour déplier',
      '⋯ 3 lignes inchangées · base 21–23 · Après 21–23 — cliquer pour déplier',
    ]);
  });

  test('un clic sur une zone repliée la déplie', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);

    await app.folds.first().click();

    await expectOnBothSides(app.line('1000-INIT.'), 'visible');
    await expect(app.folds).toHaveCount(1);
  });

  test('une zone qui ne cacherait pas au moins 3 lignes reste dépliée', async ({ app }) => {
    // Deux différences séparées par 12 lignes inchangées : 5 + 5 lignes de contexte, il n'en resterait que 2 à replier.
    const after = replaceLine(14, "              MOVE 'E010' TO WS-ERR");
    after[1] = '       0000-DEBUT.';
    await app.open();
    await app.pasteChangeSet(PGM0, text(after));

    await expectOnBothSides(app.line('MOVE SPACES TO WS-LIB'), 'visible');
    await expect(app.folds).toHaveText(['⋯ 3 lignes inchangées · base 21–23 · Après 21–23 — cliquer pour déplier']);
  });

  test('« Tout déplier » montre toute la source, et replie tout quand on le relâche', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);

    await app.expandAll.click();

    await expect(app.expandAll).toHaveAttribute('aria-pressed', 'true');
    await expect(app.folds).toHaveCount(0);
    await expectOnBothSides(app.line('1000-INIT.'), 'visible');
    await expectOnBothSides(app.line('9000-ERREUR.'), 'visible');

    await app.expandAll.click();

    await expect(app.expandAll).toHaveAttribute('aria-pressed', 'false');
    await expect(app.folds).toHaveCount(2);
    await expectOnBothSides(app.line('1000-INIT.'), 'hidden');
  });

  test('« Tout déplier » reste enfoncé quand le diff est recalculé', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    await app.expandAll.click();

    await app.paste(app.after, text(replaceLine(17, '           ADD 2 TO WS-CPT')));

    await expectOnBothSides(app.line('1000-INIT.'), 'visible');
    await expect(app.folds).toHaveCount(0);
  });

  test('Ctrl+F trouve le texte replié et déplie sa zone', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    await expectOnBothSides(app.line('1000-INIT.'), 'hidden');

    await app.findInPage('1000-INIT.');

    await expectOnBothSides(app.line('1000-INIT.'), 'visible');
    await expectOnBothSides(app.line('PROCEDURE DIVISION.'), 'visible');
    await expect(app.folds).toHaveText(['⋯ 3 lignes inchangées · base 21–23 · Après 21–23 — cliquer pour déplier']);
  });
});

test.describe('différences', () => {
  test('des lignes de remplissage hachurées alignent les deux côtés d’une différence', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E000);

    // La ligne qui suit l'ajout est à la même hauteur des deux côtés…
    await expect(app.line("MOVE 'E001' TO WS-ERR")).toHaveCount(2);
    const [left, right] = await app.line("MOVE 'E001' TO WS-ERR").all();
    expect((await right!.boundingBox())!.y).toBe((await left!.boundingBox())!.y);
    // … parce qu'en face de la ligne ajoutée, la base montre une ligne de remplissage hachurée.
    const added = (await app.line("MOVE 'E000' TO WS-ERR").boundingBox())!;
    const baseCell = (await left!.boundingBox())!;
    const filler = await colorsIn(page, baseCell.x + 80, added.y + 4, 60, 12);
    expect(filler).toContain('#1c1f25');
    expect(filler).toContain('#23272e');
  });

  test('un cadre entoure chaque côté, en pointillé du côté vide, aux couleurs du type de la différence', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);

    const solid = (color: string) => expect.objectContaining({ style: 'solid', width: '1px', color: cssColor(color) });
    const dashed = (color: string) => expect.objectContaining({ style: 'dashed', width: '1px', color: cssColor(color) });
    expect(await app.frames(app.difference(1))).toEqual({ base: solid('#f2707a'), after: dashed('#f2707a') });
    expect(await app.frames(app.difference(2))).toEqual({ base: solid('#6ea8ff'), after: solid('#6ea8ff') });
    expect(await app.frames(app.difference(3))).toEqual({ base: dashed('#4cc276'), after: solid('#4cc276') });
  });

  test('les lignes ont le fond de leur type : rouge supprimé, vert ajouté, bleu des deux côtés d’une modification', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);

    const background = (line: Locator) => line.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await background(app.line('MOVE SPACES TO WS-LIB'))).toBe(cssColor('#3b1c21'));
    expect(await background(app.line("MOVE 'E001' TO WS-ERR"))).toBe(cssColor('#1a2a45'));
    expect(await background(app.line("MOVE 'E010' TO WS-ERR"))).toBe(cssColor('#1a2a45'));
    expect(await background(app.line('DISPLAY WS-RC'))).toBe(cssColor('#16301f'));
  });

  test('les cadres sont dessinés au-dessus des cellules de code', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E000);

    // Le bord droit du cadre de l'Après recouvre la fin de la cellule verte de la ligne ajoutée.
    const added = (await app.line("MOVE 'E000' TO WS-ERR").boundingBox())!;
    const edge = await colorsIn(page, added.x + added.width - 3, added.y + 6, 4, 8);
    expect(edge).toContain('#4cc276');
  });

  test('une liaison relie les deux côtés dans la gouttière, au milieu de la différence', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E000);

    const gutter = (await app.line('IF WS-CODE = SPACES').first().boundingBox())!;
    const gutterCenter = gutter.x + gutter.width + 11;
    const difference = (await app.difference(1).boundingBox())!;
    expect(await colorsIn(page, gutterCenter - 2, difference.y + difference.height / 2 - 3, 5, 6)).toContain('#4cc276');
    // Rien dans la gouttière en face d'une ligne inchangée.
    expect(await colorsIn(page, gutterCenter - 2, gutter.y + 7, 5, 6)).not.toContain('#4cc276');
  });
});
