// Le panneau de gauche et le diff net toujours visible (ADR-0006) : la gestion des sources dans un panneau
// d'environ 280 px, le diff net dans la colonne de droite, toute la hauteur de la fenêtre, pendant la
// saisie comme après. COBOL synthétique uniquement (ADR-0002).

import { INVERTED_PAIR } from '../cobol/input-errors.ts';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/** La chaîne d'états Avant 1, Après 1, Avant 2… en change sets à coller. */
function changeSets(states: readonly (readonly string[])[]): { before: string; after: string }[] {
  const pairs = [];
  for (let i = 0; i < states.length; i += 2) pairs.push({ before: text(states[i]!), after: text(states[i + 1]!) });
  return pairs;
}

/** PGM0 dont `MOVE 'E001' TO WS-ERR` (ligne 15) devient `MOVE 'E010' TO WS-ERR`. */
const E010 = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

test('trois colonnes, sans en-tête pleine largeur : le haut du panneau à gauche, le diff en haut de la fenêtre, l’outline à droite', async ({
  app,
  page,
}) => {
  await app.open();
  await app.pasteChangeSet(PGM0, E010);
  await expect(app.line("MOVE 'E010' TO WS-ERR")).toBeVisible();

  // Le haut du panneau : le titre, « Version hors-ligne », l'aide et le thème, sur environ 280 px.
  const top = page.getByRole('banner');
  await expect(top.getByRole('heading', { name: 'NetDiff', level: 1 })).toBeVisible();
  await expect(top.getByRole('link', { name: 'Version hors-ligne' })).toBeVisible();
  await expect(top.getByRole('button', { name: 'Aide' })).toBeVisible();
  await expect(app.themeButton).toBeVisible();
  const banner = (await top.boundingBox())!;
  expect(banner.x).toBe(0);
  expect(banner.y).toBe(0);
  expect(Math.abs(banner.width - 280)).toBeLessThanOrEqual(10);

  // La colonne du diff, à droite du panneau, commence en haut de la fenêtre par sa barre d'outils. Celle-ci
  // passe à la ligne si la colonne est trop étroite pour elle, ce qui dépend des polices : on la mesure
  // entière, de sa première commande à sa navigation.
  const diff = (await app.diff.boundingBox())!;
  expect(diff.x).toBeGreaterThanOrEqual(banner.x + banner.width);
  expect((await app.outline.boundingBox())!.x).toBeGreaterThanOrEqual(diff.x + diff.width);
  const controls = [app.sideBySide, app.unified, app.expandAll, app.ignoreWhitespace, app.ignoreCase, app.copyUnified, app.differenceNavigation];
  const toolbar = await Promise.all(controls.map(async (control) => (await control.boundingBox())!));
  expect(Math.min(...toolbar.map(({ y }) => y))).toBeLessThan(12);
  const toolbarBottom = Math.max(...toolbar.map(({ y, height }) => y + height));
  // Sous la barre d'outils, seulement la ligne d'état et le titre des colonnes (20 px chacun), puis le diff.
  const view = (await app.ribbon.boundingBox())!;
  expect(view.y - toolbarBottom).toBeLessThanOrEqual(52);
  // Le diff occupe la hauteur de la fenêtre.
  expect(view.y + view.height).toBeGreaterThan(page.viewportSize()!.height - 24);
});

test('la frise se lit de haut en bas dans le panneau, et un clic sur un point rouvre la carte de son étape, sous la frise', async ({
  app,
  page,
}) => {
  await app.open();
  // Un tiers ajoute un paragraphe en fin de source entre les change sets 1 et 2.
  const tracer = `${E010}       8000-TRACER.\n           DISPLAY 'TRACE'\n`;
  await app.pasteChain([
    { before: PGM0, after: E010 },
    { before: tracer, after: tracer.replace('GOBACK', 'STOP RUN') },
  ]);
  await expect(app.gap(1)).toHaveText('+2 / −0');

  // Avant 1, Après 1, l'écart tiers et son badge, Avant 2, Après 2, puis « Diff net » : chacun sous le précédent.
  const steps = [app.state(1, 'Avant'), app.state(1, 'Après'), app.gap(1), app.state(2, 'Avant'), app.state(2, 'Après'), app.netDiffStep];
  const boxes = await Promise.all(steps.map(async (step) => (await step.boundingBox())!));
  const panel = (await page.getByRole('banner').boundingBox())!;
  for (const [index, box] of boxes.entries()) {
    expect(box.x + box.width, `étape ${index + 1} dans la largeur du panneau`).toBeLessThanOrEqual(panel.x + panel.width);
    if (index > 0) expect(box.y, `étape ${index + 1} sous la précédente`).toBeGreaterThanOrEqual(boxes[index - 1]!.y + boxes[index - 1]!.height);
  }

  await app.state(1, 'Après').click();
  const card = page.getByRole('heading', { name: 'Change set 1 — Après' });
  await expect(card).toBeVisible();
  expect((await card.boundingBox())!.y).toBeGreaterThan(boxes.at(-1)!.y);
  await expect(page.getByText('23 lignes — collé ✓')).toBeVisible();
  for (const name of ['voir', 'remplacer', 'Vider la zone']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
});

test('la carte de collage tient dans le panneau, sous la frise : zone de collage, étiquette compacte entière, question « autre change set ? »', async ({
  app,
  page,
}) => {
  await app.open();
  const panel = (await page.getByRole('banner').boundingBox())!;
  const inPanel = async (element: Locator) => {
    await expect(element).toBeInViewport({ ratio: 1 });
    const box = (await element.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(panel.x);
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
  };

  await inPanel(app.zone);
  expect((await app.zone.boundingBox())!.y).toBeGreaterThan((await app.netDiffStep.boundingBox())!.y);
  await app.paste(app.zone, PGM0);
  await app.paste(app.zone, E010);

  for (const name of ["Coller l'Avant suivant", 'Voir le diff net →']) await inPanel(page.getByRole('button', { name }));
  // L'étiquette compacte se lit en entier, sans points de suspension.
  const label = page.getByText('23 lignes — collé ✓');
  await inPanel(label);
  expect(await label.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test('à l’étape « Diff net », le panneau montre la frise et toutes les alertes de la source, avec leurs boutons de correction', async ({
  app,
  page,
}) => {
  const alert = /^Change set 2 : Avant et Après inversés \?/;
  await app.open();
  await app.pasteChain(changeSets(INVERTED_PAIR));
  await expect(app.netDiffStep).toHaveAttribute('aria-current', 'step');
  await expect(app.difference(1)).toBeVisible();

  // Les alertes quittent le dessus du diff : il n'y reste que la barre d'outils, la ligne d'état et le titre des colonnes.
  await expect(app.input.getByText(alert)).toBeVisible();
  await expect(app.diff.getByText(alert)).toHaveCount(0);
  await expect(app.input.getByRole('textbox', { name: /^Change set/ })).toHaveCount(0);

  await app.input.getByRole('button', { name: 'Échanger Avant et Après' }).click();

  await expect(app.gap(2)).toHaveText('connectés');
  await expect(page.getByText(alert)).toHaveCount(0);
  await expect(app.input.getByText('Aucune alerte sur la chaîne de cette source.')).toBeVisible();
  await expect(app.input.getByRole('status')).toHaveText(/^Change set 2 : Avant et Après échangés\./);
  await expect(app.netDiffStep).toHaveAttribute('aria-current', 'step');
  await app.input.getByRole('button', { name: 'Annuler' }).click();
  await expect(app.input.getByText(alert)).toBeVisible();
});

test('avant le premier change set complet, un texte d’attente tient la place du diff ; le diff apparaît au collage de l’Après 1', async ({
  app,
  page,
}) => {
  const waiting = app.diff.getByText("Le diff net s'affichera ici dès que le change set 1 sera complet.");
  await app.open();
  await expect(waiting).toBeVisible();

  await app.paste(app.zone, PGM0);
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await expect(app.netDiffStep).not.toHaveAttribute('aria-busy', 'true');
  await expect(waiting).toBeVisible();

  // Sans passer à l'étape « Diff net » : l'assistant pose sa question, le diff est déjà là.
  await app.paste(app.zone, E010);
  await expect(page.getByRole('button', { name: "Coller l'Avant suivant" })).toBeVisible();
  await expect(app.difference(1)).toContainText("MOVE 'E010' TO WS-ERR");
  await expect(waiting).toHaveCount(0);
});

test('le diff ne se reconstruit que si le diff net affiché change : un change set complet, un texte remplacé, un toggle', async ({
  app,
}) => {
  // Un tiers ajoute un paragraphe en fin de source ; le change set 2 remplace GOBACK.
  const tracer = `${E010}       8000-TRACER.\n           DISPLAY 'TRACE'\n`;
  await app.open();
  await app.paste(app.zone, PGM0);
  await app.paste(app.zone, E010);
  await expect(app.difference(1)).toContainText("MOVE 'E010' TO WS-ERR");

  /** La première différence affichée, et de quoi savoir si elle est toujours dans le document. */
  const watch = async () => {
    const element = await app.difference(1).elementHandle();
    return () => element!.evaluate((difference) => difference.isConnected);
  };

  // Ni un changement d'étape, ni un changement de nom, ni un Avant collé seul ne le reconstruisent.
  let kept = await watch();
  await app.state(1, 'Avant').click();
  await app.netDiffStep.click();
  await app.sourceName.fill('PGMTST1');
  await app.state(1, 'Après').click();
  await app.nextChangeSet();
  await expect(app.diff.getByText("Change set 2 incomplet : ce diff net s'arrête à l'Après 1")).toBeVisible();
  await app.paste(app.zone, tracer);
  // Le calcul a répondu : le badge de l'écart tiers est là.
  await expect(app.gap(1)).toHaveText('+2 / −0');
  await expect(app.netDiffStep).not.toHaveAttribute('aria-busy', 'true');
  expect(await kept()).toBe(true);

  // Le change set 2 devient complet : le diff se met à jour.
  await app.paste(app.zone, tracer.replace('GOBACK', 'STOP RUN'));
  await expect(app.diff.getByRole('group', { name: /^Différence / })).toHaveCount(2);
  expect(await kept()).toBe(false);

  // Un texte remplacé.
  kept = await watch();
  await app.replace(2, 'Après', tracer.replace('GOBACK', 'EXIT PROGRAM'));
  const exit = app.diff.getByRole('group', { name: /^Différence / }).filter({ hasText: 'EXIT PROGRAM' });
  await expect(exit).toHaveCount(1);
  expect(await kept()).toBe(false);

  // Un toggle.
  kept = await watch();
  await app.ignoreCase.click();
  await expect(app.netDiffStep).not.toHaveAttribute('aria-busy', 'true');
  await expect.poll(kept).toBe(false);
  await expect(exit).toHaveCount(1);
});

test('changer de source retrouve l’étape où l’on en était, avec son diff ; la liste des sources est en haut du panneau', async ({ app, page }) => {
  await app.open();
  await app.paste(app.zone, PGM0);
  await app.paste(app.zone, E010);
  await app.state(1, 'Avant').click();
  await app.addSource();
  await app.paste(app.zone, PGM0);

  // La liste des sources, sous le haut du panneau, dans sa largeur.
  const banner = (await page.getByRole('banner').boundingBox())!;
  const sources = (await app.sources.boundingBox())!;
  expect(sources.y).toBeGreaterThanOrEqual(banner.y + banner.height);
  expect(sources.x + sources.width).toBeLessThanOrEqual(banner.x + banner.width);

  await app.sourceRow('Source sans nom').first().click();
  await expect(page.getByRole('heading', { name: 'Change set 1 — Avant' })).toBeVisible();
  await expect(app.difference(1)).toContainText("MOVE 'E010' TO WS-ERR");

  await app.sources.getByRole('button', { name: /^Source sans nom/ }).last().click();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await expect(app.diff.getByText("Le diff net s'affichera ici dès que le change set 1 sera complet.")).toBeVisible();
});
