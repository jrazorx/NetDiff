// L'arbre de l'outline (spec #46, stories 8, 9, 33 et 65 à 67) : comme dans RDz, une division ou une section se
// réduit et se développe d'un clic sur son triangle ; tout est développé à chaque nouvelle outline, et ce qui a été
// réduit n'est retenu nulle part (ADR-0002) ; le nœud mis en évidence développe ses parents réduits. Au clavier,
// l'outline suit le motif d'arbre des ARIA Authoring Practices, sans recherche à la frappe : les raccourcis du diff
// gardent leur effet quand le focus y est. COBOL synthétique uniquement (ADR-0002).

import { text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

/** Un programme fictif : une division sans enfant, une autre avec une section, et deux sections de paragraphes. */
const BEFORE_LINES = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMARB.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-CPT PIC 9(4).',
  '       PROCEDURE DIVISION.',
  '       0000-DEBUT.',
  '           PERFORM 1000-INIT',
  '           GOBACK.',
  '       INIT SECTION.',
  '       1000-INIT.',
  '           MOVE 0 TO WS-CPT.',
  '       1100-OUVRIR.',
  "           DISPLAY 'OUVRIR'.",
  '       TRAITEMENT SECTION.',
  '       2000-TRAITER.',
  '           ADD 1 TO WS-CPT.',
  '       3000-CONTROLER.',
  '           DISPLAY WS-CPT.',
];

/** L'Après : `DISPLAY 'OUVRIR'` devient `DISPLAY 'OUVERTURE'`, et `ADD 1` devient `ADD 2`. */
const AFTER_LINES = BEFORE_LINES.map((line) =>
  line.replace("DISPLAY 'OUVRIR'", "DISPLAY 'OUVERTURE'").replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'),
);

const BEFORE = text(BEFORE_LINES);
const AFTER = text(AFTER_LINES);

// Assez large pour les deux colonnes du côte à côte, à côté du panneau et de l'outline.
test.use({ viewport: { width: 1860, height: 720 } });

test.describe('réduire et développer', () => {
  test('une section, puis une division, se réduisent et se développent d’un clic sur leur triangle, sans saut', async ({ app }) => {
    await app.openChangeSet(BEFORE, AFTER);

    await app.outlineTwisty('INIT SECTION').click();

    await expect(app.outlineNode('INIT SECTION')).toHaveAttribute('aria-expanded', 'false');
    await expect(app.outlineTwisty('INIT SECTION')).toHaveText('▸');
    await expect(app.outlineNode('1000-INIT')).toBeHidden();
    await expect(app.outlineNode('1100-OUVRIR')).toBeHidden();
    await expect(app.outlineNode('2000-TRAITER'), 'l’autre section reste développée').toBeVisible();
    await expect(app.outlineTree.locator('[aria-current]'), 'le triangle ne fait pas sauter au nœud').toHaveCount(0);

    await app.outlineTwisty('PROCEDURE DIVISION').click();

    await expect(app.outlineNode('PROCEDURE DIVISION')).toHaveAttribute('aria-expanded', 'false');
    for (const hidden of ['0000-DEBUT', 'INIT SECTION', 'TRAITEMENT SECTION', '2000-TRAITER']) {
      await expect(app.outlineNode(hidden)).toBeHidden();
    }
    await expect(app.outlineNode('WORKING-STORAGE SECTION')).toBeVisible();

    // Développée, la division montre ses enfants tels qu'ils étaient : la section réduite le reste.
    await app.outlineTwisty('PROCEDURE DIVISION').click();

    await expect(app.outlineNode('PROCEDURE DIVISION')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('INIT SECTION')).toHaveAttribute('aria-expanded', 'false');
    await expect(app.outlineNode('1000-INIT')).toBeHidden();
    await expect(app.outlineNode('2000-TRAITER')).toBeVisible();

    await app.outlineTwisty('INIT SECTION').click();

    await expect(app.outlineNode('INIT SECTION')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineTwisty('INIT SECTION')).toHaveText('▾');
    await expect(app.outlineNode('1000-INIT')).toBeVisible();
    await expect(app.outlineTree.locator('[aria-current]')).toHaveCount(0);
  });

  test('un nouveau diff net, celui d’un toggle, redéveloppe tout', async ({ app }) => {
    await app.openChangeSet(BEFORE, AFTER);
    await app.outlineTwisty('DATA DIVISION').click();
    await app.outlineTwisty('TRAITEMENT SECTION').click();
    await expect(app.outlineNode('2000-TRAITER')).toBeHidden();

    await app.ignoreCase.click();

    await expect(app.outlineNode('DATA DIVISION')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('TRAITEMENT SECTION')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('WORKING-STORAGE SECTION')).toBeVisible();
    await expect(app.outlineNode('2000-TRAITER')).toBeVisible();
  });

  test('un clic dans le code sur une ligne d’une section réduite la développe, avec sa division, et fait défiler son nœud en vue', async ({
    app,
  }) => {
    const program = (last: string) => [
      '       PROCEDURE DIVISION.',
      '       DEBUT SECTION.',
      ...Array.from({ length: 80 }, (_, i) => [`       P${String(i + 1).padStart(3, '0')}-TRAITER.`, `           DISPLAY 'P${i + 1}'.`]).flat(),
      '       FIN SECTION.',
      '       9000-FIN.',
      `           DISPLAY '${last}'.`,
    ];
    await app.openChangeSet(text(program('FIN')), text(program('FIN DU PROGRAMME')));
    await app.outlineTwisty('FIN SECTION').click();
    await app.outlineTwisty('PROCEDURE DIVISION').click();
    await expect(app.outlineNode('FIN SECTION')).toBeHidden();

    await app.line("DISPLAY 'FIN DU PROGRAMME'.").click();

    await expect(app.outlineNode('PROCEDURE DIVISION')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('FIN SECTION')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('9000-FIN')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('9000-FIN')).toBeInViewport();
    await expect(app.outlineNode('DEBUT SECTION'), 'la section d’à côté est restée développée').toHaveAttribute('aria-expanded', 'true');
  });
});
