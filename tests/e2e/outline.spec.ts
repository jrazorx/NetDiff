// L'outline (spec #46, stories 1 à 7, 10 à 20, 22 à 26, 30, 32, 34, 37 à 42 et 69 ; ADR-0008) : une colonne
// à droite du diff net liste les divisions, les sections et les paragraphes d'un côté, dans l'ordre du texte, en
// arbre tout développé. Un clic dans le code d'un côté montre l'outline de ce côté et y met en évidence le nœud
// qui contient la ligne cliquée. Un clic sur un nom amène le diff sur son en-tête. COBOL synthétique uniquement
// (ADR-0002).

import type { Locator } from '@playwright/test';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { text } from '../cobol/pgm0.ts';
import { clickWord } from './click-word.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';
import { lit } from './lit-occurrences.ts';

/** `count` instructions toutes différentes, en zone B : de quoi remplir un paragraphe. */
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
    expect(outline.y + outline.height).toBeGreaterThan(viewport.height - 2);
  });

  test('elle montre l’arbre de l’Après dans l’ordre du texte, tout développé, sans les paragraphes des deux premières divisions', async ({
    app,
  }) => {
    await app.openChangeSet(BEFORE, AFTER);

    await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
    await expect(app.outlineTree).toMatchAriaSnapshot(`
      - list:
        - listitem:
          - button "IDENTIFICATION DIVISION"
        - listitem:
          - button "ENVIRONMENT DIVISION"
          - list:
            - listitem:
              - button "CONFIGURATION SECTION"
        - listitem:
          - button "DATA DIVISION"
          - list:
            - listitem:
              - button "WORKING-STORAGE SECTION"
            - listitem:
              - button "LINKAGE SECTION"
        - listitem:
          - button "PROCEDURE DIVISION"
          - list:
            - listitem:
              - button "0000-DEBUT"
            - listitem:
              - button "TRAITEMENT SECTION"
              - list:
                - listitem:
                  - button "2000-TRAITER"
                - listitem:
                  - button "3000-CONTROLER"
                - listitem:
                  - button "9000-ERREUR"
    `);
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
});
