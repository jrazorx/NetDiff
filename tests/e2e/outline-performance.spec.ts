// Performance de l'outline (spec #46, story 71 ; ADR-0008) : sur une source synthétique de 50 000 lignes,
// l'outline ne ralentit ni le calcul ni l'affichage du diff net.
//
// Comme dans performance.spec.ts, tout se mesure dans la page : sur un DOM de cette taille, chaque sélecteur de
// Playwright parcourt les 230 000 éléments du diff et coûte lui-même plusieurs secondes. Étiquette @perf : ces
// mesures tournent à part, un seul worker à la fois (script test:e2e).

import type { ElementHandle, Locator, Page } from '@playwright/test';
import { outlineChain, syntheticChangeSet } from '../cobol/volume.ts';
import { expect, scrollerOf, test } from './fixtures.ts';

/** Un défilement rapide : un écran par frame, pendant 240 frames. */
const FRAMES = 240;

/** Le défilement avec et sans l'outline se mesure en huit tours alternés, de FRAMES / ROUNDS frames chacun. */
const ROUNDS = 8;

// La trace d'un échec garde les actions, la console et les captures d'écran, mais pas les instantanés du DOM : sur
// ces 230 000 éléments, Playwright en prenait avant et après chaque action, sept fois la durée des tests (2,3 min
// au lieu de 20 s par navigateur), et son traceur gardait lui-même de la mémoire et du travail dans la page mesurée.
test.use({ trace: { mode: 'retain-on-failure', snapshots: false } });

/**
 * Un programme fictif de 50 000 lignes, ses quatre divisions, 300 sections et plus de 6 000 paragraphes, et la
 * chaîne de deux change sets d'un Work Item qui le retouche tous les 3 paragraphes, sauf entre les lignes 10 000
 * et 40 000 : une zone inchangée de 30 000 lignes, repliée dans le diff net.
 */
const CHAIN = outlineChain(50_000, 3, { from: 10_000, to: 40_000 });

/** La colonne de l'outline : ses boutons Base et Après, et son arbre. */
const OUTLINE = 'aside[aria-label="Outline"]';

/**
 * La zone qui défile du diff, trouvée depuis sa première différence par un sélecteur CSS : un sélecteur de rôle
 * parcourrait les 230 000 éléments du diff.
 */
function diffScroller(page: Page): Promise<ElementHandle<HTMLElement>> {
  return scrollerOf(page.locator('[role=group][aria-label^="Différence"]').first());
}

test('le diff net d’une chaîne de 50 000 lignes se calcule avec ses outlines et leurs repères en moins de 1,5 s dans le Worker', { tag: '@perf' }, async ({
  app,
  page,
}) => {
  const created = page.waitForEvent('worker');
  await app.open();
  const worker = await created;

  const { ms, outlines } = await worker.evaluate((changeSets) => {
    const scope = self as unknown as { onmessage: (event: { data: unknown }) => void; postMessage: (message: unknown) => void };
    const onMessage = scope.onmessage;
    // La réponse part vers la page comme d'habitude, et reste lisible ici.
    const post = scope.postMessage;
    let response: { netDiff: { outlines: Record<'reconstructedBase' | 'after', { mark: string | null; overlap: boolean }[]> } } | undefined;
    scope.postMessage = (message) => {
      response = message as typeof response;
      post.call(self, message);
    };
    // La demande telle que la page l'envoie : chaque texte de la chaîne, Avant 1, Après 1, Avant 2…, et son origine.
    const texts = changeSets.flatMap(({ before, after }) => [before, after]);
    const origins = texts.map(() => 'pasted');
    const options = { ignoreWhitespace: false, ignoreCase: false };
    const start = performance.now();
    try {
      // Un identifiant qu'aucune demande de la page ne porte : la page ignore la réponse.
      onMessage({ data: { kind: 'net-diff', id: -1, states: texts, origins, options } });
    } finally {
      scope.postMessage = post;
    }
    const ms = performance.now() - start;
    const counts = (nodes: { mark: string | null; overlap: boolean }[]) => ({
      nodes: nodes.length,
      added: nodes.filter(({ mark }) => mark === 'added').length,
      deleted: nodes.filter(({ mark }) => mark === 'deleted').length,
      modified: nodes.filter(({ mark }) => mark === 'modified').length,
      overlap: nodes.filter(({ overlap }) => overlap).length,
    });
    const { reconstructedBase, after } = response!.netDiff.outlines;
    return { ms, outlines: { reconstructedBase: counts(reconstructedBase), after: counts(after) } };
  }, CHAIN.changeSets);

  console.log(`Diff net et outlines dans le Worker (${test.info().project.name}) : ${Math.round(ms)} ms, ${JSON.stringify(outlines)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify({ ms: Math.round(ms), outlines }) });

  // Tous les repères : un renommé est supprimé dans la base et ajouté dans l'Après, chaque section qui contient
  // une retouche est modifiée, et les lignes que l'écart tiers réécrit font des chevauchements.
  expect(outlines.after).toMatchObject({ nodes: CHAIN.nodes.after, added: CHAIN.added + CHAIN.renamed, deleted: 0 });
  expect(outlines.reconstructedBase).toMatchObject({ nodes: CHAIN.nodes.reconstructedBase, added: 0, deleted: CHAIN.deleted + CHAIN.renamed });
  for (const side of [outlines.reconstructedBase, outlines.after]) {
    expect(side.modified).toBeGreaterThan(CHAIN.modified.length);
    expect(side.overlap).toBeGreaterThan(0);
  }
  // Mesuré seul : 0,3 à 0,6 s (Edge et Chrome), le double au plus sur un runner lent de la CI.
  expect(ms).toBeLessThan(1_500);
});

test('l’outline d’une source de 50 000 lignes s’affiche avec le diff net, puis passe d’un côté à l’autre', { tag: '@perf' }, async ({ app, page }) => {
  test.setTimeout(120_000);
  const [changeSet] = CHAIN.changeSets;
  await app.open();
  await app.paste(app.before, changeSet!.before);
  // Sans Après, la chaîne est incomplète : le Worker répond sans diff net.
  await expect(app.netDiffStep).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });

  const display = await pasteAndWait(app.after, changeSet!.after, CHAIN.nodes.after);
  // Le remplissage automatique du navigateur lit par moments les `labels` des éléments qu'un <label> peut viser :
  // chacun garde alors une liste vivante que chaque insertion parcourt. Un tel élément par nœud rendrait la
  // construction d'un diff cent fois plus lente : la vue unifiée, construite ensuite, le dirait.
  await page.evaluate(() => {
    const labelable = 'button, input, meter, output, progress, select, textarea';
    for (const element of document.querySelectorAll<HTMLButtonElement>(`aside[aria-label="Outline"] :is(${labelable})`)) void element.labels;
  });
  const base = await clickAndPaint(page, 'Base', OUTLINE);
  const after = await clickAndPaint(page, 'Après', OUTLINE);
  const unified = await clickAndPaint(page, 'Unifiée');

  const measures = { display, base: base.ms, after: after.ms, unified: unified.ms };
  console.log(`Affichage de l'outline (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  expect(base.tree).toEqual({ name: 'Outline de la base reconstituée', nodes: CHAIN.nodes.reconstructedBase });
  expect(after.tree).toEqual({ name: "Outline de l'Après", nodes: CHAIN.nodes.after });
  expect(unified.tree).toEqual(after.tree);
  // Mesuré seul (Edge et Chrome) : l'affichage en 1,2 à 1,3 s, comme celui du diff seul (performance.spec.ts,
  // même budget) ; l'autre côté en 50 ms, ses 6 500 nœuds repris en place ; la vue unifiée en 0,4 s.
  expect(display.ms).toBeLessThan(3_000);
  expect(base.ms).toBeLessThan(200);
  expect(after.ms).toBeLessThan(200);
  expect(unified.ms).toBeLessThan(1_500);
});

test('sur 50 000 lignes, un clic dans le code met en évidence son paragraphe dans l’outline, d’un côté puis de l’autre', { tag: '@perf' }, async ({
  app,
  page,
}) => {
  test.setTimeout(120_000);
  const [changeSet] = CHAIN.changeSets;
  await app.open();
  await app.pasteChangeSet(changeSet!.before, changeSet!.after);
  const division = `${OUTLINE} [role=treeitem][aria-label="PROCEDURE DIVISION"]`;
  await page.waitForFunction((division) => document.querySelector(division), division, { timeout: 30_000 });
  // Un paragraphe modifié vers la fin de la source, loin du haut de l'outline : sa ligne modifiée, de chaque côté.
  const id = String(CHAIN.modified.at(-10)).padStart(5, '0');

  const after = await clickAndHighlight(page, `WS-AUTRE-${id}`);
  const base = await clickAndHighlight(page, `WS-ZONE-${id}`);

  const measures = { after: after.ms, base: base.ms };
  console.log(`Mise en évidence dans l'outline (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  // Un clic dans le code d'un côté montre l'outline de ce côté, et y met en évidence le paragraphe, en vue.
  expect(after.outline).toEqual({ tree: "Outline de l'Après", current: `P${id}-TRAITER`, inView: true });
  expect(base.outline).toEqual({ tree: 'Outline de la base reconstituée', current: `P${id}-TRAITER`, inView: true });
  // Mesuré seul (Edge et Chrome) : 70 à 110 ms, en passant à l'autre côté compris.
  expect(after.ms).toBeLessThan(300);
  expect(base.ms).toBeLessThan(300);
});

test('un clic sur un paragraphe au milieu d’une zone repliée de 30 000 lignes y amène le diff', { tag: '@perf' }, async ({ app, page }) => {
  test.setTimeout(120_000);
  const [changeSet] = CHAIN.changeSets;
  const { paragraph, lines } = CHAIN.quiet;
  expect(lines).toBeGreaterThanOrEqual(30_000);
  await app.open();
  await app.pasteChangeSet(changeSet!.before, changeSet!.after);
  const node = `${OUTLINE} [role=treeitem][aria-label="${paragraph}"]`;
  await page.waitForFunction((node) => document.querySelector(node), node, { timeout: 30_000 });
  const scroller = await diffScroller(page);

  const jump = await page.evaluate(async ({ paragraph, scroller }) => {
    // Son en-tête, dans le côté Après du diff : une ligne de la zone repliée, absente ou cachée avant le saut.
    const header = () => {
      const walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
      let found: Element | null = null;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.textContent?.trim().startsWith(paragraph)) found = node.parentElement;
      }
      return found;
    };
    const folded = !header()?.checkVisibility();
    const item = document.querySelector<HTMLElement>(`aside[aria-label="Outline"] [role=treeitem][aria-label="${paragraph}"]`)!;
    item.scrollIntoView({ block: 'center' });
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

    const start = performance.now();
    item.click();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const ms = Math.round(performance.now() - start);
    const shown = header()!;
    return {
      ms,
      folded,
      visible: shown.checkVisibility(),
      fromTop: Math.round(shown.getBoundingClientRect().top - scroller.getBoundingClientRect().top),
      current: item.getAttribute('aria-current'),
    };
  }, { paragraph, scroller });

  console.log(`Saut dans une zone repliée (${test.info().project.name}) : ${JSON.stringify(jump)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify({ ms: jump.ms }) });

  // L'en-tête était replié ; le saut déplie sa zone et l'amène à 40 px du haut, à une rangée près.
  expect(jump).toMatchObject({ folded: true, visible: true, current: 'true' });
  expect(Math.abs(jump.fromTop - 40)).toBeLessThanOrEqual(20);
  // Mesuré seul (Edge et Chrome) : 90 à 100 ms, la zone dépliée comprise.
  expect(jump.ms).toBeLessThan(400);
});

test('les milliers de nœuds de l’outline d’une source de 50 000 lignes pèsent peu dans la mémoire de la page', { tag: '@perf' }, async ({
  app,
  page,
}) => {
  test.setTimeout(120_000);
  const [changeSet] = CHAIN.changeSets;
  // Les mêmes textes, chaque ligne de la zone A décalée en colonne B : le même diff net, les mêmes mots, mais aucun
  // en-tête, donc aucun nœud d'outline.
  const unheaded = (text: string) => text.replace(/^ {7}(?=\S)/gm, ' '.repeat(11));
  await app.open();
  await app.pasteChangeSet(unheaded(changeSet!.before), unheaded(changeSet!.after));
  const empty = (outline: string) => document.querySelector(outline)?.textContent?.includes("Rien à montrer : l'Après n'a ni division");
  await page.waitForFunction(empty, OUTLINE, { timeout: 30_000 });
  const without = await retained(page);

  await app.open();
  await app.pasteChangeSet(changeSet!.before, changeSet!.after);
  const shown = ({ outline, nodes }: { outline: string; nodes: number }) => document.querySelector(`${outline} [role=tree]`)?.childElementCount === nodes;
  await page.waitForFunction(shown, { outline: OUTLINE, nodes: CHAIN.nodes.after }, { timeout: 30_000 });
  const withOutline = await retained(page);

  const measures = { megabytes: Math.round((withOutline.heap - without.heap) / 1e5) / 10, domNodes: withOutline.nodes - without.nodes };
  console.log(`Mémoire de l'outline (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  // Mesuré : 1 à 2,6 Mo (Edge et Chrome), l'outline des deux côtés comprise. Un état réactif par nœud (un {#each}
  // de Svelte) en gardait 31 à 33, que le ramasse-miettes parcourait en construisant la vue unifiée.
  expect(measures.megabytes).toBeLessThan(20);
});

test('l’outline ouverte ne ralentit pas le défilement d’une source de 45 000 lignes', { tag: '@perf' }, async ({ app, page }) => {
  test.setTimeout(120_000);
  const changeSet = syntheticChangeSet(45_000, 37);
  await app.open();
  await app.pasteChangeSet(changeSet.before, changeSet.after);
  await expect(app.difference(changeSet.differences)).toBeAttached({ timeout: 30_000 });

  // Le même défilement, l'outline ouverte, puis repliée en sa bande : seule la colonne de l'outline change. Les deux
  // états alternent, huit fois chacun : mesurés une fois chacun et toujours dans le même ordre, la dérive de la
  // machine pendant le test (ramasse-miettes, runner partagé de la CI) tombait sur l'un des deux, et l'écart entre
  // eux allait de − 16 % à + 29 % sur la CI pour un même commit.
  // Le bouton qui replie l'outline, puis celui de la bande qui la rouvre, trouvés par la colonne qu'ils commandent :
  // un sélecteur de rôle parcourrait les 230 000 éléments du diff à chaque clic.
  const foldButton = page.locator('button[aria-controls="outline"]');
  const scroller = await diffScroller(page);
  const durations = { open: [] as number[], folded: [] as number[] };
  for (let round = 0; round < ROUNDS; round++) {
    durations.open.push(...(await frameDurations(scroller, FRAMES / ROUNDS)));
    await foldButton.click();
    durations.folded.push(...(await frameDurations(scroller, FRAMES / ROUNDS)));
    await foldButton.click();
  }

  const measures = { open: frameStats(durations.open), folded: frameStats(durations.folded) };
  console.log(`Défilement et outline (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  // Mesuré seul (Edge et Chrome) : 8 à 11 ms par frame, et moins de 3 % d'écart entre les deux états. Une outline
  // que chaque frame du diff redessine en ajoutait plus de la moitié (+ 55 %).
  expect(measures.open.median).toBeLessThan(measures.folded.median * 1.25);
});

/** Ce que montre l'outline après un clic : le nom de l'arbre, le nœud mis en évidence, et s'il est en entier en vue. */
interface HighlightedNode {
  readonly tree: string | null;
  readonly current: string | null;
  readonly inView: boolean;
}

/** L'arbre de l'outline affiché : son nom, qui dit son côté, et son nombre de nœuds. */
interface ShownTree {
  readonly name: string | null | undefined;
  readonly nodes: number | undefined;
}

/**
 * Colle l'Après, va aussitôt au diff net, et mesure le temps jusqu'à la première peinture du diff et de l'outline
 * de ses `nodes` nœuds, et la plus longue tâche de la page.
 */
async function pasteAndWait(zone: Locator, text: string, nodes: number): Promise<{ ms: number; longestTask: number }> {
  return zone.evaluate(
    async (textarea: HTMLTextAreaElement, { text, nodes }) => {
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
      // aria-busy passe à false quand le calcul est fini ; le diff et l'outline sont construits dans la foulée.
      const built = () =>
        document.querySelector('section[aria-busy="false"] [role=group][aria-label^="Différence"]') &&
        document.querySelector('aside[aria-label="Outline"] [role=tree]')?.childElementCount === nodes;
      while (!built()) await tick();
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      const ms = Math.round(performance.now() - start);
      await new Promise((resolve) => setTimeout(resolve, 100));
      observer.disconnect();
      return { ms, longestTask: Math.round(Math.max(0, ...tasks)) };
    },
    { text, nodes },
  );
}

/**
 * Clique sur `word` dans le code, au milieu de sa première apparition, amenée d'abord au milieu de la zone qui
 * défile, comme le relecteur, et mesure le temps jusqu'à la peinture suivante. Rend aussi ce que montre alors
 * l'outline : le nom de l'arbre, le nœud mis en évidence, et s'il est en entier dans la zone où l'arbre défile.
 */
async function clickAndHighlight(page: Page, word: string): Promise<{ ms: number; outline: HighlightedNode }> {
  const scroller = await diffScroller(page);
  const treeScroller = await scrollerOf(page.locator(`${OUTLINE} [role=tree]`));
  return page.evaluate(async ({ word, scroller, treeScroller }) => {
    const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node && !node.textContent!.includes(word)) node = walker.nextNode();
    const at = node!.textContent!.indexOf(word);
    node!.parentElement!.scrollIntoView({ block: 'center' });
    await nextPaint();
    const range = document.createRange();
    range.setStart(node!, at);
    range.setEnd(node!, at + word.length);
    const box = range.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const target = document.elementFromPoint(x, y)!;

    const start = performance.now();
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    await nextPaint();
    const ms = Math.round(performance.now() - start);

    const tree = document.querySelector('aside[aria-label="Outline"] [role=tree]')!;
    const current = tree.querySelector('[aria-current="true"]');
    const item = current?.getBoundingClientRect();
    const view = treeScroller.getBoundingClientRect();
    return {
      ms,
      outline: {
        tree: tree.getAttribute('aria-label'),
        current: current?.getAttribute('aria-label') ?? null,
        inView: !!item && item.top >= view.top && item.bottom <= view.bottom,
      },
    };
  }, { word, scroller, treeScroller });
}

/**
 * Clique sur un bouton de `scope`, la barre d'outils du diff ou l'en-tête de l'outline, et mesure le temps jusqu'à
 * la peinture suivante ; rend aussi l'arbre de l'outline alors affiché.
 */
async function clickAndPaint(page: Page, label: string, scope = 'body'): Promise<{ ms: number; tree: ShownTree }> {
  return page.evaluate(async ({ label, scope }) => {
    const button = [...document.querySelectorAll(`${scope} button`)].find((element) => element.textContent?.trim() === label) as HTMLElement;
    const start = performance.now();
    button.click();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const ms = Math.round(performance.now() - start);
    const tree = document.querySelector('aside[aria-label="Outline"] [role=tree]');
    return { ms, tree: { name: tree?.getAttribute('aria-label'), nodes: tree?.childElementCount } };
  }, { label, scope });
}

/**
 * Ce que la page garde en mémoire, une fois le ramasse-miettes passé : la mémoire de son JavaScript, et ses nœuds
 * DOM.
 */
async function retained(page: Page): Promise<{ heap: number; nodes: number }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const { nodes } = await cdp.send('Memory.getDOMCounters');
  await cdp.detach();
  return { heap: usedSize, nodes };
}

/**
 * Fait défiler le diff d'un écran par frame, en allant et retour, et mesure le travail du rendu de chaque frame :
 * du défilement, posé au début de la frame, jusqu'à la tâche suivante, qui attend que la page soit redessinée
 * (styles, mise en page, peinture). Contrairement à l'écart entre deux frames, cette durée ne dépend pas de la
 * fréquence de l'écran.
 */
async function frameDurations(scroller: ElementHandle<HTMLElement>, frames: number): Promise<number[]> {
  return scroller.evaluate(async (scroller, frames) => {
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
    return durations;
  }, frames);
}

/** La médiane et le 95e centile des durées de frame, au dixième de milliseconde. */
function frameStats(durations: readonly number[]): { median: number; p95: number } {
  const sorted = [...durations].sort((a, b) => a - b);
  const round = (ms: number) => Math.round(ms * 10) / 10;
  return { median: round(sorted[Math.floor(sorted.length / 2)]!), p95: round(sorted[Math.floor(sorted.length * 0.95)]!) };
}
