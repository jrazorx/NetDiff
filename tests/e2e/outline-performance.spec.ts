// Performance de l'outline (spec #46, story 71 ; ADR-0008) : sur une source synthétique de 50 000 lignes,
// l'outline ne ralentit ni le calcul ni l'affichage du diff net.
//
// Comme dans performance.spec.ts, tout se mesure dans la page : sur un DOM de cette taille, chaque sélecteur de
// Playwright parcourt les 230 000 éléments du diff et coûte lui-même plusieurs secondes. Étiquette @perf : ces
// mesures tournent à part, un seul worker à la fois (script test:e2e).

import type { Page } from '@playwright/test';
import { syntheticChangeSet } from '../cobol/volume.ts';
import { expect, test } from './fixtures.ts';

/** Un défilement rapide : un écran par frame, pendant 240 frames. */
const FRAMES = 240;

test('l’outline ouverte ne ralentit pas le défilement d’une source de 45 000 lignes', { tag: '@perf' }, async ({ app, page }) => {
  test.setTimeout(120_000);
  const changeSet = syntheticChangeSet(45_000, 37);
  await app.open();
  await app.pasteChangeSet(changeSet.before, changeSet.after);
  await expect(app.difference(changeSet.differences)).toBeAttached({ timeout: 30_000 });

  // Le même défilement, l'outline ouverte, puis repliée en sa bande : seule la colonne de l'outline change.
  const open = await renderingCost(page);
  await page.getByRole('button', { name: "Replier l'outline" }).click();
  const folded = await renderingCost(page);

  const measures = { open, folded };
  console.log(`Défilement et outline (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  // Mesuré seul (Edge et Chrome) : 10 à 11 ms par frame dans les deux cas. Une outline que chaque frame du diff
  // redessine en ajoutait 6 (+ 55 %).
  expect(open.median).toBeLessThan(folded.median * 1.25);
});

/**
 * Fait défiler le diff d'un écran par frame, en allant et retour, et mesure le travail du rendu de chaque frame :
 * du défilement, posé au début de la frame, jusqu'à la tâche suivante, qui attend que la page soit redessinée
 * (styles, mise en page, peinture). Contrairement à l'écart entre deux frames, cette durée ne dépend pas de la
 * fréquence de l'écran.
 */
async function renderingCost(page: Page): Promise<{ median: number; p95: number }> {
  return page.evaluate(async (frames) => {
    let scroller = document.querySelector('[role=group][aria-label^="Différence"]')!.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    scroller.scrollTop = 0;
    await new Promise(requestAnimationFrame);
    const channel = new MessageChannel();
    const durations: number[] = [];
    let direction = 1;
    for (let i = 0; i < frames; i++) {
      const duration = await new Promise<number>((resolve) =>
        requestAnimationFrame(() => {
          const bottom = scroller.scrollHeight - scroller.clientHeight;
          if (scroller.scrollTop >= bottom) direction = -1;
          if (scroller.scrollTop <= 0) direction = 1;
          scroller.scrollTop += direction * scroller.clientHeight;
          const start = performance.now();
          channel.port1.onmessage = () => resolve(performance.now() - start);
          channel.port2.postMessage(null);
        }),
      );
      durations.push(duration);
    }
    channel.port1.close();
    const sorted = [...durations].sort((a, b) => a - b);
    const round = (ms: number) => Math.round(ms * 10) / 10;
    return { median: round(sorted[Math.floor(sorted.length / 2)]!), p95: round(sorted[Math.floor(sorted.length * 0.95)]!) };
  }, FRAMES);
}
