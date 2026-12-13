// L'arbre de l'outline (spec #46, stories 8, 9, 33 et 65 à 67) : comme dans RDz, une division ou une section se
// réduit et se développe d'un clic sur son triangle ; tout est développé à chaque nouvelle outline, et ce qui a été
// réduit n'est retenu nulle part (ADR-0002) ; le nœud mis en évidence développe ses parents réduits. Au clavier,
// l'outline suit le motif d'arbre des ARIA Authoring Practices, sans recherche à la frappe : les raccourcis du diff
// gardent leur effet quand le focus y est. COBOL synthétique uniquement (ADR-0002).

import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { clickWord } from './click-word.ts';
import { expect, OUTLINE_WIDTH, scrollerOf, test } from './fixtures.ts';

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

/**
 * Un long programme fictif : une section de 80 paragraphes, puis une dernière section d'un paragraphe, dont les deux
 * lignes affichées changent dans l'Après.
 */
const longProgram = (last: string) =>
  text([
    '       PROCEDURE DIVISION.',
    '       DEBUT SECTION.',
    ...Array.from({ length: 80 }, (_, i) => [`       P${String(i + 1).padStart(3, '0')}-TRAITER.`, `           DISPLAY 'P${i + 1}'.`]).flat(),
    '       FIN SECTION.',
    '       9000-FIN.',
    `           DISPLAY '${last}'.`,
    `           DISPLAY '${last} BIS'.`,
  ]);
const LONG_BEFORE = longProgram('FIN');
const LONG_AFTER = longProgram('FIN DU PROGRAMME');

// Assez large pour les deux colonnes du côte à côte, à côté du panneau et de l'outline.
test.use({ viewport: { width: 1600 + OUTLINE_WIDTH, height: 720 } });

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

  test('passer à l’autre côté, ou à une autre source, puis revenir, redéveloppe tout : ce qui était réduit n’est pas retrouvé', async ({ app }) => {
    await app.openChangeSet(BEFORE, AFTER);
    await app.outlineSide('Base').click();
    await app.outlineTwisty('TRAITEMENT SECTION').click();
    await expect(app.outlineNode('2000-TRAITER')).toBeHidden();

    await app.outlineSide('Après').click();
    await expect(app.outlineNode('TRAITEMENT SECTION')).toHaveAttribute('aria-expanded', 'true');
    await app.outlineSide('Base').click();

    await expect(app.outlineTree).toHaveAccessibleName('Outline de la base reconstituée');
    await expect(app.outlineNode('TRAITEMENT SECTION'), 'de retour sur la base').toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('2000-TRAITER')).toBeVisible();

    await app.outlineTwisty('TRAITEMENT SECTION').click();
    await expect(app.outlineNode('2000-TRAITER')).toBeHidden();
    await app.addSource();
    await app.pasteChangeSet(PGM0, text(replaceLine(17, '           ADD 2 TO WS-CPT')));
    await expect(app.outlineNode('9000-ERREUR')).toBeVisible();
    await app.sourceRow('PGMARB').click();

    await expect(app.outlineNode('TRAITEMENT SECTION'), 'de retour sur la source').toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('2000-TRAITER')).toBeVisible();
  });

  test('un clic dans le code sur une ligne d’une section réduite la développe, avec sa division, et fait défiler son nœud en vue', async ({
    app,
  }) => {
    await app.openChangeSet(LONG_BEFORE, LONG_AFTER);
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

  test('un clic sur une autre ligne du nœud mis en évidence, après avoir réduit sa section, la redéveloppe et fait défiler le nœud en vue', async ({
    app,
  }) => {
    await app.openChangeSet(LONG_BEFORE, LONG_AFTER);
    await app.line("DISPLAY 'FIN DU PROGRAMME'.").click();
    await expect(app.outlineNode('9000-FIN')).toHaveAttribute('aria-current', 'true');
    await app.outlineTwisty('FIN SECTION').click();
    await expect(app.outlineNode('9000-FIN')).toBeHidden();

    // Le nœud mis en évidence ne change pas : la désignation suffit à le montrer.
    await app.line("DISPLAY 'FIN DU PROGRAMME BIS'.").click();

    await expect(app.outlineNode('FIN SECTION')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.outlineNode('9000-FIN')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('9000-FIN'), 'en entier : sa ligne réapparaît au bas de la colonne').toBeInViewport({ ratio: 1 });
  });

  test('N, puis P, qui mènent à une autre différence du nœud mis en évidence, après avoir réduit sa section, la redéveloppent', async ({
    app,
    page,
  }) => {
    // 2000-TRAITER porte deux différences, séparées d'une ligne inchangée.
    const lines = BEFORE_LINES.flatMap((line) =>
      line.includes('ADD 1 TO WS-CPT') ? [line, '           DISPLAY WS-CPT.', '           SUBTRACT 1 FROM WS-CPT.'] : [line],
    );
    const after = lines.map((line) =>
      line.replace("DISPLAY 'OUVRIR'", "DISPLAY 'OUVERTURE'").replace('ADD 1', 'ADD 2').replace('SUBTRACT 1', 'SUBTRACT 2'),
    );
    await app.openChangeSet(text(lines), text(after));
    const differences = app.count(app.differenceNavigation);
    await expect(differences).toHaveText('3 différences');
    await page.keyboard.press('n');
    await page.keyboard.press('n');
    await expect(differences).toHaveText('Différence 2 sur 3');
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');

    for (const key of ['n', 'p']) {
      await app.outlineTwisty('TRAITEMENT SECTION').click();
      await expect(app.outlineNode('2000-TRAITER')).toBeHidden();

      await page.keyboard.press(key);

      await expect(differences).toHaveText(key === 'n' ? 'Différence 3 sur 3' : 'Différence 2 sur 3');
      await expect(app.outlineNode('TRAITEMENT SECTION'), key).toHaveAttribute('aria-expanded', 'true');
      await expect(app.outlineNode('2000-TRAITER'), key).toHaveAttribute('aria-current', 'true');
      await expect(app.outlineNode('2000-TRAITER'), key).toBeVisible();
    }
  });
});

test.describe('au clavier', () => {
  test('↑/↓ passent d’un nœud visible à l’autre, →/← développent, réduisent, vont à l’enfant ou au parent, Début/Fin au premier et au dernier', async ({
    app,
    page,
  }) => {
    await app.openChangeSet(BEFORE, AFTER);
    await app.outlineNode('IDENTIFICATION DIVISION').focus();
    const press = async (key: string, focused: string) => {
      await page.keyboard.press(key);
      await expect(app.outlineNode(focused), `${key} mène à ${focused}`).toBeFocused();
    };

    await press('ArrowDown', 'DATA DIVISION');
    await press('ArrowDown', 'WORKING-STORAGE SECTION');
    await press('ArrowDown', 'PROCEDURE DIVISION');
    await press('ArrowUp', 'WORKING-STORAGE SECTION');
    // Sur un nœud sans enfant, ← va au parent ; sur un parent développé, ← le réduit.
    await press('ArrowLeft', 'DATA DIVISION');
    await press('ArrowLeft', 'DATA DIVISION');
    await expect(app.outlineNode('DATA DIVISION')).toHaveAttribute('aria-expanded', 'false');
    await expect(app.outlineNode('WORKING-STORAGE SECTION')).toBeHidden();
    // Réduit et sans parent : ← ne fait rien.
    await press('ArrowLeft', 'DATA DIVISION');
    await expect(app.outlineNode('DATA DIVISION')).toHaveAttribute('aria-expanded', 'false');
    // ↓ et ↑ sautent ce que cache un parent réduit.
    await press('ArrowDown', 'PROCEDURE DIVISION');
    await press('ArrowUp', 'DATA DIVISION');
    // Sur un parent réduit, → le développe ; développé, → va à son premier enfant ; sans enfant, → ne fait rien.
    await press('ArrowRight', 'DATA DIVISION');
    await expect(app.outlineNode('DATA DIVISION')).toHaveAttribute('aria-expanded', 'true');
    await press('ArrowRight', 'WORKING-STORAGE SECTION');
    await press('ArrowRight', 'WORKING-STORAGE SECTION');

    await press('End', '3000-CONTROLER');
    await press('ArrowDown', '3000-CONTROLER');
    await press('Home', 'IDENTIFICATION DIVISION');
    await press('ArrowUp', 'IDENTIFICATION DIVISION');
    await expect(app.outlineTree.locator('[aria-current]'), 'parcourir l’arbre ne saute pas').toHaveCount(0);
  });

  test('Tab mène de la bascule à l’arbre, sur son premier nœud ou sur le nœud mis en évidence, et l’arbre n’est qu’un arrêt', async ({
    app,
    page,
  }) => {
    await app.openChangeSet(BEFORE, AFTER);
    /** Vrai si le focus est sur un nœud de l'arbre. */
    const inTree = () => page.evaluate(() => document.activeElement?.closest('[role="tree"]') !== null);
    // Le diff net arrive du Worker après le collage : l'arbre aussi.
    await expect(app.outlineNode('IDENTIFICATION DIVISION')).toBeVisible();

    await app.outlineSide('Après').focus();
    await page.keyboard.press('Tab');
    await expect(app.outlineNode('IDENTIFICATION DIVISION')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
    expect(await inTree(), 'Tab quitte l’arbre').toBe(false);
    await page.keyboard.press('Shift+Tab');
    await expect(app.outlineNode('IDENTIFICATION DIVISION'), 'pas de mise en évidence : le premier nœud').toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(app.outlineSide('Après')).toBeFocused();

    await app.line('ADD 2 TO WS-CPT.').click();
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
    await app.outlineSide('Après').focus();
    await page.keyboard.press('Tab');

    await expect(app.outlineNode('2000-TRAITER')).toBeFocused();
  });

  test('Entrée saute au nœud, le focus restant dans l’outline', async ({ app, page }) => {
    await app.openChangeSet(BEFORE, AFTER);
    await app.outlineNode('TRAITEMENT SECTION').focus();
    await page.keyboard.press('ArrowDown');

    await page.keyboard.press('Enter');

    await expect(app.line('2000-TRAITER.').last()).toBeInViewport();
    await expect(app.outlineNode('2000-TRAITER')).toHaveAttribute('aria-current', 'true');
    await expect(app.outlineNode('2000-TRAITER')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(app.outlineNode('3000-CONTROLER')).toBeFocused();
  });

  test('Espace ne saute pas au nœud : comme ailleurs dans la page, il fait défiler l’outline', async ({ app, page }) => {
    await app.openChangeSet(LONG_BEFORE, LONG_AFTER);
    const scroll = await scrollerOf(app.outlineTree);
    await app.outlineNode('DEBUT SECTION').focus();

    await page.keyboard.press(' ');

    await expect.poll(() => scroll.evaluate((element) => element.scrollTop), 'la colonne défile').toBeGreaterThan(0);
    await expect(app.outlineTree.locator('[aria-current]'), 'aucun saut').toHaveCount(0);
    await expect(app.outlineNode('DEBUT SECTION')).toBeFocused();
  });

  test('avec le focus dans l’arbre, N/P, C/⇧C, F7/⇧F7 et Échap gardent leur effet, et une lettre tapée ne déplace pas le focus', async ({
    app,
    page,
  }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);
    const differences = app.count(app.differenceNavigation);
    const overlaps = app.count(app.overlapNavigation);
    const node = app.outlineNode('1000-INIT');
    /** Une touche, le focus restant sur le nœud. */
    const press = async (key: string) => {
      await page.keyboard.press(key);
      await expect(node, `${key} laisse le focus en place`).toBeFocused();
    };
    await node.focus();

    await press('n');
    await press('n');
    await expect(differences).toHaveText('Différence 2 sur 3');
    await press('p');
    await expect(differences).toHaveText('Différence 1 sur 3');
    await press('c');
    await press('c');
    await expect(overlaps).toHaveText('Chevauchement 2 sur 4');
    await press('Shift+C');
    await expect(overlaps).toHaveText('Chevauchement 1 sur 4');
    await press('Escape');
    await expect(differences).toHaveText('3 différences');
    await expect(overlaps).toHaveText('4 chevauchements');

    // Pas de recherche à la frappe : ni le 9 de 9000-ERREUR, ni une lettre ne déplacent le focus.
    for (const key of ['9', 'e', 'P', 'x']) await press(key);

    // F7 parcourt les occurrences du mot cliqué dans le code.
    await clickWord(app, 'ADD 2 TO WS-CPT', 'WS-CPT');
    const occurrences = app.diff.getByText(/^WS-CPT : /);
    await expect(occurrences).toHaveText(/^WS-CPT : \d+ occurrences/);
    await node.focus();
    await press('F7');
    const reached = Number(/(\d+) sur/.exec((await occurrences.textContent())!)?.[1]);
    expect(reached).toBeGreaterThan(0);
    await press('F7');
    await expect(occurrences).toHaveText(new RegExp(`^WS-CPT : ${reached + 1} sur `));
    await press('Shift+F7');
    await expect(occurrences).toHaveText(new RegExp(`^WS-CPT : ${reached} sur `));
    await press('Escape');
    await expect(occurrences).toHaveCount(0);
  });

  test('Fin va au dernier nœud visible, sous un parent réduit', async ({ app, page }) => {
    await app.openChangeSet(BEFORE, AFTER);
    await app.outlineTwisty('TRAITEMENT SECTION').click();

    await app.outlineNode('IDENTIFICATION DIVISION').focus();
    await page.keyboard.press('End');

    await expect(app.outlineNode('TRAITEMENT SECTION')).toBeFocused();
  });
});
