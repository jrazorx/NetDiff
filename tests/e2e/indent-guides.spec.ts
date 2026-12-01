// Les guides d'indentation (spec #20, stories 38 à 43) : de petites barres verticales tous les 3
// caractères à partir de la Colonne B (colonnes 12, 15, 18…), dessinées seulement dans les blancs en tête
// de ligne. Un guide en colonne c se dessine sur une ligne dont le premier caractère non blanc des
// colonnes 8 à 72 est à droite de c ; la colonne 7 (`D`, `*`, `-`) ne compte pas. Une ligne blanche prend
// l'indentation la plus grande de ses deux voisines non blanches les plus proches, ou celle de sa seule
// voisine en début ou en fin de source. Les traits des colonnes 8, 12 et 72 restent ; un guide qui tombe
// sur l'un d'eux s'y confond.
//
// Ce que le relecteur voit : les traits verticaux peints dans chaque cellule de code (pixels.ts).

import type { Page } from '@playwright/test';
import { PGM0, PGM0_LINES, text as pgm0Text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';
import { hex, near, pixels, rgb, type Rgb } from './pixels.ts';

/** Une ligne dont le texte commence en colonne `column`, colonne 7 à blanc. */
const at = (column: number, text: string) => `${' '.repeat(column - 1)}${text}`;

/** Une ligne dont la colonne 7 porte `indicator`, et dont le texte, s'il y en a, commence en colonne `column`. */
const marked = (indicator: string, column = 8, text = '') => `      ${indicator}${' '.repeat(column - 8)}${text}`.trimEnd();

/**
 * La source synthétique : un commentaire, un paragraphe en zone A, un `IF` en Colonne B, des imbrications
 * en 15, 18 et 21, une ligne `D`, des lignes blanches en tête, au milieu et en fin de source.
 */
const BEFORE = [
  marked('*'),
  marked('*', 18, 'PROGRAMME FICTIF'),
  at(8, 'PROCEDURE DIVISION.'),
  at(8, '1000-TRAITER.'),
  at(12, 'IF WS-CODE = SPACES'),
  at(15, 'IF WS-CPT > 0'),
  at(18, 'MOVE 1 TO WS-RC'),
  '',
  at(21, 'MOVE 2 TO WS-RS'),
  marked('D', 18, 'DISPLAY WS-RC'),
  at(15, 'END-IF'),
  ' '.repeat(30),
  at(12, 'END-IF'),
  at(12, '.'),
  at(8, '9000-FIN.'),
  at(12, 'IF WS-RC > 0'),
  at(18, 'DISPLAY WS-RS'),
  '',
  marked('*'),
];

/**
 * L'Après : `MOVE 2` devient `MOVE 3` (une modification), `ADD 1` s'ajoute sous la ligne `D`, et
 * `DISPLAY WS-RS` disparaît (une suppression), ce qui change les guides des lignes blanches qui la
 * suivaient, de ce côté seulement.
 */
const AFTER = [
  ...BEFORE.slice(0, 8),
  at(21, 'MOVE 3 TO WS-RS'),
  BEFORE[9]!,
  at(21, 'ADD 1 TO WS-RS'),
  ...BEFORE.slice(10, 16),
  ...BEFORE.slice(17),
];

const text = (lines: readonly string[]) => lines.map((line) => `${line}\n`).join('');

/** Les colonnes des guides d'une ligne, au réglage par défaut : un guide tous les 3 caractères à partir de la colonne 12. */
type Guides = readonly number[];

/** Côte à côte, tout déplié : les guides de chaque rangée, côté base et côté Après ; null pour une ligne de remplissage. */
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

/** Un trait vertical peint dans une rangée : la colonne à gauche de laquelle il passe, sa largeur et sa couleur. */
interface Stroke {
  readonly column: number;
  readonly width: number;
  readonly color: string;
}

/** Une capture des rangées du diff, et la géométrie des cellules de code. */
interface Rows {
  readonly image: Rgb[][];
  /** L'abscisse du pixel de gauche de la capture, qui commence en haut de la première rangée. */
  readonly left: number;
  /** L'abscisse du bord gauche de chaque cellule de code d'une rangée, de gauche à droite. */
  readonly cells: readonly number[];
  /** La largeur d'un caractère. */
  readonly ch: number;
}

/**
 * Capture les `count` premières rangées du diff, dans chaque cellule de code d'une rangée. La ligne
 * `landmark`, dont le texte est unique dans chaque cellule, est sur la rangée `row` : elle donne la place
 * des cellules.
 */
async function captureRows(app: NetDiffPage, page: Page, landmark: string, row: number, count: number): Promise<Rows> {
  const boxes = await Promise.all((await app.line(landmark).all()).map((line) => line.boundingBox()));
  const cells = boxes.map((box) => box!.x);
  const { y, width, height } = boxes[0]!;
  expect(height).toBe(20);
  const left = Math.floor(cells[0]!);
  const top = Math.round(y) - row * 20;
  expect(top + count * 20, 'toutes les rangées sont à l’écran').toBeLessThanOrEqual(page.viewportSize()!.height);
  const image = await pixels(page, left, top, Math.ceil(cells.at(-1)! + width) - left, count * 20);
  return { image, left, cells, ch: width / 69 };
}

/**
 * Les traits verticaux peints dans une cellule de code, de la colonne 8 à la fin de la colonne 72, sur une
 * ligne de pixels prise 1 px sous le haut de la rangée : au-dessus des lettres et du fond des mots changés,
 * et sous le bord des cadres des différences. Un trait est une suite de pixels qui diffèrent du fond de la
 * cellule, la couleur la plus fréquente de cette ligne de pixels. Le code commence 2ch après le bord de la
 * cellule : la colonne c commence à (c - 5)ch, et le trait d'une colonne passe dans le pixel qui la précède.
 */
function strokes({ image, left, cells, ch }: Rows, row: number, cell: number): Stroke[] {
  const x0 = cells[cell]!;
  const from = Math.floor(x0 + 3 * ch - 3) - left;
  const line = image[row * 20 + 1]!.slice(from, Math.floor(x0 + 68 * ch + 3) - left);
  const counts = new Map<string, number>();
  for (const color of line) counts.set(hex(color), (counts.get(hex(color)) ?? 0) + 1);
  const background = rgb([...counts].sort((a, b) => b[1] - a[1])[0]![0]);
  const found: Stroke[] = [];
  for (let i = 0; i < line.length; i++) {
    if (near(line[i]!, background)) continue;
    let end = i;
    while (end + 1 < line.length && !near(line[end + 1]!, background)) end++;
    // Le milieu du trait, en pixels de la page.
    const x = left + from + (i + end + 1) / 2;
    found.push({ column: Math.round((x + 0.5 - x0) / ch) + 5, width: end - i + 1, color: hex(line[i]!) });
    i = end;
  }
  return found;
}

/**
 * Les traits attendus dans une cellule : les repères des colonnes 8 et 12, toujours là, les guides, dont
 * celui de la colonne 12 se confond avec son repère, et le repère de la fin de la colonne 72, qui passe
 * avant la colonne 73.
 */
const painted = (guides: Guides) => [...new Set([8, 12, ...guides])].sort((a, b) => a - b).concat(73);

/**
 * Vérifie chaque cellule de chaque rangée : ses traits sont aux colonnes attendues, chacun large d'un
 * pixel, et celui de la colonne 12 a la couleur de celui de la colonne 8, guide ou pas : un guide s'y confond.
 */
function expectGuides(rows: Rows, expected: readonly (readonly (Guides | null)[])[]): void {
  const actual = expected.map((cells, row) => cells.map((guides, cell) => (guides === null ? null : strokes(rows, row, cell))));
  expect(actual.map((cells) => cells.map((found) => found && found.map(({ column }) => column)))).toEqual(
    expected.map((cells) => cells.map((guides) => guides && painted(guides))),
  );
  for (const found of actual.flat()) {
    if (!found) continue;
    expect(found.map(({ width }) => width)).toEqual(found.map(() => 1));
    expect(found.find(({ column }) => column === 12)!.color).toBe(found.find(({ column }) => column === 8)!.color);
  }
}

test.use({ viewport: { width: 1600, height: 1200 } });

test('côte à côte, chaque ligne a ses guides des deux côtés, différences comprises', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await app.expandAll.click();
  await page.mouse.move(0, 0);

  // Le commentaire est sur la deuxième rangée, des deux côtés.
  expectGuides(await captureRows(app, page, '* PROGRAMME FICTIF', 1, SIDE_BY_SIDE.length), SIDE_BY_SIDE);
});

test('en vue unifiée, chaque ligne a ses guides, différences comprises', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await app.unified.click();
  await app.expandAll.click();
  await page.mouse.move(0, 0);

  expectGuides(await captureRows(app, page, '* PROGRAMME FICTIF', 1, UNIFIED.length), UNIFIED);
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
  expectGuides(await captureRows(app, page, "DISPLAY 'TRACE'", 0, 1), [[[12, 15], null]]);
});
