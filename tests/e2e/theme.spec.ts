// Le thème (spec, stories 99 à 101) : sombre par défaut, une petite icône pour passer en clair, sans suivi
// du réglage du système. Depuis la v1.1 (spec #20, ADR-0002), il est retenu dans le fragment de l'adresse,
// pour un favori, jamais dans un stockage du navigateur.

import type { Locator, Page } from '@playwright/test';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, PGM0_LINES, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, OUTLINE_WIDTH, test } from './fixtures.ts';
import { blend, colorAt, cssColor, near, rgb, type Rgb } from './pixels.ts';

// Un écran large : les couleurs se lisent sur les deux colonnes du côte à côte, qui tiennent en entier entre
// le panneau ouvert et l'outline (ADR-0006, ADR-0008).
test.use({ viewport: { width: 1600 + OUTLINE_WIDTH, height: 720 } });

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Un voile : une couleur et son opacité. */
type Wash = readonly [Rgb, number];

/**
 * La palette de la spec (#1, « Interface », tableau issu du prototype d'affichage), pour chaque thème.
 * Les mots survolés, l'anneau qui les encadre et le panneau viennent du prototype et de l'application.
 */
const PALETTE = {
  dark: {
    addition: { stroke: '#4cc276', background: '#16301f' },
    deletion: { stroke: '#f2707a', background: '#3b1c21' },
    modification: { stroke: '#6ea8ff', background: '#1a2a45' },
    overlap: { stroke: '#ff9a3c', background: '#3a2614' },
    selection: { stroke: '#f4f6fa', wash: [WHITE, 0.045] as Wash },
    words: { removed: '#a23542', added: '#2a7a47', removedHover: '#b33b49', addedHover: '#2b7e4b', ring: 'rgba(255, 255, 255, 0.85)' },
    hover: { row: [WHITE, 0.05] as Wash, difference: [WHITE, 0.03] as Wash },
    panel: '#1b1f26',
  },
  light: {
    addition: { stroke: '#18793e', background: '#e1f5e6' },
    deletion: { stroke: '#bf2930', background: '#fde7e7' },
    modification: { stroke: '#2462d8', background: '#e4edfc' },
    overlap: { stroke: '#c25700', background: '#fff0e0' },
    selection: { stroke: '#1b2230', wash: [BLACK, 0.035] as Wash },
    words: { removed: '#fbd0d0', added: '#b4e8c2', removedHover: '#fde0e0', addedHover: '#c6efd1', ring: 'rgba(0, 0, 0, 0.6)' },
    hover: { row: [BLACK, 0.045] as Wash, difference: [BLACK, 0.035] as Wash },
    panel: '#ffffff',
  },
} as const;

const THEMES = [
  { theme: 'dark', name: 'thème sombre' },
  { theme: 'light', name: 'thème clair' },
] as const;

/**
 * PGM0 dont le change set supprime `MOVE SPACES TO WS-LIB` (ligne 9), remplace `MOVE 'E001'` (ligne 15)
 * par `MOVE 'E010'` et ajoute `DISPLAY WS-RC` après `DISPLAY WS-ERR` (ligne 22).
 */
const THREE_KINDS = text([
  ...PGM0_LINES.slice(0, 8),
  ...PGM0_LINES.slice(9, 14),
  "              MOVE 'E010' TO WS-ERR",
  ...PGM0_LINES.slice(15, 22),
  '           DISPLAY WS-RC',
  ...PGM0_LINES.slice(22),
]);

/** PGM0 dont le change set remplace `MOVE 'E001'` (ligne 15) par `MOVE 'E010'`. */
const E010 = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

/**
 * Une paire de lignes dont le nombre et le nom changent (`30` → `45`, `ws-delai` → `ws-delai-fin`), sous un
 * commentaire et une ligne inchangée qui montrent les mêmes sortes de mots hors de tout surlignage.
 */
const WORDS = {
  before: text(['       PROCEDURE DIVISION.', '      * delai de paiement', '           move 12 to ws-jours', '           move 30 to ws-delai', '           goback.']),
  after: text(['       PROCEDURE DIVISION.', '      * delai de paiement', '           move 12 to ws-jours', '           move 45 to ws-delai-fin', '           goback.']),
};

const backgroundOf = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);

/** La couleur du texte `token`, dans l'élément `cell`. */
function colorOf(cell: Locator, token: string): Promise<string> {
  return cell.evaluate((element, token) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent?.includes(token)) return getComputedStyle(node.parentElement!).color;
    }
    throw new Error(`Texte introuvable : ${token}`);
  }, token);
}

/** La couleur peinte dans la marge d'une ligne de code, avant le signe et au-dessus du texte. */
async function marginColor(page: Page, line: Locator): Promise<Rgb> {
  const box = (await line.boundingBox())!;
  return colorAt(page, box.x + 4, box.y + 3);
}

const washed = (color: Rgb, ...washes: Wash[]) => washes.reduce((under, [ink, alpha]) => blend(under, ink, alpha), color);

/** Le fond de la page : celui de chaque thème (palette du prototype d'affichage). */
const PAGE_BACKGROUND = { dark: '#14171c', light: '#eef0f3' } as const;

type Theme = keyof typeof PAGE_BACKGROUND;

/** Le thème affiché, lu sur le fond de la page et sur le jeu de couleurs que la page donne au navigateur. */
async function shownTheme(page: Page): Promise<Theme | 'inconnu'> {
  const { background, colorScheme } = await page.evaluate(() => ({
    background: getComputedStyle(document.body).backgroundColor,
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
  }));
  for (const theme of ['dark', 'light'] as const) {
    if (background === cssColor(PAGE_BACKGROUND[theme]) && colorScheme === theme) return theme;
  }
  return 'inconnu';
}

test.describe('thème', () => {
  test('sombre par défaut ; une petite icône bascule en clair, puis de nouveau en sombre', async ({ app, page }) => {
    await app.open();

    const button = app.themeButton;
    expect(await shownTheme(page)).toBe('dark');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button).toHaveText('☀');
    await expect(button).toHaveAttribute('title', 'Passer en thème clair');
    const { width, height } = (await button.boundingBox())!;
    expect(Math.max(width, height)).toBeLessThanOrEqual(32);

    await button.click();

    expect(await shownTheme(page)).toBe('light');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button).toHaveText('☾');
    await expect(button).toHaveAttribute('title', 'Passer en thème sombre');

    await button.click();

    expect(await shownTheme(page)).toBe('dark');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  test('le thème ne suit pas le réglage du système', async ({ app, page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await app.open();

    expect(await shownTheme(page)).toBe('dark');

    await page.emulateMedia({ colorScheme: 'dark' });
    await app.themeButton.click();

    expect(await shownTheme(page)).toBe('light');
  });

  test('le thème n’est retenu que dans l’adresse : rien n’est stocké, et la page rouverte sans fragment est en sombre', async ({
    app,
    page,
    context,
  }) => {
    await app.open();
    await app.themeButton.click();
    expect(await shownTheme(page)).toBe('light');

    expect(
      await page.evaluate(() => ({ localStorage: localStorage.length, sessionStorage: sessionStorage.length, cookie: document.cookie })),
    ).toEqual({ localStorage: 0, sessionStorage: 0, cookie: '' });
    expect(await context.cookies()).toEqual([]);

    // Rechargée, la page garde son adresse, et le thème qu'elle retient…
    await page.reload();
    expect(await shownTheme(page)).toBe('light');
    await expect(app.themeButton).toHaveAttribute('aria-pressed', 'true');

    // … mais ouverte sans fragment, elle est en sombre.
    await page.goto('about:blank');
    await app.open();
    expect(await shownTheme(page)).toBe('dark');
    await expect(app.themeButton).toHaveAttribute('aria-pressed', 'false');
  });
});

for (const { theme, name } of THEMES) {
  const palette = PALETTE[theme];

  test.describe(`palette du ${name}`, () => {
    test('chaque type de différence a son trait, son fond et son repère', async ({ app }) => {
      await app.open();
      await app.useTheme(theme);
      await app.pasteChangeSet(PGM0, THREE_KINDS);

      const { deletion, modification, addition } = palette;
      const frame = (style: string, color: string) => expect.objectContaining({ style, color: cssColor(color) });
      expect(await app.frames(app.difference(1))).toEqual({ base: frame('solid', deletion.stroke), after: frame('dashed', deletion.stroke) });
      expect(await app.frames(app.difference(2))).toEqual({ base: frame('solid', modification.stroke), after: frame('solid', modification.stroke) });
      expect(await app.frames(app.difference(3))).toEqual({ base: frame('dashed', addition.stroke), after: frame('solid', addition.stroke) });
      expect(await backgroundOf(app.line('MOVE SPACES TO WS-LIB'))).toBe(cssColor(deletion.background));
      expect(await backgroundOf(app.line("MOVE 'E001' TO WS-ERR"))).toBe(cssColor(modification.background));
      expect(await backgroundOf(app.line("MOVE 'E010' TO WS-ERR"))).toBe(cssColor(modification.background));
      expect(await backgroundOf(app.line('DISPLAY WS-RC'))).toBe(cssColor(addition.background));
      expect(await Promise.all([1, 2, 3].map((n) => backgroundOf(app.marker(n))))).toEqual(
        [deletion, modification, addition].map(({ stroke }) => cssColor(stroke)),
      );
    });

    test('un chevauchement a son marqueur, son losange et son bandeau', async ({ app }) => {
      await app.open();
      await app.useTheme(theme);
      await app.pasteChain(OVERLAP_CHAIN);

      const { overlap } = palette;
      const marker = app.diff.getByRole('img', { name: /^Chevauchement 2 \/ 4 — / });
      const diamond = app.ribbon.getByRole('button', { name: /^Chevauchement 2 \/ 4 — / });
      const banner = app.diff.getByRole('button', { name: /^Chevauchement 4 \/ 4 — [^·:]+ : / });
      expect(await backgroundOf(marker)).toBe(cssColor(overlap.stroke));
      expect(await backgroundOf(diamond)).toBe(cssColor(overlap.stroke));
      expect(await backgroundOf(banner)).toBe(cssColor(overlap.background));
    });

    test('la différence sélectionnée a des cadres de 2 px et un voile ; le survol éclaircit la ligne et la différence', async ({
      app,
      page,
    }) => {
      await app.open();
      await app.useTheme(theme);
      await app.pasteChangeSet(PGM0, E010);
      const { modification, selection, hover } = palette;
      const removed = app.line("MOVE 'E001' TO WS-ERR");
      const added = app.line("MOVE 'E010' TO WS-ERR");
      const background = rgb(modification.background);
      expect(await marginColor(page, removed)).toEqual(background);

      // Survol d'une ligne de la différence : la ligne (des deux côtés), puis la différence.
      await added.hover();
      for (const line of [removed, added]) {
        expect(near(await marginColor(page, line), washed(background, hover.row, hover.difference), 1)).toBe(true);
      }

      // Sélection, pointeur ailleurs : cadres de 2 px et voile, sur toute la différence.
      await added.click();
      await page.mouse.move(0, 0);
      const selected = expect.objectContaining({ style: 'solid', width: '2px', color: cssColor(selection.stroke) });
      expect(await app.frames(app.difference(1))).toEqual({ base: selected, after: selected });
      expect(near(await marginColor(page, removed), washed(background, selection.wash), 1)).toBe(true);

      // Une ligne inchangée survolée s'éclaircit des deux côtés.
      const unchanged = app.line('ADD 1 TO WS-CPT');
      await unchanged.first().hover();
      for (const line of await unchanged.all()) {
        expect(near(await marginColor(page, line), washed(rgb(palette.panel), hover.row), 1)).toBe(true);
      }
    });

    test('les mots changés ont leur fond, et le survol les éclaircit et les encadre sans changer leur texte', async ({ app }) => {
      await app.open();
      await app.useTheme(theme);
      await app.pasteChangeSet(WORDS.before, WORDS.after);
      const { words } = palette;
      const thirty = app.line('move 30 to ws-delai').getByRole('deletion').filter({ hasText: '30' });
      const fortyFive = app.line('move 45 to ws-delai-fin').getByRole('insertion').filter({ hasText: '45' });
      const longerName = app.line('move 45 to ws-delai-fin').getByRole('insertion').filter({ hasText: 'ws-delai-fin' });
      const look = (word: Locator) =>
        word.evaluate((element) => {
          const style = getComputedStyle(element);
          return { background: style.backgroundColor, outline: `${style.outlineStyle} ${style.outlineColor}`, decoration: style.textDecorationLine };
        });

      expect(await look(thirty)).toEqual({ background: cssColor(words.removed), outline: expect.stringMatching(/^none/), decoration: 'none' });
      expect((await look(fortyFive)).background).toBe(cssColor(words.added));
      // Le texte des mots changés : blanc dans le thème sombre, les couleurs du code dans le clair.
      const unchanged = app.line('move 12 to ws-jours').first();
      const textColors = async () => [await colorOf(thirty, '30'), await colorOf(fortyFive, '45'), await colorOf(longerName, 'ws-delai-fin')];
      const expected =
        theme === 'dark'
          ? [cssColor('#ffffff'), cssColor('#ffffff'), cssColor('#ffffff')]
          : [await colorOf(unchanged, '12'), await colorOf(unchanged, '12'), await colorOf(unchanged, 'ws-jours')];
      expect(await textColors()).toEqual(expected);
      if (theme === 'dark') expect(await colorOf(app.line('* delai de paiement').first(), 'delai')).toBe(cssColor('#a9b5c7'));

      await thirty.hover();

      const ring = `solid ${words.ring}`;
      expect(await look(thirty)).toMatchObject({ background: cssColor(words.removedHover), outline: ring });
      expect(await look(fortyFive)).toMatchObject({ background: cssColor(words.addedHover), outline: ring });
      expect(await textColors()).toEqual(expected);
    });
  });
}
