// Un dossier un peu sale s'importe quand même, et un mauvais dossier est refusé sans dommage (spec #34,
// stories 23 à 27 et 48) : les fichiers hors format sont ignorés et comptés dans le résumé, un sous-dossier
// sans état ou de même nom qu'un autre à la casse près est écarté et nommé, et un dossier sans source est
// refusé sans toucher à la session ni demander de confirmation. COBOL synthétique uniquement (ADR-0002) :
// programmes et copys fictifs, écrits par le test dans un dossier temporaire ou déposés sur la page.

import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test, type SourceFolder } from './fixtures.ts';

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

/** Le message du refus, avec la disposition attendue. */
const REFUSAL = "Aucune source dans ce dossier : il n'est pas importé. NetDiff attend un sous-dossier par source, avec ses états 1-avant.ext, 2-apres.ext…";

/**
 * Le dossier qui contient le dossier des sources, choisi par erreur : ses sources sont un niveau plus bas, dans
 * `sources`, à côté d'une fiche.
 */
const PARENT_FOLDER: SourceFolder = {
  'sources/PGMTST1/1-avant.cbl': program('PGMTST1'),
  'sources/PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
  'fiche.txt': 'Fiche de revue fictive.',
};

test('un dossier un peu sale s’importe quand même : le résumé compte les fichiers hors format ignorés, numéro au-delà de 999 compris, et nomme le sous-dossier sans état', async ({ app }) => {
  await app.open();

  await app.importFolder({
    'PGMTST1/1-avant.cbl': program('PGMTST1'),
    'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
    'PGMTST1/lisez-moi.txt': 'Notes fictives.',
    // Une date, pas un numéro d'état : hors format, elle ne creuse aucun état manquant.
    'PGMTST1/20261209-avant.cbl': program('PGMTST1'),
    'PGMTST1/ancien/1-avant.cbl': program('PGMTST1'),
    'CPYTST1/1-avant.cpy': COPY,
    'CPYTST1/2-apres.cpy': COPY_WITH_DATE,
    'Doc/fiche.txt': 'Fiche de revue fictive.',
    'sommaire.txt': 'Sommaire fictif.',
  });

  await expect(app.sources.getByRole('listitem')).toHaveCount(2);
  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
  await expect(app.summary).toContainText('2 sources et 2 change sets importés.');
  await expect(app.summary).toContainText('5 fichiers hors format ignorés.');
  await expect(app.summary).toContainText('Sous-dossier écarté : Doc (sans état).');
  await expect(app.summary).not.toContainText('manquant');
});

test('déposé sur la page, un sous-dossier vide, sans aucun fichier, est écarté et nommé lui aussi', async ({ app }) => {
  await app.open();

  // Par le dépôt seulement : le sélecteur de dossier du navigateur ne donne que des fichiers.
  await app.dropFolder(app.diff, {
    'PGMTST1/1-avant.cbl': program('PGMTST1'),
    'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
    'Vide/': '',
    'Doc/ancien/': '',
  });

  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.summary).toContainText('1 source et 1 change set importés.');
  await expect(app.summary).toContainText('Sous-dossiers écartés : Doc (sans état), Vide (sans état).');
  await expect(app.summary).not.toContainText('ignoré');
});

test('un dossier au format ne compte aucun fichier ignoré et n’écarte aucun sous-dossier', async ({ app }) => {
  await app.open();

  await app.importFolder({ 'CPYTST1/1-avant.cpy': COPY, 'CPYTST1/2-apres.cpy': COPY_WITH_DATE });

  await expect(app.summary).toContainText('1 source et 1 change set importés.');
  await expect(app.summary).not.toContainText('ignoré');
  await expect(app.summary).not.toContainText('écarté');
});

test('de deux sous-dossiers dont les noms ne diffèrent que par la casse, le second par ordre alphabétique est écarté et nommé', async ({ app }) => {
  await app.open();

  // Par le dépôt : un système de fichiers qui ne distingue pas la casse (Windows) ne peut pas écrire ces deux
  // dossiers, mais un partage réseau peut les donner.
  await app.dropFolder(app.diff, {
    'PGMTST1/1-avant.cbl': program('PGMTST1'),
    'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
    'pgmtst1/1-avant.cbl': program('PGMTST1'),
    'pgmtst1/2-apres.cbl': program('PGMTST1', PGM0_LINES.map((line) => line.replace('GOBACK', 'STOP RUN'))),
    'sous/fiche.txt': 'Fiche de revue fictive.',
  });

  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  await expect(app.line('STOP RUN'), 'rien de pgmtst1').toHaveCount(0);
  await expect(app.summary).toContainText('1 source et 1 change set importés.');
  await expect(app.summary).toContainText('Sous-dossiers écartés : pgmtst1 (même nom que PGMTST1), sous (sans état).');
});

test('le dossier qui contient le dossier des sources est refusé avec la disposition attendue : la session reste telle quelle, sans confirmation ni lecture', async ({
  app,
}) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  const reading = await app.holdReading();

  await app.importFolder(PARENT_FOLDER);

  await expect(app.status).toHaveText(REFUSAL);
  await expect(app.confirmation).toHaveCount(0);
  expect(await reading.count(), 'aucun texte lu').toBe(0);
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
  await expect(app.sourceRow('PGMVIEUX')).toHaveAttribute('aria-current', 'true');
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  await expect(app.summary).toHaveCount(0);
});

test('déposé sur la page, le dossier qui contient le dossier des sources est refusé de même', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));

  await app.dropFolder(app.diff, PARENT_FOLDER);

  await expect(app.status).toHaveText(REFUSAL);
  await expect(app.confirmation).toHaveCount(0);
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
});

test('un dossier vide est refusé de même', async ({ app }) => {
  await app.open();

  await app.importFolder({});

  await expect(app.status).toHaveText(REFUSAL);
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.summary).toHaveCount(0);
});

test('un refus laisse en place le résumé d’un import précédent, dont « Annuler » rétablit toujours la session d’avant', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(program('PGMVIEUX'), program('PGMVIEUX', ADD_2));
  await app.importFolder({ 'CPYTST1/1-avant.cpy': COPY, 'CPYTST1/2-apres.cpy': COPY_WITH_DATE }, { confirm: true });
  await expect(app.summary).toContainText('1 source et 1 change set importés.');

  await app.importFolder(PARENT_FOLDER);

  await expect(app.status).toHaveText(REFUSAL);
  await expect(app.confirmation).toHaveCount(0);
  await expect(app.summary).toContainText('1 source et 1 change set importés.');
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
  await app.summary.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(app.sources.getByRole('listitem')).toHaveCount(1);
  await expect(app.sourceRow('PGMVIEUX')).toHaveAccessibleName('PGMVIEUX, +1 −1, 0 chevauchement');
});

test('le refus reste affiché le temps de le lire, plus longtemps qu’un avis passager, puis s’efface', async ({ app, page }) => {
  // L'horloge de la page ne bouge que quand le test l'avance : une machine chargée n'y change rien.
  await page.clock.install({ time: new Date('2026-01-05T08:00:00') });
  await app.open();
  await page.clock.pauseAt(new Date('2026-01-05T08:10:00'));

  await app.importFolder(PARENT_FOLDER);

  await expect(app.status).toHaveText(REFUSAL);
  await page.clock.runFor(8_000);
  await expect(app.status).toHaveText(REFUSAL);
  await page.clock.runFor(2_000);
  await expect(app.status).toHaveText('');
});

test('l’aide décrit un dossier un peu sale, ses sous-dossiers écartés, et le refus d’un dossier sans source', async ({ app, page }) => {
  await app.open();

  await page.getByRole('banner').getByRole('button', { name: 'Aide' }).click();
  const help = page.getByRole('dialog', { name: 'Aide' });

  await expect(help).toContainText("Un dossier un peu sale s'importe quand même. Ce qui ne suit pas le format est ignoré");
  await expect(help).toContainText('ou posé à la racine du dossier ; le résumé en donne le nombre');
  await expect(help).toContainText('Un sous-dossier sans état est écarté');
  await expect(help).toContainText('de deux sous-dossiers dont les noms ne diffèrent que par la casse : le résumé les nomme');
  await expect(help).toContainText('Un dossier qui ne donne aucune source, celui qui contient le dossier des sources par exemple, est refusé, sans confirmation');
  await expect(help).toContainText('rien ne change, ni la session, ni le résumé du dernier import');
});
