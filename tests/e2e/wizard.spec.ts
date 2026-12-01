// L'assistant de saisie pas à pas (variante B du prototype de saisie) : un seul texte demandé à la fois,
// dans l'ordre de la chaîne, une frise de la chaîne, l'étiquette compacte d'une zone remplie, et le
// diff net au bout. COBOL synthétique uniquement (ADR-0002).

import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { syntheticChangeSet } from '../cobol/volume.ts';
import { expect, test } from './fixtures.ts';

const B = '           ';

/** PGM0 dont `ADD 1 TO WS-CPT` (ligne 18) devient `ADD 2 TO WS-CPT`. */
const ADD_2 = text(PGM0_LINES.map((line, i) => (i === 17 ? `${B}ADD 2 TO WS-CPT` : line)));

test('l’assistant demande un seul texte à la fois, dans l’ordre de la chaîne, et passe seul au suivant', async ({ app, page }) => {
  await app.open();
  const question = page.getByText('Ce Work Item a-t-il un autre change set sur cette source ?');

  await expect(app.zone).toHaveCount(1);
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
  await expect(app.zone).toBeFocused();
  await app.paste(app.zone, PGM0);

  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await expect(app.zone).toBeFocused();
  await expect(question).toHaveCount(0);
  await app.paste(app.zone, ADD_2);

  await expect(app.zone).toHaveCount(0);
  await expect(question).toBeVisible();
  await app.nextChangeSet();

  await expect(app.zone).toHaveAccessibleName('Change set 2 — Avant');
  await expect(app.zone).toBeFocused();
  await app.paste(app.zone, ADD_2);

  await expect(app.zone).toHaveAccessibleName('Change set 2 — Après');
  await app.paste(app.zone, ADD_2.replace('GOBACK', 'STOP RUN'));

  await expect(question).toBeVisible();
  await app.showNetDiff();

  await expect(app.zone).toHaveCount(0);
  await expect(app.diff.getByRole('group', { name: /^Différence / })).toHaveCount(2);
});

test('la frise montre un point par état, l’écart tiers entre deux change sets et l’étape « Diff net »', async ({ app }) => {
  await app.open();
  const states = app.timeline.getByRole('button', { name: /^Change set \d+ — / });

  await expect(states).toHaveText(['Avant', 'Après']);
  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, à coller');
  await expect(app.state(1, 'Avant')).toHaveAttribute('aria-current', 'step');
  await expect(app.netDiffStep).toBeVisible();

  await app.paste(app.zone, PGM0);
  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, collé');
  await expect(app.state(1, 'Après')).toHaveAttribute('aria-current', 'step');
  await app.paste(app.zone, ADD_2);
  await app.nextChangeSet();

  await expect(states).toHaveCount(4);
  await expect(app.gap(1)).toHaveText('?');
  // Un tiers ajoute un paragraphe en fin de source.
  await app.paste(app.zone, `${ADD_2}       8000-TRACER.\n${B}DISPLAY 'TRACE'\n`);
  await expect(app.gap(1)).toHaveText('+2 / −0');

  // Un clic sur un point ramène à son étape.
  await app.state(1, 'Avant').click();
  await expect(app.state(1, 'Avant')).toHaveAttribute('aria-current', 'step');
  await expect(app.page.getByRole('heading', { name: 'Change set 1 — Avant' })).toBeVisible();
  await app.netDiffStep.click();
  await expect(app.netDiffStep).toHaveAttribute('aria-current', 'step');
  await expect(app.diff.getByText("Change set 2 incomplet : ce diff net s'arrête à l'Après 1")).toBeVisible();
});

test('une zone remplie se réduit en étiquette compacte, avec voir, remplacer et ✕', async ({ app, page }) => {
  await app.open();
  await app.paste(app.zone, PGM0);
  await app.state(1, 'Avant').click();

  await expect(app.zone).toHaveCount(0);
  await expect(page.getByText('23 lignes — collé ✓')).toBeVisible();
  // Le texte collé n'est pas dans la page.
  await expect(page.getByText('2000-TRAITER.')).toHaveCount(0);

  await page.getByRole('button', { name: 'voir', exact: true }).click();
  const view = page.getByRole('dialog', { name: 'Change set 1 — Avant (23 lignes)' });
  await expect(view.getByRole('textbox')).toHaveValue(PGM0);
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();

  await page.getByRole('button', { name: 'Vider la zone' }).click();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, à coller');
});

test('remplacer garde l’ancien texte jusqu’au nouveau collage, et « Annuler » le garde', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(PGM0, ADD_2);
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');

  await app.state(1, 'Après').click();
  await page.getByRole('button', { name: 'remplacer' }).click();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await expect(app.zone).toBeFocused();
  // L'ancien texte reste en place tant que rien n'est collé.
  await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, collé');
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByText('23 lignes — collé ✓')).toBeVisible();
  await app.netDiffStep.click();
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');

  await app.state(1, 'Après').click();
  await page.getByRole('button', { name: 'remplacer' }).click();
  await app.paste(app.zone, `${ADD_2}${B}DISPLAY WS-CPT\n`);
  await expect(page.getByText('24 lignes — collé ✓')).toBeVisible();
  await app.showNetDiff();
  await expect(app.difference(2)).toContainText('DISPLAY WS-CPT');
});

test('un Avant 1 vide est accepté : la source est créée par le Work Item', async ({ app, page }) => {
  await app.open();

  await page.getByRole('button', { name: 'Avant 1 vide : source créée par le Work Item' }).click();

  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, vide');
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await app.paste(app.zone, PGM0);
  await app.showNetDiff();
  await expect(app.diff.getByRole('group', { name: /^Différence / })).toHaveCount(1);
  await expect(app.difference(1)).toContainText('PROCEDURE DIVISION.');
});

test('on peut supprimer un change set, et « Annuler » le rétablit', async ({ app, page }) => {
  const states = app.timeline.getByRole('button', { name: /^Change set \d+ — / });
  await app.open();
  await expect(page.getByRole('button', { name: /^Supprimer le change set/ })).toHaveCount(0);
  await app.pasteChain([
    { before: PGM0, after: ADD_2 },
    { before: ADD_2, after: ADD_2.replace('GOBACK', 'STOP RUN') },
  ]);

  await app.state(2, 'Avant').click();
  await page.getByRole('button', { name: 'Supprimer le change set 2' }).click();
  await expect(states).toHaveCount(2);
  await expect(app.input.getByRole('status')).toContainText('Change set 2 supprimé.');
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(states).toHaveCount(4);
  await expect(app.gap(1)).toHaveText('connectés');

  await page.getByRole('button', { name: 'Supprimer le change set 2' }).click();
  await app.showNetDiff();
  await expect(app.diff.getByRole('group', { name: /^Différence / })).toHaveCount(1);
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
});

test('on dépose des fichiers locaux par glisser-déposer : le navigateur les lit, rien n’est envoyé', async ({ app, page }) => {
  await app.open();

  await app.drop(app.zone, [{ name: 'PGM0-AVANT.cbl', text: PGM0 }]);
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await app.drop(app.zone, [
    { name: 'PGM0-APRES.cbl', text: ADD_2 },
    { name: 'AUTRE.cbl', text: PGM0 },
  ]);

  await expect(page.getByText('23 lignes — fichier PGM0-APRES.cbl ✓')).toBeVisible();
  await expect(app.input.getByRole('status')).toHaveText('Un seul fichier par zone : PGM0-APRES.cbl retenu.');
  await app.showNetDiff();
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
});

test('on colle depuis le presse-papiers avec Ctrl+V, zone après zone', async ({ app, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const copy = (text: string) => page.evaluate((text) => navigator.clipboard.writeText(text), text);
  await app.open();

  await copy('');
  await page.keyboard.press('Control+V');
  await expect(app.input.getByRole('status')).toHaveText('Le presse-papiers ne contient pas de texte.');
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');

  await copy(PGM0);
  await page.keyboard.press('Control+V');
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await copy(ADD_2);
  await page.keyboard.press('Control+V');

  await expect(page.getByText('23 lignes — collé ✓')).toBeVisible();
  await app.showNetDiff();
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
});

test('le badge d’un écart tiers ouvre son diff, Après à gauche et Avant suivant à droite', async ({ app, page }) => {
  await app.open();
  const tracer = `${ADD_2}       8000-TRACER.\n${B}DISPLAY 'TRACE'\n`;
  await app.pasteChain([
    { before: PGM0, after: ADD_2 },
    { before: tracer, after: tracer.replace('GOBACK', 'STOP RUN') },
  ]);
  await expect(app.gap(1)).toHaveText('+2 / −0');

  await app.gap(1).getByRole('button').click();

  const dialog = page.getByRole('dialog', { name: 'Écart tiers entre les change sets 1 et 2' });
  await expect(dialog.getByText('Après 1', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Avant 2', { exact: true })).toBeVisible();
  const difference = dialog.getByRole('group', { name: /^Différence 1 \/ 1 — ajout : lignes 24 à 25 de l'Avant 2/ });
  await expect(difference).toContainText('8000-TRACER.');
  // Les raccourcis parcourent le diff de l'écart tiers, pas le diff net derrière la fenêtre.
  await page.keyboard.press('n');
  await expect(difference).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');
  await expect(difference).not.toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(app.difference(1)).not.toHaveAttribute('aria-current', 'true');
  await expect(app.difference(2)).not.toHaveAttribute('aria-current', 'true');
});

// Étiquette @perf : la mesure tourne à part, un seul worker Playwright à la fois (script test:e2e).
test('10 change sets de 30 000 lignes : l’assistant reste réactif, la frise lisible', { tag: '@perf' }, async ({ app, page }) => {
  test.setTimeout(180_000);
  const { before } = syntheticChangeSet(30_000, 37);
  await app.open();

  // Vingt Ctrl+V, dans la page : chaque état est le programme, plus une ligne de commentaire par état
  // déjà collé (un écart tiers ou un change set). On mesure chaque collage jusqu'à la peinture de l'étape suivante.
  const measures = await page.evaluate(async (program) => {
    const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const tasks: number[] = [];
    const observer = new PerformanceObserver((list) => list.getEntries().forEach((entry) => tasks.push(entry.duration)));
    observer.observe({ type: 'longtask' });
    const pastes: number[] = [];
    let lastPaste = 0;
    for (let state = 0; state < 20; state++) {
      if (state > 0 && state % 2 === 0) {
        [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === "Coller l'Avant suivant")!.click();
        await nextPaint();
      }
      const zone = document.querySelector('textarea')!;
      const text = program + '      * ETAT\n'.repeat(state);
      // L'événement d'un Ctrl+V : le texte est dans le presse-papiers, pas dans la zone.
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text);
      const start = (lastPaste = performance.now());
      zone.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
      await nextPaint();
      pastes.push(Math.round(performance.now() - start));
    }
    observer.disconnect();
    // Le diff net de toute la chaîne s'affiche à droite, sans passer par « Voir le diff net » : du dernier
    // collage à sa première peinture, calcul dans le Worker compris. Sur un DOM de cette taille, un sélecteur
    // de Playwright coûte lui-même des secondes : on attend dans la page.
    const built = () => document.querySelector('section[aria-busy="false"] [role=group][aria-label^="Différence"]');
    while (!built()) await new Promise((resolve) => setTimeout(resolve, 5));
    await nextPaint();
    const display = Math.round(performance.now() - lastPaste);
    const sorted = [...pastes].sort((a, b) => a - b);
    return { median: sorted[10]!, max: sorted.at(-1)!, longestTask: Math.round(Math.max(0, ...tasks)), pastes, display };
  }, before);

  // Lisible : la frise tient dans la largeur du panneau, un point par état, chaque écart tiers résumé ; le
  // panneau défile en hauteur, et la question de l'étape en cours reste à l'écran.
  const states = app.timeline.getByRole('button', { name: /^Change set \d+ — / });
  await expect(states).toHaveCount(20);
  expect(await app.timeline.evaluate((list) => list.scrollWidth - list.clientWidth)).toBe(0);
  const panel = (await page.getByRole('banner').boundingBox())!;
  for (const state of await states.all()) {
    const box = (await state.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
  }
  await expect(page.getByRole('button', { name: "Coller l'Avant suivant" })).toBeInViewport();
  await expect(app.gap(9)).toHaveText('+1 / −0', { timeout: 30_000 });
  // L'Après 10 : le programme et ses 19 lignes de commentaire.
  const lines = before.split('\n').length - 1 + 19;
  await expect(page.getByText(`${lines.toLocaleString('fr-FR')} lignes — collé ✓`)).toBeVisible();

  console.log(`Assistant, 10 × 30 000 lignes (${test.info().project.name}) : ${JSON.stringify(measures)}`);
  test.info().annotations.push({ type: 'performance', description: JSON.stringify(measures) });
  // Réactif : un collage passe à l'étape suivante dans la frame, sans tâche longue. Un collage isolé peut
  // attendre sa frame un peu plus (ramasse-miettes, arrivée d'un résultat du Worker).
  expect(measures.median).toBeLessThan(50);
  expect(measures.longestTask).toBeLessThan(200);
  expect(measures.max).toBeLessThan(400);
  expect(measures.display).toBeLessThan(2000);
});

test('de retour à l’étape « Diff net », la différence sélectionnée l’est toujours', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(PGM0, ADD_2.replace('GOBACK', 'STOP RUN'));
  await app.difference(2).click();

  await app.state(1, 'Avant').click();
  await app.netDiffStep.click();

  await expect(app.difference(2)).toHaveAttribute('aria-current', 'true');
  await expect(app.selection).toHaveText(/^Différence 2 \/ 2 — /);
});
