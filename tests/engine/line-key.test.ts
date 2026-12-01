// La clé d'une ligne : ses colonnes 7 à 72, comptées en caractères, sans blancs de fin.
// Tout le reste (colonnes 1-6, zone 73-80, fins de ligne) ne crée jamais de différence.

import { describe, expect, test } from 'vitest';
import { computeNetDiff } from '../../src/engine/index.ts';
import { PGM0_LINES, replaceLine, text } from '../cobol/pgm0.ts';

function netDiff(before: string, after: string) {
  return computeNetDiff({ changeSets: [{ before, after }] });
}

/** Les lignes de PGM0 numérotées en colonnes 1-6 à partir de `first`, de 100 en 100. */
function numbered(lines: readonly string[], first: number): string[] {
  return lines.map((line, index) => String(first + index * 100).padStart(6, '0') + line.slice(6));
}

/** La ligne complétée par des espaces jusqu'à la colonne 72, suivie de `mark` en colonnes 73-80. */
function marked(line: string, mark: string): string {
  return line.padEnd(72, ' ') + mark;
}

describe('la clé d’une ligne', () => {
  test('une renumérotation complète des colonnes 1-6 ne crée aucune différence', () => {
    const result = netDiff(text(numbered(PGM0_LINES, 100)), text(numbered(PGM0_LINES, 1000)));

    expect(result.differences).toEqual([]);
  });

  test('les marques de la zone 73-80 ne créent aucune différence, seules les vraies modifications comptent', () => {
    const before = PGM0_LINES.map((line) => marked(line, 'V1R0'));
    const after = replaceLine(17, '           ADD 2 TO WS-CPT').map((line, index) =>
      marked(line, index === 17 ? 'T0007' : 'V1R1'),
    );

    const result = netDiff(text(before), text(after));

    expect(result.differences).toEqual([
      { kind: 'modification', base: { start: 17, end: 18 }, after: { start: 17, end: 18 } },
    ]);
  });

  test('des lignes complétées par des espaces jusqu’à la colonne 72 ou 80 ne créent aucune différence', () => {
    const result = netDiff(
      text(PGM0_LINES.map((line) => line.padEnd(72, ' '))),
      text(PGM0_LINES.map((line) => line.padEnd(80, ' '))),
    );

    expect(result.differences).toEqual([]);
  });

  test('les fins de ligne CRLF ou LF et la fin de ligne finale ne créent aucune différence', () => {
    const crlfWithoutFinalNewline = PGM0_LINES.join('\r\n');
    const lfWithFinalNewline = text(PGM0_LINES);

    expect(netDiff(crlfWithoutFinalNewline, lfWithFinalNewline).differences).toEqual([]);
    expect(netDiff(lfWithFinalNewline, crlfWithoutFinalNewline).differences).toEqual([]);
  });

  test('une lettre accentuée occupe une colonne : la zone 73-80 reste hors de la clé après un commentaire accentué', () => {
    // 66 caractères en colonnes 7-72, dont des lettres accentuées, puis une marque en 73-80.
    const comment = '      * Contrôle de la clé : numéro, libellé, montant et échéance réglée';
    expect(comment.length).toBe(72);

    const result = netDiff(text([comment + 'V1R0']), text([comment + 'T0007']));

    expect(result.differences).toEqual([]);
  });

  test('un caractère hors du plan de base occupe lui aussi une seule colonne', () => {
    // « 𝄞 » s'écrit sur deux unités UTF-16 : compté en unités, il pousserait la colonne 72 dans la clé.
    const comment = '      * 𝄞 Les colonnes se comptent en caractères, non en unités de code.';
    expect(Array.from(comment).length).toBe(72);

    const result = netDiff(text([comment + 'V1R0']), text([comment + 'T0007']));

    expect(result.differences).toEqual([]);
  });

  test('une modification en colonne 72 compte, même après des lettres accentuées', () => {
    const before = '      * Contrôle de la clé : numéro, libellé, montant et échéance réglée';
    const after = '      * Contrôle de la clé : numéro, libellé, montant et échéance réglés';

    const result = netDiff(text([before]), text([after]));

    expect(result.differences).toEqual([
      { kind: 'modification', base: { start: 0, end: 1 }, after: { start: 0, end: 1 } },
    ]);
  });

  test('les lignes affichées gardent leurs colonnes 1-6 et 73-80 : chaque côté montre son vrai texte', () => {
    const before = numbered(PGM0_LINES, 100).map((line) => marked(line, 'V1R0'));
    const after = numbered(replaceLine(17, '           ADD 2 TO WS-CPT'), 1000);

    const result = netDiff(text(before), text(after));

    expect(result.reconstructedBase).toEqual(before);
    expect(result.after).toEqual(after);
    expect(result.differences).toEqual([
      { kind: 'modification', base: { start: 17, end: 18 }, after: { start: 17, end: 18 } },
    ]);
  });
});
