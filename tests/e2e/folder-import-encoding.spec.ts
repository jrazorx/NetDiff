// Le décodage des états d'un dossier importé (spec #34, stories 29, 30 et 48) : de l'UTF-8 strict, un BOM en
// tête accepté. Un état qui n'est pas de l'UTF-8 valide n'est pas importé : il reste à coller, comme un état
// manquant, et le résumé le nomme, plutôt qu'un texte aux caractères remplacés par « � » qui ferait des
// différences fantômes. COBOL synthétique uniquement (ADR-0002), écrit par le test dans un dossier temporaire.

import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

/** Un programme fictif : PGM0, ou les lignes données, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[] = PGM0_LINES): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** PGM0 dont `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`. */
const ADD_2 = PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));

/** Une copy fictive, et la même avec une zone de plus. */
const COPY_LINES = ['      * COPY FICTIVE : ENREGISTREMENT CLIENT', '       01  CPYTST1-ENREG.', '           05  CPYTST1-CODE      PIC X(4).'];
const COPY = text(COPY_LINES);
const COPY_WITH_DATE = text([...COPY_LINES, '      * DATE DE CRÉATION', '           05  CPYTST1-DATE      PIC X(8).']);

/** Un texte en Windows-1252, comme l'écrirait un outil qui ne sort pas de l'UTF-8 : « É » y est l'octet C9, seul. */
function windows1252(content: string): Uint8Array {
  return Buffer.from(content, 'latin1');
}

const BOM = '﻿';

test.describe('le décodage des états importés', () => {
  test('un état en UTF-8 avec un BOM s’importe : le BOM n’est pas dans son texte, et les accents de ses commentaires restent', async ({ app, page }) => {
    await app.open();
    // Seul l'Avant porte un BOM : gardé, il ferait de sa première ligne une différence.
    const before = program('PGMTST1', [...PGM0_LINES, '      * COMPTEUR INCRÉMENTÉ']);

    await app.importFolder({
      'PGMTST1/1-avant.cbl': BOM + before,
      'PGMTST1/2-apres.cbl': program('PGMTST1', [...PGM0_LINES, '      * COMPTEUR INCRÉMENTÉ DE 1']),
    });

    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
    await expect(app.line('* COMPTEUR INCRÉMENTÉ DE 1')).toBeVisible();
    await app.state(1, 'Avant').click();
    await page.getByRole('button', { name: 'voir', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Change set 1 — Avant (26 lignes)' }).getByRole('textbox')).toHaveValue(before);
  });

  test('un état qui n’est pas de l’UTF-8 valide n’est pas importé : il reste à coller, la chaîne est incomplète à cet endroit, le résumé le nomme, et les autres états sont importés', async ({
    app,
  }) => {
    await app.open();

    await app.importFolder({
      'CPYTST1/1-avant.cpy': COPY,
      'CPYTST1/2-apres.cpy': windows1252(COPY_WITH_DATE),
      'PGMTST1/1-avant.cbl': program('PGMTST1'),
      'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
      'PGMTST1/3-avant.cbl': program('PGMTST1', ADD_2),
      'PGMTST1/4-apres.cbl': windows1252(program('PGMTST1', [...ADD_2, '      * FIN DU TRAITEMENT ÉCRITE'])),
    });

    // Le résumé nomme chaque état illisible, dans l'ordre des sources et de leur chaîne.
    await expect(app.summary).toContainText('2 sources et 3 change sets importés.');
    await expect(app.summary).toContainText('Illisibles (pas en UTF-8) : CPYTST1/2-apres.cpy, PGMTST1/4-apres.cbl.');
    // CPYTST1, affichée : son Avant 1 est importé, son Après 1 reste à coller ; pas encore de diff net.
    await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
    await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, 1-avant.cpy');
    await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, à coller');
    await expect(app.diff).toHaveText("Le diff net s'affichera ici dès que le change set 1 sera complet.");
    // PGMTST1 : ses trois premiers états sont importés, et son diff net s'arrête à l'Après 1.
    await app.sourceRow('PGMTST1').click();
    await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, 1-avant.cbl');
    await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, 2-apres.cbl');
    await expect(app.state(2, 'Avant')).toHaveAccessibleName('Change set 2 — Avant, 3-avant.cbl');
    await expect(app.state(2, 'Après')).toHaveAccessibleName('Change set 2 — Après, à coller');
    await expect(app.diff.getByText("Change set 2 incomplet : ce diff net s'arrête à l'Après 1")).toBeVisible();
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
    await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  });

  test('l’état d’un fichier illisible se colle depuis la frise, et le diff net se complète', async ({ app }) => {
    await app.open();
    const after = program('PGMTST1', [...ADD_2.map((line) => line.replace('GOBACK', 'STOP RUN')), '      * FIN DU TRAITEMENT ÉCRITE']);
    await app.importFolder({
      'PGMTST1/1-avant.cbl': program('PGMTST1'),
      'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
      'PGMTST1/3-avant.cbl': program('PGMTST1', ADD_2),
      'PGMTST1/4-apres.cbl': windows1252(after),
    });
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
    await expect(app.summary).toContainText('Illisible (pas en UTF-8) : PGMTST1/4-apres.cbl.');

    await app.state(2, 'Après').click();
    await app.paste(app.zone, after);

    await expect(app.state(2, 'Après')).toHaveAccessibleName('Change set 2 — Après, collé');
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +3 −2, 0 chevauchement');
    await expect(app.diff.getByText(/incomplet/)).toHaveCount(0);
    await expect(app.line('* FIN DU TRAITEMENT ÉCRITE')).toBeVisible();
  });
});
