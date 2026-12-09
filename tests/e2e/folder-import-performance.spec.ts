// Performance de l'import (spec v1.2, story 69) : un dossier de 10 sources de 30 000 lignes, de 5 change sets
// chacune séparés par des écarts tiers, s'importe par le bouton sans figer la page. La première source
// s'affiche avec son diff net pendant que les autres se calculent, et un clic dans la liste est pris en compte.
// Le dossier dépasse 100 Mo : l'alerte de volume se pose, sans bloquer l'import.
//
// Tout se mesure dans la page, comme dans performance.spec.ts : sur un DOM de cette taille, chaque sélecteur
// de Playwright parcourt des centaines de milliers d'éléments et coûte lui-même des secondes.

import { syntheticStates } from '../cobol/volume.ts';
import { expect, test, type SourceFolder } from './fixtures.ts';

const SOURCES = 10;
const LINES = 30_000;
const CHANGE_SETS = 5;

/**
 * Le dossier : PGMPRF01 à PGMPRF10, chacune une chaîne de 5 change sets, de `1-avant.cbl` à `10-apres.cbl`.
 * Chaque état retouche le précédent : un change set, ou l'écart tiers qui sépare deux change sets. Les
 * sources ne retouchent pas les mêmes paragraphes : leurs diffs nets diffèrent.
 */
function folder(): SourceFolder {
  const files: Record<string, string> = {};
  for (let source = 1; source <= SOURCES; source++) {
    const name = `PGMPRF${String(source).padStart(2, '0')}`;
    syntheticStates(LINES, CHANGE_SETS * 2 - 1, 30 + source).forEach((text, index) => {
      files[`${name}/${index + 1}-${index % 2 === 0 ? 'avant' : 'apres'}.cbl`] = text;
    });
  }
  return files;
}

// Étiquette @perf : la mesure tourne à part, un seul worker Playwright à la fois (script test:e2e).
test('un dossier de 10 sources de 30 000 lignes s’importe sans figer la page : la première se lit pendant que les autres se calculent', {
  tag: '@perf',
}, async ({ app, page }) => {
  test.setTimeout(180_000);
  const sources = folder();
  await app.open();
  await page.evaluate(watchImport);

  await app.importFolder(sources);
  const measures = await page.evaluate(measureImport);

  console.log(`Import, 10 × 30 000 lignes (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });

  // Du choix du dossier à la première peinture du diff net de la première source : lecture des 100 fichiers,
  // calcul dans le Worker, construction du diff.
  expect(measures.display).toBeLessThan(DISPLAY_BUDGET);
  // La première source s'affiche pendant que les autres se calculent : le clic tombe pendant leur calcul, sur
  // l'une d'elles, qu'il affiche aussitôt.
  expect(measures.clicked.pendingAtClick).toBeGreaterThan(0);
  expect(measures.clicked.current).toBe(true);
  expect(measures.click).toBeLessThan(CLICK_BUDGET);
  // La page ne se fige pas : hors construction d'un diff net affiché, aucune tâche longue, de l'import au
  // dernier calcul.
  expect(measures.longestTask).toBeLessThan(TASK_BUDGET);
  // Chaque source a son `+x −y` ; le dernier état importé passe les 100 Mo, sans rien bloquer.
  expect(measures.volume).toMatch(/^Volume total au-delà de 100 Mo \(\d+ Mo avec ce texte\) : le calcul peut ralentir\.$/);
});

/**
 * Les budgets, fixés à la mesure sur un poste non saturé (8 cœurs, Edge et Chrome, 12 mesures) : de 1 180 à
 * 1 210 ms jusqu'au premier diff net (2,1 s au plus, deux fois, quand la lecture ou le Worker a tardé), de 47 à
 * 51 ms pour le clic et de 71 à 90 ms pour la plus longue tâche, celle qui remplace la session. La marge couvre
 * la CI, plus lente, aux polices plus larges.
 */
const DISPLAY_BUDGET = 3000;
const CLICK_BUDGET = 300;
const TASK_BUDGET = 250;

/** Ce que la page relève de l'import, d'après `watchImport`. */
interface ImportWatch {
  /** Le dossier est choisi. */
  start: number | null;
  /** Les tâches longues de la page. */
  tasks: { start: number; duration: number }[];
  /** Les instants où un diff net vient d'être construit dans la page. */
  builds: number[];
  /** L'instant où chaque source reçoit son `+x −y` dans la liste. */
  computed: Record<string, number>;
  stop: () => void;
}

/**
 * Dans la page, avant l'import : l'instant où le dossier est choisi, les tâches longues de la page, les
 * constructions du diff net affiché, et l'instant où chaque source reçoit son `+x −y` dans la liste.
 */
function watchImport(): void {
  const watch: ImportWatch = { start: null, tasks: [], builds: [], computed: {}, stop: () => {} };
  Object.assign(window, { __importWatch: watch });
  const tasks = new PerformanceObserver((list) => list.getEntries().forEach((entry) => watch.tasks.push({ start: entry.startTime, duration: entry.duration })));
  tasks.observe({ type: 'longtask' });
  const chosen = (event: Event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === 'file') watch.start ??= performance.now();
  };
  // Appelé à la fin de la tâche qui a modifié le document : celle qui construit un diff net y ajoute ses différences.
  const changed = new MutationObserver((records) => {
    const now = performance.now();
    const added = records.flatMap((record) => [...record.addedNodes]);
    if (added.some((node) => node instanceof Element && node.querySelector('[role=group][aria-label^="Différence"]'))) watch.builds.push(now);
    for (const row of document.querySelectorAll('nav[aria-label="Sources"] li > button:first-child')) {
      const [name, stat] = row.getAttribute('aria-label')!.split(', ');
      if (stat?.startsWith('+') && !(name! in watch.computed)) watch.computed[name!] = now;
    }
  });
  changed.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label'] });
  addEventListener('change', chosen, true);
  watch.stop = () => {
    tasks.disconnect();
    changed.disconnect();
    removeEventListener('change', chosen, true);
  };
}

/**
 * Dans la page : attend la première peinture du diff net de la première source, clique aussitôt sur la ligne
 * d'une source encore en calcul (la dernière de la liste), puis attend que chaque source ait son `+x −y`.
 */
async function measureImport() {
  const watch = (window as unknown as { __importWatch: ImportWatch }).__importWatch;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
  const rows = () => [...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Sources"] li > button:first-child')];
  const nameOf = (row: Element) => row.getAttribute('aria-label')!.split(', ')[0]!;
  const pending = () => rows().filter((row) => !row.getAttribute('aria-label')!.includes(', +'));

  while (watch.start === null) await tick();
  const start = watch.start;
  // aria-busy passe à false quand le calcul de la source affichée est fini ; le diff est construit dans la foulée.
  const built = () => document.querySelector('section[aria-busy="false"] [role=group][aria-label^="Différence"]');
  while (!built()) await tick();
  await nextPaint();
  const display = performance.now() - start;

  // Un clic sur la ligne d'une source encore en calcul : la page l'affiche à la peinture suivante.
  const pendingAtClick = pending().length;
  const target = pending().at(-1) ?? rows().at(-1)!;
  const clickStart = performance.now();
  target.click();
  await nextPaint();
  const click = performance.now() - clickStart;
  const clicked = { name: nameOf(target), current: target.getAttribute('aria-current') === 'true', pendingAtClick };

  while (pending().length > 0) await tick();
  const computed = Math.max(...Object.values(watch.computed)) - start;
  await new Promise((resolve) => setTimeout(resolve, 200));
  watch.stop();

  // La construction d'un diff net affiché et la peinture qui la suit sont mesurées à part (display, et
  // performance.spec.ts) : les autres tâches longues sont celles de l'import et des autres calculs. D'une tâche
  // commencée avant le choix du dossier, celle où le navigateur prépare la liste de ses fichiers, ne compte que
  // ce qui suit ce choix.
  const tasks = watch.tasks.map(({ start: at, duration }) => ({ at, end: at + duration, duration: at + duration - Math.max(at, start) }));
  const builds = tasks.filter(({ at, end }) => watch.builds.some((instant) => at <= instant && instant <= end));
  const frames = tasks.filter(({ at }) => builds.some(({ end }) => at >= end && at - end < 5));
  const others = tasks.filter((task) => !builds.includes(task) && !frames.includes(task));
  const round = (ms: number) => Math.round(ms);
  const volume = rows().find((row) => nameOf(row) === 'PGMPRF10')!.title.split('\n').find((line) => line.startsWith('Volume')) ?? '';
  return {
    display: round(display),
    click: round(click),
    computed: round(computed),
    longestTask: round(Math.max(0, ...others.map(({ duration }) => duration))),
    longestBuild: round(Math.max(0, ...builds.map(({ duration }) => duration))),
    clicked,
    sources: Object.fromEntries(Object.entries(watch.computed).map(([name, at]) => [name, round(at - start)])),
    tasks: tasks.map(({ at, duration }) => `${round(at - start)}+${round(duration)}${builds.some((build) => build.at === at) ? 'b' : ''}`).join(' '),
    volume,
  };
}
