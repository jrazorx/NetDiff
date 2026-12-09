// Un trou dans la numérotation d'un dossier importé (spec #34, stories 20, 21 et 48 ; ADR-0007) : chaque numéro
// absent est un état manquant, du côté qui suit celui de l'état précédent. La source s'ouvre sur la note de
// chaîne incomplète habituelle, le relecteur colle l'état manquant depuis la frise, et le résumé de l'import
// nomme chaque état manquant, par source et par numéro. COBOL synthétique uniquement (ADR-0002) : programmes et
// copys fictifs, écrits par le test dans un dossier temporaire.

import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

/** Un programme fictif : PGM0, ou les lignes données, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[] = PGM0_LINES): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** PGM0 dont `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`, puis dont `GOBACK` devient aussi `STOP RUN`. */
const ADD_2 = PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));
const STOP_RUN = ADD_2.map((line) => line.replace('GOBACK', 'STOP RUN'));

/** Une copy fictive, et la même avec une zone de plus. */
const COPY_LINES = ['      * COPY FICTIVE : ENREGISTREMENT CLIENT', '       01  CPYTST1-ENREG.', '           05  CPYTST1-CODE      PIC X(4).'];
const COPY = text(COPY_LINES);
const COPY_WITH_DATE = text([...COPY_LINES, '           05  CPYTST1-DATE      PIC X(8).']);

test('un trou au milieu de la chaîne : la source s’ouvre sur la note de chaîne incomplète, et l’état manquant, collé depuis la frise, complète le diff net', async ({
  app,
}) => {
  await app.open();

  // Le numéro 3 manque : il suit l'Après 2, c'est l'Avant du change set 2.
  await app.importFolder({
    'PGMTST1/1-avant.cbl': program('PGMTST1'),
    'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
    'PGMTST1/4-apres.cbl': program('PGMTST1', STOP_RUN),
  });

  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, 1-avant.cbl');
  await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, 2-apres.cbl');
  await expect(app.state(2, 'Avant')).toHaveAccessibleName('Change set 2 — Avant, à coller');
  await expect(app.state(2, 'Après')).toHaveAccessibleName('Change set 2 — Après, 4-apres.cbl');
  // La source s'ouvre à l'étape « Diff net » : le diff net s'arrête au dernier change set complet, et la note le dit.
  await expect(app.netDiffStep).toHaveAttribute('aria-current', 'step');
  await expect(app.diff.getByText("Change set 2 incomplet : ce diff net s'arrête à l'Après 1")).toBeVisible();
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  await expect(app.line('STOP RUN')).toHaveCount(0);

  // Le relecteur colle l'état manquant depuis la frise : le diff net se complète.
  await app.state(2, 'Avant').click();
  await app.paste(app.zone, program('PGMTST1', ADD_2));

  await expect(app.state(2, 'Avant')).toHaveAccessibleName('Change set 2 — Avant, collé');
  await expect(app.diff.getByText(/incomplet/)).toHaveCount(0);
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +2 −2, 0 chevauchement');
  await expect(app.line('STOP RUN')).toBeVisible();
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
});

test('le résumé nomme chaque état manquant, par source et par numéro ; un trou avant le premier fichier laisse le change set 1 incomplet', async ({ app }) => {
  await app.open();

  await app.importFolder({
    // Le numéro 1 manque, avant le premier fichier : c'est l'Avant du change set 1.
    'CPYTST1/2-apres.cpy': COPY_WITH_DATE,
    // Les numéros 3 et 4 manquent : un Avant, puis un Après, le change set 2 tout entier.
    'PGMTST1/1-avant.cbl': program('PGMTST1'),
    'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
    'PGMTST1/5-avant.cbl': program('PGMTST1', ADD_2),
    'PGMTST1/6-apres.cbl': program('PGMTST1', STOP_RUN),
    'PGMTST2/1-avant.cbl': program('PGMTST2'),
    'PGMTST2/2-apres.cbl': program('PGMTST2', ADD_2),
  });

  await expect(app.summary).toContainText('3 sources et 5 change sets importés.');
  await expect(app.summary).toContainText('3 états manquants, à coller depuis la frise : CPYTST1 n° 1, PGMTST1 n° 3 et 4.');

  // CPYTST1, affichée : son change set 1 est incomplet, il n'y a pas encore de diff net.
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1');
  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, à coller');
  await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, 2-apres.cpy');
  await expect(app.diff.getByText("Le diff net s'affichera ici dès que le change set 1 sera complet.")).toBeVisible();

  // PGMTST1 : le change set 2 manque tout entier, et le diff net s'arrête à l'Après 1.
  await app.sourceRow('PGMTST1').click();
  await expect(app.state(2, 'Avant')).toHaveAccessibleName('Change set 2 — Avant, à coller');
  await expect(app.state(2, 'Après')).toHaveAccessibleName('Change set 2 — Après, à coller');
  await expect(app.state(3, 'Avant')).toHaveAccessibleName('Change set 3 — Avant, 5-avant.cbl');
  await expect(app.diff.getByText("Change set 2 incomplet : ce diff net s'arrête à l'Après 1")).toBeVisible();
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');

  // Le résumé est resté affiché : choisir une source n'est que de la navigation.
  await expect(app.summary).toContainText('CPYTST1 n° 1, PGMTST1 n° 3 et 4.');
});

test('un seul état manquant : le résumé le dit au singulier ; sans trou, il n’en parle pas', async ({ app }) => {
  await app.open();

  await app.importFolder({ 'CPYTST1/1-avant.cpy': COPY, 'CPYTST1/3-avant.cpy': COPY, 'CPYTST1/4-apres.cpy': COPY_WITH_DATE });

  await expect(app.summary).toContainText('1 source et 2 change sets importés. 1 état manquant, à coller depuis la frise : CPYTST1 n° 2.');
  // Le numéro 2 suit l'Avant 1 : c'est l'Après du change set 1, et l'Avant 1 n'est pas lu comme une suppression.
  await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, à coller');

  await app.summary.getByRole('button', { name: 'Fermer le résumé' }).click();
  await app.importFolder({ 'CPYTST1/1-avant.cpy': COPY, 'CPYTST1/2-apres.cpy': COPY_WITH_DATE }, { confirm: true });

  await expect(app.summary).toContainText('1 source et 1 change set importés.');
  await expect(app.summary).not.toContainText('manquant');
});

test('l’aide dit qu’un trou dans la numérotation est un état manquant, à coller depuis la frise, et que le résumé le nomme', async ({ app, page }) => {
  await app.open();

  await page.getByRole('banner').getByRole('button', { name: 'Aide' }).click();

  const help = page.getByRole('dialog', { name: 'Aide' });
  await expect(help).toContainText('Un trou dans la numérotation, au milieu de la chaîne ou avant le premier numéro, est un état manquant');
  await expect(help).toContainText("il prend le côté qui suit celui de l'état précédent");
  await expect(help).toContainText('La source s\'ouvre alors sur la note de chaîne incomplète');
  await expect(help).toContainText('un clic sur son point « à coller », dans la frise');
  await expect(help).toContainText('Le résumé nomme chaque état manquant, par source et par numéro');
});
