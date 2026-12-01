// La mise en évidence au clic sur un mot (spec, stories 53 à 67) : un clic sur un mot COBOL allume toutes
// ses occurrences dans la source, des deux côtés du côte à côte et dans la vue unifiée, avec leurs
// repères sur le ruban et leur nombre dans la ligne d'état. COBOL synthétique uniquement (ADR-0002).

import type { Locator, Page } from '@playwright/test';
import { text } from '../cobol/pgm0.ts';
import { paintedBackground } from './contrast.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';
import { hex } from './pixels.ts';

/** Un programme fictif qui réunit chaque règle de mot : préfixes, casse, marqueur, paragraphe, variable hôte. */
const BEFORE_LINES = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMHL.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-CPT              PIC 9(4).',
  '       01  WS-CPT-2            PIC 9(4).',
  '       01  SET-FLAG            PIC X.',
  '       01  WS-LIB              PIC X(10).',
  '       01  :PFX:-CODE          PIC X(4).',
  '       PROCEDURE DIVISION.',
  '       0000-PRINCIPAL.',
  '           PERFORM 1000-INIT',
  '           PERFORM 2000-CALCUL',
  '           GOBACK.',
  '      * WS-CPT COMPTE LES APPELS',
  '       1000-INIT.',
  '           SET SET-FLAG TO TRUE',
  "           MOVE 'SET' TO WS-LIB",
  '           move zero to ws-cpt',
  '           MOVE 42 TO WS-CPT-2',
  '           MOVE :PFX:-CODE TO WS-LIB',
  '           .',
  '       2000-CALCUL.',
  '           ADD 1 TO WS-CPT',
  '           EXEC SQL',
  '             SELECT NB INTO :WS-CPT FROM T',
  '           END-EXEC',
  '           PERFORM 1000-INIT',
  '           .',
];

/**
 * L'Après : `WS-CPT-2` devient `WS-CPT` (un mot changé qui est aussi une occurrence), `ADD 1` devient
 * `ADD 2`, et une ligne `DISPLAY WS-CPT` s'ajoute avant le dernier point. Les lignes 1 à 14 restent
 * repliées : la définition de `WS-CPT` y est cachée.
 */
const AFTER_LINES = BEFORE_LINES.map((line) =>
  line === '           MOVE 42 TO WS-CPT-2' ? '           MOVE 42 TO WS-CPT' : line === '           ADD 1 TO WS-CPT' ? '           ADD 2 TO WS-CPT' : line,
).toSpliced(-1, 0, '           DISPLAY WS-CPT');

const BEFORE = text(BEFORE_LINES);
const AFTER = text(AFTER_LINES);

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

/**
 * Clique au milieu du mot `word` dans la ligne de code `line` : sa première ligne de ce texte, côté base
 * en vue côte à côte, ou la `nth`.
 */
async function clickWord(app: NetDiffPage, line: string, word: string, nth = 0): Promise<void> {
  const cell = app.line(line).nth(nth);
  await cell.scrollIntoViewIfNeeded();
  const point = await cell.evaluate((cell, word) => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      const nodes: { node: Text; at: number }[] = [];
      let all = '';
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        nodes.push({ node: node as Text, at: all.length });
        all += node.textContent;
      }
      const start = all.indexOf(word);
      if (start < 0) throw new Error(`Mot introuvable : ${word}`);
      const position = (offset: number) => {
        const { node, at } = nodes.findLast(({ at }) => at <= offset)!;
        return [node, offset - at] as const;
      };
      const range = document.createRange();
      range.setStart(...position(start));
      range.setEnd(...position(start + word.length));
      const box = range.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }, word);
  await app.page.mouse.click(point.x, point.y);
}

/** Clique dans le blanc qui suit la fin de la ligne de code `line`. */
async function clickBlank(app: NetDiffPage, line: string): Promise<void> {
  await app.line(line).first().scrollIntoViewIfNeeded();
  const box = (await app.line(line).first().boundingBox())!;
  await app.page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
}

/** Le nombre d'occurrences dans la ligne d'état : « WS-CPT : 7 occurrences, dont 1 repliée ». */
function occurrenceCount(app: NetDiffPage): Locator {
  return app.diff.getByText(/^\S+ : \d+ occurrences?(, dont \d+ repliées?)?$/);
}

/** Les repères gris des occurrences, sur le ruban. */
function occurrenceMarkers(app: NetDiffPage): Locator {
  return app.ribbon.getByRole('button', { name: / : occurrences? \d+/ });
}

/** Ouvre le diff net du programme fictif. */
async function open(app: NetDiffPage): Promise<void> {
  await app.open();
  await app.pasteChangeSet(BEFORE, AFTER);
}

test.use({ viewport: { width: 1400, height: 1300 } });

test.describe('règles de mot', () => {
  test('un clic sur un nom de donnée allume ce nom entier, sans la casse, variable hôte comprise, des deux côtés et en vue unifiée', async ({
    app,
    page,
  }) => {
    await app.open();
    await app.pasteChangeSet(BEFORE, AFTER);

    await clickWord(app, 'ADD 1 TO WS-CPT', 'WS-CPT');

    // La définition est dans la zone repliée du haut ; WS-CPT-2 et le commentaire ne sont pas allumés.
    await expect(page.getByText('WS-CPT : 7 occurrences, dont 1 repliée', { exact: true })).toBeVisible();
    await app.expandAll.click();
    expect(await litLines(page, 'base')).toEqual(['01  WS-CPT              PIC 9(4).', 'move zero to ws-cpt', 'ADD 1 TO WS-CPT', 'SELECT NB INTO :WS-CPT FROM T']);
    expect(await litLines(page, 'after')).toEqual([
      '01  WS-CPT              PIC 9(4).',
      'move zero to ws-cpt',
      'MOVE 42 TO WS-CPT',
      'ADD 2 TO WS-CPT',
      'SELECT NB INTO :WS-CPT FROM T',
      'DISPLAY WS-CPT',
    ]);
    expect(new Set((await lit(page)).map(({ text }) => text.toUpperCase()))).toEqual(new Set(['WS-CPT']));
    await expect(page.getByText('WS-CPT : 7 occurrences', { exact: true })).toBeVisible();

    // Chaque ligne inchangée n'y figure qu'une fois : six lignes de l'Après et une ligne de la base.
    await app.unified.click();
    expect((await lit(page)).map(({ line }) => line)).toEqual([
      '01  WS-CPT              PIC 9(4).',
      'move zero to ws-cpt',
      'MOVE 42 TO WS-CPT',
      'ADD 1 TO WS-CPT',
      'ADD 2 TO WS-CPT',
      'SELECT NB INTO :WS-CPT FROM T',
      'DISPLAY WS-CPT',
    ]);
  });

  test('un clic sur un mot réservé n’allume que ce mot réservé : ni un nom qui le prolonge, ni un littéral', async ({ app, page }) => {
    await open(app);

    await clickWord(app, 'SET SET-FLAG TO TRUE', 'SET');

    await expect(occurrenceCount(app)).toHaveText('SET : 1 occurrence');
    expect(await lit(page)).toEqual([
      { side: 'base', line: 'SET SET-FLAG TO TRUE', text: 'SET' },
      { side: 'after', line: 'SET SET-FLAG TO TRUE', text: 'SET' },
    ]);
  });

  test('un nom qui porte un marqueur :XXXXXX: compte comme un seul mot', async ({ app, page }) => {
    await open(app);

    await clickWord(app, 'MOVE :PFX:-CODE TO WS-LIB', 'CODE');

    await expect(occurrenceCount(app)).toHaveText(':PFX:-CODE : 2 occurrences, dont 1 repliée');
    await app.expandAll.click();
    expect((await lit(page)).filter(({ side }) => side === 'base')).toEqual([
      { side: 'base', line: '01  :PFX:-CODE          PIC X(4).', text: ':PFX:-CODE' },
      { side: 'base', line: 'MOVE :PFX:-CODE TO WS-LIB', text: ':PFX:-CODE' },
    ]);
  });

  test('un paragraphe allume sa définition et ses PERFORM', async ({ app, page }) => {
    await open(app);

    await clickWord(app, '1000-INIT.', '1000-INIT');

    await expect(occurrenceCount(app)).toHaveText('1000-INIT : 3 occurrences, dont 1 repliée');
    await app.expandAll.click();
    expect(await litLines(page, 'base')).toEqual(['PERFORM 1000-INIT', '1000-INIT.', 'PERFORM 1000-INIT']);
  });

  test('un clic dans un littéral, un commentaire, sur un nombre, un niveau, un motif de PIC ou dans un blanc n’allume rien', async ({
    app,
    page,
  }) => {
    await open(app);
    await app.expandAll.click();

    for (const [line, where] of [
      ["MOVE 'SET' TO WS-LIB", "'SET'"],
      ['* WS-CPT COMPTE LES APPELS', 'WS-CPT'],
      ['MOVE 42 TO WS-CPT-2', '42'],
      ['01  WS-LIB              PIC X(10).', '01'],
      ['01  WS-LIB              PIC X(10).', 'X(10)'],
      ['ADD 1 TO WS-CPT', null],
    ] as const) {
      await clickWord(app, 'MOVE :PFX:-CODE TO WS-LIB', 'WS-LIB');
      await expect(occurrenceCount(app)).toHaveText('WS-LIB : 3 occurrences');
      if (where === null) await clickBlank(app, line);
      else await clickWord(app, line, where);
      await expect(occurrenceCount(app), `${line} : ${where ?? 'blanc'}`).toHaveCount(0);
      await expect(page.locator('mark')).toHaveCount(0);
    }
  });
});

test.describe('ruban et ligne d’état', () => {
  test.use({ viewport: { width: 1400, height: 420 } });

  test('un repère gris par occurrence ; celui d’une occurrence repliée déplie sa zone et l’amène à l’écran', async ({ app }) => {
    await open(app);
    await app.unified.click();

    await clickWord(app, 'ADD 1 TO WS-CPT', 'WS-CPT');

    await expect(occurrenceMarkers(app)).toHaveCount(7);
    await expect(app.markers).toHaveCount(3);
    const folded = occurrenceMarkers(app).first();
    await expect(folded).toHaveAccessibleName("WS-CPT : occurrence 1 sur 7 · ligne 5 de l'Après · Cliquer pour y aller");
    await expect(app.line('01  WS-CPT              PIC 9(4).')).toBeHidden();

    await folded.click();

    await expect(app.line('01  WS-CPT              PIC 9(4).')).toBeInViewport();
    await expect(occurrenceCount(app)).toHaveText('WS-CPT : 7 occurrences');
  });

  test('la ligne d’état donne le nombre d’occurrences à côté de la différence sélectionnée, sans changer de hauteur', async ({ app }) => {
    await open(app);
    const height = (await app.selection.boundingBox())!.height;

    // Un clic sur un mot d'une différence sélectionne aussi la différence.
    await clickWord(app, 'ADD 1 TO WS-CPT', 'WS-CPT');

    await expect(app.selection).toHaveText("Différence 2 / 3 — modification : ligne 24 de la base → ligne 24 de l'Après");
    await expect(occurrenceCount(app)).toHaveText('WS-CPT : 7 occurrences, dont 1 repliée');
    await expect(occurrenceCount(app)).toBeVisible();
    expect((await app.selection.boundingBox())!.height).toBe(height);
    expect((await occurrenceCount(app).boundingBox())!.y).toBe((await app.selection.boundingBox())!.y);
  });
});

test.describe('effacement', () => {
  test('un autre mot remplace la mise en évidence, un clic dans un blanc l’efface', async ({ app, page }) => {
    await open(app);

    await clickWord(app, 'ADD 1 TO WS-CPT', 'WS-CPT');
    await clickWord(app, "MOVE 'SET' TO WS-LIB", 'WS-LIB');

    await expect(occurrenceCount(app)).toHaveText('WS-LIB : 3 occurrences, dont 1 repliée');
    expect(new Set((await lit(page)).map(({ text }) => text))).toEqual(new Set(['WS-LIB']));

    await clickBlank(app, 'GOBACK.');

    await expect(occurrenceCount(app)).toHaveCount(0);
    await expect(page.locator('mark')).toHaveCount(0);
  });

  test('Échap efface la mise en évidence et désélectionne la différence d’une seule pression', async ({ app, page }) => {
    await open(app);
    await clickWord(app, 'ADD 1 TO WS-CPT', 'WS-CPT');
    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('Escape');

    await expect(occurrenceCount(app)).toHaveCount(0);
    await expect(page.locator('mark')).toHaveCount(0);
    await expect(app.difference(2)).not.toHaveAttribute('aria-current', 'true');
    await expect(app.selection).toHaveText('Aucune sélection');
  });

  test('le défilement, la navigation, « Tout déplier » et le changement de vue la gardent ; un nouveau calcul l’efface', async ({ app, page }) => {
    await open(app);
    await clickWord(app, 'ADD 1 TO WS-CPT', 'WS-CPT');
    await expect(page.locator('mark')).toHaveCount(10);

    await app.line('GOBACK.').first().evaluate((line) => line.scrollIntoView({ block: 'end' }));
    await page.keyboard.press('n');
    await expect(app.difference(3)).toHaveAttribute('aria-current', 'true');
    await app.expandAll.click();
    await expect(occurrenceCount(app)).toHaveText('WS-CPT : 7 occurrences');
    await app.unified.click();
    await expect(page.locator('mark')).toHaveCount(7);
    await app.sideBySide.click();
    await expect(page.locator('mark')).toHaveCount(10);
    await expect(occurrenceCount(app)).toHaveText('WS-CPT : 7 occurrences');

    await app.ignoreCase.click();

    await expect(app.difference(1)).toBeVisible();
    await expect(occurrenceCount(app)).toHaveCount(0);
    await expect(page.locator('mark')).toHaveCount(0);
  });
});

test('un mot changé garde son surlignage rouge ou vert quand il est aussi une occurrence', async ({ app, page }) => {
  await open(app);
  const removed = app.line('MOVE 42 TO WS-CPT-2').getByRole('deletion');
  const added = app.line('MOVE 42 TO WS-CPT').getByRole('insertion');
  // Le pointeur hors du diff : un mot changé survolé s'éclaircit.
  const painted = async (word: Locator) => {
    await page.mouse.move(0, 0);
    return hex(await paintedBackground(page, (await word.boundingBox())!));
  };
  const red = await painted(removed);
  const green = await painted(added);

  await clickWord(app, 'ADD 1 TO WS-CPT', 'WS-CPT');
  await expect(added.locator('mark')).toHaveText('WS-CPT');
  expect(await painted(added)).toBe(green);

  await clickWord(app, 'MOVE 42 TO WS-CPT-2', 'WS-CPT-2');
  await expect(removed.locator('mark')).toHaveText('WS-CPT-2');
  expect(await painted(removed)).toBe(red);
});
