// Performance de l'affichage (spec, « Volumes et performance ») : une source de 45 000 lignes,
// repliée puis tout dépliée, s'affiche et défile sans à-coups notables, dans l'une et l'autre vue ; sur
// 50 000 lignes, passer à la différence suivante est immédiat.
//
// Tout se mesure dans la page : sur un DOM de cette taille, chaque sélecteur de Playwright (getByRole,
// getByText) parcourt les 230 000 éléments et coûte lui-même plusieurs secondes.

import type { Locator, Page } from '@playwright/test';
import { syntheticChangeSet } from '../cobol/volume.ts';
import { expect, test } from './fixtures.ts';

/** Un défilement rapide : un écran par frame, pendant 240 frames (4 s à 60 images par seconde). */
const FRAMES = 240;

interface Frames {
  readonly count: number;
  readonly median: number;
  readonly p95: number;
  readonly max: number;
  /** Les frames de plus de 50 ms : trois images manquées ou plus, un à-coup visible. */
  readonly janks: number;
}

// Étiquette @perf : ces mesures tournent à part, un seul worker à la fois (script test:e2e), pour qu'aucun
// autre test ne leur dispute le processeur.
test('une source de 45 000 lignes s’affiche puis défile sans à-coups, repliée puis tout dépliée', { tag: '@perf' }, async ({ app, page }) => {
  test.setTimeout(120_000);
  const changeSet = syntheticChangeSet(45_000, 37);
  await app.open();
  await app.paste(app.before, changeSet.before);
  // Sans Après, la chaîne est incomplète : le Worker répond sans diff net.
  await expect(app.netDiffStep).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });

  const display = await pasteAndWait(app.after, changeSet.after);
  const folded = await scroll(page);
  const expand = await clickAndPaint(page, 'Tout déplier');
  const expanded = await scroll(page);

  const measures = { display, folded, expand, expanded };
  console.log(`Performance (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  // Affichage : collage, calcul dans le Worker, construction du DOM et première peinture.
  expect(display.ms).toBeLessThan(3000);
  expect(expand.ms).toBeLessThan(500);
  for (const frames of [folded, expanded]) {
    expect(frames.count).toBe(FRAMES);
    expect(frames.median).toBeLessThan(25);
    expect(frames.janks).toBeLessThanOrEqual(FRAMES * 0.02);
    expect(frames.max).toBeLessThan(250);
  }
});

test('en vue unifiée, la même source s’affiche puis défile sans à-coups, repliée puis tout dépliée', { tag: '@perf' }, async ({
  app,
  page,
}) => {
  test.setTimeout(120_000);
  const changeSet = syntheticChangeSet(45_000, 37);
  await app.open();
  await app.pasteChangeSet(changeSet.before, changeSet.after);
  await expect(app.difference(changeSet.differences)).toBeAttached({ timeout: 30_000 });

  const display = await clickAndPaint(page, 'Unifiée');
  const folded = await scroll(page);
  const expand = await clickAndPaint(page, 'Tout déplier');
  const expanded = await scroll(page);

  const measures = { display, folded, expand, expanded };
  console.log(`Performance de la vue unifiée (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  // La bascule construit tout le document de la vue unifiée.
  expect(display.ms).toBeLessThan(1500);
  expect(expand.ms).toBeLessThan(500);
  for (const frames of [folded, expanded]) {
    expect(frames.count).toBe(FRAMES);
    expect(frames.median).toBeLessThan(25);
    expect(frames.janks).toBeLessThanOrEqual(FRAMES * 0.02);
    expect(frames.max).toBeLessThan(250);
  }
});

test('sur 50 000 lignes, passer à la différence suivante prend quelques dizaines de millisecondes au plus', { tag: '@perf' }, async ({
  app,
  page,
}) => {
  test.setTimeout(120_000);
  const changeSet = syntheticChangeSet(50_000, 37);
  await app.open();
  await app.pasteChangeSet(changeSet.before, changeSet.after);
  await page.waitForFunction((count) => document.querySelectorAll('[role=group][aria-label^="Différence"]').length === count, changeSet.differences, {
    timeout: 30_000,
  });

  // Depuis le haut, sans sélection : N sélectionne la première différence, P fait le tour jusqu'à la
  // dernière et N revient à la première (deux sauts d'un bout à l'autre), puis N jusqu'à la 18e.
  const keys = ['n', 'p', 'n', ...Array<string>(17).fill('n')];
  const folded = await pressKeys(page, keys);
  await clickAndPaint(page, 'Tout déplier');
  const expanded = await pressKeys(page, keys);

  const measures = { folded, expanded };
  console.log(`Différence suivante (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  for (const presses of [folded, expanded]) {
    expect(presses.selected).toMatch(/^Différence 18 \/ /);
    expect(presses.median).toBeLessThan(50);
    expect(presses.max).toBeLessThan(100);
  }
});

/**
 * Depuis le haut du diff, sans sélection, appuie sur chaque touche comme le relecteur, et mesure le temps
 * jusqu'à la peinture suivante ; rend aussi la différence sélectionnée à la fin.
 */
async function pressKeys(page: Page, keys: readonly string[]): Promise<{ median: number; max: number; selected: string }> {
  return page.evaluate(async (keys) => {
    const press = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    let scroller = document.querySelector('[role=group][aria-label^="Différence"]')!.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    press('Escape');
    scroller.scrollTop = 0;
    await nextPaint();
    const durations: number[] = [];
    for (const key of keys) {
      const start = performance.now();
      press(key);
      await nextPaint();
      durations.push(performance.now() - start);
    }
    const sorted = [...durations].sort((a, b) => a - b);
    const round = (ms: number) => Math.round(ms * 10) / 10;
    return {
      median: round(sorted[Math.floor(sorted.length / 2)]!),
      max: round(sorted.at(-1)!),
      selected: document.querySelector('[role=group][aria-label^="Différence"][aria-current=true]')?.getAttribute('aria-label') ?? '',
    };
  }, keys);
}

/**
 * Colle l'Après, va aussitôt au diff net, et mesure le temps jusqu'à la première peinture du nouveau
 * diff, et la plus longue tâche de la page.
 */
async function pasteAndWait(zone: Locator, text: string): Promise<{ ms: number; longestTask: number }> {
  return zone.evaluate(async (textarea: HTMLTextAreaElement, text) => {
    const document = textarea.ownerDocument;
    const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
    const tasks: number[] = [];
    const observer = new PerformanceObserver((list) => list.getEntries().forEach((entry) => tasks.push(entry.duration)));
    observer.observe({ type: 'longtask' });
    const start = performance.now();
    textarea.value = text;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    // L'assistant demande s'il y a un autre change set : « Voir le diff net → ».
    const showNetDiff = () => [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Voir le diff net →');
    while (!showNetDiff()) await tick();
    showNetDiff()!.click();
    // aria-busy passe à false quand le calcul est fini ; le diff est construit dans la foulée.
    const built = () => document.querySelector('section[aria-busy="false"] [role=group][aria-label^="Différence"]');
    while (!built()) await tick();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const ms = Math.round(performance.now() - start);
    await new Promise((resolve) => setTimeout(resolve, 100));
    observer.disconnect();
    return { ms, longestTask: Math.round(Math.max(0, ...tasks)) };
  }, text);
}

/** Clique sur un bouton de la barre d'outils et mesure le temps jusqu'à la peinture suivante. */
async function clickAndPaint(page: Page, label: string): Promise<{ ms: number }> {
  return page.evaluate(async (label) => {
    const button = [...document.querySelectorAll('button')].find((element) => element.textContent?.trim() === label)!;
    const start = performance.now();
    button.click();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    return { ms: Math.round(performance.now() - start) };
  }, label);
}

/** Fait défiler le diff d'un écran par frame, en allant et retour, et mesure la durée de chaque frame. */
async function scroll(page: Page): Promise<Frames> {
  return page.evaluate(async (frames) => {
    let scroller = document.querySelector('[role=group][aria-label^="Différence"]')!.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    scroller.scrollTop = 0;
    await new Promise(requestAnimationFrame);
    const durations: number[] = [];
    let direction = 1;
    let previous = performance.now();
    for (let i = 0; i < frames; i++) {
      const bottom = scroller.scrollHeight - scroller.clientHeight;
      if (scroller.scrollTop >= bottom) direction = -1;
      if (scroller.scrollTop <= 0) direction = 1;
      scroller.scrollTop += direction * scroller.clientHeight;
      const now = await new Promise<number>(requestAnimationFrame);
      durations.push(now - previous);
      previous = now;
    }
    const sorted = [...durations].sort((a, b) => a - b);
    const round = (ms: number) => Math.round(ms * 10) / 10;
    return {
      count: durations.length,
      median: round(sorted[Math.floor(sorted.length / 2)]!),
      p95: round(sorted[Math.floor(sorted.length * 0.95)]!),
      max: round(sorted.at(-1)!),
      janks: durations.filter((ms) => ms > 50).length,
    };
  }, FRAMES);
}
