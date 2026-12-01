// Le mode file:// (spec, story 7) : le fichier construit, ouvert comme par un double-clic, réseau coupé,
// rejoue le parcours complet, Worker compris : une chaîne de plusieurs change sets, le diff d'un écart
// tiers ouvert depuis son badge, puis le diff net, ses deux vues et sa navigation.

import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { FILE_URL, expect, test } from './fixtures.ts';

test.use({ offline: true });

const B = '           ';

/** PGM0 dont `ADD 1 TO WS-CPT` (ligne 18) devient `ADD 2 TO WS-CPT`. */
const ADD_2 = PGM0_LINES.map((line, i) => (i === 17 ? `${B}ADD 2 TO WS-CPT` : line));

/** Le paragraphe qu'un tiers ajoute en fin de source, entre les change sets 1 et 2. */
const WITH_TRACER = [...ADD_2, '      *', '       8000-TRACER.', `${B}DISPLAY 'TRACE' WS-CPT`, `${B}.`];

/** Le change set 2 ajoute `MOVE ZERO TO WS-TOTAL` après la ligne 10. */
const AFTER_2 = [...WITH_TRACER.slice(0, 10), `${B}MOVE ZERO TO WS-TOTAL`, ...WITH_TRACER.slice(10)];

/** Le change set 3, connecté au change set 2, remplace GOBACK par STOP RUN. */
const AFTER_3 = AFTER_2.map((line) => line.replace('GOBACK', 'STOP RUN'));

test('le fichier construit, ouvert en file:// réseau coupé, rejoue le parcours complet, Worker compris', async ({ app, page }) => {
  const created = page.waitForEvent('worker');
  await app.open(FILE_URL);
  expect((await created).url()).toMatch(/^blob:null\//);

  await app.pasteChain([
    { before: PGM0, after: text(ADD_2) },
    { before: text(WITH_TRACER), after: text(AFTER_2) },
    { before: text(AFTER_2), after: text(AFTER_3) },
  ]);

  // Les badges des écarts tiers, et le diff du premier, calculé dans son propre Worker.
  await expect(app.gap(1)).toHaveText('+4 / −0');
  await expect(app.gap(2)).toHaveText('connectés');
  await app.gap(1).getByRole('button').click();
  const dialog = page.getByRole('dialog', { name: 'Écart tiers entre les change sets 1 et 2' });
  await expect(dialog.getByRole('group', { name: /^Différence 1 \/ 1 — ajout/ })).toContainText('8000-TRACER.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // Le diff net : le travail du Work Item seul, le paragraphe du tiers en contexte.
  const differences = app.diff.getByRole('group', { name: /^Différence / });
  await expect(differences).toHaveCount(3);
  await expect(app.difference(1)).toContainText('STOP RUN');
  await expect(app.difference(2)).toContainText('MOVE ZERO TO WS-TOTAL');
  await expect(app.difference(3)).toContainText('ADD 2 TO WS-CPT');
  await app.expandAll.click();
  await expect(app.line(`DISPLAY 'TRACE' WS-CPT`)).toHaveCount(2);
  await page.keyboard.press('n');
  await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
  await app.unified.click();
  await expect(app.line(`DISPLAY 'TRACE' WS-CPT`)).toHaveCount(1);
  await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');

  // localStorage fonctionne en file:// : rien n'y est écrit pour autant.
  expect(
    await page.evaluate(async () => ({
      localStorage: localStorage.length,
      sessionStorage: sessionStorage.length,
      indexedDB: (await indexedDB.databases()).length,
    })),
  ).toEqual({ localStorage: 0, sessionStorage: 0, indexedDB: 0 });
});
