// Les repères du diff net dans l'outline de chaque côté (spec #46, stories 44 à 58 ; ADR-0008) : un nœud
// est reconnu d'un côté à l'autre par son genre, son libellé en majuscules, le chemin de ses parents et son
// rang parmi les homonymes du même parent. Ajouté : il n'existe que dans l'Après ; supprimé : que dans la
// base reconstituée ; modifié : il existe des deux côtés, et le diff net touche sa portée de ce côté. Le
// repère se pose sur le nœud le plus profond qui contient chaque ligne touchée, puis « modifié » remonte aux
// parents ; un losange marque le nœud qui contient un chevauchement, et ses parents.
// COBOL synthétique uniquement (ADR-0002) : colonnes 1-6 à blanc, indicateur en colonne 7, zone A en
// colonne 8, instructions en colonne B (la colonne 12).

import { describe, expect, test } from 'vitest';
import { computeNetDiff, type ComparisonOptions, type Outline, type OutlineMark } from '../../src/engine/index.ts';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';

/** Le nom d'un repère, tel que l'outline l'écrit dans son infobulle. */
const MARK_NAMES: Readonly<Record<OutlineMark, string>> = { added: 'ajouté', deleted: 'supprimé', modified: 'modifié' };

/**
 * L'outline et ses repères en clair, un nœud par ligne, indenté sous son parent : son libellé, son repère
 * (« ajouté », « supprimé », « modifié ») et un losange ◆ s'il contient un chevauchement.
 */
function marked(outline: Outline): string[] {
  const depths: number[] = [];
  return outline.map(({ label, parent, mark, overlap }, index) => {
    depths[index] = parent === null ? 0 : depths[parent]! + 1;
    return [`${'  '.repeat(depths[index])}${label}`, ...(mark ? [MARK_NAMES[mark]] : []), ...(overlap ? ['◆'] : [])].join(' ');
  });
}

/** Le diff net d'un seul change set, de l'Avant `before` à l'Après `after`, avec les toggles `options`. */
function changeSet(before: readonly string[], after: readonly string[], options?: ComparisonOptions) {
  return computeNetDiff({ changeSets: [{ before: text(before), after: text(after) }] }, options);
}

/** Un programme fictif : une donnée dans la WORKING-STORAGE, des paragraphes hors section et dans une section. */
const PGMMRQ = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMMRQ.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-CPT PIC 9(4).',
  '       01  WS-ERR PIC X(4).',
  '       PROCEDURE DIVISION.',
  '       0000-DEBUT.',
  '           PERFORM 2000-TRAITER',
  '           GOBACK.',
  '       TRAITEMENT SECTION.',
  '       2000-TRAITER.',
  '           ADD 1 TO WS-CPT',
  '           .',
  '      ******************************************',
  '      * 3000-CONTROLER : CONTROLE LE COMPTEUR  *',
  '      ******************************************',
  '       3000-CONTROLER.',
  '           IF WS-CPT > 10 PERFORM 9000-ERREUR END-IF',
  '           .',
  '       9000-ERREUR.',
  "           MOVE 'E001' TO WS-ERR",
  '           .',
] as const;

/** PGMMRQ dont les lignes d'indice `index` (à partir de 0) sont remplacées : `changes[index]`, ou rien s'il vaut null. */
function edited(changes: Readonly<Record<number, string | null>>): string[] {
  return PGMMRQ.flatMap((line, index) => (index in changes ? (changes[index] === null ? [] : [changes[index]!]) : [line]));
}

/** PGMMRQ avec `lines` insérées avant la ligne d'indice `index`. */
function inserted(index: number, ...lines: string[]): string[] {
  return [...PGMMRQ.slice(0, index), ...lines, ...PGMMRQ.slice(index)];
}

describe('l’identité d’un nœud d’un côté à l’autre', () => {
  test('un paragraphe renommé est supprimé sous son ancien nom, dans la base, et ajouté sous le nouveau, dans l’Après', () => {
    const after = PGM0_LINES.map((line) => line.replace('1000-INIT.', '1000-INITIALISER.').replace('PERFORM 1000-INIT', 'PERFORM 1000-INITIALISER'));

    const result = computeNetDiff({ changeSets: [{ before: PGM0, after: text(after) }] });

    expect(marked(result.outlines.reconstructedBase)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  0000-PRINCIPAL modifié',
      '  1000-INIT supprimé',
      '  2000-TRAITER',
      '  9000-ERREUR',
    ]);
    expect(marked(result.outlines.after)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  0000-PRINCIPAL modifié',
      '  1000-INITIALISER ajouté',
      '  2000-TRAITER',
      '  9000-ERREUR',
    ]);
  });

  test('un paragraphe déplacé est modifié des deux côtés, ni supprimé ni ajouté', () => {
    // 9000-ERREUR, trois lignes, passe devant 1000-INIT : le diff le voit ajouté là, et supprimé à la fin.
    const after = [...PGM0_LINES.slice(0, 7), ...PGM0_LINES.slice(20), ...PGM0_LINES.slice(7, 20)];

    const result = computeNetDiff({ changeSets: [{ before: PGM0, after: text(after) }] });

    // Vu depuis la base, l'ajout se place sous la dernière ligne de 0000-PRINCIPAL ; vue depuis l'Après, la
    // suppression sous la dernière ligne de 2000-TRAITER.
    expect(marked(result.outlines.reconstructedBase)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  0000-PRINCIPAL modifié',
      '  1000-INIT',
      '  2000-TRAITER',
      '  9000-ERREUR modifié',
    ]);
    expect(marked(result.outlines.after)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  0000-PRINCIPAL',
      '  9000-ERREUR modifié',
      '  1000-INIT',
      '  2000-TRAITER modifié',
    ]);
  });

  test('les noms se comparent sans la casse : un en-tête récrit en minuscules est modifié', () => {
    const after = PGM0_LINES.map((line) => line.replace('2000-TRAITER.', '2000-traiter.'));

    const result = computeNetDiff({ changeSets: [{ before: PGM0, after: text(after) }] });

    expect(marked(result.outlines.reconstructedBase)).toContain('  2000-TRAITER modifié');
    expect(marked(result.outlines.after)).toContain('  2000-traiter modifié');
  });

  test('un paragraphe est qualifié par sa section : deux paragraphes de même nom dans deux sections ne se confondent pas', () => {
    const before = [
      '       PROCEDURE DIVISION.',
      '       LECTURE SECTION.',
      '       1000-TRAITER.',
      "           DISPLAY 'LECTURE'.",
      '       ECRITURE SECTION.',
      '       1000-TRAITER.',
      "           DISPLAY 'ECRITURE'.",
    ];
    // Le 1000-TRAITER de LECTURE SECTION disparaît : celui d'ECRITURE SECTION reste le même nœud.
    const after = [...before.slice(0, 2), ...before.slice(4)];

    const result = changeSet(before, after);

    expect(marked(result.outlines.reconstructedBase)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  LECTURE SECTION modifié',
      '    1000-TRAITER supprimé',
      '  ECRITURE SECTION',
      '    1000-TRAITER',
    ]);
    expect(marked(result.outlines.after)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  LECTURE SECTION modifié',
      '  ECRITURE SECTION',
      '    1000-TRAITER',
    ]);
  });

  test('deux homonymes du même parent se reconnaissent dans leur ordre d’apparition', () => {
    const before = [
      '       PROCEDURE DIVISION.',
      '       1000-TRAITER.',
      "           DISPLAY 'PREMIER'.",
      '       1000-TRAITER.',
      "           DISPLAY 'SECOND'.",
    ];

    const second = changeSet(before, before.slice(0, 3));
    const first = changeSet(before, [before[0]!, ...before.slice(3)]);

    // Le second disparu : la suppression se place, dans l'Après, sous la dernière ligne du premier.
    expect(marked(second.outlines.reconstructedBase)).toEqual(['PROCEDURE DIVISION modifié', '  1000-TRAITER', '  1000-TRAITER supprimé']);
    expect(marked(second.outlines.after)).toEqual(['PROCEDURE DIVISION modifié', '  1000-TRAITER modifié']);
    // Le premier disparu : le seul 1000-TRAITER de l'Après est le premier de son parent ; c'est donc le second
    // de la base qui manque, et le premier, dont les lignes sont supprimées, qui est modifié.
    expect(marked(first.outlines.reconstructedBase)).toEqual(['PROCEDURE DIVISION modifié', '  1000-TRAITER modifié', '  1000-TRAITER supprimé']);
    expect(marked(first.outlines.after)).toEqual(['PROCEDURE DIVISION modifié', '  1000-TRAITER']);
  });
});

describe('où se pose un repère', () => {
  test('sur le nœud le plus profond qui contient la ligne touchée : la WORKING-STORAGE SECTION pour ses données', () => {
    const result = changeSet(PGMMRQ, edited({ 4: '       01  WS-CPT PIC 9(5).' }));

    const expected = [
      'IDENTIFICATION DIVISION',
      'DATA DIVISION modifié',
      '  WORKING-STORAGE SECTION modifié',
      'PROCEDURE DIVISION',
      '  0000-DEBUT',
      '  TRAITEMENT SECTION',
      '    2000-TRAITER',
      '    3000-CONTROLER',
      '    9000-ERREUR',
    ];
    expect(marked(result.outlines.reconstructedBase)).toEqual(expected);
    expect(marked(result.outlines.after)).toEqual(expected);
  });

  test('une différence à cheval sur deux paragraphes les marque tous les deux', () => {
    // Une seule modification : la fin de 3000-CONTROLER, l'en-tête de 9000-ERREUR récrit en minuscules, et sa première ligne.
    const result = changeSet(
      PGMMRQ,
      edited({ 19: '           DISPLAY WS-CPT.', 20: '       9000-erreur.', 21: "           MOVE 'E002' TO WS-ERR" }),
    );

    expect(result.differences).toHaveLength(1);
    expect(marked(result.outlines.reconstructedBase).slice(5)).toEqual([
      '  TRAITEMENT SECTION modifié',
      '    2000-TRAITER',
      '    3000-CONTROLER modifié',
      '    9000-ERREUR modifié',
    ]);
    expect(marked(result.outlines.after).slice(5)).toEqual([
      '  TRAITEMENT SECTION modifié',
      '    2000-TRAITER',
      '    3000-CONTROLER modifié',
      '    9000-erreur modifié',
    ]);
  });

  test('une suppression vue depuis l’Après, ou un ajout vu depuis la base, marque le nœud de la ligne juste au-dessus', () => {
    // La fin de 3000-CONTROLER supprimée : dans l'Après, il manque des lignes juste sous son en-tête.
    const deletion = changeSet(PGMMRQ, edited({ 18: null, 19: null }));
    // Une ligne ajoutée à la fin de 3000-CONTROLER : dans la base, elle manque juste sous son point final.
    const addition = changeSet(PGMMRQ, inserted(20, '           DISPLAY WS-CPT'));

    expect(marked(deletion.outlines.after).slice(5)).toEqual([
      '  TRAITEMENT SECTION modifié',
      '    2000-TRAITER',
      '    3000-CONTROLER modifié',
      '    9000-ERREUR',
    ]);
    expect(marked(addition.outlines.reconstructedBase).slice(5)).toEqual([
      '  TRAITEMENT SECTION modifié',
      '    2000-TRAITER',
      '    3000-CONTROLER modifié',
      '    9000-ERREUR',
    ]);
  });

  test('la seule modification de la boîte de commentaires d’un paragraphe marque le paragraphe qui précède', () => {
    const result = changeSet(PGMMRQ, edited({ 15: '      * 3000-CONTROLER : VERIFIE LE COMPTEUR  *' }));

    const expected = ['  TRAITEMENT SECTION modifié', '    2000-TRAITER modifié', '    3000-CONTROLER', '    9000-ERREUR'];
    expect(marked(result.outlines.reconstructedBase).slice(5)).toEqual(expected);
    expect(marked(result.outlines.after).slice(5)).toEqual(expected);
  });

  test('« modifié » remonte à chaque parent d’un nœud marqué, sans écraser un repère ajouté ou supprimé', () => {
    // Une section ajoutée devant 3000-CONTROLER, qui change de section, comme 9000-ERREUR ; et une ligne de
    // 3000-CONTROLER modifiée.
    const after = inserted(17, '       CONTROLES SECTION.').map((line) => line.replace('> 10', '> 20'));

    const result = changeSet(PGMMRQ, after);

    expect(marked(result.outlines.reconstructedBase)).toEqual([
      'IDENTIFICATION DIVISION',
      'DATA DIVISION',
      '  WORKING-STORAGE SECTION',
      'PROCEDURE DIVISION modifié',
      '  0000-DEBUT',
      '  TRAITEMENT SECTION modifié',
      // La section ajoutée se place, vue depuis la base, sous la boîte de commentaires, qui est à 2000-TRAITER.
      '    2000-TRAITER modifié',
      '    3000-CONTROLER supprimé',
      '    9000-ERREUR supprimé',
    ]);
    expect(marked(result.outlines.after)).toEqual([
      'IDENTIFICATION DIVISION',
      'DATA DIVISION',
      '  WORKING-STORAGE SECTION',
      'PROCEDURE DIVISION modifié',
      '  0000-DEBUT',
      '  TRAITEMENT SECTION',
      '    2000-TRAITER',
      '  CONTROLES SECTION ajouté',
      '    3000-CONTROLER ajouté',
      '    9000-ERREUR ajouté',
    ]);
  });
});

describe('le losange d’un chevauchement', () => {
  test('il marque le nœud le plus profond qui contient sa place, de chaque côté, et remonte aux parents', () => {
    // Un chevauchement de chaque sorte : la réintroduction de MOVE SPACES (une ligne ajoutée de l'Après) et
    // INITIALIZE WS-TOTAL (des lignes de contexte) dans 1000-INIT ; l'écrasement probable de MOVE 'E001' (une
    // ligne de la base dans une modification) dans 2000-TRAITER ; le bandeau de DISPLAY 'TRACE', à la fin de
    // 9000-ERREUR, qui n'a aucune différence.
    const result = computeNetDiff({ changeSets: OVERLAP_CHAIN });

    const expected = [
      'PROCEDURE DIVISION modifié ◆',
      '  0000-PRINCIPAL',
      '  1000-INIT modifié ◆',
      '  2000-TRAITER modifié ◆',
      '  9000-ERREUR ◆',
    ];
    expect(marked(result.outlines.reconstructedBase)).toEqual(expected);
    expect(marked(result.outlines.after)).toEqual(expected);
  });

  test('un chevauchement sur des lignes de contexte marque leur nœud, que le diff net ne touche pas', () => {
    // Le change set 1 ajoute MOVE ZERO TO WS-TOTAL à 1000-INIT ; l'écart tiers le récrit ; le change set 2
    // change ADD 1 en ADD 2 dans 2000-TRAITER.
    const after1 = [...PGM0_LINES.slice(0, 10), '           MOVE ZERO TO WS-TOTAL', ...PGM0_LINES.slice(10)];
    const before2 = after1.map((line) => line.replace('MOVE ZERO TO WS-TOTAL', 'INITIALIZE WS-TOTAL'));
    const after2 = before2.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));

    const result = computeNetDiff({
      changeSets: [
        { before: PGM0, after: text(after1) },
        { before: text(before2), after: text(after2) },
      ],
    });

    expect(result.overlaps).toHaveLength(1);
    const expected = ['PROCEDURE DIVISION modifié ◆', '  0000-PRINCIPAL', '  1000-INIT ◆', '  2000-TRAITER modifié', '  9000-ERREUR'];
    expect(marked(result.outlines.reconstructedBase)).toEqual(expected);
    expect(marked(result.outlines.after)).toEqual(expected);
  });
});

describe('les repères suivent les toggles', () => {
  // 2000-TRAITER récrit en minuscules, hors de ses littéraux.
  const lower = PGM0_LINES.map((line) => (/^       2000|ADD 1/.test(line) ? line.toLowerCase() : line));

  test('un changement de seule casse marque son paragraphe modifié, et ne marque rien avec « Ignorer la casse »', () => {
    expect(marked(changeSet(PGM0_LINES, lower).outlines.after)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  0000-PRINCIPAL',
      '  1000-INIT',
      '  2000-traiter modifié',
      '  9000-ERREUR',
    ]);
    const ignored = changeSet(PGM0_LINES, lower, { ignoreWhitespace: false, ignoreCase: true });

    expect(ignored.differences).toEqual([]);
    expect(marked(ignored.outlines.after)).toEqual(['PROCEDURE DIVISION', '  0000-PRINCIPAL', '  1000-INIT', '  2000-traiter', '  9000-ERREUR']);
  });

  test('des blancs ajoutés dans un en-tête marquent sa section modifiée, et rien avec « Ignorer les espaces »', () => {
    const spaced = edited({ 10: '       TRAITEMENT   SECTION.' });

    expect(marked(changeSet(PGMMRQ, spaced).outlines.reconstructedBase).slice(3, 6)).toEqual([
      'PROCEDURE DIVISION modifié',
      '  0000-DEBUT',
      '  TRAITEMENT SECTION modifié',
    ]);
    const ignored = changeSet(PGMMRQ, spaced, { ignoreWhitespace: true, ignoreCase: false });

    expect(ignored.differences).toEqual([]);
    expect(marked(ignored.outlines.after).filter((line) => / (modifié|ajouté|supprimé)/.test(line))).toEqual([]);
  });
});
