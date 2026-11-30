// L'accessibilité du diff net (spec, story 101) : aucune information ne repose sur la seule couleur, hors
// les deux exceptions assumées de la spec (le type d'un repère dans le ruban, les mots surlignés).

import type { Locator } from '@playwright/test';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';

/**
 * PGM0 dont le change set supprime `MOVE SPACES TO WS-LIB` (ligne 9), remplace `MOVE 'E001'` (ligne 15)
 * par `MOVE 'E010'` et ajoute `DISPLAY WS-RC` après `DISPLAY WS-ERR` (ligne 22).
 */
const THREE_KINDS = text([
  ...PGM0_LINES.slice(0, 8),
  ...PGM0_LINES.slice(9, 14),
  "              MOVE 'E010' TO WS-ERR",
  ...PGM0_LINES.slice(15, 22),
  '           DISPLAY WS-RC',
  ...PGM0_LINES.slice(22),
]);

/** Le signe affiché dans la marge d'une ligne de code, hors de son texte : '' s'il n'y en a pas. */
function sign(line: Locator): Promise<string> {
  return line.evaluate((element) => {
    const content = getComputedStyle(element, '::before').content;
    return content.startsWith('"') ? (JSON.parse(content) as string) : '';
  });
}

/** Le signe de la cellule de code de la base, sur la rangée d'une ligne de l'Après : celle d'une ligne de remplissage. */
async function signFacing(app: NetDiffPage, after: Locator, base: Locator): Promise<string> {
  const [row, column] = [(await after.boundingBox())!, (await base.boundingBox())!];
  return app.page.evaluate(
    ([x, y]) => {
      const content = getComputedStyle(document.elementFromPoint(x, y)!, '::before').content;
      return content.startsWith('"') ? (JSON.parse(content) as string) : '';
    },
    [column.x + 4, row.y + row.height / 2] as const,
  );
}

test.describe('sans dépendre des couleurs', () => {
  test('chaque ligne d’une différence porte son signe dans la marge : − côté base, + côté Après, dans les deux vues', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);

    for (const view of [app.sideBySide, app.unified]) {
      await view.click();
      expect(await sign(app.line('MOVE SPACES TO WS-LIB'))).toBe('−');
      expect(await sign(app.line("MOVE 'E001' TO WS-ERR"))).toBe('−');
      expect(await sign(app.line("MOVE 'E010' TO WS-ERR"))).toBe('+');
      expect(await sign(app.line('DISPLAY WS-RC'))).toBe('+');
      for (const line of await app.line('ADD 1 TO WS-CPT').all()) expect(await sign(line)).toBe('');
    }

    // Côte à côte, la ligne de remplissage en face d'une ligne ajoutée n'a pas de signe.
    await app.sideBySide.click();
    expect(await signFacing(app, app.line('DISPLAY WS-RC'), app.line('DISPLAY WS-ERR').first())).toBe('');
  });

  test('une ligne du Work Item supprimée par un tiers est barrée, avec le signe ×', async ({ app }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);

    await app.diff.getByRole('button', { name: /^Chevauchement 4 \/ 4 — [^·:]+ : / }).click();

    const struck = app.line("DISPLAY 'TRACE'");
    expect(await sign(struck)).toBe('×');
    expect(await struck.evaluate((element) => getComputedStyle(element).textDecorationLine)).toBe('line-through');
  });
});
