// L'outline (spec #46, stories 1 à 7, 10 à 20, 22 à 26, 30, 32, 34, 37 à 42 et 69 ; ADR-0008) : une colonne
// à droite du diff net liste les divisions, les sections et les paragraphes d'un côté, dans l'ordre du texte, en
// arbre tout développé. Un clic dans le code d'un côté montre l'outline de ce côté et y met en évidence le nœud
// qui contient la ligne cliquée. Un clic sur un nom amène le diff sur son en-tête. COBOL synthétique uniquement
// (ADR-0002).

import type { Locator } from '@playwright/test';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { clickWord } from './click-word.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';
import { lit } from './lit-occurrences.ts';

/** `count` instructions toutes différentes, en colonne B : de quoi remplir un paragraphe. */
function statements(paragraph: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `           DISPLAY '${paragraph} ${i + 1}'`);
}

/**
 * Un programme fictif : ses quatre divisions, des sections dans la DATA et la PROCEDURE DIVISION, et des
 * paragraphes assez longs pour que leurs en-têtes soient repliés loin de la différence.
 */
const BEFORE_LINES = [
  '      * PGMOUT : PROGRAMME FICTIF',
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMOUT.',
  '       ENVIRONMENT DIVISION.',
  '       CONFIGURATION SECTION.',
  '       SOURCE-COMPUTER. IBM-370.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-CPT PIC 9(4).',
  '       LINKAGE SECTION.',
  '       01  LK-PARM PIC X(8).',
  '       PROCEDURE DIVISION USING LK-PARM.',
  '       0000-DEBUT.',
  ...statements('DEBUT', 20),
  '           GOBACK.',
  '       TRAITEMENT SECTION.',
  '       2000-TRAITER.',
  ...statements('TRAITER', 40),
  '           ADD 1 TO WS-CPT.',
  '       3000-CONTROLER.',
  ...statements('CONTROLER', 40),
  '           .',
  '      * 9000-ERREUR : DERNIER PARAGRAPHE',
  '       9000-ERREUR.',
  ...statements('ERREUR', 5),
  '           DISPLAY WS-CPT.',
];

/** L'Après : `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`, au bout de 2000-TRAITER. Son en-tête est replié. */
const AFTER_LINES = BEFORE_LINES.map((line) => (line === '           ADD 1 TO WS-CPT.' ? '           ADD 2 TO WS-CPT.' : line));

const BEFORE = text(BEFORE_LINES);
const AFTER = text(AFTER_LINES);

/**
 * Un autre Après : `DISPLAY 'AJOUT'` ajouté au début de 0000-DEBUT, et, d'un seul bloc, la dernière ligne de
 * 2000-TRAITER et tout 3000-CONTROLER supprimés.
 */
const DELETION = text([
  ...BEFORE_LINES.slice(0, BEFORE_LINES.indexOf('       0000-DEBUT.') + 1),
  "           DISPLAY 'AJOUT'",
  ...BEFORE_LINES.slice(BEFORE_LINES.indexOf('       0000-DEBUT.') + 1, BEFORE_LINES.indexOf('           ADD 1 TO WS-CPT.')),
  ...BEFORE_LINES.slice(BEFORE_LINES.indexOf('      * 9000-ERREUR : DERNIER PARAGRAPHE')),
]);

test.use({ viewport: { width: 1600, height: 720 } });

/**
 * La distance entre le haut de la zone visible du diff et celui de la ligne `line`, en pixels : la zone
 * visible est celle de l'élément qui défile autour d'elle.
 */
function fromTop(line: Locator): Promise<number> {
  return line.evaluate((cell) => {
    let scroller = cell.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    return cell.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  });
}

/** Vrai si la zone qui défile autour de la ligne `line` est au bout de son défilement. */
function scrolledToEnd(line: Locator): Promise<boolean> {
  return line.evaluate((cell) => {
    let scroller = cell.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    return Math.abs(scroller.scrollTop + scroller.clientHeight - scroller.scrollHeight) <= 1;
  });
}

/** La ligne de l'Après qui contient exactement `text` : la seconde du côte à côte, la seule de la vue unifiée. */
function afterLine(app: NetDiffPage, text: string): Locator {
  return app.line(text).last();
}

/**
 * Un clic sur la case vide d'une rangée du côte à côte, en face de la ligne `line` : à sa hauteur, dans la colonne
 * de l'autre côté, celle de la ligne `column`.
 */
async function clickFacing(app: NetDiffPage, line: Locator, column: Locator): Promise<void> {
  await line.scrollIntoViewIfNeeded();
  const row = (await line.boundingBox())!;
  const cell = (await column.boundingBox())!;
  await app.page.mouse.click(cell.x + cell.width / 2, row.y + row.height / 2);
}

test.describe('la colonne', () => {
  test('la colonne « Outline » est à droite du diff, ouverte dès l’ouverture de la page, sur toute sa hauteur', async ({ app, page }) => {
    await app.open();

    await expect(app.outline).toBeVisible();
    await expect(app.outline.getByRole('heading', { name: 'Outline' })).toBeVisible();
    await app.pasteChangeSet(BEFORE, AFTER);
    await expect(app.outlineNode('2000-TRAITER')).toBeVisible();

    // Trois colonnes : le panneau, le diff, l'outline, qui finit au bord droit de la fenêtre.
    const panel = (await page.getByRole('banner').boundingBox())!;
    const diff = (await app.diff.boundingBox())!;
    const outline = (await app.outline.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(diff.x).toBeGreaterThanOrEqual(panel.x + panel.width);
    expect(outline.x).toBeGreaterThanOrEqual(diff.x + diff.width);
    expect(Math.abs(outline.x + outline.width - viewport.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(outline.width - 260)).toBeLessThanOrEqual(10);
    expect(outline.y).toBe(0);
    // Sous elle, en bas de la fenêtre, le bouton qui la replie.
    const fold = (await page.getByRole('button', { name: "Replier l'outline" }).boundingBox())!;
    expect(fold.y).toBeGreaterThanOrEqual(outline.y + outline.height);
    expect(fold.y + fold.height).toBeGreaterThan(viewport.height - 12);
  });

  test('elle montre l’arbre de l’Après dans l’ordre du texte, tout développé, sans les paragraphes des deux premières divisions', async ({
    app,
  }) => {
    await app.openChangeSet(BEFORE, AFTER);

    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    // Un arbre au sens du lecteur d'écran : chaque nœud dit son niveau, et s'il a des enfants, qu'il est développé.
    await expect(app.outlineTree).toMatchAriaSnapshot(`
      - tree:
        - treeitem "IDENTIFICATION DIVISION" [level=1]
        - treeitem "ENVIRONMENT DIVISION" [expanded] [level=1]
        - treeitem "CONFIGURATION SECTION" [level=2]
        - treeitem "DATA DIVISION" [expanded] [level=1]
        - treeitem "WORKING-STORAGE SECTION" [level=2]
        - treeitem "LINKAGE SECTION" [level=2]
        - treeitem "PROCEDURE DIVISION" [expanded] [level=1]
        - treeitem "0000-DEBUT" [level=2]
        - treeitem "TRAITEMENT SECTION" [expanded] [level=2]
        - treeitem "2000-TRAITER" [level=3]
        - treeitem "3000-CONTROLER" [level=3]
        - treeitem "9000-ERREUR" [level=3]
    `);
    for (const leaf of ['IDENTIFICATION DIVISION', 'WORKING-STORAGE SECTION', '2000-TRAITER']) {
      await expect(app.outlineNode(leaf), 'un nœud sans enfant ne se développe pas').not.toHaveAttribute('aria-expanded');
    }
    await expect(app.outline.getByText('PROGRAM-ID')).toHaveCount(0);
  });

  test('Ctrl+F trouve ses noms : ce sont des textes affichés, pas des images ni des contenus de style', async ({ app }) => {
    await app.openChangeSet(BEFORE, AFTER);

    const name = app.outline.getByText('3000-CONTROLER', { exact: true });
    await expect(name).toBeVisible();
    // Ce que trouve la recherche du navigateur : le texte de la page, sous la colonne.
    expect(await app.outline.evaluate((column: HTMLElement) => column.innerText)).toContain('3000-CONTROLER');
  });

  test('tant que le change set 1 n’est pas complet, elle dit que l’outline s’affichera avec le diff net', async ({ app }) => {
    await app.open();

    await expect(app.outline).toContainText("L'outline s'affichera avec le diff net.");
    await app.paste(app.zone, BEFORE);
    await expect(app.outline).toContainText("L'outline s'affichera avec le diff net.");

    await app.paste(app.zone, AFTER);
    await app.showNetDiff();

    await expect(app.outlineNode('PROCEDURE DIVISION')).toBeVisible();
    await expect(app.outline).not.toContainText("s'affichera");
  });

  test('quand l’Après n’a ni division, ni section, ni paragraphe, elle dit qu’elle n’a rien à montrer', async ({ app }) => {
    const copy = ['      * COPY FICTIVE DE DONNÉES', '       01  :PFX:-ENR.', '           05  :PFX:-CODE    PIC X(4).'];

    await app.openChangeSet(text(copy), text([...copy, '           05  :PFX:-MONTANT PIC S9(7)V99 COMP-3.']));

    await expect(app.outline).toContainText("Rien à montrer : l'Après n'a ni division, ni section, ni paragraphe.");
    await expect(app.outlineTree).toHaveCount(0);
  });

  test('la fenêtre du diff d’un écart tiers n’a pas d’outline', async ({ app, page }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);

    await app.gap(1).getByRole('button').click();

    const dialog = page.getByRole('dialog', { name: 'Écart tiers entre les change sets 1 et 2' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Outline/)).toHaveCount(0);
  });
});

test.describe('le saut vers un nœud', () => {
  for (const view of ['côte à côte', 'unifiée'] as const) {
    test(`en vue ${view}, un clic sur un nom amène son en-tête à 40 px du haut, déplie sa zone repliée et encadre brièvement la ligne`, async ({
      app,
    }) => {
      await app.openChangeSet(BEFORE, AFTER);
      if (view === 'unifiée') await app.unified.click();
      const header = afterLine(app, '2000-TRAITER.');
      await expect(header, 'replié avec les lignes inchangées du haut').toBeHidden();

      await app.outlineNode('2000-TRAITER').click();

      await expect(header).toBeVisible();
      expect(Math.abs((await fromTop(header)) - 40), 'à une rangée près').toBeLessThanOrEqual(20);
      await expect(header, 'la ligne est encadrée').not.toHaveCSS('box-shadow', 'none');
      await expect(header, 'puis le cadre est retiré').toHaveCSS('box-shadow', 'none', { timeout: 5000 });
      await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
    });
  }

  test('en fin de document, l’en-tête vient aussi près que possible des 40 px', async ({ app }) => {
    await app.openChangeSet(BEFORE, AFTER);

    await app.outlineNode('9000-ERREUR').click();

    const header = afterLine(app, '9000-ERREUR.');
    await expect(header).toBeVisible();
    expect(await scrolledToEnd(header)).toBe(true);
    expect(await fromTop(header)).toBeGreaterThan(40);
  });

  test('au clavier, Entrée ou Espace sur un nom fait le même saut, sans faire défiler la colonne', async ({ app }) => {
    await app.openChangeSet(BEFORE, AFTER);
    const scroll = app.outline.locator('.scroll');

    await app.outlineNode('2000-TRAITER').focus();
    await app.page.keyboard.press('Enter');

    await expect(afterLine(app, '2000-TRAITER.')).toBeVisible();
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');

    await app.outlineNode('9000-ERREUR').focus();
    const top = await scroll.evaluate((element) => element.scrollTop);
    await app.page.keyboard.press(' ');

    await expect(afterLine(app, '9000-ERREUR.')).toBeVisible();
    await expect(app.outlineNode('9000-ERREUR')).toHaveAttribute('aria-current', 'true');
    expect(await scroll.evaluate((element) => element.scrollTop)).toBe(top);
  });

  for (const view of ['côte à côte', 'unifiée'] as const) {
    test(`en vue ${view}, depuis l’outline de la base, le saut va sur la ligne de la base : l’en-tête d’un paragraphe supprimé`, async ({
      app,
    }) => {
      await app.openChangeSet(BEFORE, DELETION);
      if (view === 'unifiée') await app.unified.click();
      await app.outlineSide('Base').click();
      // Le diff défile jusqu'à sa fin, loin de l'en-tête supprimé.
      await app.line("DISPLAY 'DEBUT 1'").first().hover();
      await app.page.mouse.wheel(0, 5000);
      const header = app.line('3000-CONTROLER.');
      await expect(header).not.toBeInViewport();

      await app.outlineNode('3000-CONTROLER').click();

      await expect(header).toBeInViewport();
      expect(Math.abs((await fromTop(header)) - 40), 'à une rangée près').toBeLessThanOrEqual(20);
      await expect(header, 'la ligne est encadrée').not.toHaveCSS('box-shadow', 'none');
      await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');
      await expect(app.outlineTree, 'le saut garde le côté').toHaveAccessibleName('Outline de la base reconstituée');
    });
  }

  test('le saut ne touche ni à la sélection de la différence, ni à la mise en évidence des occurrences ; le nœud cliqué devient le nœud courant', async ({
    app,
  }) => {
    await app.openChangeSet(BEFORE, AFTER);
    await clickWord(app, 'ADD 2 TO WS-CPT.', 'WS-CPT');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    const occurrences = app.diff.getByText(/^WS-CPT : \d+ occurrences?/);
    await expect(occurrences).toBeVisible();
    const selection = (await app.selection.textContent())!;
    // Le saut déplie une zone : seul le compte des occurrences repliées peut changer.
    const counted = (await occurrences.textContent())!.replace(/, dont .*/, '');
    await app.outlineNode('2000-TRAITER').click();
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');

    await app.outlineNode('0000-DEBUT').click();

    await expect(afterLine(app, '0000-DEBUT.')).toBeVisible();
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.selection).toHaveText(selection);
    await expect(occurrences).toContainText(counted);
    expect((await lit(app.page)).map(({ text }) => text)).toContain('WS-CPT');
    await expect(app.outlineNode('0000-DEBUT')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('2000-TRAITER')).not.toHaveAttribute('aria-current');
    await expect(app.outlineTree.locator('[aria-current]')).toHaveCount(1);
  });
});

test.describe('le côté affiché', () => {
  // Assez large pour les deux colonnes du côte à côte, à côté du panneau et de l'outline.
  test.use({ viewport: { width: 1860, height: 720 } });

  test('l’outline montre l’Après à l’ouverture ; un clic dans le code de gauche montre la base reconstituée, à droite l’Après', async ({
    app,
  }) => {
    await app.openChangeSet(BEFORE, DELETION);

    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    await expect(app.outlineSide('Après')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.outlineSide('Base')).toHaveAttribute('aria-pressed', 'false');
    await expect(app.outlineNode('3000-CONTROLER'), 'supprimé de l’Après').toHaveCount(0);

    await app.line("DISPLAY 'TRAITER 40'").first().click();

    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await expect(app.outlineSide('Base')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.outlineSide('Après')).toHaveAttribute('aria-pressed', 'false');
    await expect(app.outlineNode('3000-CONTROLER')).toBeVisible();

    await afterLine(app, "DISPLAY 'TRAITER 40'").click();

    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    await expect(app.outlineSide('Après')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.outlineNode('3000-CONTROLER')).toHaveCount(0);
  });

  test('la bascule Base / Après de l’en-tête change de côté, à la souris comme au clavier', async ({ app, page }) => {
    await app.openChangeSet(BEFORE, DELETION);

    await app.outlineSide('Base').click();

    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await expect(app.outlineSide('Base')).toHaveAttribute('aria-pressed', 'true');
    await expect(app.outlineNode('3000-CONTROLER')).toBeVisible();

    await app.outlineSide('Base').focus();
    await page.keyboard.press('Tab');
    await expect(app.outlineSide('Après')).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    await expect(app.outlineSide('Après')).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Space');

    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
  });

  test('le côté est gardé d’une vue à l’autre et d’une source à l’autre, mais pas d’une ouverture de la page à l’autre', async ({
    app,
    page,
  }) => {
    await app.openChangeSet(BEFORE, DELETION);
    await app.line("DISPLAY 'TRAITER 40'").first().click();
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');

    await app.unified.click();
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');

    await app.addSource();
    await app.pasteChangeSet(PGM0, text(replaceLine(17, '           ADD 2 TO WS-CPT')));
    await expect(app.outlineNode('9000-ERREUR')).toBeVisible();
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await expect(app.outlineSide('Base')).toHaveAttribute('aria-pressed', 'true');

    await app.sideBySide.click();
    await app.sourceRow('PGMOUT').click();
    await expect(app.outlineNode('3000-CONTROLER')).toBeVisible();
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');

    // Rechargée, la page a tout oublié : le relecteur confirme qu'il abandonne ses textes collés.
    page.once('dialog', (dialog) => dialog.accept());
    await page.reload();
    await app.pasteChangeSet(BEFORE, DELETION);
    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
  });

  test('en vue unifiée, une ligne de la base montre la base, une ligne de l’Après l’Après, une ligne inchangée garde le côté', async ({
    app,
  }) => {
    await app.openChangeSet(BEFORE, DELETION);
    await app.unified.click();

    await app.line('3000-CONTROLER.').click();
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await app.line("DISPLAY 'TRAITER 40'").click();
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');

    await app.line("DISPLAY 'AJOUT'").click();
    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    await app.line("DISPLAY 'TRAITER 40'").click();
    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
  });

  test('côte à côte, un clic sur la case vide en face d’un ajout ou d’une suppression montre le côté de cette case', async ({ app }) => {
    await app.openChangeSet(BEFORE, DELETION);

    // En face de DISPLAY 'AJOUT', ajouté au début de 0000-DEBUT : il manque à la base juste sous son en-tête.
    await clickFacing(app, afterLine(app, "DISPLAY 'AJOUT'"), app.line("DISPLAY 'DEBUT 1'").first());

    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await expect(app.outlineNode('0000-DEBUT')).toHaveAttribute('aria-current', 'true');

    // En face de 3000-CONTROLER, supprimé avec la dernière ligne de 2000-TRAITER : il manque à l'Après sous DISPLAY 'TRAITER 40'.
    await clickFacing(app, app.line('3000-CONTROLER.'), afterLine(app, "DISPLAY 'TRAITER 40'"));

    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
  });
});

test.describe('la mise en évidence au clic', () => {
  test.use({ viewport: { width: 1860, height: 720 } });

  test('un clic met en évidence le nœud le plus profond qui contient la ligne, et aucun avant le premier en-tête', async ({ app }) => {
    await app.openChangeSet(BEFORE, AFTER);
    await app.expandAll.click();
    const highlighted = app.outlineTree.locator('[aria-current]');

    await afterLine(app, "DISPLAY 'TRAITER 12'").click();
    await expect(app.outlineNode('2000-TRAITER'), 'un paragraphe, plutôt que sa section').toHaveAttribute('aria-current', 'true');

    await afterLine(app, '01  WS-CPT PIC 9(4).').click();
    await expect(app.outlineNode('WORKING-STORAGE SECTION'), 'une ligne de ses données').toHaveAttribute('aria-current', 'true');

    await afterLine(app, '* 9000-ERREUR : DERNIER PARAGRAPHE').click();
    await expect(app.outlineNode('3000-CONTROLER'), 'la boîte de commentaires de 9000-ERREUR est au paragraphe d’avant').toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(highlighted).toHaveCount(1);

    await afterLine(app, '* PGMOUT : PROGRAMME FICTIF').click();
    await expect(highlighted, 'avant le premier en-tête').toHaveCount(0);
  });

  test('un clic dans une différence met en évidence le nœud de la ligne cliquée, pas celui de sa première ligne', async ({ app }) => {
    await app.openChangeSet(BEFORE, DELETION);

    // La suppression commence par la dernière ligne de 2000-TRAITER.
    await app.line("DISPLAY 'CONTROLER 3'").click();

    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('2000-TRAITER')).not.toHaveAttribute('aria-current');
  });

  test('le défilement ne change pas la mise en évidence, gardée d’une vue à l’autre', async ({ app, page }) => {
    await app.openChangeSet(BEFORE, DELETION);
    await app.line("DISPLAY 'CONTROLER 3'").click();
    await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');

    await page.mouse.wheel(0, 2000);
    await expect(app.line("DISPLAY 'CONTROLER 3'")).not.toBeInViewport();
    await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');

    await app.unified.click();
    await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await app.sideBySide.click();
    await expect(app.outlineNode('3000-CONTROLER')).toHaveAttribute('aria-current', 'true');
  });

  test('dans une longue outline, le nœud mis en évidence défile pour rester visible', async ({ app }) => {
    const paragraphs = (last: string) => [
      '       PROCEDURE DIVISION.',
      ...Array.from({ length: 80 }, (_, i) => [`       P${String(i + 1).padStart(3, '0')}-TRAITER.`, `           DISPLAY 'P${i + 1}'.`]).flat(),
      `           DISPLAY '${last}'.`,
    ];
    await app.openChangeSet(text(paragraphs('FIN')), text(paragraphs('FIN DU PROGRAMME')));
    await expect(app.outlineNode('P080-TRAITER')).not.toBeInViewport();

    await afterLine(app, "DISPLAY 'FIN DU PROGRAMME'.").click();

    await expect(app.outlineNode('P080-TRAITER')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('P080-TRAITER')).toBeInViewport();
  });
});
