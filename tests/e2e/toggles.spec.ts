// Les toggles « Ignorer les espaces » et « Ignorer la casse » (spec, stories 87 à 92) : dans la barre
// d'outils du diff, désactivés à chaque ouverture, ils relancent le calcul dans le Worker avec les
// options de comparaison, et referment les zones dépliées à la main.

import { PGM0, PGM0_LINES, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, test, NetDiffPage } from './fixtures.ts';

/**
 * PGM0 dont le change set passe `MOVE SPACES TO WS-LIB` (ligne 9) en minuscules, change la casse du
 * littéral de `MOVE 'E001'` (ligne 15) et réindente `ADD 1 TO WS-CPT` (ligne 18).
 */
const COSMETIC = text([
  ...PGM0_LINES.slice(0, 8),
  '           move spaces to ws-lib',
  ...PGM0_LINES.slice(9, 14),
  "              MOVE 'e001' TO WS-ERR",
  ...PGM0_LINES.slice(15, 17),
  '              ADD 1 TO WS-CPT',
  ...PGM0_LINES.slice(18),
]);

/** PGM0 dont le change set remplace `MOVE 'E001'` (ligne 15) par `MOVE 'E010'`. */
const E010 = text(replaceLine(14, "              MOVE 'E010' TO WS-ERR"));

test('désactivés à l’ouverture, ils retirent du diff net les différences d’espaces puis de casse, jamais celle d’un littéral', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(PGM0, COSMETIC);

  await expect(app.ignoreWhitespace).toHaveAttribute('aria-pressed', 'false');
  await expect(app.ignoreCase).toHaveAttribute('aria-pressed', 'false');
  await expect(app.markers).toHaveCount(3);

  await app.ignoreWhitespace.click();

  await expect(app.ignoreWhitespace).toHaveAttribute('aria-pressed', 'true');
  await expect(app.markers).toHaveCount(2);
  await expect(app.difference(1)).toContainText('move spaces to ws-lib');
  await expect(app.difference(2)).toContainText("MOVE 'e001' TO WS-ERR");

  await app.ignoreCase.click();

  await expect(app.ignoreCase).toHaveAttribute('aria-pressed', 'true');
  await expect(app.markers).toHaveCount(1);
  await expect(app.difference(1)).toContainText("MOVE 'e001' TO WS-ERR");
  // La ligne réindentée s'affiche telle quelle dans l'Après, comme une ligne inchangée.
  await expect(app.line('ADD 1 TO WS-CPT')).toHaveCount(2);

  await app.ignoreWhitespace.click();
  await app.ignoreCase.click();

  await expect(app.ignoreWhitespace).toHaveAttribute('aria-pressed', 'false');
  await expect(app.ignoreCase).toHaveAttribute('aria-pressed', 'false');
  await expect(app.markers).toHaveCount(3);
});

test('activer ou couper un toggle referme les zones dépliées à la main', async ({ app }) => {
  await app.open();
  await app.pasteChangeSet(PGM0, E010);
  await expect(app.folds).toHaveCount(2);

  await app.folds.first().click();
  await expect(app.folds).toHaveCount(1);
  await app.ignoreWhitespace.click();

  await expect(app.folds).toHaveCount(2);
  await expect(app.line('1000-INIT.').first()).toBeHidden();

  await app.folds.last().click();
  await expect(app.folds).toHaveCount(1);
  await app.ignoreWhitespace.click();

  await expect(app.folds).toHaveCount(2);
});

test('ils sont désactivés à chaque ouverture, jamais mémorisés', async ({ app, context }) => {
  await app.open();
  await app.pasteChangeSet(PGM0, COSMETIC);
  await app.ignoreWhitespace.click();
  await app.ignoreCase.click();
  await expect(app.markers).toHaveCount(1);

  const reopened = new NetDiffPage(await context.newPage());
  await reopened.open();
  await reopened.pasteChangeSet(PGM0, COSMETIC);

  await expect(reopened.ignoreWhitespace).toHaveAttribute('aria-pressed', 'false');
  await expect(reopened.ignoreCase).toHaveAttribute('aria-pressed', 'false');
  await expect(reopened.markers).toHaveCount(3);
});
