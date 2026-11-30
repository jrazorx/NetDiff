// La vue unifiée du diff net : les lignes de la base reconstituée et de l'Après dans une seule colonne,
// chaque différence montrant ses lignes `−` puis ses lignes `+`.

import type { Locator } from '@playwright/test';
import { PGM0, PGM0_LINES, insertBefore, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';
import { cssColor, near, pixels, rgb } from './pixels.ts';

/** PGM0 dont le change set remplace `MOVE 'E001'` (ligne 15) par `MOVE 'E010'`. */
const E010 = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

/** PGM0 dont le change set remplace les lignes 15 et 16 par deux autres lignes. */
const TWO_TO_TWO = text([
  ...PGM0_LINES.slice(0, 14),
  "              MOVE 'E010' TO WS-ERR",
  '              PERFORM 9100-ERREUR',
  ...PGM0_LINES.slice(16),
]);

/** Les numéros affichés en face d'une ligne de la vue unifiée : celui de la base, puis celui de l'Après. */
async function lineNumbers(app: NetDiffPage, line: Locator): Promise<[base: string, after: string]> {
  const box = (await line.boundingBox())!;
  const ch = box.width / 69;
  const y = box.y + box.height / 2;
  return [await app.lineNumberLeftOf(box.x - 6 * ch, y), await app.lineNumberLeftOf(box.x, y)];
}

test.describe('bascule', () => {
  test('la vue côte à côte est la vue par défaut ; un bouton passe en vue unifiée, un autre y revient', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    await expect(app.sideBySide).toHaveAttribute('aria-pressed', 'true');
    await expect(app.unified).toHaveAttribute('aria-pressed', 'false');
    await expect(app.line('ADD 1 TO WS-CPT')).toHaveCount(2);

    await app.unified.click();

    await expect(app.unified).toHaveAttribute('aria-pressed', 'true');
    await expect(app.sideBySide).toHaveAttribute('aria-pressed', 'false');
    // Une ligne inchangée n'y apparaît qu'une fois.
    await expect(app.line('ADD 1 TO WS-CPT')).toHaveCount(1);

    await app.sideBySide.click();

    await expect(app.sideBySide).toHaveAttribute('aria-pressed', 'true');
    await expect(app.line('ADD 1 TO WS-CPT')).toHaveCount(2);
  });
});

test.describe('différences', () => {
  test('une différence montre ses lignes − puis ses lignes +, chacune avec son seul numéro', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, TWO_TO_TWO);
    await app.unified.click();

    const lines = [
      app.line("MOVE 'E001' TO WS-ERR"),
      app.line('PERFORM 9000-ERREUR'),
      app.line("MOVE 'E010' TO WS-ERR"),
      app.line('PERFORM 9100-ERREUR'),
    ];
    const boxes = await Promise.all(lines.map(async (line) => (await line.boundingBox())!));
    // Une seule colonne, des rangées consécutives : les deux lignes de la base, puis les deux de l'Après.
    expect(boxes.map((box) => box.x)).toEqual(boxes.map(() => boxes[0]!.x));
    expect(boxes.map((box) => box.y - boxes[0]!.y)).toEqual([0, 20, 40, 60]);
    expect(await app.difference(1).boundingBox()).toMatchObject({ y: boxes[0]!.y, height: 80 });

    const signs = await Promise.all(lines.map((line) => line.evaluate((e) => getComputedStyle(e, '::before').content)));
    expect(signs).toEqual(['"−"', '"−"', '"+"', '"+"']);
    expect(await lineNumbers(app, lines[0]!)).toEqual(['15', '']);
    expect(await lineNumbers(app, lines[1]!)).toEqual(['16', '']);
    expect(await lineNumbers(app, lines[2]!)).toEqual(['', '15']);
    expect(await lineNumbers(app, lines[3]!)).toEqual(['', '16']);
    // Une ligne inchangée porte ses deux numéros.
    expect(await lineNumbers(app, app.line('END-IF'))).toEqual(['17', '17']);
  });

  test('les lignes − sont sur fond rouge et les lignes + sur fond vert, même dans une modification', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, TWO_TO_TWO);
    await app.unified.click();

    const background = (line: Locator) => line.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await background(app.line("MOVE 'E001' TO WS-ERR"))).toBe(cssColor('#3b1c21'));
    expect(await background(app.line('PERFORM 9100-ERREUR'))).toBe(cssColor('#16301f'));
  });

  test('un seul cadre entoure toute la différence, aux couleurs de son type, et aucune liaison ne la traverse', async ({
    app,
    page,
  }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, TWO_TO_TWO);
    await app.unified.click();
    const difference = app.difference(1);
    const box = (await difference.boundingBox())!;
    const line = (await app.line('END-IF').boundingBox())!;

    expect((await app.frames(difference)).base).toEqual({
      style: 'solid',
      width: '1px',
      color: cssColor('#6ea8ff'),
      height: '80px',
    });
    // Au milieu de la différence, là où passerait une liaison, le bleu de la modification ne se trouve
    // qu'aux deux bords du cadre : avant les numéros de ligne, et à la fin du code.
    const left = box.x + 16;
    const right = line.x + line.width - 1;
    const middle = (await pixels(page, box.x, box.y + box.height / 2 - 1, Math.ceil(box.width), 1))[0]!;
    const blue = middle.flatMap((color, x) => (near(color, rgb('#6ea8ff')) ? [Math.floor(box.x) + x] : []));
    expect(blue.length).toBeGreaterThan(0);
    for (const x of blue) expect(Math.abs(x - left) <= 1 || Math.abs(x - right) <= 1).toBe(true);
    expect(blue.some((x) => Math.abs(x - left) <= 1)).toBe(true);
    expect(blue.some((x) => Math.abs(x - right) <= 1)).toBe(true);
  });

  test('le cadre d’un ajout est plein : il n’y a pas de côté vide', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, text(insertBefore(14, "              MOVE 'E000' TO WS-ERR")));
    await app.unified.click();

    expect((await app.frames(app.difference(1))).base).toMatchObject({ style: 'solid', color: cssColor('#4cc276') });
  });
});
