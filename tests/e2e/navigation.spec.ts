// Le ruban de repères le long de l'ascenseur, et la navigation au clavier d'une différence à l'autre.

import type { LaunchOptions, Page } from '@playwright/test';
import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { syntheticChangeSet } from '../cobol/volume.ts';
import { expect, test as base } from './fixtures.ts';
import { cssColor, hex, pixels } from './pixels.ts';

/**
 * Le ruban longe l'ascenseur : ici, il faut le voir. Playwright masque les ascenseurs de Chromium sans
 * écran (`--hide-scrollbars`) ; on garde le reste des options de lancement du projet.
 */
const test = base.extend<object, { launchOptions: LaunchOptions }>({
  launchOptions: [
    async ({ launchOptions }, use) => use({ ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] }),
    { scope: 'worker' },
  ],
});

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

/**
 * Ce qui, dans le ruban, ne correspond pas au document affiché : le ruban doit longer la piste de
 * l'ascenseur (même haut, même hauteur que la zone visible), et chaque repère doit être centré sur sa
 * différence, à l'échelle de toute la hauteur du document, sans sortir du ruban. Vide si tout concorde.
 */
async function ribbonMismatches(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const ribbon = document.querySelector('nav[aria-label="Ruban de repères"]')!;
    const markers = [...ribbon.querySelectorAll('button[title^="Différence "]')];
    const differences = [...document.querySelectorAll('[role=group][aria-label^="Différence "]')];
    let scroller = differences[0]!.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    const track = scroller.getBoundingClientRect();
    const box = ribbon.getBoundingClientRect();
    const mismatches: string[] = [];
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

test.describe('ruban de repères', () => {
  test('un repère par différence, de la couleur de son type, tous de la même largeur', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);

    await expect(app.markers).toHaveCount(3);
    const background = (n: number) => app.marker(n).evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await background(1)).toBe(cssColor('#f2707a'));
    expect(await background(2)).toBe(cssColor('#6ea8ff'));
    expect(await background(3)).toBe(cssColor('#4cc276'));
    const widths = await Promise.all([1, 2, 3].map(async (n) => (await app.marker(n).boundingBox())!.width));
    expect(widths[0]).toBeGreaterThan(0);
    expect(widths).toEqual([widths[0], widths[0], widths[0]]);
  });

  test('il longe l’ascenseur, et chaque repère est à l’échelle de ce qui est affiché, une zone repliée comptant pour une ligne', async ({
    app,
    page,
  }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);

    await expect(app.markers).toHaveCount(changeSet.differences);
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
  });

  test('chaque repère est en face du curseur de l’ascenseur quand sa différence est au milieu de l’écran', async ({ app, page }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect(app.markers).toHaveCount(changeSet.differences);

    for (const n of [1, Math.ceil(changeSet.differences / 2), changeSet.differences]) {
      const scrollbar = await app.difference(n).evaluate((difference) => {
        difference.scrollIntoView({ block: 'center' });
        let scroller = difference.parentElement!;
        while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
        const box = scroller.getBoundingClientRect();
        const width = scroller.offsetWidth - scroller.clientWidth;
        return { x: box.right - width / 2, top: box.top, height: scroller.clientHeight, width };
      });
      expect(scrollbar.width, 'un ascenseur toujours visible, le long du ruban').toBeGreaterThan(0);
      // Le curseur : les pixels de l'ascenseur qui ne sont pas de la couleur de sa piste, la plus fréquente.
      const column = (await pixels(page, scrollbar.x, scrollbar.top, 1, scrollbar.height)).map((row) => hex(row[0]!));
      const counts = new Map<string, number>();
      for (const color of column) counts.set(color, (counts.get(color) ?? 0) + 1);
      const trackColor = [...counts].sort((a, b) => b[1] - a[1])[0]![0];
      const thumb = column.flatMap((color, y) => (color === trackColor ? [] : [y]));
      expect(thumb.length).toBeGreaterThan(0);
      const marker = (await app.marker(n).boundingBox())!;
      const center = marker.y + marker.height / 2 - scrollbar.top;
      expect(center).toBeGreaterThanOrEqual(thumb[0]! - 4);
      expect(center).toBeLessThanOrEqual(thumb.at(-1)! + 4);
    }
  });
});
