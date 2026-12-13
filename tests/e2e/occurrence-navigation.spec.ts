// F7 et ⇧F7 d'une occurrence à l'autre de la mise en évidence active (spec, stories 74 à 77) : dans l'ordre
// du document, avec « n sur N » dans la ligne d'état, le bouclage et son avis, le dépliage d'une zone
// repliée, et rien sans mise en évidence ni pendant une saisie. COBOL synthétique uniquement (ADR-0002).

import type { Locator } from '@playwright/test';
import { text } from '../cobol/pgm0.ts';
import { clickWord } from './click-word.ts';
import { expect, OUTLINE_WIDTH, test, type NetDiffPage } from './fixtures.ts';
import { selectText } from './select-text.ts';

/** Des lignes de remplissage, toutes différentes : assez pour éloigner deux occurrences de plus d'un écran. */
function filler(from: number, count: number): string[] {
  return Array.from({ length: count }, (_, k) => `           DISPLAY 'ETAPE ${String(from + k).padStart(3, '0')}'`);
}

/**
 * Un programme fictif où WS-TOTAL revient loin en loin : sa définition, en haut, et son test `IF`, au
 * milieu, restent dans des zones repliées ; `ADD 1 TO WS-TOTAL` devient `ADD 2 TO WS-TOTAL` ; une ligne
 * `DISPLAY WS-TOTAL` s'ajoute à la fin.
 */
const BEFORE_LINES = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMF7.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-TOTAL            PIC 9(4).',
  '       01  WS-LIB              PIC X(10).',
  '       PROCEDURE DIVISION.',
  '       0000-PRINCIPAL.',
  '           PERFORM 1000-CUMUL',
  '           PERFORM 2000-FIN',
  '           GOBACK.',
  ...filler(1, 20),
  '       1000-CUMUL.',
  '           ADD 1 TO WS-TOTAL',
  '           .',
  ...filler(21, 30),
  '       1500-CONTROLE.',
  '           IF WS-TOTAL > 100',
  "              MOVE 'TROP' TO WS-LIB",
  '           END-IF',
  '           .',
  ...filler(51, 30),
  '       2000-FIN.',
  '           DISPLAY WS-LIB',
  '           .',
];

const AFTER_LINES = BEFORE_LINES.map((line) => (line === '           ADD 1 TO WS-TOTAL' ? '           ADD 2 TO WS-TOTAL' : line)).toSpliced(
  -1,
  0,
  '           DISPLAY WS-TOTAL',
);

/**
 * Les occurrences de WS-TOTAL dans l'ordre du document : la définition (repliée), `ADD 1` de la base et
 * `ADD 2` de l'Après (sur la même rangée en côte à côte, la base d'abord), le `IF` (replié), puis l'ajout.
 */
const DEFINITION = '01  WS-TOTAL            PIC 9(4).';
const ADD_1 = 'ADD 1 TO WS-TOTAL';
const ADD_2 = 'ADD 2 TO WS-TOTAL';
const TEST = 'IF WS-TOTAL > 100';
const DISPLAY = 'DISPLAY WS-TOTAL';

/** Ce que la ligne d'état dit de la mise en évidence de WS-TOTAL. */
function highlightStatus(app: NetDiffPage): Locator {
  return app.diff.getByText(/^WS-TOTAL : /);
}

/** Ouvre le diff net du programme fictif. */
const open = (app: NetDiffPage) => app.openChangeSet(text(BEFORE_LINES), text(AFTER_LINES));

// Un écran bas : deux occurrences éloignées ne s'y voient jamais ensemble. La colonne du diff garde la même
// largeur à côté du panneau et de l'outline (ADR-0008).
test.use({ viewport: { width: 1400 + OUTLINE_WIDTH, height: 420 } });

test('F7 et ⇧F7 passent d’une occurrence à l’autre dans l’ordre du document, et la ligne d’état dit « n sur N »', async ({ app, page }) => {
  await open(app);
  await clickWord(app, ADD_1, 'WS-TOTAL');
  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 5 occurrences, dont 2 repliées');

  // Depuis l'occurrence cliquée, la deuxième.
  await page.keyboard.press('F7');
  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 3 sur 5');
  await expect(app.line(ADD_2)).toBeInViewport();

  await page.keyboard.press('F7');
  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 4 sur 5');
  await expect(app.line(TEST).last()).toBeInViewport();
  await expect(app.line(ADD_2)).not.toBeInViewport();

  await page.keyboard.press('F7');
  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 5 sur 5');
  await expect(app.line(DISPLAY)).toBeInViewport();
  await expect(app.line(TEST).last()).not.toBeInViewport();

  await page.keyboard.press('Shift+F7');
  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 4 sur 5');
  await expect(app.line(TEST).last()).toBeInViewport();

  await page.keyboard.press('Shift+F7');
  await page.keyboard.press('Shift+F7');
  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 2 sur 5');
  await expect(app.line(ADD_1)).toBeInViewport();
  // Ni bouclage, ni avis.
  await expect(app.status).toHaveText('');
});

test('après la dernière occurrence, F7 revient à la première avec un avis ; ⇧F7 fait de même dans l’autre sens', async ({ app, page }) => {
  await open(app);
  await clickWord(app, DISPLAY, 'WS-TOTAL');

  await page.keyboard.press('F7');

  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 1 sur 5');
  await expect(app.status).toHaveText('Retour à la première occurrence.');
  await expect(app.line(DEFINITION).last()).toBeInViewport();

  await page.keyboard.press('Shift+F7');

  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 5 sur 5');
  await expect(app.status).toHaveText('Retour à la dernière occurrence.');
  await expect(app.line(DISPLAY)).toBeInViewport();
});

test('une occurrence repliée est atteinte : sa zone se déplie', async ({ app, page }) => {
  await open(app);
  await clickWord(app, ADD_2, 'WS-TOTAL');
  await expect(app.line(TEST).first()).toBeHidden();
  await expect(app.line(DEFINITION).first()).toBeHidden();

  await page.keyboard.press('F7');

  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 4 sur 5');
  await expect(app.line(TEST).last()).toBeInViewport();

  await page.keyboard.press('Shift+F7');
  await page.keyboard.press('Shift+F7');
  await page.keyboard.press('Shift+F7');

  await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 1 sur 5');
  await expect(app.line(DEFINITION).last()).toBeInViewport();
});

test.describe('sans effet', () => {
  /** La position à l'écran d'une ligne de la base : elle ne bouge que si le diff défile. */
  const top = async (app: NetDiffPage) => (await app.line(ADD_1).boundingBox())!.y;

  test('F7 ne fait rien sans mise en évidence active', async ({ app, page }) => {
    await open(app);
    await clickWord(app, ADD_1, 'WS-TOTAL');
    await page.keyboard.press('Escape');
    await expect(highlightStatus(app)).toHaveCount(0);
    const before = await top(app);

    await page.keyboard.press('F7');
    await page.keyboard.press('Shift+F7');

    await expect(highlightStatus(app)).toHaveCount(0);
    await expect(page.locator('mark')).toHaveCount(0);
    await expect(app.status).toHaveText('');
    expect(await top(app)).toBe(before);
  });

  test('F7 ne fait rien dans un champ de saisie', async ({ app, page }) => {
    await open(app);
    await clickWord(app, ADD_1, 'WS-TOTAL');
    const before = await top(app);
    await app.sourceName.focus();

    await page.keyboard.press('F7');
    await page.keyboard.press('Shift+F7');

    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 5 occurrences, dont 2 repliées');
    await expect(app.status).toHaveText('');
    expect(await top(app)).toBe(before);
    await expect(app.sourceName).toBeFocused();
  });
});

test.describe('point de départ', () => {
  test('un clic sur une autre occurrence du même mot, ici la copie de gauche d’une ligne inchangée, rend le compte et F7 repart d’elle', async ({
    app,
    page,
  }) => {
    await open(app);
    await clickWord(app, ADD_1, 'WS-TOTAL');
    await page.keyboard.press('F7');
    await page.keyboard.press('F7');
    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 4 sur 5');

    await clickWord(app, TEST, 'WS-TOTAL');

    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 5 occurrences, dont 1 repliée');
    await page.keyboard.press('Shift+F7');
    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 3 sur 5');
    await expect(app.line(ADD_2)).toBeInViewport();
  });

  test('F7 repart de l’occurrence choisie sur le ruban', async ({ app, page }) => {
    await open(app);
    await clickWord(app, ADD_1, 'WS-TOTAL');

    await app.ribbon.getByRole('button', { name: /^WS-TOTAL : occurrence 4 sur 5 · / }).click();
    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 5 occurrences, dont 1 repliée');
    await page.keyboard.press('F7');

    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 5 sur 5');
    await expect(app.line(DISPLAY)).toBeInViewport();
  });

  test('F7 parcourt aussi la mise en évidence d’une sélection, à partir du texte sélectionné', async ({ app, page }) => {
    await open(app);
    const status = app.diff.getByText(/^« TOTAL » : /);
    await selectText(app, ADD_2, 'TOTAL');
    await expect(status).toHaveText('« TOTAL » : 5 occurrences, dont 2 repliées');

    await page.keyboard.press('F7');

    await expect(status).toHaveText('« TOTAL » : 4 sur 5');
    await expect(app.line(TEST).last()).toBeInViewport();
    await page.keyboard.press('Shift+F7');
    await page.keyboard.press('Shift+F7');
    await expect(status).toHaveText('« TOTAL » : 2 sur 5');
    await expect(app.line(ADD_1)).toBeInViewport();
  });

  test('le passage à l’autre vue garde l’occurrence atteinte', async ({ app, page }) => {
    await open(app);
    await clickWord(app, ADD_1, 'WS-TOTAL');
    await page.keyboard.press('F7');
    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 3 sur 5');

    await app.unified.click();

    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 3 sur 5');
    await page.keyboard.press('Shift+F7');
    await expect(highlightStatus(app)).toHaveText('WS-TOTAL : 2 sur 5');
    await expect(app.line(ADD_1)).toBeInViewport();
  });
});
