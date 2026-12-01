// Le ruban de repères le long de l'ascenseur, la navigation au clavier d'une différence à l'autre, et la
// barre d'outils du diff avec ses boutons de navigation, qui font ce que font les raccourcis.

import type { LaunchOptions, Locator, Page } from '@playwright/test';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0_LINES, insertBefore, text } from '../cobol/pgm0.ts';
import { syntheticChangeSet } from '../cobol/volume.ts';
import { expect, test as base, type NetDiffPage } from './fixtures.ts';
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

// Un écran large : le côte à côte (environ 1 150 px) tient en entier à côté du panneau ouvert (ADR-0006),
// et chaque différence défilée à l'écran s'y voit sur toute sa largeur.
test.use({ viewport: { width: 1600, height: 720 } });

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

/** PGM0 dont le change set modifie `PERFORM 1000-INIT` (ligne 3) et ajoute trois lignes avant `END-IF` (ligne 17). */
const ONE_AND_THREE = text(
  insertBefore(16, '              MOVE 1 TO WS-RC', '              MOVE 2 TO WS-RS', '              MOVE 3 TO WS-RT').map((line, i) =>
    i === 2 ? '           PERFORM 1500-INIT' : line,
  ),
);

/**
 * Ce qui, dans le ruban, ne correspond pas au document affiché : le ruban doit longer la piste de
 * l'ascenseur (même haut, même hauteur que la zone visible), et chaque repère doit être centré sur sa
 * différence, à l'échelle de toute la hauteur du document, sans sortir du ruban. Vide si tout concorde.
 */
async function ribbonMismatches(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const ribbon = document.querySelector('nav[aria-label="Ruban de repères"]');
    const differences = [...document.querySelectorAll('[role=group][aria-label^="Différence "]')];
    // Tant que le Worker n'a pas répondu, une chaîne incomplète n'a pas encore de diff net.
    if (!ribbon || differences.length === 0) return ['pas encore de diff net'];
    const markers = [...ribbon.querySelectorAll('button[title^="Différence "]')];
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

  test('un repère a une hauteur proportionnelle au nombre de lignes de sa différence, et au moins 4 px', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), ONE_AND_THREE);
    await expect(app.markers).toHaveCount(2);
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    const height = async (n: number) => (await app.marker(n).boundingBox())!.height;
    expect(await height(1)).toBeGreaterThan(4);
    expect(Math.abs((await height(2)) - 3 * (await height(1)))).toBeLessThanOrEqual(1);

    // Sur une grosse source, une différence d'une ou deux lignes ne ferait pas un pixel de haut.
    const changeSet = syntheticChangeSet(3000, 10);
    await app.replaceChangeSet(changeSet.before, changeSet.after);
    await expect(app.markers).toHaveCount(changeSet.differences);
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    const heights = await app.markers.evaluateAll((markers) => markers.map((marker) => marker.getBoundingClientRect().height));
    expect(new Set(heights)).toEqual(new Set([4]));
  });

  test('un clic sur un repère sélectionne sa différence et la fait défiler à l’écran', async ({ app }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    const last = changeSet.differences;
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect(app.difference(last)).not.toBeInViewport();

    await app.marker(last).click();

    await expect(app.difference(last)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(last)).toBeInViewport({ ratio: 1 });
    await expect(app.selection).toHaveText(new RegExp(`^Différence ${last} / ${last} — `));
  });

  test('la zone cliquable d’un repère déborde de 3 px', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), ONE_AND_THREE);
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);

    const first = (await app.marker(1).boundingBox())!;
    await page.mouse.click(first.x + first.width / 2, first.y - 2.5);
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');

    const second = (await app.marker(2).boundingBox())!;
    await page.mouse.click(second.x + second.width + 2.5, second.y + second.height + 2.5);
    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
  });

  test('un repère survolé prend l’aspect de la sélection et affiche une infobulle en clair', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);
    const look = (n: number) =>
      app.marker(n).evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor} ${style.outlineOffset}`;
      });
    const plain = await look(3);

    await app.line('MOVE SPACES TO WS-LIB').click();
    const selected = await look(1);
    expect(selected).toContain(cssColor('#f4f6fa'));
    expect(selected).not.toBe(plain);

    await app.marker(3).hover();
    expect(await look(3)).toBe(selected);
    await expect(app.marker(2)).toHaveAttribute(
      'title',
      "Différence 2 / 3 — modification · ligne 15 de la base → ligne 14 de l'Après · Cliquer pour la sélectionner",
    );
    await expect(app.marker(3)).toHaveAttribute(
      'title',
      "Différence 3 / 3 — ajout · ligne 22 de l'Après, insérée après la ligne 22 de la base · Cliquer pour la sélectionner",
    );
  });

  test('les repères se recalent quand on déplie une zone, avec « Tout déplier » et son relâchement, et après un Ctrl+F', async ({
    app,
    page,
  }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    const markerTop = async () => (await app.marker(2).boundingBox())!.y;
    const folded = await markerTop();

    await app.folds.first().click();
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    expect(await markerTop()).not.toBe(folded);

    await app.expandAll.click();
    await expect(app.folds).toHaveCount(0);
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);

    await app.expandAll.click();
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    expect(await markerTop()).toBe(folded);

    // Le paragraphe P00255 est au milieu d'une zone repliée, entre les différences des paragraphes 250 et 260.
    await app.findInPage('* FIN DU PARAGRAPHE P00255');
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    // Le document a grandi : toute l'échelle du ruban a changé.
    expect(await markerTop()).not.toBe(folded);
  });
});

test.describe('ruban de repères, depuis le document', () => {
  test('une différence survolée encadre finement son repère', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);
    const outline = (n: number) =>
      app.marker(n).evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`;
      });

    await app.line("MOVE 'E010' TO WS-ERR").hover();
    expect(await outline(2)).toBe(`solid 1px ${cssColor('#f4f6fa')}`);
    expect(await outline(1)).toMatch(/^none /);

    await page.mouse.move(0, 0);
    expect(await outline(2)).toMatch(/^none /);
  });
});

test.describe('ruban de repères, hors des repères', () => {
  test('un clic entre les repères fait défiler le document jusqu’à cet endroit, sans rien sélectionner', async ({ app, page }) => {
    // Une différence tous les 100 paragraphes : le ruban est presque vide.
    const changeSet = syntheticChangeSet(3000, 100);
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await app.expandAll.click();
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    const ribbon = (await app.ribbon.boundingBox())!;
    const markers = await app.markers.evaluateAll((elements) => elements.map((marker) => marker.getBoundingClientRect()));
    // Le point le plus éloigné de tout repère, entre le premier et le dernier.
    let y = ribbon.y + ribbon.height / 2;
    for (let candidate = ribbon.y + 10; candidate < ribbon.y + ribbon.height - 10; candidate++) {
      const distance = (at: number) => Math.min(...markers.map((m) => Math.max(m.top - at, at - m.bottom)));
      if (distance(candidate) > distance(y)) y = candidate;
    }

    await page.mouse.click(ribbon.x + ribbon.width / 2, y);

    const fraction = (y - ribbon.y) / ribbon.height;
    const center = await app.ribbon.evaluate(() => {
      let scroller = document.querySelector('[role=group][aria-label^="Différence"]')!.parentElement!;
      while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
      return (scroller.scrollTop + scroller.clientHeight / 2) / scroller.scrollHeight;
    });
    expect(Math.abs(center - fraction)).toBeLessThan(0.01);
    await expect(app.selection).toHaveText('Aucune sélection');
  });
});

test.describe('clavier', () => {
  test('N et P passent à la différence suivante ou précédente et la font défiler à l’écran, en faisant le tour', async ({
    app,
    page,
  }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    const last = changeSet.differences;
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect(app.difference(last)).toBeAttached();

    await page.keyboard.press('n');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('n');
    await expect(app.selection).toHaveText(new RegExp(`^Différence 2 / ${last} — `));
    await page.keyboard.press('p');
    await expect(app.selection).toHaveText(new RegExp(`^Différence 1 / ${last} — `));

    await page.keyboard.press('p');
    await expect(app.difference(last)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(last)).toBeInViewport({ ratio: 1 });
    await expect(app.status).toHaveText('Retour à la dernière différence.');

    await page.keyboard.press('n');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(1)).toBeInViewport({ ratio: 1 });
    await expect(app.status).toHaveText('Retour à la première différence.');
  });

  test('Ctrl+. et Ctrl+, passent aussi à la différence suivante ou précédente', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);
    await expect(app.difference(3)).toBeAttached();

    await page.keyboard.press('Control+.');
    await page.keyboard.press('Control+.');
    await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
    await page.keyboard.press('Control+,');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
  });

  test('Échap désélectionne', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);
    await app.line('DISPLAY WS-RC').click();
    await expect(app.marker(3)).toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('Escape');

    await expect(app.selection).toHaveText('Aucune sélection');
    await expect(app.difference(3)).not.toHaveAttribute('aria-current');
    await expect(app.marker(3)).not.toHaveAttribute('aria-current');
  });

  test('sans sélection, « suivante » part du haut de l’écran', async ({ app, page }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    // La différence 20 commence trois rangées sous le haut de l'écran ; la 19 est plus haut, hors de l'écran.
    await app.difference(20).evaluate((difference) => {
      difference.scrollIntoView({ block: 'start' });
      let scroller = difference.parentElement!;
      while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
      scroller.scrollTop -= 60;
    });

    await page.keyboard.press('n');

    await expect(app.difference(20)).toHaveAttribute('aria-current', 'true');
  });

  test('les raccourcis ne s’appliquent pas pendant une saisie', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);
    await app.line('DISPLAY WS-RC').click();
    // La zone de collage de l'étape en cours, dans le panneau, à côté du diff : « remplacer » lui donne le focus.
    await app.state(1, 'Après').click();
    await page.getByRole('button', { name: 'remplacer' }).click();
    await expect(app.zone).toBeFocused();

    await page.keyboard.press('Control+.');
    await page.keyboard.press('Escape');

    await expect(app.difference(3)).toHaveAttribute('aria-current', 'true');
  });
});

test.describe('en vue unifiée', () => {
  test('le ruban garde un repère par différence, à l’échelle de la vue unifiée', async ({ app, page }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), ONE_AND_THREE);
    await expect(app.markers).toHaveCount(2);

    await app.unified.click();

    await expect(app.markers).toHaveCount(2);
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
    // La modification d'une ligne y occupe deux rangées (− puis +), l'ajout de trois lignes trois rangées.
    const height = async (n: number) => (await app.marker(n).boundingBox())!.height;
    expect(Math.abs(2 * (await height(2)) - 3 * (await height(1)))).toBeLessThanOrEqual(1);

    const changeSet = syntheticChangeSet(3000, 10);
    await app.replaceChangeSet(changeSet.before, changeSet.after);
    await expect(app.markers).toHaveCount(changeSet.differences);
    await expect(app.unified).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => ribbonMismatches(page)).toEqual([]);
  });

  test('N et P parcourent les différences et les font défiler à l’écran', async ({ app, page }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    const last = changeSet.differences;
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect(app.difference(last)).toBeAttached();
    await app.unified.click();

    await page.keyboard.press('n');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');

    await page.keyboard.press('p');
    await expect(app.difference(last)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(last)).toBeInViewport({ ratio: 1 });

    await page.keyboard.press('n');
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(1)).toBeInViewport({ ratio: 1 });
  });
});

/** Un bouton de navigation de la barre d'outils du diff, par son nom : « Différence suivante »… */
function navigationButton(app: NetDiffPage, name: string): Locator {
  return app.diff.getByRole('button', { name, exact: true });
}

test.describe('barre d’outils du diff', () => {
  /** Les commandes de la barre, de gauche à droite : la vue, « Tout déplier », les toggles, la copie, puis la navigation. */
  const controls = (app: NetDiffPage) => [
    app.sideBySide,
    app.unified,
    app.expandAll,
    app.ignoreWhitespace,
    app.ignoreCase,
    app.copyUnified,
    app.differenceNavigation,
    app.overlapNavigation,
  ];

  test('elle tient sur une rangée : la vue, « Tout déplier », les toggles et la copie à gauche, la navigation à droite', async ({ app }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);
    await expect(app.overlapNavigation).toBeVisible();

    const boxes = await Promise.all(controls(app).map(async (control) => (await control.boundingBox())!));
    const middle = ({ y, height }: { y: number; height: number }) => y + height / 2;
    for (const [index, box] of boxes.entries()) {
      expect(Math.abs(middle(box) - middle(boxes[0]!)), `commande ${index + 1} sur la rangée`).toBeLessThanOrEqual(1);
      // Les deux boutons de vue sont accolés : leurs bordures se recouvrent d'un pixel.
      if (index > 0) expect(box.x, `commande ${index + 1} à droite de la précédente`).toBeGreaterThanOrEqual(boxes[index - 1]!.x + boxes[index - 1]!.width - 1);
    }
    // La navigation finit au bord droit de la colonne du diff ; la place libre la sépare de la copie.
    const diff = (await app.diff.boundingBox())!;
    const [copy, differences, overlaps] = boxes.slice(5);
    expect(Math.abs(overlaps!.x + overlaps!.width - (diff.x + diff.width))).toBeLessThanOrEqual(1);
    expect(differences!.x - (copy!.x + copy!.width)).toBeGreaterThan(100);
  });

  test('dans une fenêtre étroite, elle passe à la ligne sans sortir de la colonne du diff', async ({ app, page }) => {
    await page.setViewportSize({ width: 900, height: 720 });
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);
    await expect(app.overlapNavigation).toBeVisible();

    const diff = (await app.diff.boundingBox())!;
    const boxes = await Promise.all(controls(app).map(async (control) => (await control.boundingBox())!));
    for (const [index, box] of boxes.entries()) {
      expect(box.x, `commande ${index + 1} dans la colonne`).toBeGreaterThanOrEqual(diff.x);
      expect(box.x + box.width, `commande ${index + 1} dans la colonne`).toBeLessThanOrEqual(diff.x + diff.width);
    }
    expect(boxes.at(-1)!.y, 'la navigation sous la vue').toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height);
  });
});

test.describe('boutons de navigation', () => {
  test('le compte dit « N différences » sans sélection, « Différence n sur N » avec, et « Aucune différence » sur un diff net vide', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);
    const count = app.count(app.differenceNavigation);

    await expect(count).toHaveText('3 différences');
    await app.line("MOVE 'E010' TO WS-ERR").click();
    await expect(count).toHaveText('Différence 2 sur 3');
    await app.page.keyboard.press('Escape');
    await expect(count).toHaveText('3 différences');

    await app.replaceChangeSet(text(PGM0_LINES), ONE_AND_THREE.replace('1500-INIT', '1000-INIT'));
    await expect(count).toHaveText('1 différence');

    await app.replaceChangeSet(text(PGM0_LINES), text(PGM0_LINES));
    await expect(count).toHaveText('Aucune différence');
    await expect(app.selection).toHaveText('Aucune différence');
    // Rien à parcourir : les boutons sont sans effet.
    await expect(navigationButton(app, 'Différence précédente')).toBeDisabled();
    await expect(navigationButton(app, 'Différence suivante')).toBeDisabled();
  });

  test('« Aucune différence » aussi quand le diff net n’a aucune ligne : une source créée vide par le Work Item', async ({ app }) => {
    await app.open();
    await app.emptyBefore();
    await app.drop(app.zone, [{ name: 'VIDE.cbl', text: '' }]);
    await app.showNetDiff();

    await expect(app.count(app.differenceNavigation)).toHaveText('Aucune différence');
    await expect(app.selection).toHaveText('Aucune différence');
    await expect(navigationButton(app, 'Différence suivante')).toBeDisabled();
  });

  test('↓ et ↑ font comme N et P : la différence suivante ou précédente, à l’écran, en faisant le tour avec le même avis', async ({
    app,
    page,
  }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    const last = changeSet.differences;
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    await expect(app.difference(last)).toBeAttached();
    const next = navigationButton(app, 'Différence suivante');
    const previous = navigationButton(app, 'Différence précédente');
    const count = app.count(app.differenceNavigation);

    await next.click();
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(count).toHaveText(`Différence 1 sur ${last}`);
    // Clavier et boutons partagent la même sélection.
    await page.keyboard.press('n');
    await next.click();
    await expect(app.selection).toHaveText(new RegExp(`^Différence 3 / ${last} — `));
    await previous.click();
    await expect(count).toHaveText(`Différence 2 sur ${last}`);
    await previous.click();

    await previous.click();
    await expect(app.difference(last)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(last)).toBeInViewport({ ratio: 1 });
    await expect(app.status).toHaveText('Retour à la dernière différence.');
    await expect(count).toHaveText(`Différence ${last} sur ${last}`);

    await next.click();
    await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
    await expect(app.difference(1)).toBeInViewport({ ratio: 1 });
    await expect(app.status).toHaveText('Retour à la première différence.');
  });

  test('sans sélection, ↓ part du haut de l’écran, comme N', async ({ app }) => {
    const changeSet = syntheticChangeSet(3000, 10);
    await app.open();
    await app.pasteChangeSet(changeSet.before, changeSet.after);
    // La différence 20 commence trois rangées sous le haut de l'écran ; la 19 est plus haut, hors de l'écran.
    await app.difference(20).evaluate((difference) => {
      difference.scrollIntoView({ block: 'start' });
      let scroller = difference.parentElement!;
      while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
      scroller.scrollTop -= 60;
    });

    await navigationButton(app, 'Différence suivante').click();

    await expect(app.difference(20)).toHaveAttribute('aria-current', 'true');
  });

  test('le groupe des chevauchements n’existe que si la source en a ; ses boutons font comme C et ⇧C, bandeau compris', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(text(PGM0_LINES), THREE_KINDS);
    await expect(app.count(app.differenceNavigation)).toHaveText('3 différences');
    await expect(app.overlapNavigation).toHaveCount(0);

    await app.addSource();
    await app.pasteChain(OVERLAP_CHAIN);
    const overlaps = app.count(app.overlapNavigation);
    const differences = app.count(app.differenceNavigation);
    await expect(overlaps).toHaveText('4 chevauchements');
    const next = navigationButton(app, 'Chevauchement suivant');
    const previous = navigationButton(app, 'Chevauchement précédent');

    await next.click();
    await expect(overlaps).toHaveText('Chevauchement 1 sur 4');
    await expect(app.selection).toHaveText(/^Chevauchement 1 \/ 4 — /);
    // Le chevauchement est dans la différence 1 : elle est sélectionnée aussi.
    await expect(differences).toHaveText('Différence 1 sur 3');
    await next.click();
    await expect(overlaps).toHaveText('Chevauchement 2 sur 4');
    await expect(differences).toHaveText('3 différences');
    await next.click();
    await next.click();
    await expect(app.selection).toHaveText(/^Chevauchement 4 \/ 4 — autre chevauchement : 1 ligne du WI supprimée par un tiers/);
    await expect(app.diff.getByRole('button', { name: /^Chevauchement 4 \/ 4 — [^·:]+ : / })).toBeInViewport();

    await next.click();
    await expect(overlaps).toHaveText('Chevauchement 1 sur 4');
    await expect(app.status).toHaveText('Retour au premier chevauchement.');
    await previous.click();
    await expect(overlaps).toHaveText('Chevauchement 4 sur 4');
    await expect(app.status).toHaveText('Retour au dernier chevauchement.');
  });

  test('chaque bouton a un nom accessible et donne son raccourci dans son infobulle ; il s’utilise au clavier', async ({ app, page }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);

    for (const [name, title, keys] of [
      ['Différence précédente', 'Différence précédente (P ou Ctrl+,)', 'P Control+,'],
      ['Différence suivante', 'Différence suivante (N ou Ctrl+.)', 'N Control+.'],
      ['Chevauchement précédent', 'Chevauchement précédent (⇧C)', 'Shift+C'],
      ['Chevauchement suivant', 'Chevauchement suivant (C)', 'C'],
    ] as const) {
      const button = navigationButton(app, name);
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute('title', title);
      await expect(button).toHaveAttribute('aria-keyshortcuts', keys);
    }

    await navigationButton(app, 'Différence suivante').focus();
    await page.keyboard.press('Enter');
    await expect(app.count(app.differenceNavigation)).toHaveText('Différence 1 sur 3');
    // Le focus sur un bouton laisse les raccourcis actifs.
    await page.keyboard.press('n');
    await expect(app.count(app.differenceNavigation)).toHaveText('Différence 2 sur 3');
  });
});
