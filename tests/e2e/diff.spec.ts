import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

test('coller un Avant et un Après affiche leur diff côte à côte, base à gauche et Après à droite', async ({ app }) => {
  await app.open();

  await app.paste(app.before, PGM0);
  await app.paste(app.after, text(replaceLine(14, "              MOVE 'E010' TO WS-ERR")));

  const removed = app.line("MOVE 'E001' TO WS-ERR");
  const added = app.line("MOVE 'E010' TO WS-ERR");
  await expect(removed).toBeVisible();
  await expect(added).toBeVisible();
  const left = (await removed.boundingBox())!;
  const right = (await added.boundingBox())!;
  expect(left.x + left.width).toBeLessThanOrEqual(right.x);
  expect(right.y).toBe(left.y);

  // Une ligne inchangée apparaît des deux côtés.
  await expect(app.line('2000-TRAITER.')).toHaveCount(2);
});

test('le diff se calcule sans bouton « Calculer »', async ({ app, page }) => {
  await app.open();

  await app.paste(app.before, PGM0);
  await app.paste(app.after, text(replaceLine(17, '           ADD 2 TO WS-CPT')));

  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  await expect(page.getByRole('button', { name: /calculer/i })).toHaveCount(0);
});
