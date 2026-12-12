// Le repli de l'outline (spec #46, stories 59 à 64 ; ADR-0008) : comme le panneau de gauche, un bouton la
// réduit à une bande étroite, à droite, qui garde le nom du nœud mis en évidence, et le diff net prend la
// largeur libérée. L'outline est ouverte à chaque ouverture de la page. COBOL synthétique uniquement (ADR-0002).

import type { Locator, Page } from '@playwright/test';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { lowContrastTexts } from './contrast.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';

/**
 * L'Après de PGM0 : `MOVE 'E001' TO WS-ERR` devient `MOVE 'E010' TO WS-ERR`, dans 2000-TRAITER, et 1000-INIT
 * est supprimé, avec la ligne de commentaire qui le suit.
 */
const AFTER = text(
  PGM0_LINES.filter((_, index) => index < 7 || index > 11).map((line) => line.replace("MOVE 'E001'", "MOVE 'E010'")),
);

test.use({ viewport: { width: 1600, height: 720 } });

/** Le bouton qui replie l'outline. */
function foldButton(page: Page): Locator {
  return page.getByRole('button', { name: "Replier l'outline" });
}

/** Le bouton de la bande qui rouvre l'outline repliée. */
function unfoldButton(page: Page): Locator {
  return page.getByRole('button', { name: "Rouvrir l'outline" });
}

/** La bande de l'outline repliée : celle qui porte le bouton qui la rouvre. */
function band(page: Page): Locator {
  return unfoldButton(page).locator('xpath=..');
}

test('le bouton replie l’outline en une bande étroite, à droite : le diff prend la largeur libérée, la bande garde le nom du nœud mis en évidence', async ({
  app,
  page,
}) => {
  await app.openChangeSet(PGM0, AFTER);
  await app.line("MOVE 'E010' TO WS-ERR").click();
  await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
  const open = (await app.diff.boundingBox())!;
  const column = (await app.outline.boundingBox())!;

  await foldButton(page).click();

  await expect(app.outline).toBeHidden();
  await expect(band(page).getByText('2000-TRAITER', { exact: true })).toBeVisible();
  // La bande, au bord droit de la fenêtre, plus étroite que la colonne qu'elle remplace ; le diff, qui garde
  // son bord gauche, s'étend sur la place de la colonne, jusqu'à la bande.
  const folded = (await app.diff.boundingBox())!;
  const strip = (await band(page).boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.abs(strip.x + strip.width - viewport.width)).toBeLessThanOrEqual(1);
  expect(strip.width).toBeLessThan(column.width);
  expect(folded.x).toBe(open.x);
  expect(folded.x + folded.width).toBeGreaterThan(column.x);
  expect(folded.x + folded.width).toBeLessThanOrEqual(strip.x);
});

test('repliée, la bande suit le nœud mis en évidence : chaque clic dans le code la met à jour, d’un côté comme de l’autre', async ({
  app,
  page,
}) => {
  await app.openChangeSet(PGM0, AFTER);

  await foldButton(page).click();

  // Aucun nœud n'est encore mis en évidence : la bande n'a que son bouton.
  await expect(band(page)).toHaveText('«');
  await app.line("MOVE 'E010' TO WS-ERR").click();
  await expect(band(page).getByText('2000-TRAITER', { exact: true })).toBeVisible();
  // 1000-INIT n'existe que dans la base : le clic montre la base, même outline repliée.
  await app.line('MOVE SPACES TO WS-LIB').click();
  await expect(band(page).getByText('1000-INIT', { exact: true })).toBeVisible();
  await app.line('GOBACK').last().click();
  await expect(band(page).getByText('0000-PRINCIPAL', { exact: true })).toBeVisible();

  await unfoldButton(page).click();

  await expect(app.outlineTree).toHaveAccessibleName("Outline de l'Après");
  await expect(app.outlineNode('0000-PRINCIPAL')).toHaveAttribute('aria-current', 'true');
});

test('replier puis rouvrir ne change ni le côté ni la mise en évidence', async ({ app, page }) => {
  await app.openChangeSet(PGM0, AFTER);
  await app.line('MOVE SPACES TO WS-LIB').click();
  await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
  await expect(app.outlineNode('1000-INIT')).toHaveAttribute('aria-current', 'true');

  await foldButton(page).click();
  await expect(band(page).getByText('1000-INIT', { exact: true })).toBeVisible();
  await unfoldButton(page).click();

  await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
  await expect(app.outlineSide('Base')).toHaveAttribute('aria-pressed', 'true');
  await expect(app.outlineNode('1000-INIT')).toHaveAttribute('aria-current', 'true');
  await expect(app.outlineTree.locator('[aria-current]')).toHaveCount(1);
});

test('rouverte, une longue outline montre le nœud mis en évidence pendant qu’elle était repliée', async ({ app, page }) => {
  const paragraphs = (last: string) => [
    '       PROCEDURE DIVISION.',
    ...Array.from({ length: 80 }, (_, i) => [`       P${String(i + 1).padStart(3, '0')}-TRAITER.`, `           DISPLAY 'P${i + 1}'.`]).flat(),
    `           DISPLAY '${last}'.`,
  ];
  await app.openChangeSet(text(paragraphs('FIN')), text(paragraphs('FIN DU PROGRAMME')));
  await expect(app.outlineNode('P080-TRAITER')).not.toBeInViewport();

  await foldButton(page).click();
  await app.line("DISPLAY 'FIN DU PROGRAMME'.").click();
  await expect(band(page).getByText('P080-TRAITER', { exact: true })).toBeVisible();
  await unfoldButton(page).click();

  await expect(app.outlineNode('P080-TRAITER')).toHaveAttribute('aria-current', 'true');
  await expect(app.outlineNode('P080-TRAITER')).toBeInViewport();
});

test('au clavier, chaque bouton a un nom, annonce l’état de l’outline qu’il commande, et passe le focus à l’autre', async ({ app, page }) => {
  await app.open();
  const fold = foldButton(page);
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  const outline = await fold.getAttribute('aria-controls');
  await expect(page.locator(`[id="${outline}"]`)).toHaveAccessibleName('Outline');

  await fold.focus();
  await page.keyboard.press('Enter');

  const unfold = unfoldButton(page);
  await expect(unfold).toBeFocused();
  await expect(unfold).toHaveAttribute('aria-expanded', 'false');
  await expect(unfold).toHaveAttribute('aria-controls', outline!);
  // Une icône seule : son nom en infobulle.
  await expect(unfold).toHaveAttribute('title', "Rouvrir l'outline");

  await page.keyboard.press('Space');

  await expect(app.outline).toBeVisible();
  await expect(fold).toBeFocused();
});

test.describe('le panneau et l’outline repliés ensemble', () => {
  // Un écran de portable : le côte à côte (environ 1 150 px, plus avec les polices de la CI) y défile entre la
  // bande du panneau et l'outline ouverte, et tient en entier entre les deux bandes.
  test.use({ viewport: { width: 1440, height: 720 } });

  /** La largeur visible de la zone qui défile du diff, et celle de son document. */
  function scrollerWidths(app: NetDiffPage): Promise<{ visible: number; document: number }> {
    return app.difference(1).evaluate((difference) => {
      let scroller = difference.parentElement!;
      while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
      return { visible: scroller.clientWidth, document: scroller.scrollWidth };
    });
  }

  test('le diff prend toute la largeur, d’une bande à l’autre : le côte à côte y tient en entier', async ({ app, page }) => {
    await app.openChangeSet(PGM0, AFTER);
    const unfoldPanel = page.getByRole('button', { name: 'Rouvrir le panneau' });
    await page.getByRole('button', { name: 'Replier le panneau' }).click();
    await expect(unfoldPanel).toBeVisible();
    const before = await scrollerWidths(app);
    expect(before.document, 'l’outline ouverte, le côte à côte défile').toBeGreaterThan(before.visible);

    await foldButton(page).click();

    await expect(app.outline).toBeHidden();
    // Rien entre les deux bandes que le diff.
    const left = (await unfoldPanel.locator('xpath=..').boundingBox())!;
    const right = (await band(page).boundingBox())!;
    const diff = (await app.diff.boundingBox())!;
    expect(left.x).toBe(0);
    expect(Math.abs(right.x + right.width - page.viewportSize()!.width)).toBeLessThanOrEqual(1);
    expect(diff.x).toBeGreaterThanOrEqual(left.x + left.width);
    expect(diff.x + diff.width).toBeLessThanOrEqual(right.x);
    const after = await scrollerWidths(app);
    expect(after.document, 'le côte à côte tient en entier').toBeLessThanOrEqual(after.visible);
  });
});

test('l’outline est ouverte à chaque ouverture : l’état replié n’est retenu ni dans l’adresse, ni dans le navigateur', async ({
  app,
  page,
  context,
}) => {
  await app.open();
  const address = page.url();
  const entries = await page.evaluate(() => history.length);

  await foldButton(page).click();
  await expect(app.outline).toBeHidden();

  expect(page.url()).toBe(address);
  expect(await page.evaluate(() => history.length)).toBe(entries);
  expect(
    await page.evaluate(async () => ({
      localStorage: localStorage.length,
      sessionStorage: sessionStorage.length,
      indexedDB: (await indexedDB.databases()).length,
      cookie: document.cookie,
    })),
  ).toEqual({ localStorage: 0, sessionStorage: 0, indexedDB: 0, cookie: '' });
  expect(await context.cookies()).toEqual([]);

  await page.reload();

  await expect(app.outline).toBeVisible();
  await expect(foldButton(page)).toHaveAttribute('aria-expanded', 'true');
});

for (const [theme, name] of [
  ['dark', 'sombre'],
  ['light', 'clair'],
] as const) {
  test(`la bande se lit en thème ${name} : le nom du nœud et le bouton à 4,5:1 au moins`, async ({ app, page }) => {
    await app.openChangeSet(PGM0, AFTER);
    await app.useTheme(theme);
    await app.line("MOVE 'E010' TO WS-ERR").click();

    await foldButton(page).click();

    await expect(band(page).getByText('2000-TRAITER', { exact: true })).toBeVisible();
    expect(await lowContrastTexts(page, { clip: (await band(page).boundingBox())! })).toEqual([]);
  });
}
