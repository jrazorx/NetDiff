// Les guides d'indentation (spec #20, stories 38 à 43) : de petites barres verticales tous les 3
// caractères à partir de la Colonne B (colonnes 12, 15, 18…), dessinées seulement dans les blancs en tête
// de ligne. Un guide en colonne c se dessine sur une ligne dont le premier caractère non blanc des
// colonnes 8 à 72 est à droite de c ; la colonne 7 (`D`, `*`, `-`) ne compte pas. Une ligne blanche prend
// l'indentation la plus grande de ses deux voisines non blanches les plus proches, ou celle de sa seule
// voisine en début ou en fin de source. Les traits des colonnes 8, 12 et 72 restent ; un guide qui tombe
// sur l'un d'eux s'y confond.
//
// Ce que le relecteur voit : les traits verticaux peints dans chaque cellule de code (guides.ts).

import { PGM0, PGM0_LINES, text as pgm0Text } from '../cobol/pgm0.ts';
import { expect, OUTLINE_WIDTH, test, type NetDiffPage } from './fixtures.ts';
import { AFTER, at, BEFORE, captureRows, expectGuides, text, type Guides } from './guides.ts';

/**
 * Côte à côte, tout déplié, au réglage par défaut (un guide tous les 3 caractères à partir de la colonne 12) :
 * les guides de chaque rangée, côté base et côté Après ; null pour une ligne de remplissage.
 */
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

// Un écran large : les deux colonnes du côte à côte tiennent en entier entre le panneau ouvert et l'outline
// (ADR-0006, ADR-0008), avec les guides de chaque côté.
test.use({ viewport: { width: 1600 + OUTLINE_WIDTH, height: 1200 } });

test('côte à côte, chaque ligne a ses guides des deux côtés, différences comprises', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await app.expandAll.click();
  await page.mouse.move(0, 0);

  // Le commentaire est sur la deuxième rangée, des deux côtés.
  expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, SIDE_BY_SIDE.length), SIDE_BY_SIDE);
});

test('en vue unifiée, chaque ligne a ses guides, différences comprises', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await app.unified.click();
  await app.expandAll.click();
  await page.mouse.move(0, 0);

  expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, UNIFIED.length), UNIFIED);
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
  expectGuides(await captureRows(page, app.line("DISPLAY 'TRACE'"), 0, 1), [[[12, 15], null]]);
});

// Le réglage (stories 44 à 46) : le pas et la colonne du premier guide, ou « Aucun guide », dans l'encadré
// qu'ouvre ⚙. Il s'applique aussitôt au diff affiché, sans le reconstruire.

/**
 * Côte à côte, tout déplié, les neuf premières rangées, avec un guide tous les 2 caractères à partir de la
 * colonne 10 : les mêmes des deux côtés. Le guide de la colonne 10 passe entre les repères 8 et 12.
 */
const TEN_TWO: readonly (readonly [Guides, Guides])[] = [
  [[10, 12, 14, 16], [10, 12, 14, 16]], // ligne blanche en tête de source, indentée comme le commentaire
  [[10, 12, 14, 16], [10, 12, 14, 16]], // commentaire en colonne 18
  [[], []], // PROCEDURE DIVISION.
  [[], []], // paragraphe en zone A
  [[10], [10]], // IF en Colonne B
  [[10, 12, 14], [10, 12, 14]], // imbrication en 15
  [[10, 12, 14, 16], [10, 12, 14, 16]], // imbrication en 18
  [[10, 12, 14, 16, 18, 20], [10, 12, 14, 16, 18, 20]], // ligne blanche entre 18 et 21
  [[10, 12, 14, 16, 18, 20], [10, 12, 14, 16, 18, 20]], // la modification, en colonne 21
];

/** Les mêmes rangées, sans aucun guide : seuls les repères des colonnes 8, 12 et 72. */
const NONE: readonly (readonly [Guides, Guides])[] = TEN_TWO.map(() => [[], []]);

/** Les mêmes rangées, au réglage par défaut. */
const DEFAULT = SIDE_BY_SIDE.slice(0, TEN_TWO.length);

test.describe('réglage des guides', () => {
  test.beforeEach(async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(BEFORE), text(AFTER));
    await app.expandAll.click();
    await page.mouse.move(0, 0);
  });

  /** La première différence affichée, et de quoi savoir si elle est toujours dans le document. */
  const watch = async (app: NetDiffPage) => {
    const element = await app.difference(1).elementHandle();
    return () => element!.evaluate((difference) => difference.isConnected);
  };

  test('⚙ ouvre l’encadré ; changer le pas et la colonne de départ redessine aussitôt les guides, sans reconstruire le diff', async ({
    app,
    page,
  }) => {
    const kept = await watch(app);

    await app.openSettings();

    await expect(app.settings).toContainText("Guides d'indentation : tous les");
    await expect(app.settings).toContainText('caractères à partir de la colonne');
    await expect(app.guideStep).toHaveValue('3');
    await expect(app.guideStart).toHaveValue('12');
    await expect(app.noGuides).not.toBeChecked();

    await app.guideStep.fill('2');
    await app.guideStart.fill('10');

    // L'encadré reste ouvert, sans cacher le diff : le relecteur juge le résultat tout de suite.
    await expect(app.settings).toBeVisible();
    expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, TEN_TWO.length), TEN_TWO);
    expect(await kept()).toBe(true);
  });
  test('« Aucun guide » retire les guides, sans reconstruire le diff ; décocher rend ceux d’avant', async ({ app, page }) => {
    const kept = await watch(app);
    await app.openSettings();
    await app.guideStep.fill('2');
    await app.guideStart.fill('10');

    await app.noGuides.check();

    // Les repères des colonnes 8, 12 et 72 restent.
    expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, NONE.length), NONE);
    await expect(app.guideStep).toBeDisabled();
    await expect(app.guideStart).toBeDisabled();

    await app.noGuides.uncheck();

    expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, TEN_TWO.length), TEN_TWO);
    expect(await kept()).toBe(true);
  });

  test('une valeur hors bornes est refusée, et l’ancienne gardée : le pas de 1 à 12, la colonne de départ de 8 à 72', async ({
    app,
    page,
  }) => {
    await app.openSettings();

    for (const [field, value] of [
      [app.guideStep, '13'],
      [app.guideStep, '0'],
      [app.guideStep, '2.5'],
      [app.guideStart, '7'],
      [app.guideStart, '73'],
      [app.guideStart, ''],
    ] as const) {
      await field.fill(value);
      // Marquée tant qu'on reste dans le champ…
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, DEFAULT.length), DEFAULT);
      // … puis le champ reprend l'ancienne valeur.
      await field.press('Enter');
      await expect(app.guideStep).toHaveValue('3');
      await expect(app.guideStart).toHaveValue('12');
      await expect(field).toHaveAttribute('aria-invalid', 'false');
    }

    // Les bornes elles-mêmes sont acceptées.
    await app.guideStep.fill('12');
    await app.guideStart.fill('8');
    await app.guideStep.fill('1');
    await app.guideStart.fill('72');
    await expect(app.guideStep).toHaveAttribute('aria-invalid', 'false');
    await expect(app.guideStart).toHaveAttribute('aria-invalid', 'false');
    expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, NONE.length), NONE);
  });
  test('Échap ferme l’encadré sans désélectionner la différence du diff net, et le focus revient sur ⚙', async ({ app, page }) => {
    await app.line('MOVE 3 TO WS-RS').click();
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');

    // Juste ouvert, le focus sur ⚙…
    await app.openSettings();
    await page.keyboard.press('Escape');
    await expect(app.settings).toBeHidden();
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');

    // … ou dans un champ.
    await app.openSettings();
    await app.guideStep.focus();
    await page.keyboard.press('Escape');
    await expect(app.settings).toBeHidden();
    await expect(app.settingsButton).toBeFocused();
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');

    // Encadré fermé, Échap désélectionne, comme avant.
    await page.keyboard.press('Escape');
    await expect(app.difference(1)).not.toHaveAttribute('aria-current', 'true');
  });
});
