// La chaîne de change sets dans l'application construite : saisie minimale par paires, résumé des
// écarts tiers, diff net et chaîne incomplète. Le calcul tourne dans le Worker.

import type { Locator } from '@playwright/test';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';

const B = '           ';

/** Les différences du diff net, chacune un seul élément. */
function differences(app: NetDiffPage): Locator {
  return app.diff.getByRole('group', { name: /^Différence / });
}

/** PGM0 dont `ADD 1 TO WS-CPT` (ligne 18) devient `ADD 2 TO WS-CPT`. */
const ADD_2 = PGM0_LINES.map((line, i) => (i === 17 ? `${B}ADD 2 TO WS-CPT` : line));

/** Le paragraphe qu'un tiers ajoute en fin de source. */
const TRACER = ['      *', '       8000-TRACER.', `${B}DISPLAY 'TRACE' WS-CPT`, `${B}.`];

/** ADD_2 et le paragraphe du tiers, où le change set 2 ajoute `MOVE ZERO TO WS-TOTAL` après la ligne 10. */
const BEFORE_2 = [...ADD_2, ...TRACER];
const AFTER_2 = [...BEFORE_2.slice(0, 10), `${B}MOVE ZERO TO WS-TOTAL`, ...BEFORE_2.slice(10)];

test('le diff net d’une chaîne ne montre que le travail du Work Item, le paragraphe d’un tiers reste du contexte', async ({ app }) => {
  await app.open();

  await app.pasteChangeSet(PGM0, text(ADD_2));
  await app.addChangeSet();
  await app.paste(app.changeSet(2).before, text(BEFORE_2));
  await app.paste(app.changeSet(2).after, text(AFTER_2));

  await expect(app.gap(1)).toHaveText('+4 / −0');
  await expect(differences(app)).toHaveCount(2);
  await expect(app.difference(1)).toContainText('MOVE ZERO TO WS-TOTAL');
  await expect(app.difference(2)).toContainText('ADD 2 TO WS-CPT');
  // La ligne du tiers est des deux côtés, hors de toute différence.
  await expect(app.line(`DISPLAY 'TRACE' WS-CPT`)).toHaveCount(2);
  await expect(differences(app).filter({ hasText: 'TRACE' })).toHaveCount(0);
});

test('un Après et un Avant suivant identiques font deux change sets connectés', async ({ app }) => {
  await app.open();

  await app.pasteChangeSet(PGM0, text(ADD_2));
  await app.addChangeSet();
  await app.paste(app.changeSet(2).before, text(ADD_2));
  await app.paste(app.changeSet(2).after, text(ADD_2.map((line) => line.replace('GOBACK', 'STOP RUN'))));

  await expect(app.gap(1)).toHaveText('connectés');
  await expect(differences(app)).toHaveCount(2);
});

test('une chaîne incomplète s’arrête au dernier change set complet, avec une note', async ({ app, page }) => {
  await app.open();

  await app.pasteChangeSet(PGM0, text(ADD_2));
  await app.addChangeSet();
  await app.paste(app.changeSet(2).before, text(BEFORE_2));

  await expect(page.getByText("Change set 2 incomplet : ce diff net s'arrête à l'Après 1")).toBeVisible();
  await expect(app.gap(1)).toHaveText('+4 / −0');
  await expect(differences(app)).toHaveCount(1);
  await expect(app.difference(1)).toContainText('ADD 2 TO WS-CPT');
});

test('du code du Work Item déplacé par un tiers déclenche une alerte', async ({ app, page }) => {
  const after1 = PGM0_LINES.map((line, i) => (i === 21 ? `${B}DISPLAY WS-ERR WS-CODE` : line));
  // Le tiers déplace 9000-ERREUR, avec le `*` qui le précède, en tête de la source.
  const before2 = [after1[0]!, ...after1.slice(20), after1[19]!, ...after1.slice(1, 19)];
  await app.open();

  await app.pasteChangeSet(PGM0, text(after1));
  await app.addChangeSet();
  await app.paste(app.changeSet(2).before, text(before2));
  await app.paste(app.changeSet(2).after, text(before2));

  await expect(page.getByText(/^Code du Work Item déplacé par un tiers/)).toBeVisible();
  await expect(app.difference(1)).toContainText('DISPLAY WS-ERR WS-CODE');
});
