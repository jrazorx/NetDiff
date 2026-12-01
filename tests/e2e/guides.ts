// Les guides d'indentation tels que le relecteur les voit : les traits verticaux peints dans chaque cellule
// de code (pixels.ts), sur une source synthétique qui couvre leurs règles. Partagé par les tests des guides
// (indent-guides.spec.ts) et ceux du réglage retenu dans l'adresse (settings.spec.ts).

import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures.ts';
import { hex, near, pixels, rgb, type Rgb } from './pixels.ts';

/** Une ligne dont le texte commence en colonne `column`, colonne 7 à blanc. */
export const at = (column: number, text: string) => `${' '.repeat(column - 1)}${text}`;

/** Une ligne dont la colonne 7 porte `indicator`, et dont le texte, s'il y en a, commence en colonne `column`. */
const marked = (indicator: string, column = 8, text = '') => `      ${indicator}${' '.repeat(column - 8)}${text}`.trimEnd();

/**
 * La source synthétique : un commentaire, un paragraphe en zone A, un `IF` en Colonne B, des imbrications
 * en 15, 18 et 21, une ligne `D`, des lignes blanches en tête, au milieu et en fin de source.
 */
export const BEFORE = [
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
export const AFTER = [
  ...BEFORE.slice(0, 8),
  at(21, 'MOVE 3 TO WS-RS'),
  BEFORE[9]!,
  at(21, 'ADD 1 TO WS-RS'),
  ...BEFORE.slice(10, 16),
  ...BEFORE.slice(17),
];

export const text = (lines: readonly string[]) => lines.map((line) => `${line}\n`).join('');

/** Les colonnes des guides d'une ligne. */
export type Guides = readonly number[];

/** Un trait vertical peint dans une rangée : la colonne à gauche de laquelle il passe, sa largeur et sa couleur. */
interface Stroke {
  readonly column: number;
  readonly width: number;
  readonly color: string;
}

/** Une capture des rangées du diff, et la géométrie des cellules de code. */
export interface Rows {
  readonly image: Rgb[][];
  /** L'abscisse du pixel de gauche de la capture, qui commence en haut de la première rangée. */
  readonly left: number;
  /** L'abscisse du bord gauche de chaque cellule de code d'une rangée, de gauche à droite. */
  readonly cells: readonly number[];
  /** La largeur d'un caractère. */
  readonly ch: number;
}

/**
 * Capture les `count` premières rangées d'un diff, dans chaque cellule de code d'une rangée. Les lignes
 * `landmark`, une par cellule, sont sur la rangée `row` : elles donnent la place des cellules.
 */
export async function captureRows(page: Page, landmark: Locator, row: number, count: number): Promise<Rows> {
  const boxes = await Promise.all((await landmark.all()).map((line) => line.boundingBox()));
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
 * ceux des colonnes 8 et 12 se confondent avec leur repère, et le repère de la fin de la colonne 72, qui
 * passe avant la colonne 73.
 */
const painted = (guides: Guides) => [...new Set([8, 12, ...guides])].sort((a, b) => a - b).concat(73);

/**
 * Vérifie chaque cellule de chaque rangée : ses traits sont aux colonnes attendues, chacun large d'un
 * pixel, et celui de la colonne 12 a la couleur de celui de la colonne 8, guide ou pas : un guide s'y confond.
 * `null` : une ligne de remplissage, sans cellule de code.
 */
export function expectGuides(rows: Rows, expected: readonly (readonly (Guides | null)[])[]): void {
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
