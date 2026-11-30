// Les chevauchements dans l'application construite : marqueurs dans la marge, bandeau des lignes du
// Work Item supprimées par un tiers, repères en losange dans le ruban, et C / ⇧C.

import type { Locator } from '@playwright/test';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';

const B = '           ';

/**
 * Une chaîne de deux change sets sur PGM0, avec un chevauchement de chaque sorte :
 * - change set 1 : `ADD 1` devient `ADD 2`, il ajoute `MOVE ZERO TO WS-TOTAL` et `DISPLAY 'TRACE'` ;
 * - écart tiers : il réécrit `MOVE ZERO TO WS-TOTAL` en `INITIALIZE WS-TOTAL` (chevauchement en contexte),
 *   supprime `DISPLAY 'TRACE'` (bandeau), change `MOVE 'E001'` en `MOVE 'E101'` et supprime `MOVE SPACES` ;
 * - change set 2 : il remet `MOVE 'E001'` (écrasement probable) et rajoute `MOVE SPACES` (réintroduction).
 */
const AFTER_1 = [
  ...PGM0_LINES.slice(0, 10),
  `${B}MOVE ZERO TO WS-TOTAL`,
  ...PGM0_LINES.slice(10, 17),
  `${B}ADD 2 TO WS-CPT`,
  ...PGM0_LINES.slice(18, 22),
  `${B}DISPLAY 'TRACE'`,
  ...PGM0_LINES.slice(22),
];
const BEFORE_2 = AFTER_1.filter((line) => !line.includes("'TRACE'") && !line.includes('MOVE SPACES TO WS-LIB')).map((line) =>
  line.replace('MOVE ZERO TO WS-TOTAL', 'INITIALIZE WS-TOTAL').replace("'E001'", "'E101'"),
);
const AFTER_2 = [...BEFORE_2.slice(0, 8), `${B}MOVE SPACES TO WS-LIB`, ...BEFORE_2.slice(8)].map((line) => line.replace("'E101'", "'E001'"));

async function pasteChain(app: NetDiffPage): Promise<void> {
  await app.open();
  await app.pasteChangeSet(PGM0, text(AFTER_1));
  await app.addChangeSet();
  await app.paste(app.changeSet(2).before, text(BEFORE_2));
  await app.paste(app.changeSet(2).after, text(AFTER_2));
}

/** Le marqueur du chevauchement de rang `n` (à partir de 1), dans la marge du diff. */
function marker(app: NetDiffPage, n: number): Locator {
  return app.diff.getByRole('img', { name: new RegExp(`^Chevauchement ${n} / \\d+ — `) });
}

/**
 * La barre du bandeau du chevauchement de rang `n` (à partir de 1). Le losange du ruban porte le même
 * début de nom, suivi de « · » et non de « : ».
 */
function banner(app: NetDiffPage, n: number): Locator {
  return app.diff.getByRole('button', { name: new RegExp(`^Chevauchement ${n} / \\d+ — [^·:]+ : `) });
}

/** La lettre affichée par un marqueur. */
function letter(locator: Locator): Promise<string> {
  return locator.evaluate((element) => JSON.parse(getComputedStyle(element, '::before').content) as string);
}

/** Vrai si les deux éléments sont sur la même rangée. */
async function sameRow(a: Locator, b: Locator): Promise<boolean> {
  const [boxA, boxB] = [(await a.boundingBox())!, (await b.boundingBox())!];
  return Math.abs(boxA.y + boxA.height / 2 - (boxB.y + boxB.height / 2)) < 2;
}

test.describe('marqueurs de chevauchement', () => {
  test('une ligne tierce écrite sur du code du Work Item s’affiche en contexte, avec un marqueur orange et une info-bulle', async ({ app }) => {
    await pasteChain(app);

    const line = app.line('INITIALIZE WS-TOTAL');
    // En contexte : des deux côtés, hors de toute différence.
    await expect(line).toHaveCount(2);
    await expect(app.diff.getByRole('group', { name: /^Différence / }).filter({ hasText: 'INITIALIZE WS-TOTAL' })).toHaveCount(0);
    const overlap = marker(app, 2);
    await expect(overlap).toBeVisible();
    expect(await sameRow(overlap, line.first())).toBe(true);
    expect(await letter(overlap)).toBe('!');
    expect(await overlap.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 154, 60)');
    await expect(overlap).toHaveAttribute('title', /MOVE ZERO TO WS-TOTAL/);
    // Dans la marge, à gauche des numéros de ligne.
    const number = (await line.first().boundingBox())!.x;
    expect((await overlap.boundingBox())!.x).toBeLessThan(number - 6 * 7);
  });
});

test.describe('nature des chevauchements', () => {
  test('chaque marqueur porte la lettre de sa nature, sur la ligne où il est posé', async ({ app }) => {
    await pasteChain(app);

    // Réintroduction : la ligne rajoutée, côté Après, dans la première différence.
    expect(await letter(marker(app, 1))).toBe('R');
    expect(await sameRow(marker(app, 1), app.difference(1).getByText('MOVE SPACES TO WS-LIB'))).toBe(true);
    // Écrasement probable : la ligne tierce remplacée, côté base, dans la deuxième différence.
    expect(await letter(marker(app, 3))).toBe('É');
    expect(await sameRow(marker(app, 3), app.line("MOVE 'E101' TO WS-ERR"))).toBe(true);
    await expect(marker(app, 3)).toHaveAttribute('title', /écrasé le travail d'un autre Work Item/);
  });
});

test.describe('bandeau des lignes du Work Item supprimées par un tiers', () => {
  test('replié, il signale la ligne ; ouvert, il la montre barrée côté base', async ({ app }) => {
    await pasteChain(app);

    const bar = banner(app, 4);
    await expect(bar).toHaveAccessibleName(/^Chevauchement 4 \/ 4 — autre chevauchement : 1 ligne du WI supprimée par un tiers/);
    await expect(bar).toHaveText('1 ligne du WI supprimée par un tiers');
    await expect(bar).toHaveAttribute('aria-expanded', 'false');
    const struck = app.diff.getByText("DISPLAY 'TRACE'", { exact: true });
    await expect(struck).toBeHidden();

    await bar.click();

    await expect(bar).toHaveAttribute('aria-expanded', 'true');
    await expect(struck).toBeVisible();
    expect(await struck.evaluate((element) => getComputedStyle(element).textDecorationLine)).toBe('line-through');
    // Côté base : dans la colonne de code de gauche.
    const base = (await app.line('DISPLAY WS-ERR').first().boundingBox())!.x;
    expect(Math.abs((await struck.boundingBox())!.x - base)).toBeLessThan(2);

    await bar.click();

    await expect(struck).toBeHidden();
  });

  test('Ctrl+F qui trouve une ligne du bandeau l’ouvre', async ({ app }) => {
    await pasteChain(app);

    await expect(banner(app, 4)).toHaveAttribute('aria-expanded', 'false');

    await app.findInPage("DISPLAY 'TRACE'");

    await expect(banner(app, 4)).toHaveAttribute('aria-expanded', 'true');
  });
});

test.describe('ruban et navigation', () => {
  /** Les losanges des chevauchements, dans le ruban. */
  const diamonds = (app: NetDiffPage) => app.ribbon.getByRole('button', { name: /^Chevauchement \d+ \/ / });

  test('chaque chevauchement a un repère en losange orange dans le ruban', async ({ app }) => {
    await pasteChain(app);

    await expect(diamonds(app)).toHaveCount(4);
    const style = await diamonds(app)
      .first()
      .evaluate((element) => ({ color: getComputedStyle(element).backgroundColor, transform: getComputedStyle(element).transform }));
    expect(style.color).toBe('rgb(255, 154, 60)');
    // Tourné de 45° : matrix(cos, sin, -sin, cos, 0, 0).
    expect(style.transform).toMatch(/^matrix\(0\.707\d*, 0\.707\d*, -0\.707\d*, 0\.707\d*, 0, 0\)$/);
    await expect(diamonds(app).nth(2)).toHaveAttribute('title', /^Chevauchement 3 \/ 4 — écrasement probable · ligne 15 de la base · Cliquer pour le sélectionner$/);
  });

  test('C et ⇧C parcourent les chevauchements, bandeau compris ; un chevauchement dans une différence la sélectionne aussi', async ({ app, page }) => {
    await pasteChain(app);
    await expect(diamonds(app)).toHaveCount(4);

    await page.keyboard.press('c');
    await expect(app.selection).toHaveText("Chevauchement 1 / 4 — réintroduction : ligne 9 de l'Après · dans la différence 1");
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(diamonds(app).first()).toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('c');
    await expect(app.selection).toHaveText('Chevauchement 2 / 4 — autre chevauchement : ligne 10 de la base');
    await expect(app.difference(1)).not.toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('c');
    await page.keyboard.press('c');
    await expect(app.selection).toHaveText(/^Chevauchement 4 \/ 4 — autre chevauchement : 1 ligne du WI supprimée par un tiers/);

    await page.keyboard.press('c');
    await expect(app.selection).toHaveText(/^Chevauchement 1 \/ 4 — /);
    await expect(app.status).toHaveText('Retour au premier chevauchement.');

    await page.keyboard.press('Shift+C');
    await expect(app.selection).toHaveText(/^Chevauchement 4 \/ 4 — /);

    // N part du chevauchement sélectionné : la différence suivante est la troisième.
    await page.keyboard.press('Shift+C');
    await page.keyboard.press('n');
    await expect(app.selection).toHaveText(/^Différence 3 \/ 3 — /);
  });

  test('un clic sur un marqueur sélectionne son chevauchement, et sa différence', async ({ app }) => {
    await pasteChain(app);

    await marker(app, 3).click();

    await expect(app.selection).toHaveText(/^Chevauchement 3 \/ 4 — écrasement probable : ligne 15 de la base · dans la différence 2$/);
    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    // Les lignes du chevauchement s'encadrent d'orange.
    expect(await app.line("MOVE 'E101' TO WS-ERR").evaluate((element) => getComputedStyle(element).boxShadow)).toContain('rgb(255, 154, 60)');
  });

  test('en vue unifiée aussi, marqueurs, bandeau et C', async ({ app, page }) => {
    await pasteChain(app);
    await app.unified.click();

    await expect(app.diff.getByRole('img', { name: /^Chevauchement \d+ \/ 4 — / })).toHaveCount(3);
    await expect(banner(app, 4)).toBeVisible();
    expect(await sameRow(marker(app, 3), app.line("MOVE 'E101' TO WS-ERR"))).toBe(true);
    await page.keyboard.press('c');
    await expect(app.selection).toHaveText(/^Chevauchement 1 \/ 4 — /);
    await page.keyboard.press('Shift+C');
    await expect(app.selection).toHaveText(/^Chevauchement 4 \/ 4 — /);
    await expect(banner(app, 4)).toBeInViewport();
  });
});
