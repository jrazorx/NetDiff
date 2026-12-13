// Les repères du diff net dans l'outline (spec #46, stories 44 à 58 ; ADR-0008) : chaque nœud porte son repère,
// ajouté, supprimé ou modifié, et un losange s'il contient un chevauchement, aux couleurs et aux formes du ruban,
// avec une infobulle et un texte accessible qui les nomment. COBOL synthétique uniquement (ADR-0002).

import { text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';

/** Avant 1 d'un programme fictif : des données, des paragraphes hors section et dans une section. */
const BEFORE_1 = [
  '      * PGMRPR : PROGRAMME FICTIF',
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMRPR.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-CPT   PIC 9(4).',
  '       01  WS-TOTAL PIC 9(6).',
  '       PROCEDURE DIVISION.',
  '       0000-DEBUT.',
  '           PERFORM 1000-INIT',
  '           PERFORM 2000-TRAITER',
  '           GOBACK.',
  '       1000-INIT.',
  '           MOVE ZERO TO WS-CPT.',
  '       TRAITEMENT SECTION.',
  '       2000-TRAITER.',
  '           ADD 1 TO WS-CPT.',
  '       3000-CONTROLER.',
  "           IF WS-CPT > 10 DISPLAY 'TROP' END-IF.",
  '       9000-ERREUR.',
  "           DISPLAY 'ERREUR'.",
];

/** Le change set 1 renomme 1000-INIT en 1000-INITIALISER, et ajoute MOVE ZERO TO WS-TOTAL à 2000-TRAITER. */
const AFTER_1 = BEFORE_1.flatMap((line) =>
  line === '           ADD 1 TO WS-CPT.'
    ? ['           MOVE ZERO TO WS-TOTAL', line]
    : [line.replace('1000-INIT.', '1000-INITIALISER.').replace('PERFORM 1000-INIT', 'PERFORM 1000-INITIALISER')],
);

/** L'écart tiers récrit la ligne du Work Item : un chevauchement, sur des lignes de contexte du diff net. */
const BEFORE_2 = AFTER_1.map((line) => line.replace('MOVE ZERO TO WS-TOTAL', 'INITIALIZE WS-TOTAL'));

/** Le change set 2 supprime 3000-CONTROLER, et ajoute 4000-ECRIRE à la fin. */
const AFTER_2 = [
  ...BEFORE_2.filter((line) => !line.includes('3000-CONTROLER') && !line.includes("'TROP'")),
  '       4000-ECRIRE.',
  '           DISPLAY WS-TOTAL.',
];

/**
 * La chaîne qui réunit les repères : dans l'Après, 1000-INITIALISER et 4000-ECRIRE ajoutés, 0000-DEBUT modifié,
 * 2000-TRAITER modifié avec le losange de son chevauchement ; dans la base, 1000-INIT et 3000-CONTROLER supprimés.
 */
const MARKS_CHAIN = [
  { before: text(BEFORE_1), after: text(AFTER_1) },
  { before: text(BEFORE_2), after: text(AFTER_2) },
];

const THEMES = [
  { theme: 'dark', name: 'thème sombre' },
  { theme: 'light', name: 'thème clair' },
] as const;

/**
 * Vérifie que le nœud `label` porte, dans l'ordre, les repères `names`, chacun visible, nommé et avec son infobulle,
 * et que le lecteur d'écran les dit en description du nœud, qui garde son libellé pour nom.
 */
async function expectMarks(app: NetDiffPage, label: string, names: readonly string[]): Promise<void> {
  const marks = app.outlineMarks(label);
  await expect(marks, label).toHaveCount(names.length);
  await expect(app.outlineNode(label), `${label} : ses repères, en description`).toHaveAccessibleDescription(names.join(' '));
  for (const [index, name] of names.entries()) {
    await expect(marks.nth(index), `${label} : ${name}`).toBeVisible();
    await expect(marks.nth(index), `${label} : ${name}`).toHaveAccessibleName(name);
    await expect(marks.nth(index), `${label} : son infobulle`).toHaveAttribute('title', name);
  }
}

test.use({ viewport: { width: 1600, height: 720 } });

test.describe('les repères du diff net', () => {
  for (const { theme, name } of THEMES) {
    test(`${name} : ajouté, supprimé, modifié et le losange d’un chevauchement, nommés ; un paragraphe renommé est supprimé et ajouté`, async ({
      app,
    }) => {
      await app.open();
      await app.useTheme(theme);
      await app.pasteChain(MARKS_CHAIN);

      await expectMarks(app, 'PROCEDURE DIVISION', ['modifié', 'chevauchement']);
      await expectMarks(app, '0000-DEBUT', ['modifié']);
      await expectMarks(app, '1000-INITIALISER', ['ajouté']);
      await expectMarks(app, 'TRAITEMENT SECTION', ['modifié', 'chevauchement']);
      await expectMarks(app, '2000-TRAITER', ['modifié', 'chevauchement']);
      await expectMarks(app, '9000-ERREUR', []);
      await expectMarks(app, '4000-ECRIRE', ['ajouté']);
      await expectMarks(app, 'WORKING-STORAGE SECTION', []);
      await expect(app.outlineNode('1000-INIT')).toHaveCount(0);

      await app.outlineSide('Base').click();

      await expectMarks(app, '1000-INIT', ['supprimé']);
      await expectMarks(app, '2000-TRAITER', ['chevauchement']);
      await expectMarks(app, '3000-CONTROLER', ['supprimé']);
      await expectMarks(app, '9000-ERREUR', ['modifié']);
      await expect(app.outlineNode('1000-INITIALISER')).toHaveCount(0);
    });
  }

  test('les repères ont les couleurs des repères du ruban, et le losange sa forme', async ({ app }) => {
    await app.open();
    await app.pasteChain(MARKS_CHAIN);
    const color = (marker: ReturnType<NetDiffPage['outlineMarks']>) => marker.evaluate((element) => getComputedStyle(element).backgroundColor);
    const ribbon = (kind: string) => app.ribbon.getByRole('button', { name: new RegExp(`^Différence \\d+ / \\d+ — ${kind}`) }).first();
    const diamond = app.ribbon.getByRole('button', { name: /^Chevauchement / });

    expect(await color(app.outlineMarks('1000-INITIALISER').first())).toBe(await color(ribbon('ajout')));
    expect(await color(app.outlineMarks('0000-DEBUT').first())).toBe(await color(ribbon('modification')));
    expect(await color(app.outlineMarks('2000-TRAITER').last())).toBe(await color(diamond));
    const transform = (marker: ReturnType<NetDiffPage['outlineMarks']>) => marker.evaluate((element) => getComputedStyle(element).transform);
    expect(await transform(app.outlineMarks('2000-TRAITER').last())).toBe(await transform(diamond));
    await app.outlineSide('Base').click();
    expect(await color(app.outlineMarks('3000-CONTROLER').first())).toBe(await color(ribbon('suppression')));
  });
});
