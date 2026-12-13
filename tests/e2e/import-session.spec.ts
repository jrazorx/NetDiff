// L'import d'un dossier remplace la session, avec ses garde-fous (spec #34, stories 32 à 52) : la
// confirmation quand du texte est déjà collé, « Import en cours… » et un seul import à la fois, le résumé
// et son « Annuler », l'alerte avant la fermeture de l'onglet et celle du volume. COBOL synthétique
// uniquement (ADR-0002) : programmes et copys fictifs, écrits par le test dans un dossier temporaire.

import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { lowContrastTexts } from './contrast.ts';
import { expect, test, type NetDiffPage, type SourceFolder } from './fixtures.ts';

/** Un programme fictif : PGM0, ou les lignes données, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[] = PGM0_LINES): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** PGM0 dont `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`. */
const ADD_2 = PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));

/** Une copy fictive, et la même avec une zone de plus. */
const COPY_LINES = ['      * COPY FICTIVE : ENREGISTREMENT CLIENT', '       01  CPYTST1-ENREG.', '           05  CPYTST1-CODE      PIC X(4).'];
const COPY = text(COPY_LINES);
const COPY_WITH_DATE = text([...COPY_LINES, '           05  CPYTST1-DATE      PIC X(8).']);

/** Un dossier de deux sources : CPYTST1, d'un change set, et PGMTST1, de deux change sets connectés. */
const FOLDER: SourceFolder = {
  'PGMTST1/1-avant.cbl': program('PGMTST1'),
  'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
  'PGMTST1/3-avant.cbl': program('PGMTST1', ADD_2),
  'PGMTST1/4-apres.cbl': program('PGMTST1', ADD_2.map((line) => line.replace('GOBACK', 'STOP RUN'))),
  'CPYTST1/1-avant.cpy': COPY,
  'CPYTST1/2-apres.cpy': COPY_WITH_DATE,
};

test('quand du texte est collé, une confirmation précède la lecture des textes ; la refuser ne change rien', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  const reading = await app.holdReading();

  await app.importFolder(FOLDER);

  await expect(app.confirmation).toBeVisible();
  await expect(app.confirmation).toContainText('Le dossier compte 2 sources.');
  expect(await reading.count(), 'aucun texte lu avant la réponse').toBe(0);
  await app.confirmation.getByRole('button', { name: 'Annuler', exact: true }).click();

  await expect(app.confirmation).toBeHidden();
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  await expect(app.summary).toHaveCount(0);
  expect(await reading.count(), 'aucun texte lu après le refus').toBe(0);
});

test('la réponse à la confirmation libère aussitôt l’import : un dossier déposé juste après « Annuler » n’est pas refusé', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  // Le navigateur prévient de la fermeture d'une fenêtre modale plus tard, jusqu'à quelques centaines de
  // millisecondes sur un poste chargé : ici, toujours une seconde plus tard.
  await page.evaluate(() =>
    window.addEventListener(
      'close',
      (event) => {
        if (!event.isTrusted) return;
        event.stopImmediatePropagation();
        setTimeout(() => event.target!.dispatchEvent(new Event('close')), 1000);
      },
      true,
    ),
  );
  await app.importFolder(FOLDER);
  await app.confirmation.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(app.confirmation).toBeHidden();

  await app.dropFolder(app.diff, FOLDER, { confirm: true });

  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
});

test('sur une session vide, l’import se fait sans confirmation', async ({ app }) => {
  await app.open();

  await app.importFolder(FOLDER);

  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
  await expect(app.confirmation).toHaveCount(0);
});

test('« Import en cours… » pendant la lecture ; un second import lancé pendant la lecture est refusé par un avis', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  const reading = await app.holdReading();

  await app.importFolder(FOLDER, { confirm: true });

  await expect(app.status).toHaveText('Import en cours…');
  await expect.poll(() => reading.count()).toBeGreaterThan(0);
  await expect(app.sources.getByRole('listitem'), 'la session n’est pas encore remplacée').toHaveCount(1);
  // Un second dossier, choisi pendant la lecture : refusé d'emblée, sans confirmation ni lecture.
  const requested = await reading.count();
  await app.importFolder({ 'PGMAUTRE/1-avant.cbl': program('PGMAUTRE'), 'PGMAUTRE/2-apres.cbl': program('PGMAUTRE', ADD_2) });
  await expect(app.status).toHaveText("Un seul import à la fois : ce dossier n'est pas importé.");
  await expect(app.confirmation).toHaveCount(0);
  expect(await reading.count()).toBe(requested);

  await reading.release();
  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +2 −2, 0 chevauchement');
  await expect(app.status).toHaveText('');
});

/** L'avis d'un dossier que le navigateur n'a pas pu lire. */
const UNREADABLE = "Le dossier n'a pas pu être lu : rien n'est importé. Vérifie qu'il est toujours accessible, puis réessaie.";

/** Les façons dont la lecture d'un dossier peut échouer, une fois l'import lancé. */
const READ_FAILURES: readonly { readonly failure: string; readonly start: (app: NetDiffPage) => Promise<void> }[] = [
  {
    failure: 'choisi par le bouton, ses fichiers ne se lisent plus',
    start: async (app) => {
      const reading = await app.failReading();
      await app.importFolder(FOLDER, { confirm: true });
      await expect(app.status).toHaveText(UNREADABLE);
      await reading.restore();
    },
  },
  { failure: 'déposé, son contenu ne se liste pas', start: (app) => app.dropFolder(app.diff, FOLDER, { failing: 'entries' }) },
  { failure: 'déposé, ses fichiers ne se lisent plus', start: (app) => app.dropFolder(app.diff, FOLDER, { confirm: true, failing: 'files' }) },
  {
    failure: 'déposé dans un navigateur sans handle, ses entrées ne se lisent pas',
    start: (app) => app.dropFolder(app.diff, FOLDER, { handles: false, failing: 'entries' }),
  },
];

for (const { failure, start } of READ_FAILURES) {
  test(`un dossier que le navigateur ne lit pas (${failure}) n’est pas importé : la session reste telle quelle, un avis le dit, et l’import suivant se fait`, async ({
    app,
  }) => {
    await app.open();
    await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));

    await start(app);

    await expect(app.status).toHaveText(UNREADABLE);
    await expect(app.sources.getByRole('listitem')).toHaveCount(1);
    await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
    await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
    await expect(app.summary).toHaveCount(0);
    // L'import n'est plus en cours : le suivant n'est pas refusé.
    await app.importFolder(FOLDER, { confirm: true });
    await expect(app.sources.getByRole('listitem')).toHaveCount(2);
    await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
  });
}

test('le résumé donne le nombre de sources et de change sets importés ; il reste affiché quand on choisit une source, une étape ou un toggle, et sa ✕ le ferme', async ({
  app,
  page,
}) => {
  await app.open();

  await app.importFolder(FOLDER);

  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
  // Choisir une source, une étape, ouvrir un état puis renoncer à le remplacer, basculer un toggle : de la navigation.
  await app.sourceRow('PGMTST1').click();
  await app.state(2, 'Avant').click();
  await page.getByRole('button', { name: 'remplacer' }).click();
  await app.input.getByRole('button', { name: 'Annuler', exact: true }).click();
  await app.netDiffStep.click();
  await app.ignoreWhitespace.click();
  await app.sourceRow('CPYTST1').click();
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');

  await app.summary.getByRole('button', { name: 'Fermer le résumé' }).click();

  await expect(app.summary).toHaveCount(0);
  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
});

/**
 * Les gestes qui modifient la session importée : chacun ferme le résumé, et fait ce qu'il fait sur une
 * session collée.
 */
const EDITS: readonly { readonly gesture: string; readonly edit: (app: NetDiffPage) => Promise<void> }[] = [
  {
    gesture: 'ajouter une source à la main',
    edit: async (app) => {
      await app.addSource();
      await app.pasteChangeSet(program('PGMNOUV'), program('PGMNOUV', ADD_2));
      await expect(app.sourceRow('PGMNOUV')).toHaveAccessibleName('PGMNOUV, +1 −1, 0 chevauchement');
    },
  },
  {
    gesture: 'remplacer un état par collage',
    edit: async (app) => {
      await app.sourceRow('PGMTST1').click();
      await app.replace(2, 'Après', program('PGMTST1', [...ADD_2, '      * FIN DE PGMTST1']));
      await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +2 −1, 0 chevauchement');
    },
  },
  {
    gesture: 'supprimer un change set',
    edit: async (app) => {
      await app.sourceRow('PGMTST1').click();
      await app.state(2, 'Avant').click();
      await app.page.getByRole('button', { name: 'Supprimer le change set 2' }).click();
      await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
    },
  },
  {
    gesture: 'vider un état',
    edit: async (app) => {
      await app.state(1, 'Après').click();
      await app.input.getByRole('button', { name: 'Vider la zone' }).click();
      await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
    },
  },
  {
    gesture: 'ajouter un change set',
    edit: async (app) => {
      await app.state(1, 'Après').click();
      await app.nextChangeSet();
      await expect(app.zone).toHaveAccessibleName('Change set 2 — Avant');
    },
  },
  {
    gesture: 'renommer une source',
    edit: async (app) => {
      await app.sourceName.fill('CPYTST9');
      await expect(app.sourceRow('CPYTST9')).toHaveAttribute('aria-current', 'true');
    },
  },
  {
    gesture: 'retirer une source',
    edit: async (app) => {
      await app.removeSource('CPYTST1');
      await expect(app.sources.getByRole('listitem')).toHaveCount(1);
    },
  },
];

for (const { gesture, edit } of EDITS) {
  test(`après un import, on peut ${gesture}, et le résumé se ferme`, async ({ app }) => {
    await app.open();
    await app.importFolder(FOLDER);
    await expect(app.summary).toBeVisible();

    await edit(app);

    await expect(app.summary).toHaveCount(0);
  });
}

test('« Annuler » rétablit la session d’avant l’import : ses sources, leurs chaînes, leurs noms et la source affichée', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  await app.addSource();
  await app.pasteChangeSet(program('PGMVIEUX2'), program('PGMVIEUX2', ADD_2));
  await app.sourceName.fill('PGMRENOM');
  // La source affichée n'est pas la dernière ajoutée, et elle est à l'étape de son Après 1.
  await app.sourceRow('PGMVIEUX').click();
  await app.state(1, 'Après').click();

  await app.importFolder(FOLDER, { confirm: true });
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
  await app.summary.getByRole('button', { name: 'Annuler', exact: true }).click();

  await expect(app.summary).toHaveCount(0);
  const rows = app.sources.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('PGMVIEUX');
  await expect(rows.nth(1)).toContainText('PGMRENOM');
  await expect(app.sourceRow('PGMVIEUX')).toHaveAttribute('aria-current', 'true');
  await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
  await expect(app.input.getByRole('heading', { name: 'Change set 1 — Après' })).toBeVisible();
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  await app.sourceRow('PGMRENOM').click();
  await expect(app.sourceName).toHaveValue('PGMRENOM');
  await expect(app.sourceRow('PGMRENOM')).toHaveAccessibleName(/^PGMRENOM, \+1 −1, 0 chevauchement/);

  // Une source ajoutée ensuite est neuve : rien des sources importées ne lui revient.
  await app.addSource();
  await page.mouse.move(0, 0);
  await expect(rows).toHaveCount(3);
  await expect(app.sourceRow('Nouvelle source')).toHaveAccessibleName('Nouvelle source');
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
  await expect(app.status).toHaveText('');
});

test('au clavier : la confirmation s’ouvre sur « Annuler » et Échap la refuse ; le résumé est une région annoncée, où Tab mène à « Annuler » puis à sa ✕', async ({
  app,
  page,
}) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));

  // Échap refuse la confirmation, et le focus revient au bouton d'import.
  await app.importFolder(FOLDER);
  await expect(app.confirmation.getByRole('button', { name: 'Annuler', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(app.confirmation).toBeHidden();
  await expect(app.importButton).toBeFocused();
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);

  // Tab passe à « Remplacer », qu'Entrée choisit.
  await app.importFolder(FOLDER);
  await page.keyboard.press('Tab');
  await expect(app.confirmation.getByRole('button', { name: 'Remplacer', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');

  // Du bouton d'import, Tab mène à « Annuler » du résumé, qui rétablit la session et rend le focus à la source affichée.
  await app.importButton.focus();
  await page.keyboard.press('Tab');
  await expect(app.summary.getByRole('button', { name: 'Annuler', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(app.summary).toHaveCount(0);
  await expect(app.sourceRow('PGMVIEUX')).toBeFocused();

  // La ✕ du résumé, au clavier, le ferme sans rien changer à la session importée. Tab attend la fin de l'import :
  // avant, le résumé n'est pas encore là, et le focus se perd dans la page que l'import redessine.
  await app.importFolder(FOLDER, { confirm: true });
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
  await app.importButton.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(app.summary.getByRole('button', { name: 'Fermer le résumé' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(app.summary).toHaveCount(0);
  await expect(app.sourceRow('CPYTST1')).toBeFocused();
  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
});

test('le résumé est annoncé : il paraît dans une région déjà là avant l’import, qui reste après sa fermeture pour le suivant', async ({ app }) => {
  await app.open();
  // Une région qui arrive déjà remplie est souvent tue par les lecteurs d'écran : elle doit être là avant.
  await expect(app.summaryRegion).toHaveText('');
  const region = await app.summaryRegion.elementHandle();

  await app.importFolder(FOLDER);

  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
  expect(await region!.evaluate((element) => element.isConnected && element.textContent)).toContain('2 sources et 3 change sets importés.');
  await app.summary.getByRole('button', { name: 'Fermer le résumé' }).click();
  await expect(app.summaryRegion).toHaveText('');
  expect(await region!.evaluate((element) => element.isConnected)).toBe(true);
});

test('un second import, même d’un dossier identique, est annoncé de nouveau : le contenu de la région change', async ({ app, page }) => {
  await app.open();
  await app.importFolder(FOLDER);
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
  // Les lecteurs d'écran n'annoncent une région que quand son contenu change dans la page.
  await app.summaryRegion.evaluate((region) => {
    const changes: MutationRecord[] = [];
    Object.assign(window, { summaryChanges: changes });
    new MutationObserver((records) => changes.push(...records)).observe(region, { childList: true, characterData: true, subtree: true });
  });

  await app.importFolder(FOLDER, { confirm: true });

  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
  await expect.poll(() => page.evaluate(() => (window as unknown as { summaryChanges: unknown[] }).summaryChanges.length)).toBeGreaterThan(0);
});

for (const theme of ['dark', 'light'] as const) {
  test(`la confirmation et le résumé se lisent en thème ${theme === 'dark' ? 'sombre' : 'clair'}`, async ({ app, page }) => {
    await app.open();
    await app.useTheme(theme);
    await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
    const failures: unknown[] = [];

    await app.importFolder(FOLDER);
    await expect(app.confirmation).toBeVisible();
    failures.push(...(await lowContrastTexts(page, { root: 'dialog[open]' })));
    await app.confirmation.getByRole('button', { name: 'Remplacer', exact: true }).hover();
    failures.push(...(await lowContrastTexts(page, { root: 'dialog[open]' })));
    await app.confirmation.getByRole('button', { name: 'Remplacer', exact: true }).click();
    await expect(app.summary).toBeVisible();
    await page.mouse.move(0, 0);
    failures.push(...(await lowContrastTexts(page, { root: 'nav[aria-label="Sources"]' })));
    await app.summary.getByRole('button', { name: 'Annuler', exact: true }).hover();
    failures.push(...(await lowContrastTexts(page, { root: 'nav[aria-label="Sources"]' })));
    await app.summary.getByRole('button', { name: 'Fermer le résumé' }).hover();
    failures.push(...(await lowContrastTexts(page, { root: 'nav[aria-label="Sources"]' })));

    expect(failures).toEqual([]);
  });
}

test('l’alerte avant la fermeture de l’onglet joue après un import', async ({ app, page }) => {
  await app.open();
  await app.importFolder(FOLDER);
  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');

  const dialog = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });

  const alert = await dialog;
  expect(alert.type()).toBe('beforeunload');
  await alert.accept();
  await expect.poll(() => page.isClosed()).toBe(true);
});

test('au-delà de 100 Mo importés, l’alerte de volume se pose sur le texte qui les dépasse, sans parler de collage ni bloquer l’import', async ({ app }) => {
  // Deux sources de 60 Mo chacune, dont l'Après est l'Avant : 1 935 483 lignes de 31 caractères, fin de ligne
  // comprise, après PROCEDURE DIVISION. Un texte identique au précédent ne compte qu'une fois.
  test.slow();
  const big = (name: string) =>
    text([
      '       IDENTIFICATION DIVISION.',
      `       PROGRAM-ID. ${name}.`,
      '       PROCEDURE DIVISION.',
      ...Array<string>(1_935_483).fill('           MOVE ZERO TO WS-CPT'),
    ]);
  const volume = 'Volume total au-delà de 100 Mo (120 Mo avec ce texte) : le calcul peut ralentir.';
  await app.open();

  await app.importFolder({
    'CPYTST1/1-avant.cpy': COPY,
    'CPYTST1/2-apres.cpy': COPY_WITH_DATE,
    'PGMVOL1/1-avant.cbl': big('PGMVOL1'),
    'PGMVOL1/2-apres.cbl': big('PGMVOL1'),
    'PGMVOL2/1-avant.cbl': big('PGMVOL2'),
    'PGMVOL2/2-apres.cbl': big('PGMVOL2'),
  });

  // L'import n'est pas bloqué : la première source s'affiche, avec son diff net.
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
  await expect(app.line('05 CPYTST1-DATE PIC X(8).')).toBeVisible();
  // L'alerte est dans l'infobulle de la ligne de la source, avec ses autres alertes.
  await expect.poll(() => app.sourceRow('PGMVOL2').getAttribute('title')).toContain(volume);
  await expect(app.sourceRow('PGMVOL1')).not.toHaveAttribute('title', /Volume/);
});
