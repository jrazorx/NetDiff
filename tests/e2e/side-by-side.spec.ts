// La vue côte à côte du diff net (variante A du prototype d'affichage) : base reconstituée à gauche,
// Après à droite, chaque différence encadrée des deux côtés et reliée par une liaison.

import type { Locator } from '@playwright/test';
import { PGM0, PGM0_LINES, insertBefore, replaceLine, text } from '../cobol/pgm0.ts';
import { syntheticChangeSet } from '../cobol/volume.ts';
import { expect, OUTLINE_WIDTH, test } from './fixtures.ts';
import { blend, colorAt, colorsIn, cssColor, near, pixels, rgb, type Rgb } from './pixels.ts';

// Un écran large : les deux colonnes du côte à côte (environ 1 150 px) tiennent en entier entre le panneau
// ouvert et l'outline (ADR-0006, ADR-0008). Les tests d'une fenêtre étroite fixent la leur.
test.use({ viewport: { width: 1600 + OUTLINE_WIDTH, height: 720 } });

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

/** PGM0 dont le change set remplace `MOVE 'E001'` (ligne 15) par deux lignes. */
const ONE_TO_TWO = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR", '              MOVE 1 TO WS-RC'));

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

    await app.replace(1, 'Après', text(replaceLine(17, '           ADD 2 TO WS-CPT')));
    await app.showNetDiff();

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

test.describe('sélection', () => {
  test('un clic sur une différence la sélectionne en entier : cadres de 2 px des deux côtés, sur toutes ses lignes', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, ONE_TO_TWO);
    const difference = app.difference(1);
    // Un seul élément regroupe les lignes des deux côtés.
    for (const line of ["MOVE 'E001' TO WS-ERR", "MOVE 'E010' TO WS-ERR", 'MOVE 1 TO WS-RC']) {
      await expect(difference.getByText(line, { exact: true })).toBeVisible();
    }

    await app.line('MOVE 1 TO WS-RC').click();

    await expect(difference).toHaveAttribute('aria-current', 'true');
    const height = `${(await difference.boundingBox())!.height}px`;
    expect(height).toBe('40px');
    const selected = { style: 'solid', width: '2px', color: cssColor('#f4f6fa'), height };
    expect(await app.frames(difference)).toEqual({ base: selected, after: selected });
  });

  test('la différence sélectionnée reçoit un voile léger', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    const cell = (await app.line("MOVE 'E001' TO WS-ERR").boundingBox())!;
    // Dans la marge du code, au-dessus du signe − ou + de la ligne.
    const point = [cell.x + 4, cell.y + 3] as const;
    expect(await colorAt(page, ...point)).toEqual(rgb('#1a2a45'));

    await app.line("MOVE 'E010' TO WS-ERR").click();
    await page.mouse.move(0, 0);

    const washed = blend(rgb('#1a2a45'), [255, 255, 255], 0.045);
    expect(near(await colorAt(page, ...point), washed, 1)).toBe(true);
  });

  test('un clic sur une autre différence y déplace la sélection', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);

    await app.line('MOVE SPACES TO WS-LIB').click();
    await app.line('DISPLAY WS-RC').click();

    await expect(app.difference(3)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(1)).not.toHaveAttribute('aria-current');
    expect((await app.frames(app.difference(1))).base.width).toBe('1px');
  });
});

test.describe('ligne d’état', () => {
  test('elle décrit la différence sélectionnée', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);
    await expect(app.selection).toHaveText('Aucune sélection');

    await app.line('MOVE SPACES TO WS-LIB').click();
    await expect(app.selection).toHaveText(
      "Différence 1 / 3 — suppression : ligne 9 de la base, absente de l'Après (après sa ligne 8)",
    );
    await app.line("MOVE 'E010' TO WS-ERR").click();
    await expect(app.selection).toHaveText("Différence 2 / 3 — modification : ligne 15 de la base → ligne 14 de l'Après");
    await app.line('DISPLAY WS-RC').click();
    await expect(app.selection).toHaveText(
      "Différence 3 / 3 — ajout : ligne 22 de l'Après, insérée après la ligne 22 de la base",
    );
  });

  test('elle donne les plages de lignes d’une différence de plusieurs lignes', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, ONE_TO_TWO);

    await app.line('MOVE 1 TO WS-RC').click();

    await expect(app.selection).toHaveText(
      "Différence 1 / 1 — modification (1 ligne modifiée, 1 ajoutée) : ligne 15 de la base → lignes 15 à 16 de l'Après",
    );
  });

  test('elle a une hauteur fixe et ne fait jamais bouger l’écran ; trop longue, elle finit par des points de suspension, avec le texte complet en infobulle', async ({
    app,
    page,
  }) => {
    // Une colonne du diff de 200 px, entre le panneau et l'outline.
    await page.setViewportSize({ width: 480 + OUTLINE_WIDTH, height: 720 });
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);
    const line = app.line('MOVE ZERO TO WS-CPT').first();
    await expect(line).toBeVisible();
    const before = (await line.boundingBox())!.y;
    const height = (await app.selection.boundingBox())!.height;

    await app.line('MOVE SPACES TO WS-LIB').click();

    const description = "Différence 1 / 3 — suppression : ligne 9 de la base, absente de l'Après (après sa ligne 8)";
    await expect(app.selection).toHaveText(description);
    await expect(app.selection).toHaveAttribute('title', description);
    expect((await line.boundingBox())!.y).toBe(before);
    expect((await app.selection.boundingBox())!.height).toBe(height);
    expect(
      await app.selection.evaluate((element) => ({
        overflows: element.scrollWidth > element.clientWidth,
        ellipsis: getComputedStyle(element).textOverflow,
      })),
    ).toEqual({ overflows: true, ellipsis: 'ellipsis' });
  });
});

test('numéros de ligne des deux côtés : la base à gauche, les vrais numéros de l’Après à droite', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(PGM0, E000);
  await expect(app.line('END-IF')).toHaveCount(2);

  // Après la ligne insérée, END-IF est la ligne 17 de la base et la ligne 18 de l'Après.
  expect(await app.lineNumber(app.line('END-IF').first())).toBe('17');
  expect(await app.lineNumber(app.line('END-IF').last())).toBe('18');
  expect(await app.lineNumber(app.line("MOVE 'E000' TO WS-ERR"))).toBe('15');
  // En face, la ligne de remplissage n'a pas de numéro.
  const baseCode = (await app.line('END-IF').first().boundingBox())!;
  const added = (await app.line("MOVE 'E000' TO WS-ERR").boundingBox())!;
  expect(await app.lineNumberLeftOf(baseCode.x, added.y + 10)).toBe('');
});

test.describe('survol', () => {
  const WHITE: Rgb = [255, 255, 255];

  test('la ligne survolée et sa correspondante s’éclaircissent, et la différence reçoit un voile, sans que la couleur du texte change', async ({
    app,
    page,
  }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    const lines = [app.line("MOVE 'E001' TO WS-ERR"), app.line("MOVE 'E010' TO WS-ERR")];
    const textColors = () => Promise.all(lines.map((line) => line.evaluate((e) => getComputedStyle(e).color)));
    // Dans la marge du code, au-dessus du signe − ou + de la ligne.
    const backgrounds = () =>
      Promise.all(
        lines.map(async (line) => {
          const box = (await line.boundingBox())!;
          return colorAt(page, box.x + 4, box.y + 3);
        }),
      );
    const textBefore = await textColors();
    expect(await backgrounds()).toEqual([rgb('#1a2a45'), rgb('#1a2a45')]);

    await lines[1]!.hover();

    // Le voile de la ligne (5 %), puis celui de la différence (3 %), des deux côtés.
    const hovered = blend(blend(rgb('#1a2a45'), WHITE, 0.05), WHITE, 0.03);
    for (const color of await backgrounds()) expect(near(color, hovered, 1)).toBe(true);
    expect(await textColors()).toEqual(textBefore);
  });

  test('une ligne inchangée survolée s’éclaircit des deux côtés', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    await expect(app.line('ADD 1 TO WS-CPT')).toHaveCount(2);
    const lines = await app.line('ADD 1 TO WS-CPT').all();

    await lines[0]!.hover();

    const hovered = blend(rgb('#1b1f26'), WHITE, 0.05);
    for (const line of lines) {
      const box = (await line.boundingBox())!;
      expect(near(await colorAt(page, box.x + 4, box.y + 10), hovered, 1)).toBe(true);
    }
  });
});

test.describe('format COBOL', () => {
  test('seules les colonnes 7 à 72 sont affichées : ni la zone de séquence, ni la zone 73-80', async ({ app }) => {
    const numbered = (line: string, n: number) => `${String(n * 100).padStart(6, '0')}${line.slice(6).padEnd(66)}PGM0    `;
    await app.open();
    await app.pasteChangeSet(
      text(PGM0_LINES.map(numbered)),
      text(replaceLine(14, "              MOVE 'E010' TO WS-ERR").map(numbered)),
    );

    await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();
    await expect(app.diff.getByText('001500')).toHaveCount(0);
    await expect(app.diff.getByText('PGM0')).toHaveCount(0);
  });

  test('police à chasse fixe', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, text(insertBefore(14, '      * iiiiiiiiii', '      * WWWWWWWWWW')));

    const width = (line: string) =>
      app.line(line).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().width;
      });
    expect(await width('* iiiiiiiiii')).toBe(await width('* WWWWWWWWWW'));
  });

  test('repères des colonnes 8, 12 et 72, des deux côtés, sur toute la hauteur du document', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    await app.expandAll.click();
    // Les lignes « * » n'ont qu'un caractère, en colonne 7 : rien d'autre ne passe sur les repères.
    await expect(app.line('*')).toHaveCount(6);
    const WHITE: Rgb = [255, 255, 255];
    const guide = blend(rgb('#1b1f26'), WHITE, 0.07);
    const guide72 = blend(rgb('#1b1f26'), WHITE, 0.16);

    for (const line of await app.line('*').all()) {
      await line.scrollIntoViewIfNeeded();
      const cell = (await line.boundingBox())!;
      const ch = cell.width / 69;
      // Le code commence 2ch après le bord de la cellule : la colonne c commence à (c - 5)ch.
      const around = async (column: number) =>
        (await pixels(page, cell.x + (column - 5) * ch - 2, cell.y + 16, 3, 1))[0]!;
      expect((await around(8)).some((color) => near(color, guide))).toBe(true);
      expect((await around(12)).some((color) => near(color, guide))).toBe(true);
      expect((await around(73)).some((color) => near(color, guide72))).toBe(true);
      expect((await around(40)).some((color) => near(color, guide) || near(color, guide72))).toBe(false);
    }
  });
});

test.describe('géométrie', () => {
  test('toutes les rangées font 20 px : lignes, lignes de remplissage, zones repliées', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, ONE_TO_TWO);

    expect((await app.line('ADD 1 TO WS-CPT').first().boundingBox())!.height).toBe(20);
    expect((await app.line('MOVE 1 TO WS-RC').boundingBox())!.height).toBe(20);
    expect((await app.difference(1).boundingBox())!.height).toBe(40);
    await expect(app.folds).toHaveCount(2);
    for (const fold of await app.folds.all()) expect((await fold.boundingBox())!.height).toBe(20);
  });

  test('le document garde sa hauteur et sa largeur pendant tout le défilement', async ({ app, page }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    // Plus étroite que le document : sa largeur se lit dans celle de la zone qui défile.
    await page.setViewportSize({ width: 900, height: 720 });
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect(app.difference(changeSet.differences)).toBeAttached();
    await app.expandAll.click();
    const first = app.line('PROCEDURE DIVISION.').first();
    const cell = (await first.boundingBox())!;
    const ch = cell.width / 69;

    // Le cadre qui défile, parcouru de haut en bas, trois écrans à la fois.
    const sizes = await first.evaluate(async (line) => {
      let scroller = line.parentElement!;
      while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
      const seen: Array<{ height: number; width: number }> = [];
      for (let top = 0; top <= scroller.scrollHeight; top += scroller.clientHeight * 3) {
        scroller.scrollTop = top;
        await new Promise(requestAnimationFrame);
        seen.push({ height: scroller.scrollHeight, width: scroller.scrollWidth });
      }
      return seen;
    });

    expect(sizes.length).toBeGreaterThan(10);
    // Les tranches pas encore affichées comptent déjà pour leur hauteur exacte : 20 px par rangée.
    for (const { height } of sizes) expect(height).toBe(changeSet.rows * 20);
    // Largeur fixée : marge 16 px, gouttière 22 px, deux fois numéro (6ch) et code (69ch).
    for (const { width } of sizes) expect(Math.abs(width - (38 + 150 * ch))).toBeLessThanOrEqual(1);
  });
});
