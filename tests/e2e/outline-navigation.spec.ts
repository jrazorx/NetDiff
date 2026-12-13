// L'outline suit la navigation (spec #46, stories 21, 27 à 29, 31, 35, 36 et 43) : la différence ou le
// chevauchement sélectionné par N/P, C/⇧C ou le ruban, l'occurrence atteinte par F7/⇧F7 et l'en-tête atteint par
// un saut y mettent en évidence leur nœud, du côté affiché, sans changer de côté. COBOL synthétique uniquement
// (ADR-0002).

import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { clickWord } from './click-word.ts';
import { expect, OUTLINE_WIDTH, test, type NetDiffPage } from './fixtures.ts';
import { afterLine, statements } from './outline-helpers.ts';

/** Un programme fictif : une donnée, WS-NB, et quatre paragraphes assez longs pour être repliés. */
const BEFORE_LINES = [
  '      * PGMNAV : PROGRAMME FICTIF',
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMNAV.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-NB PIC 9(4).',
  '       PROCEDURE DIVISION.',
  '       0000-DEBUT.',
  ...statements('DEBUT', 20),
  '           GOBACK.',
  '       2000-TRAITER.',
  ...statements('TRAITER', 40),
  '       3000-CONTROLER.',
  ...statements('CONTROLER', 40),
  '       9000-ERREUR.',
  ...statements('ERREUR', 40),
  '           DISPLAY WS-NB.',
];

/**
 * L'Après, trois différences : un paragraphe 1000-AJOUT ajouté après 0000-DEBUT, qui compte WS-NB ; 3000-CONTROLER
 * supprimé en entier, en-tête compris ; une ligne de 9000-ERREUR modifiée.
 */
const AFTER_LINES = [
  ...BEFORE_LINES.slice(0, BEFORE_LINES.indexOf('       2000-TRAITER.')),
  '       1000-AJOUT.',
  '           ADD 1 TO WS-NB.',
  ...BEFORE_LINES.slice(BEFORE_LINES.indexOf('       2000-TRAITER.'), BEFORE_LINES.indexOf('       3000-CONTROLER.')),
  ...BEFORE_LINES.slice(BEFORE_LINES.indexOf('       9000-ERREUR.')),
].map((line) => (line === "           DISPLAY 'ERREUR 10'" ? "           DISPLAY 'ERREUR DIX'" : line));

const BEFORE = text(BEFORE_LINES);
const AFTER = text(AFTER_LINES);

/**
 * Ouvre le diff net de PGMNAV et attend son outline, affichée avec la vue du diff : les raccourcis ne partent pas
 * avant que la vue les écoute.
 */
async function openNetDiff(app: NetDiffPage): Promise<void> {
  await app.openChangeSet(BEFORE, AFTER);
  await expect(app.outlineNode('1000-AJOUT')).toBeVisible();
}

// Assez large pour les deux colonnes du côte à côte, à côté du panneau et de l'outline.
test.use({ viewport: { width: 1600 + OUTLINE_WIDTH, height: 720 } });

test.describe('la mise en évidence suit la navigation', () => {
  test('N et P mettent en évidence le nœud de la différence sélectionnée, du côté affiché, sans changer de côté', async ({ app, page }) => {
    await openNetDiff(app);

    await page.keyboard.press('n');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('1000-AJOUT'), 'sa première ligne de l’Après').toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('n');
    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('2000-TRAITER'), 'une suppression vue depuis l’Après : la ligne juste au-dessus').toHaveAttribute(
      'aria-current',
      'true',
    );

    await page.keyboard.press('n');
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('p');
    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineTree, 'la navigation garde le côté').toHaveAccessibleName("Outline de l'Après");

    // L'endroit de la différence est connu des deux côtés : depuis la base, son en-tête supprimé.
    await app.outlineSide('Base').click();
    await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');
  });

  test('un clic sur le ruban met en évidence le nœud de la différence ; pour un ajout vu depuis la base, celui de la ligne juste au-dessus', async ({
    app,
  }) => {
    await openNetDiff(app);
    await app.outlineSide('Base').click();

    await app.marker(1).click();
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('0000-DEBUT'), '1000-AJOUT se place sous la fin de 0000-DEBUT').toHaveAttribute('aria-current', 'true');

    // Un clic dans le code, hors de la différence, la garde sélectionnée ; son repère la remet en évidence.
    await app.line("DISPLAY 'TRAITER 3'").first().click();
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await app.marker(1).click();
    await expect(app.outlineNode('0000-DEBUT')).toHaveAttribute('aria-current', 'true');

    await app.marker(3).click();
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineTree, 'le ruban garde le côté').toHaveAccessibleName('Outline de la base reconstituée');

    await app.outlineSide('Après').click();
    await app.marker(1).click();
    await expect(app.outlineNode('1000-AJOUT')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
  });

  test('un clic sur le numéro d’une ligne d’une différence la sélectionne, et met en évidence le nœud de sa première ligne du côté affiché, sans changer de côté', async ({
    app,
  }) => {
    await openNetDiff(app);
    await afterLine(app, "DISPLAY 'DEBUT 18'").click();
    await expect(app.outlineNode('0000-DEBUT')).toHaveAttribute('aria-current', 'true');
    // Une ligne de 3000-CONTROLER, supprimé en entier : la différence 2 n'a aucune ligne dans l'Après.
    const deleted = app.line("DISPLAY 'CONTROLER 5'");
    await deleted.scrollIntoViewIfNeeded();
    const box = (await deleted.boundingBox())!;
    expect(await app.lineNumber(deleted), 'le clic tombe sur son numéro').not.toBe('');

    await app.page.mouse.click(box.x - 8, box.y + box.height / 2);

    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineTree, 'un numéro n’est pas du code : le côté reste').toHaveAccessibleName("Outline de l'Après");
    await expect(app.outlineNode('2000-TRAITER'), 'une suppression vue depuis l’Après : la ligne juste au-dessus').toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  test('C et ⇧C, un clic sur le repère d’un chevauchement, sur la barre de son bandeau ou sur son losange mettent en évidence son nœud', async ({
    app,
    page,
  }) => {
    // Sur PGM0 : une réintroduction et un chevauchement en contexte dans 1000-INIT, un écrasement probable dans
    // 2000-TRAITER, et un bandeau à la fin de 9000-ERREUR (overlap-chain.ts).
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);
    await expect(app.outlineNode('9000-ERREUR')).toBeVisible();
    await app.outlineSide('Base').click();
    const highlighted = app.outlineTree.locator('[aria-current]');

    await page.keyboard.press('c');
    await expect(app.selection).toHaveText(/^Chevauchement 1 \/ 4 — /);
    await expect(app.outlineNode('1000-INIT'), 'une réintroduction dans un ajout, vue depuis la base').toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('c');
    await page.keyboard.press('c');
    await expect(app.selection).toHaveText(/^Chevauchement 3 \/ 4 — /);
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('c');
    await expect(app.outlineNode('9000-ERREUR'), 'un bandeau : la ligne juste au-dessus').toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('Shift+C');
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');

    // Le repère du chevauchement en contexte, dans la marge du code.
    await app.diff.getByRole('img', { name: /^Chevauchement 2 \/ 4 — / }).first().click();
    await expect(app.selection).toHaveText(/^Chevauchement 2 \/ 4 — /);
    await expect(app.outlineNode('1000-INIT')).toHaveAttribute('aria-current', 'true');

    // La barre du bandeau ; son losange sur le ruban porte le même début de nom, suivi de « · » et non de « : ».
    await app.diff.getByRole('button', { name: /^Chevauchement 4 \/ 4 — [^·:]+ : / }).click();
    await expect(app.selection).toHaveText(/^Chevauchement 4 \/ 4 — /);
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');

    await app.ribbon.getByRole('button', { name: /^Chevauchement 3 \/ 4 — [^:]+ · / }).click();
    await expect(app.selection).toHaveText(/^Chevauchement 3 \/ 4 — /);
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
    await expect(highlighted).toHaveCount(1);
    await expect(app.outlineTree, 'les chevauchements gardent le côté').toHaveAccessibleName('Outline de la base reconstituée');
  });

  test('F7 et ⇧F7 mettent en évidence le nœud de l’occurrence atteinte : la ligne correspondante, ou la ligne juste au-dessus de celles qui manquent', async ({
    app,
    page,
  }) => {
    await openNetDiff(app);
    await app.expandAll.click();

    // WS-NB, cliqué dans la base : dans ses données, dans 1000-AJOUT (de l'Après seulement), et à la fin de 9000-ERREUR.
    await clickWord(app, '01  WS-NB PIC 9(4).', 'WS-NB');
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await expect(app.outlineNode('WORKING-STORAGE SECTION')).toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('F7');
    await expect(app.diff.getByText('WS-NB : 2 sur 3', { exact: true })).toBeVisible();
    await expect(app.outlineNode('0000-DEBUT'), 'ADD 1 TO WS-NB n’est que dans l’Après : la ligne juste au-dessus').toHaveAttribute(
      'aria-current',
      'true',
    );

    await page.keyboard.press('F7');
    await expect(app.diff.getByText('WS-NB : 3 sur 3', { exact: true })).toBeVisible();
    await expect(app.outlineNode('9000-ERREUR'), 'la ligne de la base qui correspond à DISPLAY WS-NB').toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('Shift+F7');
    await expect(app.outlineNode('0000-DEBUT')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineTree, 'F7 garde le côté').toHaveAccessibleName('Outline de la base reconstituée');

    // L'occurrence atteinte est connue des deux côtés.
    await app.outlineSide('Après').click();
    await expect(app.outlineNode('1000-AJOUT')).toHaveAttribute('aria-current', 'true');

    // Le repère gris d'une occurrence, sur le ruban, mène au même endroit que F7.
    await app.ribbon.getByRole('button', { name: /^WS-NB : occurrence 3 sur 3 · / }).click();
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');
  });

  test('le saut garde le côté, et l’en-tête atteint est connu des deux côtés : la bascule met en évidence son nœud de l’autre côté', async ({
    app,
  }) => {
    await openNetDiff(app);

    await app.outlineNode('1000-AJOUT').click();
    await expect(app.outlineNode('1000-AJOUT')).toHaveAttribute('aria-current', 'true');
    await app.outlineSide('Base').click();
    await expect(app.outlineNode('0000-DEBUT'), '1000-AJOUT manque à la base sous la fin de 0000-DEBUT').toHaveAttribute('aria-current', 'true');

    await app.outlineNode('3000-CONTROLER').click();
    await expect(app.outlineTree, 'le saut garde le côté').toHaveAccessibleName('Outline de la base reconstituée');
    await app.outlineSide('Après').click();
    await expect(app.outlineNode('2000-TRAITER'), '3000-CONTROLER manque à l’Après sous la fin de 2000-TRAITER').toHaveAttribute(
      'aria-current',
      'true',
    );

    await app.outlineNode('9000-ERREUR').click();
    await app.outlineSide('Base').click();
    await expect(app.outlineNode('9000-ERREUR'), 'la ligne correspondante de son en-tête').toHaveAttribute('aria-current', 'true');
  });

  test('un toggle efface la mise en évidence ; de retour sur une source, l’outline met en évidence le nœud de sa différence sélectionnée', async ({
    app,
    page,
  }) => {
    await openNetDiff(app);
    const highlighted = app.outlineTree.locator('[aria-current]');
    await page.keyboard.press('n');
    await expect(app.outlineNode('1000-AJOUT')).toHaveAttribute('aria-current', 'true');

    await app.ignoreCase.click();

    await expect(app.selection).toHaveText('Aucune sélection');
    await expect(highlighted, 'un nouveau diff net').toHaveCount(0);

    // La différence 2 sélectionnée, puis un clic ailleurs : c'est la différence que l'outline retrouve.
    await page.keyboard.press('n');
    await page.keyboard.press('n');
    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    await afterLine(app, "DISPLAY 'ERREUR 3'").click();
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');
    await app.addSource();
    await app.pasteChangeSet(PGM0, text(replaceLine(17, '           ADD 2 TO WS-CPT')));
    await expect(app.outlineNode('0000-PRINCIPAL')).toBeVisible();
    await expect(highlighted, 'une autre source').toHaveCount(0);

    await app.sourceRow('PGMNAV').click();

    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('2000-TRAITER'), 'la suppression vue depuis l’Après : la ligne juste au-dessus').toHaveAttribute(
      'aria-current',
      'true',
    );
    await app.outlineSide('Base').click();
    await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');
  });

  test('de retour sur une source, l’outline met en évidence le nœud de son chevauchement sélectionné', async ({ app, page }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);
    await expect(app.outlineNode('9000-ERREUR')).toBeVisible();
    await page.keyboard.press('Shift+C');
    await expect(app.selection).toHaveText(/^Chevauchement 4 \/ 4 — /);
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');

    await app.addSource();
    await app.pasteChangeSet(BEFORE, AFTER);
    await expect(app.outlineNode('1000-AJOUT')).toBeVisible();
    await app.sourceRow('Source sans nom').click();

    await expect(app.selection).toHaveText(/^Chevauchement 4 \/ 4 — /);
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');
  });

  test('après un saut, N part de l’écran si rien n’est sélectionné, sinon de la différence sélectionnée', async ({ app, page }) => {
    await openNetDiff(app);

    // L'en-tête de 9000-ERREUR, en haut de l'écran : la suppression de 3000-CONTROLER est juste au-dessus.
    await app.outlineNode('9000-ERREUR').click();
    await expect(afterLine(app, '9000-ERREUR.')).toBeInViewport();
    await page.keyboard.press('n');
    await expect(app.difference(3), 'la première différence à l’écran ou plus bas').toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');

    await app.marker(1).click();
    await app.outlineNode('9000-ERREUR').click();
    await expect(afterLine(app, '9000-ERREUR.')).toBeInViewport();
    await page.keyboard.press('n');
    await expect(app.difference(2), 'la suivante de la différence sélectionnée').toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
  });
});
