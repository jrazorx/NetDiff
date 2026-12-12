// Le repli de l'outline (spec #46, stories 59 à 64 ; ADR-0008) : comme le panneau de gauche, un bouton la
// réduit à une bande étroite, à droite, qui garde le nom du nœud mis en évidence, et le diff net prend la
// largeur libérée. L'outline est ouverte à chaque ouverture de la page. COBOL synthétique uniquement (ADR-0002).

import type { Locator, Page } from '@playwright/test';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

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
