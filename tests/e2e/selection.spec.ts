// La mise en évidence d'une sélection (spec, stories 68 à 73) : sélectionner du texte dans une ligne de code
// allume, après un court délai, toutes ses occurrences dans la source, des deux côtés, même à l'intérieur
// d'un mot plus long, d'un littéral ou d'un commentaire, sans la casse ; le double-clic sélectionne le mot
// COBOL entier. COBOL synthétique uniquement (ADR-0002).

import type { Locator, Page } from '@playwright/test';
import { text } from '../cobol/pgm0.ts';
import { clickBlank, clickWord } from './click-word.ts';
import { paintedBackground } from './contrast.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';
import { hex } from './pixels.ts';
import { doubleClick, selectAcross, selectedText, selectText } from './select-text.ts';

/** Un programme fictif où « appel » est dans un nom, un littéral et un commentaire, en majuscules et en minuscules. */
const BEFORE_LINES = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMSEL.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-NB-APPELS        PIC 9(4).',
  '       01  WS-MSG              PIC X(20).',
  '       01  :PFX:-CODE-RET      PIC X(4).',
  '       PROCEDURE DIVISION.',
  '      * Compte les appels, voir WS-NB-APPELS',
  '           ADD 1 TO WS-NB-APPELS',
  "           MOVE 'appel refuse' TO WS-MSG",
  '           MOVE :PFX:-CODE-RET TO WS-MSG',
  '           DISPLAY WS-MSG',
  '           GOBACK.',
];

/**
 * L'Après : `ADD 1` devient `ADD 2` (différence 1), et une ligne `DISPLAY 'FIN DES APPELS'` s'ajoute avant
 * `GOBACK` (différence 2). Les lignes 1 à 4, sans « appel », restent repliées.
 */
const AFTER_LINES = BEFORE_LINES.map((line) => (line === '           ADD 1 TO WS-NB-APPELS' ? '           ADD 2 TO WS-NB-APPELS' : line)).toSpliced(
  -1,
  0,
  "           DISPLAY 'FIN DES APPELS'",
);

/** Une occurrence allumée : son côté, le texte de sa ligne, et son propre texte. */
interface Lit {
  readonly side: 'base' | 'after';
  readonly line: string;
  readonly text: string;
}

/**
 * Les occurrences allumées dans le document, dans l'ordre : en vue côte à côte, celles dont la ligne est
 * dans la moitié droite de sa rangée sont dans l'Après ; en vue unifiée, toutes sont comptées côté base.
 */
async function lit(page: Page): Promise<Lit[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('mark')].map((mark) => {
      // La ligne : le premier ancêtre qui n'est pas un élément en ligne ; sa rangée la contient.
      let line: Element = mark.parentElement!;
      while (getComputedStyle(line).display === 'inline') line = line.parentElement!;
      const row = line.parentElement!.getBoundingClientRect();
      return {
        side: line.getBoundingClientRect().left >= row.left + row.width / 2 ? ('after' as const) : ('base' as const),
        line: line.textContent!.trim(),
        text: mark.textContent!,
      };
    }),
  );
}

/** Les occurrences allumées d'un côté : le texte de leur ligne, sans les blancs de tête. */
async function litLines(page: Page, side: 'base' | 'after'): Promise<string[]> {
  return (await lit(page)).filter((occurrence) => occurrence.side === side).map(({ line }) => line);
}

/** Le nombre d'occurrences dans la ligne d'état, pour une sélection : « « appel » : 7 occurrences ». */
function occurrenceCount(app: NetDiffPage): Locator {
  return app.diff.getByText(/^« .+ » : \d+ occurrences?(, dont \d+ repliées?)?$/);
}

/** Ouvre le diff net du programme fictif. */
async function open(app: NetDiffPage): Promise<void> {
  await app.open();
  await app.pasteChangeSet(text(BEFORE_LINES), text(AFTER_LINES));
}

test.use({ viewport: { width: 1400, height: 1000 } });

test('une sous-chaîne sélectionnée s’allume dans un nom, un littéral et un commentaire, sans la casse, des deux côtés et en vue unifiée', async ({
  app,
  page,
}) => {
  await open(app);

  await selectText(app, 'ADD 1 TO WS-NB-APPELS', 'APPEL');

  // Une ligne inchangée compte une fois : quatre dans l'Après, puis la ligne modifiée des deux côtés et la ligne ajoutée.
  await expect(occurrenceCount(app)).toHaveText('« APPEL » : 7 occurrences');
  // La sélection reste, alors que sa ligne s'est redessinée avec ses occurrences.
  expect(await selectedText(app)).toBe('APPEL');
  expect(await litLines(page, 'base')).toEqual([
    '01  WS-NB-APPELS        PIC 9(4).',
    '* Compte les appels, voir WS-NB-APPELS',
    '* Compte les appels, voir WS-NB-APPELS',
    'ADD 1 TO WS-NB-APPELS',
    "MOVE 'appel refuse' TO WS-MSG",
  ]);
  expect(await litLines(page, 'after')).toEqual([
    '01  WS-NB-APPELS        PIC 9(4).',
    '* Compte les appels, voir WS-NB-APPELS',
    '* Compte les appels, voir WS-NB-APPELS',
    'ADD 2 TO WS-NB-APPELS',
    "MOVE 'appel refuse' TO WS-MSG",
    "DISPLAY 'FIN DES APPELS'",
  ]);
  expect(new Set((await lit(page)).map(({ text }) => text))).toEqual(new Set(['APPEL', 'appel']));

  await app.unified.click();

  expect((await lit(page)).map(({ line }) => line)).toEqual([
    '01  WS-NB-APPELS        PIC 9(4).',
    '* Compte les appels, voir WS-NB-APPELS',
    '* Compte les appels, voir WS-NB-APPELS',
    'ADD 1 TO WS-NB-APPELS',
    'ADD 2 TO WS-NB-APPELS',
    "MOVE 'appel refuse' TO WS-MSG",
    "DISPLAY 'FIN DES APPELS'",
  ]);
  await expect(occurrenceCount(app)).toHaveText('« APPEL » : 7 occurrences');
  expect(await selectedText(app)).toBe('APPEL');
});

test('rien ne s’allume pour un caractère seul, plus de 200 caractères, des blancs ou une sélection sur deux lignes', async ({ app, page }) => {
  await open(app);

  for (const [limit, select] of [
    ['un caractère', () => selectText(app, 'ADD 1 TO WS-NB-APPELS', 'W')],
    ['des blancs', () => selectText(app, '01  WS-MSG              PIC X(20).', '      ')],
    [
      'deux lignes',
      () => selectAcross(app, { line: 'ADD 1 TO WS-NB-APPELS', text: 'TO' }, { line: "MOVE 'appel refuse' TO WS-MSG", text: 'MOVE' }),
    ],
    // Une ligne ne montre que 66 caractères (colonnes 7 à 72) : plus de 200, c'est forcément plusieurs lignes.
    [
      'plus de 200 caractères',
      async () => {
        await selectAcross(app, { line: '01  WS-NB-APPELS        PIC 9(4).', text: '01' }, { line: "MOVE 'appel refuse' TO WS-MSG", text: 'WS-MSG' });
        expect((await selectedText(app)).length).toBeGreaterThan(200);
      },
    ],
  ] as const) {
    // Une sélection qui allume ses occurrences, puis une autre, qui n'allume rien et éteint la première. Un
    // clic vide d'abord la sélection précédente : un glisser qui part d'un texte sélectionné le déplacerait.
    await clickBlank(app, 'GOBACK.');
    await selectText(app, 'ADD 1 TO WS-NB-APPELS', 'APPEL');
    await expect(occurrenceCount(app)).toHaveText('« APPEL » : 7 occurrences');

    await select();

    await expect(occurrenceCount(app), limit).toHaveCount(0);
    await expect(page.locator('mark'), limit).toHaveCount(0);
  }
});

test.describe('affichage', () => {
  test.use({ viewport: { width: 1400, height: 420 } });

  test('le fond, les repères du ruban et la ligne d’état sont ceux du clic sur un mot', async ({ app, page }) => {
    await open(app);
    // Le fond peint d'une occurrence, le pointeur hors du diff : une rangée survolée s'éclaircit.
    const painted = async (line: string) => {
      await page.mouse.move(0, 0);
      return hex(await paintedBackground(page, (await app.line(line).first().locator('mark').first().boundingBox())!));
    };
    await clickWord(app, 'DISPLAY WS-MSG', 'WS-MSG');
    await expect(app.diff.getByText('WS-MSG : 4 occurrences', { exact: true })).toBeVisible();
    await expect(app.ribbon.getByRole('button', { name: /^WS-MSG : occurrence 1 sur 4 · ligne 6 de l'Après · / })).toBeVisible();
    const grey = await painted('DISPLAY WS-MSG');

    await selectText(app, '* Compte les appels, voir WS-NB-APPELS', 'appel');

    // La ligne d'état : à côté de la description de la sélection, comme pour un clic.
    await expect(occurrenceCount(app)).toHaveText('« appel » : 7 occurrences');
    expect((await occurrenceCount(app).boundingBox())!.y).toBe((await app.selection.boundingBox())!.y);
    // Le fond : le même gris, dans une autre ligne inchangée que celle de la sélection.
    expect(await painted('01  WS-NB-APPELS        PIC 9(4).')).toBe(grey);
    // Les repères gris : nommés de même, et un clic y amène le diff sans éteindre la sélection.
    const markers = app.ribbon.getByRole('button', { name: /^« appel » : occurrences? \d+/ });
    await expect(markers.first()).toHaveAccessibleName("« appel » : occurrence 1 sur 7 · ligne 5 de l'Après · Cliquer pour y aller");
    await expect(markers.last()).toHaveAccessibleName("« appel » : occurrence 7 sur 7 · ligne 14 de l'Après · Cliquer pour y aller");
    await expect(app.ribbon.getByRole('button', { name: /^WS-MSG : / })).toHaveCount(0);

    await markers.last().click();

    await expect(app.line("DISPLAY 'FIN DES APPELS'")).toBeInViewport();
    await expect(occurrenceCount(app)).toHaveText('« appel » : 7 occurrences');
    expect(await selectedText(app)).toBe('appel');
  });
});

test('la sélection remplace la mise en évidence du mot cliqué ; vidée, elle rend la main au clic', async ({ app, page }) => {
  await open(app);
  const clicked = app.diff.getByText('WS-MSG : 4 occurrences', { exact: true });
  await clickWord(app, 'DISPLAY WS-MSG', 'WS-MSG');
  await expect(clicked).toBeVisible();

  await selectText(app, '* Compte les appels, voir WS-NB-APPELS', 'appel');

  await expect(occurrenceCount(app)).toHaveText('« appel » : 7 occurrences');
  await expect(clicked).toHaveCount(0);
  expect(new Set((await lit(page)).map(({ text }) => text))).toEqual(new Set(['APPEL', 'appel']));

  // Un clic hors du diff vide la sélection : la mise en évidence du mot cliqué revient.
  await page.getByRole('heading', { level: 1 }).click();

  await expect(clicked).toBeVisible();
  await expect(occurrenceCount(app)).toHaveCount(0);
  expect(new Set((await lit(page)).map(({ text }) => text))).toEqual(new Set(['WS-MSG']));

  // Et le clic sur un mot reprend la main.
  await clickWord(app, 'ADD 1 TO WS-NB-APPELS', 'ADD');
  await expect(app.diff.getByText('ADD : 2 occurrences', { exact: true })).toBeVisible();
});

test('le double-clic sélectionne le mot COBOL entier, tirets et marqueurs compris, et en cherche les occurrences', async ({ app }) => {
  await open(app);

  for (const [line, where, word, count] of [
    ['ADD 1 TO WS-NB-APPELS', 'NB', 'WS-NB-APPELS', 4],
    ['MOVE :PFX:-CODE-RET TO WS-MSG', 'CODE', ':PFX:-CODE-RET', 2],
    // Dans un commentaire, une suite de lettres, de chiffres et de tirets.
    ['* Compte les appels, voir WS-NB-APPELS', 'NB', 'WS-NB-APPELS', 4],
  ] as const) {
    await clickBlank(app, 'GOBACK.');

    await doubleClick(app, line, where);

    expect(await selectedText(app), `${line} : ${where}`).toBe(word);
    await expect(occurrenceCount(app)).toHaveText(`« ${word} » : ${count} occurrences`);
  }
});

test('Échap efface la mise en évidence d’une sélection et la sélection ; la refaire la rallume', async ({ app, page }) => {
  await open(app);
  await selectText(app, '* Compte les appels, voir WS-NB-APPELS', 'appel');
  await expect(occurrenceCount(app)).toHaveText('« appel » : 7 occurrences');

  await page.keyboard.press('Escape');

  await expect(occurrenceCount(app)).toHaveCount(0);
  await expect(page.locator('mark')).toHaveCount(0);
  expect(await selectedText(app)).toBe('');

  await selectText(app, '* Compte les appels, voir WS-NB-APPELS', 'appel');
  await expect(occurrenceCount(app)).toHaveText('« appel » : 7 occurrences');
});
