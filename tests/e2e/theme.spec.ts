// Le thème (spec, stories 99 à 101) : sombre par défaut, une petite icône pour passer en clair, ni suivi
// du réglage du système ni mémorisation.

import type { Page } from '@playwright/test';
import { expect, test, type NetDiffPage } from './fixtures.ts';
import { cssColor } from './pixels.ts';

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

/** L'icône qui bascule le thème, dans l'en-tête. */
function themeButton(app: NetDiffPage) {
  return app.page.getByRole('banner').getByRole('button', { name: 'Thème clair' });
}

test.describe('thème', () => {
  test('sombre par défaut ; une petite icône bascule en clair, puis de nouveau en sombre', async ({ app, page }) => {
    await app.open();

    const button = themeButton(app);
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
    await themeButton(app).click();

    expect(await shownTheme(page)).toBe('light');
  });

  test('le thème n’est pas mémorisé : rien n’est stocké, et la page rouverte est en sombre', async ({ app, page, context }) => {
    await app.open();
    await themeButton(app).click();
    expect(await shownTheme(page)).toBe('light');

    expect(
      await page.evaluate(() => ({ localStorage: localStorage.length, sessionStorage: sessionStorage.length, cookie: document.cookie })),
    ).toEqual({ localStorage: 0, sessionStorage: 0, cookie: '' });
    expect(await context.cookies()).toEqual([]);

    await page.reload();

    expect(await shownTheme(page)).toBe('dark');
    await expect(themeButton(app)).toHaveAttribute('aria-pressed', 'false');
  });
});
