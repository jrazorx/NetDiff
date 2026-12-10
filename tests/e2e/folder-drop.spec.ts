// Le glisser-déposer d'un dossier de sources depuis l'Explorateur (spec #34, stories 1 et 4 à 7 ; ADR-0007) :
// lâché n'importe où sur la page, ou sur une zone de collage, il lance le même import que le bouton, avec la
// même confirmation. Des fichiers lâchés en vrac sur une zone gardent leur comportement, et rien de ce qu'on
// lâche n'ouvre une autre page à la place de NetDiff. Playwright ne sait pas déposer un vrai dossier : la page
// reçoit le plus souvent un faux DataTransfer (`dragFromExplorer`), et un vrai dossier, écrit sur le disque,
// passe par le protocole de débogage du navigateur (`dropFromDisk`). COBOL synthétique uniquement (ADR-0002).

import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { lowContrastTexts } from './contrast.ts';
import { FILE_URL, expect, test, type NetDiffPage, type SourceFolder } from './fixtures.ts';

/** Un programme fictif : PGM0, ou les lignes données, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[] = PGM0_LINES): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** PGM0 dont `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`, puis celui dont `GOBACK` devient aussi `STOP RUN`. */
const ADD_2 = PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));
const STOP_RUN = ADD_2.map((line) => line.replace('GOBACK', 'STOP RUN'));

/** Une copy fictive, et la même avec une zone de plus. */
const COPY_LINES = ['      * COPY FICTIVE : ENREGISTREMENT CLIENT', '       01  CPYTST1-ENREG.', '           05  CPYTST1-CODE      PIC X(4).'];
const COPY = text(COPY_LINES);
const COPY_WITH_DATE = text([...COPY_LINES, '           05  CPYTST1-DATE      PIC X(8).']);

/** Un dossier de deux sources : CPYTST1, d'un change set, et PGMTST1, de deux change sets connectés. */
const FOLDER: SourceFolder = {
  'PGMTST1/1-avant.cbl': program('PGMTST1'),
  'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
  'PGMTST1/3-avant.cbl': program('PGMTST1', ADD_2),
  'PGMTST1/4-apres.cbl': program('PGMTST1', STOP_RUN),
  'CPYTST1/1-avant.cpy': COPY,
  'CPYTST1/2-apres.cpy': COPY_WITH_DATE,
};

test('un dossier lâché n’importe où sur la page lance l’import : la première source affichée, toutes à l’étape « Diff net »', async ({ app }) => {
  await app.open();

  await app.dropFolder(app.diff, FOLDER);

  const rows = app.sources.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +2 −2, 0 chevauchement');
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
  await expect(app.netDiffStep).toHaveAttribute('aria-current', 'step');
  await expect(app.line('05 CPYTST1-DATE PIC X(8).')).toBeVisible();
});

/**
 * Ce que la page montre de l'import de FOLDER, une fois les diffs nets calculés : la liste des sources et le
 * résumé, la source affichée, puis la frise de chaque source.
 */
async function importResult(app: NetDiffPage): Promise<readonly string[]> {
  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +2 −2, 0 chevauchement');
  const shown = [await app.sources.ariaSnapshot(), await app.sourceName.inputValue()];
  for (const name of ['PGMTST1', 'CPYTST1']) {
    await app.sourceRow(name).click();
    shown.push(await app.timeline.ariaSnapshot());
  }
  return shown;
}

test('un dossier lâché sur la page donne le même résultat que le bouton, avec la même confirmation quand du texte est collé', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));

  await app.dropFolder(app.diff, FOLDER);
  await expect(app.confirmation).toContainText('Le dossier compte 2 sources.');
  await app.confirmation.getByRole('button', { name: 'Remplacer', exact: true }).click();
  const dropped = await importResult(app);

  // La session d'avant, puis le même dossier choisi par le bouton.
  await app.summary.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(app.sourceRow('PGMVIEUX')).toBeVisible();
  await app.importFolder(FOLDER);
  await expect(app.confirmation).toContainText('Le dossier compte 2 sources.');
  await app.confirmation.getByRole('button', { name: 'Remplacer', exact: true }).click();
  expect(await importResult(app)).toEqual(dropped);
});

test('un dossier lâché sur une zone de collage lance l’import, sans que la zone le lise comme un fichier', async ({ app }) => {
  await app.open();
  await app.paste(app.zone, program('PGMVIEUX'));
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');

  await app.dropFolder(app.zone, FOLDER);

  // Du texte est collé : la même confirmation que pour le bouton. Refusée, la zone attend toujours l'Après.
  await expect(app.confirmation).toContainText('Le dossier compte 2 sources.');
  await app.confirmation.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);

  await app.dropFolder(app.zone, FOLDER, { confirm: true });
  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
});

// Le navigateur ne laisse pas lire un dossier déposé par toutes ses API : en file://, Chrome et Edge refusent
// d'en lister les entrées (`webkitGetAsEntry`), et seul un vrai dépôt le montre.
for (const [origin, url] of [
  ['file://', FILE_URL],
  ['http', '/'],
] as const) {
  test(`un vrai dossier, déposé depuis le disque sur la page ouverte en ${origin}, s’importe, lu après la confirmation`, async ({ app }) => {
    await app.open(url);
    await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
    await expect(app.sourceRow('PGMVIEUX')).toBeVisible();

    await app.dropFromDisk(app.diff, FOLDER);
    await expect(app.confirmation).toContainText('Le dossier compte 2 sources.');
    await app.confirmation.getByRole('button', { name: 'Remplacer', exact: true }).click();

    await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
    await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +2 −2, 0 chevauchement');
  });
}

test('dans un navigateur sans handle, comme Brave, un vrai dossier déposé sur la version hors-ligne renvoie au bouton, qui l’importe', async ({
  app,
  page,
}) => {
  // Brave retire File System Access, donc `getAsFileSystemHandle` : il ne reste que les entrées du dossier, que
  // Chromium ne liste pas en file://.
  await page.addInitScript(() => Reflect.deleteProperty(DataTransferItem.prototype, 'getAsFileSystemHandle'));
  await app.open(FILE_URL);
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  await expect(app.sourceRow('PGMVIEUX')).toBeVisible();

  await app.dropFromDisk(app.diff, FOLDER);

  await expect(app.status).toHaveText(
    "Ce navigateur ne lit pas un dossier déposé sur la version hors-ligne : rien n'est importé. Choisis-le avec « Importer un dossier… ».",
  );
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await app.importFolder(FOLDER, { confirm: true });
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
});

test('un dossier de plus de 100 entrées est lu en entier, par son handle comme par ses entrées, que le navigateur rend par lots de 100', async ({ app }) => {
  // PGMTST1 : 51 change sets connectés, de 102 états, qui portent `ADD 1 TO WS-CPT` jusqu'à `ADD 52 TO WS-CPT`.
  const add = (n: number) => program('PGMTST1', PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', `ADD ${n} TO WS-CPT`)));
  const folder: SourceFolder = Object.fromEntries(
    Array.from({ length: 51 }, (_, index) => [
      [`PGMTST1/${2 * index + 1}-avant.cbl`, add(index + 1)],
      [`PGMTST1/${2 * index + 2}-apres.cbl`, add(index + 2)],
    ]).flat(),
  );
  for (const handles of [true, false]) {
    await app.open();

    await app.dropFolder(app.diff, folder, { batch: 100, handles });

    await expect(app.summary).toContainText('1 source et 51 change sets importés.');
    await expect(app.state(51, 'Après')).toHaveAccessibleName('Change set 51 — Après, 102-apres.cbl');
    await expect(app.difference(1)).toContainText('ADD 52 TO WS-CPT');
  }
});

test('des fichiers lâchés en vrac sur une zone gardent leur comportement : un seul fichier par zone, un avis sinon', async ({ app, page }) => {
  await app.open();

  expect(await app.dragFromExplorer(app.zone, { files: { 'PGM0-AVANT.cbl': PGM0 } })).toEqual({ opened: false });
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
  expect(await app.dragFromExplorer(app.zone, { files: { 'PGM0-APRES.cbl': text(ADD_2), 'AUTRE.cbl': PGM0 } })).toEqual({ opened: false });

  await expect(page.getByText('23 lignes — fichier PGM0-APRES.cbl ✓')).toBeVisible();
  await expect(app.input.getByRole('status')).toHaveText('Un seul fichier par zone : PGM0-APRES.cbl retenu.');
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await app.showNetDiff();
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
});

test('des fichiers lâchés hors d’une zone n’ouvrent pas une autre page à la place de NetDiff : rien ne change, un avis le dit', async ({ app }) => {
  await app.open();
  const files = { 'PGMTST1.cbl': program('PGMTST1') };

  // À côté de la zone qui attend l'Avant 1.
  expect(await app.dragFromExplorer(app.sources, { files })).toEqual({ opened: false });
  await expect(app.status).toHaveText("Un fichier se dépose sur une zone de collage ; sur la page, seul un dossier de sources s'importe.");
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');

  // Sur le diff net, à l'étape « Diff net ».
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
  expect(await app.dragFromExplorer(app.diff, { files })).toEqual({ opened: false });
  await expect(app.status).toHaveText("Un fichier se dépose sur une zone de collage ; sur la page, seul un dossier de sources s'importe.");
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
  await expect(app.confirmation).toHaveCount(0);
});

test('plusieurs dossiers lâchés à la fois : seul le premier est importé, un avis le dit', async ({ app }) => {
  await app.open();
  const other: SourceFolder = { 'PGMAUTRE/1-avant.cbl': program('PGMAUTRE'), 'PGMAUTRE/2-apres.cbl': program('PGMAUTRE', ADD_2) };

  expect(await app.dragFromExplorer(app.diff, { folders: { revue: FOLDER, autre: other } })).toEqual({ opened: false });

  await expect(app.status).toHaveText('Un seul dossier à la fois : revue retenu.');
  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
  await expect(app.sourceRow('CPYTST1')).toBeVisible();
  await expect(app.sourceRow('PGMTST1')).toBeVisible();
  await expect(app.sourceRow('PGMAUTRE')).toHaveCount(0);
});

test('un seul dossier lâché avec des fichiers en vrac : le dossier est importé, sans l’avis de plusieurs dossiers', async ({ app, page }) => {
  await app.open();
  // Tout ce que dit la ligne d'état, à chacune de ses modifications : « Calcul en cours… » cache vite un avis.
  await app.status.evaluate((status) => {
    const said: string[] = [];
    Object.assign(window, { saidStatus: said });
    new MutationObserver(() => said.push(status.textContent ?? '')).observe(status, { childList: true, characterData: true, subtree: true });
  });

  const dragged = { files: { 'fiche.txt': 'Fiche de revue fictive.' }, folders: { revue: FOLDER } };
  expect(await app.dragFromExplorer(app.diff, dragged)).toEqual({ opened: false });

  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
  await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
  const said = await page.evaluate(() => (window as unknown as { saidStatus: string[] }).saidStatus);
  expect(said).toContain('Calcul en cours…');
  expect(said.filter((text) => text.includes('Un seul dossier'))).toEqual([]);
});

for (const theme of ['dark', 'light'] as const) {
  test(`la première zone d’une session vide dit « ou dépose un dossier de sources », lisible en thème ${theme === 'dark' ? 'sombre' : 'clair'}`, async ({
    app,
    page,
  }) => {
    await app.open();
    await app.useTheme(theme);

    await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
    await expect(app.zone).toHaveAttribute('placeholder', "Colle ici l'Avant du change set 1 (Ctrl+V), ou dépose un fichier, ou dépose un dossier de sources");
    expect(await lowContrastTexts(page, { root: 'section[aria-label="Saisie de la source"]' })).toEqual([]);
  });
}

test('dès qu’un texte est collé dans la session, aucune zone ne parle plus de dossier', async ({ app }) => {
  await app.open();

  await app.paste(app.zone, program('PGMTST1'));
  await expect(app.zone).toHaveAttribute('placeholder', "Colle ici l'Après du change set 1 (Ctrl+V), ou dépose un fichier");
  await app.paste(app.zone, program('PGMTST1', ADD_2));
  await app.showNetDiff();
  // La première zone d'une nouvelle source, dans une session qui n'est plus vide.
  await app.addSource();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Avant');
  await expect(app.zone).toHaveAttribute('placeholder', "Colle ici l'Avant du change set 1 (Ctrl+V), ou dépose un fichier");
});
