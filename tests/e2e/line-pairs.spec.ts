// Les lignes appariées dans une différence et le surlignage par mots entiers (ADR-0005), tels que les
// voit le relecteur : la présentation « Bloc + paires » du prototype d'affichage.

import type { Locator } from '@playwright/test';
import { pgmfact1 } from '../cobol/pgmfact1.ts';
import { expect, OUTLINE_WIDTH, test } from './fixtures.ts';
import { cssColor, near, pixels, rgb } from './pixels.ts';

// La largeur par défaut (1 280 px), plus la colonne de l'outline (ADR-0008) : la colonne du diff garde la
// largeur où les lignes de l'Après se lisent.
test.use({ viewport: { width: 1280 + OUTLINE_WIDTH, height: 720 } });

/** Une ligne D insérée au-dessus d'un MOVE modifié : 1 ligne ajoutée, puis 1 modifiée. */
const DEBUG_LINE_ABOVE_MOVE = {
  before: pgmfact1(['     move ws-mt-ht to ws-edit-mt']),
  after: pgmfact1(["D    display 'p0420 mt-ht=' ws-mt-ht", '     move ws-mt-ht to ws-edit-mt-ht']),
};

/** Une ligne très modifiée, 1 → 1 : appariée par position. */
const DELAY = {
  before: pgmfact1(['     move 30 to ws-delai-paiement']),
  after: pgmfact1(['     move 45 to ws-delai-paiement']),
};

/** Un IF réécrit en EVALUATE : des paires émiettées, la différence est montrée entière. */
const IF_TO_EVALUATE = {
  before: pgmfact1([
    "     if ws-top-client = 'o'",
    '        move ws-cli-cat to ws-edit-cat',
    '        perform p0431-categorie-std',
    '     end-if',
  ]),
  after: pgmfact1([
    '     evaluate true',
    "        when ws-top-client = 'o'",
    '           move ws-cli-cat-t0007 to ws-edit-cat',
    '           perform p0432-categorie-t0007',
    '     end-evaluate',
  ]),
};

/** Une requête SQL prolongée puis une variable hôte ajoutée : 2 lignes modifiées, puis 1 ajoutée. */
const SQL_QUERY = {
  before: pgmfact1([
    '     exec sql',
    '         select cli_nom, cli_remise',
    '           into :ws-cli-nom, :ws-cli-remise',
    '           from tclient',
    '     end-exec',
  ]),
  after: pgmfact1([
    '     exec sql',
    '         select cli_nom, cli_remise, cli_taux_t0007',
    '           into :ws-cli-nom, :ws-cli-remise,',
    '                :ws-t0007-taux',
    '           from tclient',
    '     end-exec',
  ]),
};

const background = (element: Locator) => element.evaluate((e) => getComputedStyle(e).backgroundColor);
const top = async (element: Locator) => (await element.boundingBox())!.y;

test.describe('composition d’une modification', () => {
  test('la ligne d’état et l’infobulle du repère disent combien de lignes sont modifiées, ajoutées ou supprimées', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(SQL_QUERY.before, SQL_QUERY.after);

    await app.line('select cli_nom, cli_remise').click();

    await expect(app.selection).toHaveText(
      "Différence 1 / 1 — modification (2 lignes modifiées, 1 ajoutée) : lignes 6 à 7 de la base → lignes 6 à 8 de l'Après",
    );
    await expect(app.marker(1)).toHaveAttribute(
      'title',
      "Différence 1 / 1 — modification (2 lignes modifiées, 1 ajoutée) · lignes 6 à 7 de la base → lignes 6 à 8 de l'Après · Cliquer pour la sélectionner",
    );
  });

  test('une modification toute en paires, ou montrée entière, n’a pas de composition', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(IF_TO_EVALUATE.before, IF_TO_EVALUATE.after);

    await app.line('evaluate true').click();

    await expect(app.selection).toHaveText(
      "Différence 1 / 1 — modification : lignes 5 à 8 de la base → lignes 5 à 9 de l'Après",
    );
  });
});

test.describe('côte à côte', () => {
  test('les lignes appariées se font face sur fond bleu ; une ligne sans vis-à-vis garde le vert de l’ajout', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(DEBUG_LINE_ABOVE_MOVE.before, DEBUG_LINE_ABOVE_MOVE.after);
    const removed = app.line('move ws-mt-ht to ws-edit-mt');
    const changed = app.line('move ws-mt-ht to ws-edit-mt-ht');
    const debug = app.line("D    display 'p0420 mt-ht=' ws-mt-ht");

    // La paire sur la même rangée, la ligne D ajoutée sur la rangée du dessus, en face d'une ligne de remplissage.
    expect(await top(removed)).toBe(await top(changed));
    expect(await top(debug)).toBe((await top(changed)) - 20);
    expect(await background(removed)).toBe(cssColor('#1a2a45'));
    expect(await background(changed)).toBe(cssColor('#1a2a45'));
    expect(await background(debug)).toBe(cssColor('#16301f'));
  });

  test('une différence appariée n’est jamais coupée : un seul élément, un seul repère, un seul arrêt de navigation', async ({
    app,
    page,
  }) => {
    await app.open();
    await app.pasteChangeSet(DEBUG_LINE_ABOVE_MOVE.before, DEBUG_LINE_ABOVE_MOVE.after);

    await expect(app.markers).toHaveCount(1);
    const difference = app.difference(1);
    for (const line of ['move ws-mt-ht to ws-edit-mt', "D    display 'p0420 mt-ht=' ws-mt-ht", 'move ws-mt-ht to ws-edit-mt-ht']) {
      await expect(difference.getByText(line, { exact: true })).toBeVisible();
    }
    expect((await difference.boundingBox())!.height).toBe(40);

    await page.keyboard.press('n');
    await expect(app.selection).toHaveText(/^Différence 1 \/ 1 — /);
    await page.keyboard.press('n');
    await expect(app.status).toHaveText('Retour à la première différence.');
  });

  test('les mots retirés sont surlignés en rouge, les mots ajoutés en vert, en blanc et sans soulignement', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(DELAY.before, DELAY.after);

    const removed = app.line('move 30 to ws-delai-paiement').getByRole('deletion');
    const added = app.line('move 45 to ws-delai-paiement').getByRole('insertion');
    await expect(removed).toHaveText('30');
    await expect(added).toHaveText('45');
    const look = (word: Locator) =>
      word.evaluate((element) => {
        const style = getComputedStyle(element);
        const text = getComputedStyle(element.firstElementChild ?? element);
        return { background: style.backgroundColor, color: text.color, decoration: style.textDecorationLine };
      });
    expect(await look(removed)).toEqual({ background: cssColor('#a23542'), color: cssColor('#ffffff'), decoration: 'none' });
    expect(await look(added)).toEqual({ background: cssColor('#2a7a47'), color: cssColor('#ffffff'), decoration: 'none' });
  });

  test('un mot surligné survolé s’encadre, ainsi que son vis-à-vis de l’autre côté, sans que la couleur du texte change', async ({
    app,
    page,
  }) => {
    await app.open();
    await app.pasteChangeSet(pgmfact1(['     move 30 to ws-delai-paiement']), pgmfact1(['     move 45 to ws-delai']));
    const thirty = app.line('move 30 to ws-delai-paiement').getByRole('deletion').filter({ hasText: '30' });
    const fortyFive = app.line('move 45 to ws-delai').getByRole('insertion').filter({ hasText: '45' });
    const name = app.line('move 45 to ws-delai').getByRole('insertion').filter({ hasText: 'ws-delai' });
    const look = (word: Locator) =>
      word.evaluate((element) => {
        const style = getComputedStyle(element);
        return { outline: `${style.outlineStyle} ${style.outlineColor}`, background: style.backgroundColor, color: style.color };
      });
    const ring = 'solid rgba(255, 255, 255, 0.85)';

    await thirty.hover();

    expect(await look(thirty)).toEqual({ outline: ring, background: cssColor('#b33b49'), color: cssColor('#ffffff') });
    expect(await look(fortyFive)).toEqual({ outline: ring, background: cssColor('#2b7e4b'), color: cssColor('#ffffff') });
    expect((await look(name)).outline).toMatch(/^none/);

    await page.mouse.move(0, 0);

    expect((await look(thirty)).outline).toMatch(/^none/);
    expect((await look(fortyFive)).background).toBe(cssColor('#2a7a47'));
  });

  test('une différence aux paires émiettées est montrée entière : lignes alignées, toutes en bleu, sans surlignage', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(IF_TO_EVALUATE.before, IF_TO_EVALUATE.after);
    const difference = app.difference(1);
    const lines = ["if ws-top-client = 'o'", 'evaluate true', 'end-if', "when ws-top-client = 'o'", 'end-evaluate'];

    expect(await top(app.line("if ws-top-client = 'o'"))).toBe(await top(app.line('evaluate true')));
    for (const line of lines) expect(await background(app.line(line))).toBe(cssColor('#1a2a45'));
    await expect(difference.getByRole('deletion')).toHaveCount(0);
    await expect(difference.getByRole('insertion')).toHaveCount(0);
  });

  test('un trait pointillé sépare les lignes modifiées des lignes ajoutées, des deux côtés', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(DEBUG_LINE_ABOVE_MOVE.before, DEBUG_LINE_ABOVE_MOVE.after);
    const blue = rgb('#6ea8ff');

    // Sur la première rangée de pixels de la paire, juste sous la ligne D ajoutée.
    for (const cell of [app.line('move ws-mt-ht to ws-edit-mt'), app.line('move ws-mt-ht to ws-edit-mt-ht')]) {
      const box = (await cell.boundingBox())!;
      const [border] = await pixels(page, box.x + 20, box.y, 200, 1);
      expect(border!.filter((color) => near(color, blue)).length).toBeGreaterThan(40);
      expect(border!.filter((color) => !near(color, blue)).length).toBeGreaterThan(40);
    }
    // Rien de tel au milieu d'une rangée.
    const box = (await app.line('move ws-mt-ht to ws-edit-mt').boundingBox())!;
    const [middle] = await pixels(page, box.x + 20, box.y + 10, 200, 1);
    expect(middle!.some((color) => near(color, blue))).toBe(false);
  });
});

test.describe('vue unifiée', () => {
  test('les mots changés d’une paire y sont surlignés aussi, et le survol relie la ligne − à la ligne +', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(DEBUG_LINE_ABOVE_MOVE.before, DEBUG_LINE_ABOVE_MOVE.after);
    await app.unified.click();
    const removed = app.line('move ws-mt-ht to ws-edit-mt').getByRole('deletion');
    const added = app.line('move ws-mt-ht to ws-edit-mt-ht').getByRole('insertion');
    await expect(removed).toHaveText('ws-edit-mt');
    await expect(added).toHaveText('ws-edit-mt-ht');
    // La ligne D, sans vis-à-vis, n'a aucun mot surligné.
    await expect(app.line("D    display 'p0420 mt-ht=' ws-mt-ht").getByRole('insertion')).toHaveCount(0);

    await removed.hover();

    expect(await added.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');
  });
});
