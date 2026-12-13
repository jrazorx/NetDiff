// Les réglages retenus dans l'adresse (spec #20, stories 47 à 52, ADR-0002) : le réglage des guides et le
// thème s'écrivent dans le fragment de l'adresse de la page (`#guides=8,4&theme=clair`), qu'on met en
// favori. Le fragment se lit à l'ouverture ; chaque changement le réécrit, sans navigation ni nouvelle entrée
// d'historique. Les valeurs par défaut ne s'écrivent pas. Les toggles, la vue, l'état du panneau et le code
// collé n'y vont jamais. Rien n'est stocké dans le navigateur.

import type { Page } from '@playwright/test';
import { expect, FILE_URL, NetDiffPage, OUTLINE_WIDTH, test } from './fixtures.ts';
import { AFTER, at, BEFORE, captureRows, expectGuides, text, type Guides } from './guides.ts';
import { lowContrastTexts, shownColors } from './contrast.ts';
import { cssColor } from './pixels.ts';

// Un écran large et haut : les deux colonnes du côte à côte et les premières rangées du diff tiennent à
// l'écran, entre le panneau ouvert et l'outline.
test.use({ viewport: { width: 1600 + OUTLINE_WIDTH, height: 900 } });

/**
 * Côte à côte, tout déplié, les neuf premières rangées de la source des guides, avec un guide tous les
 * 4 caractères à partir de la colonne 8 : les mêmes des deux côtés.
 */
const EIGHT_FOUR: readonly (readonly [Guides, Guides])[] = [
  [[8, 12, 16], [8, 12, 16]], // ligne blanche en tête de source, indentée comme le commentaire
  [[8, 12, 16], [8, 12, 16]], // commentaire en colonne 18
  [[], []], // PROCEDURE DIVISION.
  [[], []], // paragraphe en zone A
  [[8], [8]], // IF en Colonne B
  [[8, 12], [8, 12]], // imbrication en 15
  [[8, 12, 16], [8, 12, 16]], // imbrication en 18
  [[8, 12, 16, 20], [8, 12, 16, 20]], // ligne blanche entre 18 et 21
  [[8, 12, 16, 20], [8, 12, 16, 20]], // la modification, en colonne 21
];

/** Les mêmes rangées, au réglage par défaut : un guide tous les 3 caractères à partir de la colonne 12. */
const DEFAULT: readonly (readonly [Guides, Guides])[] = [
  [[12, 15], [12, 15]],
  [[12, 15], [12, 15]],
  [[], []],
  [[], []],
  [[], []],
  [[12], [12]],
  [[12, 15], [12, 15]],
  [[12, 15, 18], [12, 15, 18]],
  [[12, 15, 18], [12, 15, 18]],
];

/** Les mêmes rangées, sans aucun guide : seuls les repères des colonnes 8, 12 et 72. */
const NONE: readonly (readonly [Guides, Guides])[] = DEFAULT.map(() => [[], []]);

/** Le fond de la page de chaque thème. */
const PAGE_BACKGROUND = { dark: '#14171c', light: '#eef0f3' } as const;

/** Le thème affiché, lu sur le fond de la page. */
async function shownTheme(page: Page): Promise<keyof typeof PAGE_BACKGROUND | 'inconnu'> {
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  return (['dark', 'light'] as const).find((theme) => background === cssColor(PAGE_BACKGROUND[theme])) ?? 'inconnu';
}

/** Les guides des neuf premières rangées du diff de la source des guides, tout déplié. */
async function expectShownGuides(app: NetDiffPage, page: Page, expected: readonly (readonly [Guides, Guides])[]): Promise<void> {
  await app.expandAll.click();
  await page.mouse.move(0, 0);
  expectGuides(await captureRows(page, app.line('* PROGRAMME FICTIF'), 1, expected.length), expected);
}

/** Ce que montrent ⚙ et le bouton du thème. */
async function shownSettings(app: NetDiffPage) {
  await app.openSettings();
  const shown = {
    step: await app.guideStep.inputValue(),
    start: await app.guideStart.inputValue(),
    none: await app.noGuides.isChecked(),
    light: await app.themeButton.getAttribute('aria-pressed'),
  };
  await app.page.keyboard.press('Escape');
  await expect(app.settings).toBeHidden();
  return shown;
}

/** Un repère posé dans la page : il disparaîtrait avec elle si un réglage la rechargeait. */
async function markDocument(page: Page): Promise<() => Promise<{ sameDocument: boolean; history: number }>> {
  const history = await page.evaluate(() => {
    (window as unknown as { netdiffDocument: string }).netdiffDocument = 'le même';
    return window.history.length;
  });
  return async () => {
    const now = await page.evaluate(() => ({
      sameDocument: (window as unknown as { netdiffDocument?: string }).netdiffDocument === 'le même',
      history: window.history.length,
    }));
    return { sameDocument: now.sameDocument, history: now.history - history };
  };
}

/** Colle la source synthétique des guides : `MOVE 2` y devient `MOVE 3`. */
async function pasteSource(app: NetDiffPage): Promise<void> {
  await app.pasteChangeSet(text(BEFORE), text(AFTER));
  await expect(app.line('MOVE 3 TO WS-RS')).toBeVisible();
}

test.describe('écriture du fragment', () => {
  test('changer un réglage ou le thème réécrit le fragment, sans navigation ni nouvelle entrée d’historique', async ({ app, page }) => {
    await app.open();
    await pasteSource(app);
    const address = await app.address();
    expect(address).not.toContain('#');
    const unchanged = await markDocument(page);

    await app.openSettings();
    await app.guideStart.fill('8');
    expect(await app.address()).toBe(`${address}#guides=8,3`);
    await app.guideStep.fill('4');
    expect(await app.address()).toBe(`${address}#guides=8,4`);
    await app.themeButton.click();
    expect(await app.address()).toBe(`${address}#guides=8,4&theme=clair`);
    await app.openSettings();
    await app.noGuides.check();
    expect(await app.address()).toBe(`${address}#guides=aucun&theme=clair`);

    // Le même document, la même entrée d'historique : le code collé est toujours là.
    expect(await unchanged()).toEqual({ sameDocument: true, history: 0 });
    await expect(app.line('MOVE 3 TO WS-RS')).toBeVisible();
  });

  test('aux valeurs par défaut, l’adresse n’a pas de fragment', async ({ app }) => {
    await app.open();
    const address = await app.address();

    await app.themeButton.click();
    expect(await app.address()).toBe(`${address}#theme=clair`);
    await app.themeButton.click();
    expect(await app.address()).toBe(address);

    await app.openSettings();
    await app.guideStep.fill('4');
    expect(await app.address()).toBe(`${address}#guides=12,4`);
    await app.guideStep.fill('3');
    expect(await app.address()).toBe(address);

    await app.noGuides.check();
    expect(await app.address()).toBe(`${address}#guides=aucun`);
    await app.noGuides.uncheck();
    expect(await app.address()).toBe(address);
  });
});

test.describe('lecture du fragment', () => {
  test('une page ouverte avec #guides=8,4&theme=clair applique ces réglages', async ({ app, page }) => {
    await app.open('/#guides=8,4&theme=clair');

    expect(await shownTheme(page)).toBe('light');
    expect(await shownSettings(app)).toEqual({ step: '4', start: '8', none: false, light: 'true' });
    await pasteSource(app);
    await expectShownGuides(app, page, EIGHT_FOUR);
    // Lire le fragment ne le réécrit pas.
    expect(await app.address()).toMatch(/\/#guides=8,4&theme=clair$/);
  });

  test('#guides=aucun masque les guides', async ({ app, page }) => {
    await app.open('/#guides=aucun');

    expect(await shownSettings(app)).toEqual({ step: '3', start: '12', none: true, light: 'false' });
    await pasteSource(app);
    await expectShownGuides(app, page, NONE);
  });

  test('un fragment illisible donne les valeurs par défaut', async ({ app, page }) => {
    for (const fragment of [
      '#guides=7,3&theme=bleu',
      '#guides=12,13',
      '#guides=8,4,2',
      '#guides=8;4&theme=CLAIR',
      '#guides=+8,4',
      '#guides&theme',
      '#%E9%%=&&=',
      '#guides=aucune',
    ]) {
      // Une nouvelle ouverture : aller d'un fragment à l'autre ne recharge pas la page.
      await page.goto('about:blank');
      await app.open(`/${fragment}`);
      expect(await shownTheme(page), fragment).toBe('dark');
      expect(await shownSettings(app), fragment).toEqual({ step: '3', start: '12', none: false, light: 'false' });
    }
    await pasteSource(app);
    await expectShownGuides(app, page, DEFAULT);
  });

  test('un paramètre inconnu ou illisible est ignoré, et les autres s’appliquent', async ({ app, page }) => {
    await app.open('/#vue=unifiee&guides=abc&theme=clair&panneau=replie');

    expect(await shownTheme(page)).toBe('light');
    expect(await shownSettings(app)).toEqual({ step: '3', start: '12', none: false, light: 'true' });
    await pasteSource(app);
    await expect(app.sideBySide).toHaveAttribute('aria-pressed', 'true');
    await expectShownGuides(app, page, DEFAULT);
  });
});

test('les toggles n’apparaissent jamais dans le fragment et restent désactivés à l’ouverture ; la vue non plus', async ({
  app,
  context,
}) => {
  await app.open('/#guides=8,4&theme=clair&espaces=oui&casse=oui');
  await pasteSource(app);
  await expect(app.ignoreWhitespace).toHaveAttribute('aria-pressed', 'false');
  await expect(app.ignoreCase).toHaveAttribute('aria-pressed', 'false');
  const opened = await app.address();

  await app.ignoreWhitespace.click();
  await app.ignoreCase.click();
  await app.unified.click();
  await expect(app.ignoreWhitespace).toHaveAttribute('aria-pressed', 'true');
  await expect(app.ignoreCase).toHaveAttribute('aria-pressed', 'true');
  expect(await app.address()).toBe(opened);
  await app.openSettings();
  await app.guideStep.fill('5');
  const address = await app.address();
  expect(address).toMatch(/\/#guides=8,5&theme=clair$/);

  // L'adresse rouverte, comme un favori : ses réglages, les toggles désactivés, la vue côte à côte.
  const reopened = new NetDiffPage(await context.newPage());
  await reopened.open(address);
  await pasteSource(reopened);
  await expect(reopened.themeButton).toHaveAttribute('aria-pressed', 'true');
  await expect(reopened.ignoreWhitespace).toHaveAttribute('aria-pressed', 'false');
  await expect(reopened.ignoreCase).toHaveAttribute('aria-pressed', 'false');
  await expect(reopened.sideBySide).toHaveAttribute('aria-pressed', 'true');
  expect(await shownSettings(reopened)).toEqual({ step: '5', start: '8', none: false, light: 'true' });
});

test('le diff d’un écart tiers suit le réglage des guides du diff net', async ({ app, page }) => {
  // Un tiers ajoute DISPLAY WS-CODE en colonne 18, sous MOVE 1 ; le change set 2 change MOVE 1 en MOVE 4.
  const withThirdParty = [...AFTER.slice(0, 7), at(18, 'DISPLAY WS-CODE'), ...AFTER.slice(7)];
  await app.open('/#guides=8,4');
  await app.pasteChain([
    { before: text(BEFORE), after: text(AFTER) },
    { before: text(withThirdParty), after: text(withThirdParty.map((line) => line.replace('MOVE 1', 'MOVE 4'))) },
  ]);

  await app.gap(1).getByRole('button').click();
  const dialog = page.getByRole('dialog', { name: 'Écart tiers entre les change sets 1 et 2' });
  const added = dialog.getByText('DISPLAY WS-CODE', { exact: true });
  await expect(added).toBeVisible();
  await page.mouse.move(0, 0);

  // L'ajout, côté Avant 2 seulement : un guide tous les 4 caractères à partir de la colonne 8.
  expectGuides(await captureRows(page, added, 0, 1), [[[8, 12, 16]]]);
});

for (const theme of ['dark', 'light'] as const) {
  test(`l’encadré des réglages se lit en contraste AA, thème ${theme === 'dark' ? 'sombre' : 'clair'}, même avec une valeur refusée`, async ({
    app,
  }) => {
    await app.open();
    await app.useTheme(theme);
    await app.openSettings();

    // L'audit voit bien les textes de l'encadré, dont les bornes, plus pâles que la phrase.
    expect((await shownColors(app.page, '[popover]')).size).toBeGreaterThanOrEqual(2);
    expect(await lowContrastTexts(app.page, { root: '[popover]' })).toEqual([]);
    await app.guideStep.fill('13');
    expect(await lowContrastTexts(app.page, { root: '[popover]' })).toEqual([]);
  });
}

test.describe('version hors-ligne', () => {
  test.use({ offline: true });

  test('en file://, réseau coupé, le fragment se lit à l’ouverture et se réécrit à chaque changement, sans navigation', async ({
    app,
    page,
  }) => {
    await app.open(`${FILE_URL}#guides=8,4&theme=clair`);

    expect(await shownTheme(page)).toBe('light');
    expect(await shownSettings(app)).toEqual({ step: '4', start: '8', none: false, light: 'true' });
    await pasteSource(app);
    await expectShownGuides(app, page, EIGHT_FOUR);
    const unchanged = await markDocument(page);

    await app.themeButton.click();
    expect(await app.address()).toBe(`${FILE_URL}#guides=8,4`);
    await app.openSettings();
    await app.guideStep.fill('3');
    await app.guideStart.fill('12');
    expect(await app.address()).toBe(FILE_URL);
    await app.noGuides.check();
    expect(await app.address()).toBe(`${FILE_URL}#guides=aucun`);

    expect(await unchanged()).toEqual({ sameDocument: true, history: 0 });
    await expect(app.line('MOVE 3 TO WS-RS')).toBeVisible();
  });
});
