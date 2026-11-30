// La vue unifiée du diff net : les lignes de la base reconstituée et de l'Après dans une seule colonne,
// chaque différence montrant ses lignes `−` puis ses lignes `+`. Et la copie du diff net en diff unifié.

import type { Locator } from '@playwright/test';
import { PGM0, PGM0_LINES, insertBefore, replaceLine, text } from '../cobol/pgm0.ts';
import { syntheticChangeSet } from '../cobol/volume.ts';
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

/**
 * La boîte d'un élément, une fois affiché. Juste après une bascule, les tranches du nouveau document
 * (`content-visibility: auto`) n'ont pas encore de boîte tant que le navigateur ne les a pas peintes.
 */
async function box(element: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  await expect(element).toBeVisible();
  return (await element.boundingBox())!;
}

/** Les numéros affichés en face d'une ligne de la vue unifiée : celui de la base, puis celui de l'Après. */
async function lineNumbers(app: NetDiffPage, line: Locator): Promise<[base: string, after: string]> {
  const { x, y: top, width, height } = await box(line);
  const ch = width / 69;
  const y = top + height / 2;
  return [await app.lineNumberLeftOf(x - 6 * ch, y), await app.lineNumberLeftOf(x, y)];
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

  test('elle garde la sélection, les zones dépliées à la main et « Tout déplier »', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, E010);
    await app.line("MOVE 'E010' TO WS-ERR").click();
    await app.folds.first().click();
    const description = "Différence 1 / 1 — modification : ligne 15 de la base → ligne 15 de l'Après";
    const lastFold = '⋯ 3 lignes inchangées · base 21–23 · Après 21–23 — cliquer pour déplier';

    await app.unified.click();

    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.selection).toHaveText(description);
    await expect(app.line('1000-INIT.')).toBeVisible();
    await expect(app.folds).toHaveText([lastFold]);

    await app.expandAll.click();
    await app.sideBySide.click();

    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.selection).toHaveText(description);
    await expect(app.folds).toHaveCount(0);

    await app.expandAll.click();

    await expect(app.folds).toHaveCount(2);
  });

  test('elle garde en haut de l’écran la ligne qui y était', async ({ app }) => {
    // Les modifications occupent une rangée côte à côte, deux en vue unifiée : sans précaution, la
    // bascule décalerait le texte d'autant de rangées qu'il y a de modifications au-dessus.
    const changeSet = syntheticChangeSet(3000, 10);
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect(app.difference(changeSet.differences)).toBeAttached();
    await app.expandAll.click();
    const line = app.line('P00205-TRAITER.').last();
    await line.evaluate((element) => element.scrollIntoView({ block: 'start' }));
    const { y: top } = await box(line);

    await app.unified.click();
    expect((await box(line)).y).toBe(top);

    await app.sideBySide.click();
    expect((await box(line)).y).toBe(top);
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
    const boxes = await Promise.all(lines.map(box));
    // Une seule colonne, des rangées consécutives : les deux lignes de la base, puis les deux de l'Après.
    expect(boxes.map((box) => box.x)).toEqual(boxes.map(() => boxes[0]!.x));
    expect(boxes.map((box) => box.y - boxes[0]!.y)).toEqual([0, 20, 40, 60]);
    expect(await box(app.difference(1))).toMatchObject({ y: boxes[0]!.y, height: 80 });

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
    const frame = await box(difference);
    const line = await box(app.line('END-IF'));

    expect((await app.frames(difference)).base).toEqual({
      style: 'solid',
      width: '1px',
      color: cssColor('#6ea8ff'),
      height: '80px',
    });
    // Au milieu de la différence, là où passerait une liaison, le bleu de la modification ne se trouve
    // qu'aux deux bords du cadre : avant les numéros de ligne, et à la fin du code.
    const left = frame.x + 16;
    const right = line.x + line.width - 1;
    const middle = (await pixels(page, frame.x, frame.y + frame.height / 2 - 1, Math.ceil(frame.width), 1))[0]!;
    const blue = middle.flatMap((color, x) => (near(color, rgb('#6ea8ff')) ? [Math.floor(frame.x) + x] : []));
    expect(blue.length).toBeGreaterThan(0);
    for (const x of blue) expect(Math.abs(x - left) <= 1 || Math.abs(x - right) <= 1).toBe(true);
    expect(blue.some((x) => Math.abs(x - left) <= 1)).toBe(true);
    expect(blue.some((x) => Math.abs(x - right) <= 1)).toBe(true);
  });

  test('un clic sélectionne toute la différence : un cadre de 2 px autour de toutes ses lignes', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, TWO_TO_TWO);
    await app.unified.click();

    await app.line('PERFORM 9100-ERREUR').click();

    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.selection).toHaveText(
      "Différence 1 / 1 — modification : lignes 15 à 16 de la base → lignes 15 à 16 de l'Après",
    );
    expect((await app.frames(app.difference(1))).base).toEqual({
      style: 'solid',
      width: '2px',
      color: cssColor('#f4f6fa'),
      height: '80px',
    });
  });

  test('le cadre d’un ajout est plein : il n’y a pas de côté vide', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, text(insertBefore(14, "              MOVE 'E000' TO WS-ERR")));
    await app.unified.click();

    expect((await app.frames(app.difference(1))).base).toMatchObject({ style: 'solid', color: cssColor('#4cc276') });
  });
});

test.describe('copie en diff unifié', () => {
  // Les textes attendus sont ceux de `git diff -U3` sur les mêmes Avant et Après, aux en-têtes près.
  test.beforeEach(async ({ context }) => {
    // Lire le presse-papiers demande une permission. L'écriture, sur un clic, n'en demande pas dans
    // Chrome et Edge ; mais accorder une permission à Playwright refuse toutes les autres.
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  });

  test('« Copier en diff unifié » copie le texte brut du diff net : lignes − puis +, avec 3 lignes de contexte', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, TWO_TO_TWO);

    await app.copyUnified.click();

    await expect(app.diff.getByRole('status').filter({ hasText: 'copié' })).toHaveText(
      'Diff net copié en diff unifié (texte brut).',
    );
    expect(await app.clipboard()).toBe(
      text([
        '--- base reconstituée',
        '+++ Après',
        '@@ -12,8 +12,8 @@',
        '       *',
        '        2000-TRAITER.',
        '            IF WS-CODE = SPACES',
        "-              MOVE 'E001' TO WS-ERR",
        '-              PERFORM 9000-ERREUR',
        "+              MOVE 'E010' TO WS-ERR",
        '+              PERFORM 9100-ERREUR',
        '            END-IF',
        '            ADD 1 TO WS-CPT',
        '            .',
      ]),
    );
  });

  test('des différences séparées par 6 lignes inchangées au plus partagent un bloc, les autres ont chacune le leur', async ({
    app,
  }) => {
    const after: string[] = [...PGM0_LINES];
    after[2] = '           PERFORM 1000-INITIALISER';
    after[9] = '           MOVE ZERO TO WS-TOTAL';
    after[17] = '           ADD 2 TO WS-CPT';
    await app.open();
    // Lignes 3 et 10 modifiées : 6 lignes entre elles. Ligne 18 : 7 lignes après la ligne 10.
    await app.pasteChangeSet(PGM0, text(after));

    await app.copyUnified.click();

    await expect(app.diff.getByText('Diff net copié en diff unifié (texte brut).')).toBeVisible();
    expect(await app.clipboard()).toBe(
      text([
        '--- base reconstituée',
        '+++ Après',
        '@@ -1,13 +1,13 @@',
        '        PROCEDURE DIVISION.',
        '        0000-PRINCIPAL.',
        '-           PERFORM 1000-INIT',
        '+           PERFORM 1000-INITIALISER',
        '            PERFORM 2000-TRAITER',
        '            GOBACK',
        '            .',
        '       *',
        '        1000-INIT.',
        '            MOVE SPACES TO WS-LIB',
        '-           MOVE ZERO TO WS-CPT',
        '+           MOVE ZERO TO WS-TOTAL',
        '            .',
        '       *',
        '        2000-TRAITER.',
        '@@ -15,7 +15,7 @@',
        "               MOVE 'E001' TO WS-ERR",
        '               PERFORM 9000-ERREUR',
        '            END-IF',
        '-           ADD 1 TO WS-CPT',
        '+           ADD 2 TO WS-CPT',
        '            .',
        '       *',
        '        9000-ERREUR.',
      ]),
    );
  });

  test('une source créée par le Work Item, d’Avant vide : la base n’a aucune ligne', async ({ app }) => {
    await app.open();
    await app.paste(app.after, text([PGM0_LINES[0]]));
    await expect(app.difference(1)).toBeVisible();

    await app.copyUnified.click();

    await expect(app.diff.getByText('Diff net copié en diff unifié (texte brut).')).toBeVisible();
    expect(await app.clipboard()).toBe(
      text(['--- base reconstituée', '+++ Après', '@@ -0,0 +1 @@', '+       PROCEDURE DIVISION.']),
    );
  });

  test('ni la zone de séquence, ni la zone 73-80, ni les blancs de fin ne sont copiés, comme à l’écran', async ({ app }) => {
    const numbered = (line: string, n: number) => `${String(n * 100).padStart(6, '0')}${line.slice(6).padEnd(66)}PGM0    `;
    await app.open();
    await app.pasteChangeSet(
      text(PGM0_LINES.map(numbered)),
      text(replaceLine(14, "              MOVE 'E010' TO WS-ERR").map(numbered)),
    );

    await app.copyUnified.click();

    await expect(app.diff.getByText('Diff net copié en diff unifié (texte brut).')).toBeVisible();
    expect(await app.clipboard()).toBe(
      text([
        '--- base reconstituée',
        '+++ Après',
        '@@ -12,7 +12,7 @@',
        '       *',
        '        2000-TRAITER.',
        '            IF WS-CODE = SPACES',
        "-              MOVE 'E001' TO WS-ERR",
        "+              MOVE 'E010' TO WS-ERR",
        '               PERFORM 9000-ERREUR',
        '            END-IF',
        '            ADD 1 TO WS-CPT',
      ]),
    );
  });

  test('si le navigateur refuse l’écriture dans le presse-papiers, un message le dit', async ({ app, context }) => {
    await context.clearPermissions();
    await context.grantPermissions(['clipboard-read']);
    await app.open();
    await app.pasteChangeSet(PGM0, E010);

    await app.copyUnified.click();

    await expect(app.diff.getByText('Copie impossible dans ce navigateur.')).toBeVisible();
  });

  test('sans différence, il n’y a rien à copier', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, PGM0);
    await expect(app.selection).toHaveText('Aucune différence');

    await expect(app.copyUnified).toBeDisabled();
  });
});
