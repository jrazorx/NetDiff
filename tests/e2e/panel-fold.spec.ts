// Le repli du panneau de gauche (spec #20, stories 27 et 29 ; ADR-0006) : un bouton le réduit à une bande
// étroite qui garde le nom de la source affichée, et le diff net prend la largeur libérée. Le panneau est
// déplié à chaque ouverture. COBOL synthétique uniquement (ADR-0002).

import type { LaunchOptions, Page } from '@playwright/test';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { syntheticChangeSet } from '../cobol/volume.ts';
import { lowContrastTexts } from './contrast.ts';
import { expect, test as base, type NetDiffPage } from './fixtures.ts';
import { colorsIn } from './pixels.ts';

/**
 * Le repli change la largeur du diff, donc la présence de son ascenseur horizontal : ici, il faut voir les
 * ascenseurs. Playwright masque ceux de Chromium sans écran (`--hide-scrollbars`) ; on garde le reste des
 * options de lancement du projet.
 */
const test = base.extend<object, { launchOptions: LaunchOptions }>({
  launchOptions: [
    async ({ launchOptions }, use) => use({ ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] }),
    { scope: 'worker' },
  ],
});

// Un écran de portable : le côte à côte (environ 1 150 px) ne tient pas en entier à côté du panneau ouvert,
// mais tient à côté de la bande du panneau replié.
test.use({ viewport: { width: 1366, height: 720 } });

/** PGM0 dont `MOVE 'E001' TO WS-ERR` (ligne 15) devient `MOVE 'E010' TO WS-ERR`. */
const E010 = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

/** Le bouton qui replie le panneau. */
function foldButton(page: Page) {
  return page.getByRole('button', { name: 'Replier le panneau' });
}

/** Le bouton de la bande qui rouvre le panneau replié. */
function unfoldButton(page: Page) {
  return page.getByRole('button', { name: 'Rouvrir le panneau' });
}

/**
 * Ce qui, dans le ruban, ne correspond pas au document affiché (comme dans navigation.spec.ts) : le ruban
 * doit longer la piste de l'ascenseur, juste à sa droite (même haut, même hauteur que la zone visible), et
 * chaque repère doit être centré sur sa différence, à l'échelle de toute la hauteur du document, sans sortir
 * du ruban. Vide si tout concorde.
 */
function ribbonMismatches(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const ribbon = document.querySelector('nav[aria-label="Ruban de repères"]')!;
    const differences = [...document.querySelectorAll('[role=group][aria-label^="Différence "]')];
    const markers = [...ribbon.querySelectorAll('button[title^="Différence "]')];
    let scroller = differences[0]!.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    const track = scroller.getBoundingClientRect();
    const box = ribbon.getBoundingClientRect();
    const mismatches: string[] = [];
    if (Math.abs(box.left - track.right) > 0.5) mismatches.push(`ruban : à ${box.left}, ascenseur jusqu'à ${track.right}`);
    if (Math.abs(box.top - track.top) > 0.5) mismatches.push(`ruban : haut ${box.top}, piste ${track.top}`);
    if (Math.abs(box.height - scroller.clientHeight) > 0.5) mismatches.push(`ruban : hauteur ${box.height}, piste ${scroller.clientHeight}`);
    if (markers.length !== differences.length) mismatches.push(`${markers.length} repères, ${differences.length} différences`);
    const scale = box.height / scroller.scrollHeight;
    differences.forEach((difference, i) => {
      const area = difference.getBoundingClientRect();
      const marker = markers[i]!.getBoundingClientRect();
      const center = (area.top - track.top + scroller.scrollTop + area.height / 2) * scale;
      const expected = Math.min(Math.max(center, marker.height / 2), box.height - marker.height / 2);
      const actual = marker.top - box.top + marker.height / 2;
      if (Math.abs(actual - expected) > 1) mismatches.push(`différence ${i + 1} : repère à ${actual}, attendu à ${expected}`);
    });
    return mismatches;
  });
}

/** La largeur visible de la zone qui défile du diff, et celle de son document. */
function scrollerWidths(app: NetDiffPage): Promise<{ visible: number; document: number }> {
  return app.difference(1).evaluate((difference) => {
    let scroller = difference.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    return { visible: scroller.clientWidth, document: scroller.scrollWidth };
  });
}

test('le bouton replie le panneau en une bande étroite : le côte à côte prend la largeur libérée, la différence sélectionnée le reste', async ({
  app,
  page,
}) => {
  await app.open();
  await app.pasteChangeSet(PGM0, E010);
  await app.line("MOVE 'E010' TO WS-ERR").click();
  await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
  const description = (await app.selection.textContent())!;
  const open = (await app.diff.boundingBox())!;
  // Panneau ouvert, le côte à côte est plus large que sa colonne : il y défile.
  const before = await scrollerWidths(app);
  expect(before.document).toBeGreaterThan(before.visible);

  await foldButton(page).click();

  await expect(page.getByRole('banner')).toBeHidden();
  await expect(app.input).toBeHidden();
  const folded = (await app.diff.boundingBox())!;
  expect(folded.x, 'le diff commence juste après une bande étroite').toBeLessThanOrEqual(60);
  expect(folded.x + folded.width).toBe(open.x + open.width);
  const after = await scrollerWidths(app);
  expect(after.document, 'le côte à côte tient en entier').toBeLessThanOrEqual(after.visible);
  await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
  await expect(app.selection).toHaveText(description);
});

test('la bande garde le nom de la source affichée ; son bouton rouvre le panneau tel qu’il était, à la même étape, avec la même carte', async ({
  app,
  page,
}) => {
  await app.open();
  await app.paste(app.zone, PGM0);
  await app.paste(app.zone, E010);
  await app.sourceName.fill('PGMTST1');
  // Revenu à l'Après 1 par la frise, le relecteur a commencé à le remplacer.
  await app.state(1, 'Après').click();
  await app.input.getByRole('button', { name: 'remplacer' }).click();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');

  await foldButton(page).click();

  const name = page.getByText('PGMTST1', { exact: true }).filter({ visible: true });
  await expect(name).toBeVisible();
  // Dans la bande, à gauche du diff.
  const diff = (await app.diff.boundingBox())!;
  for (const element of [name, unfoldButton(page)]) {
    const box = (await element.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(diff.x);
  }

  await unfoldButton(page).click();

  await expect(app.input).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Change set 1 — Après' })).toBeVisible();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await expect(app.input.getByRole('button', { name: 'Annuler' })).toBeVisible();
  await expect(app.sourceName).toHaveValue('PGMTST1');
  await expect(app.state(1, 'Après')).toHaveAttribute('aria-current', 'step');
});

test('le ruban de repères et les liaisons se recalent après le repli et après la réouverture', async ({ app, page }) => {
  // Des différences sur toute la hauteur d'une source de 3 000 lignes ; la première est une modification.
  const changeSet = syntheticChangeSet(3000, 10);
  await app.open();
  await app.pasteChangeSet(changeSet.before, changeSet.after);
  await expect(app.markers).toHaveCount(changeSet.differences);
  await expect.poll(() => ribbonMismatches(page)).toEqual([]);

  /** La liaison de la première différence est au milieu de la gouttière, à mi-hauteur de la différence. */
  const linked = async () => {
    const base = (await app.line('PROCEDURE DIVISION.').first().boundingBox())!;
    const difference = (await app.difference(1).boundingBox())!;
    return colorsIn(page, base.x + base.width + 11 - 2, difference.y + difference.height / 2 - 3, 5, 6);
  };
  expect(await linked()).toContain('#6ea8ff');

  await foldButton(page).click();
  await expect.poll(() => ribbonMismatches(page)).toEqual([]);
  expect(await linked()).toContain('#6ea8ff');

  await unfoldButton(page).click();
  await expect.poll(() => ribbonMismatches(page)).toEqual([]);
  expect(await linked()).toContain('#6ea8ff');
});

test('le panneau est déplié à chaque ouverture : l’état replié n’est retenu ni dans l’adresse, ni dans le navigateur', async ({
  app,
  page,
  context,
}) => {
  await app.open();
  const address = page.url();
  const entries = await page.evaluate(() => history.length);

  await foldButton(page).click();
  await expect(app.input).toBeHidden();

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

  await expect(app.input).toBeVisible();
  await expect(foldButton(page)).toHaveAttribute('aria-expanded', 'true');
});

test('au clavier, chaque bouton a un nom, annonce l’état du panneau qu’il commande, et passe le focus à l’autre', async ({ app, page }) => {
  await app.open();
  const fold = foldButton(page);
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  const panel = await fold.getAttribute('aria-controls');
  await expect(page.locator(`[id="${panel}"]`).getByRole('banner')).toBeVisible();

  await fold.focus();
  await page.keyboard.press('Enter');

  const unfold = unfoldButton(page);
  await expect(unfold).toBeFocused();
  await expect(unfold).toHaveAttribute('aria-expanded', 'false');
  await expect(unfold).toHaveAttribute('aria-controls', panel!);
  // Une icône seule : son nom en infobulle.
  await expect(unfold).toHaveAttribute('title', 'Rouvrir le panneau');

  await page.keyboard.press('Space');

  await expect(app.input).toBeVisible();
  await expect(fold).toBeFocused();
});

for (const [theme, name] of [
  ['dark', 'sombre'],
  ['light', 'clair'],
] as const) {
  test(`la bande se lit en thème ${name} : le nom de la source et le bouton à 4,5:1 au moins`, async ({ app, page }) => {
    await app.open();
    await app.useTheme(theme);

    await foldButton(page).click();

    await expect(page.getByText('Nouvelle source', { exact: true }).filter({ visible: true })).toBeVisible();
    const band = { x: 0, y: 0, width: (await app.diff.boundingBox())!.x, height: page.viewportSize()!.height };
    expect(await lowContrastTexts(page, { clip: band })).toEqual([]);
  });
}
