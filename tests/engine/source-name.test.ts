// Le nom détecté de chaque texte collé (spec, « Détection du nom » ; stories 31 à 33) : le nom qui suit
// `PROGRAM-ID.` pour un programme, celui de la première entrée de données pour une copy, en sautant les
// commentaires. COBOL synthétique uniquement (ADR-0002) : programmes et copys fictifs.

import { describe, expect, test } from 'vitest';
import { computeNetDiff } from '../../src/engine/index.ts';
import { PGM0_LINES, text } from '../cobol/pgm0.ts';

/** Le nom détecté d'un texte collé seul, en Avant 1. */
function nameOf(lines: readonly string[]): string | null {
  return computeNetDiff({ changeSets: [{ before: text(lines) }] }).names[0]!.before;
}

describe('le nom d’un programme suit PROGRAM-ID.', () => {
  test('le nom qui suit PROGRAM-ID. est celui du programme', () => {
    expect(nameOf(['       IDENTIFICATION DIVISION.', '       PROGRAM-ID. PGMTST1.', '       PROCEDURE DIVISION.'])).toBe('PGMTST1');
  });

  test('les commentaires sont sautés, même ceux qui citent un PROGRAM-ID', () => {
    const lines = [
      '      * PROGRAM-ID. PGMVIEUX. ANCIEN NOM, AVANT LA REFONTE',
      '      / PROGRAM-ID. PGMPAGE.',
      '      D PROGRAM-ID. PGMDEBUG.',
      '       IDENTIFICATION DIVISION. *> PROGRAM-ID. PGMFIN.',
      '       PROGRAM-ID. PGMTST1.',
    ];

    expect(nameOf(lines)).toBe('PGMTST1');
  });

  test('le nom est rendu en majuscules, même écrit en minuscules', () => {
    expect(nameOf(['       identification division.', '       program-id. pgmtst1.'])).toBe('PGMTST1');
  });

  test('le nom peut suivre PROGRAM-ID. sur la ligne suivante, ou sans espace', () => {
    expect(nameOf(['       PROGRAM-ID.', '      * LE NOM SUIT', '           PGMTST2 IS INITIAL.'])).toBe('PGMTST2');
    expect(nameOf(['       PROGRAM-ID.PGMTST3.'])).toBe('PGMTST3');
  });

  test('les colonnes 1 à 6 et 73 à 80 n’entrent pas dans le nom', () => {
    expect(nameOf(['000100 IDENTIFICATION DIVISION.                                         PGMTST1', '000200 PROGRAM-ID. PGMTST1.                                             PGMTST1'])).toBe(
      'PGMTST1',
    );
  });

  test('un nom écrit en littéral est pris sans ses délimiteurs', () => {
    expect(nameOf(["       PROGRAM-ID. 'PGMTST4'."])).toBe('PGMTST4');
    expect(nameOf(['       PROGRAM-ID. "pgmtst5" IS COMMON.'])).toBe('PGMTST5');
  });

  test('les fins de ligne CRLF n’y changent rien', () => {
    const crlf = computeNetDiff({ changeSets: [{ before: '      * PGMTST1\r\n       PROGRAM-ID. PGMTST1.\r\n' }] });

    expect(crlf.names[0]!.before).toBe('PGMTST1');
  });
});

describe('le nom d’une copy vient de sa première entrée de données', () => {
  test('sans marqueur, ce sont les 7 premiers caractères du nom de la première entrée', () => {
    const lines = ['      * COPY CLIENT', '       01  CPCLI01-ENREG.', '           05  CPCLI01-CODE   PIC X(4).'];

    expect(nameOf(lines)).toBe('CPCLI01');
  });

  test('une entrée de niveau 77 compte, et un nom court reste tel quel', () => {
    expect(nameOf(['       77  cpcpt  PIC 9(4) COMP.'])).toBe('CPCPT');
  });

  test('les niveaux 66 et 88 ne sont pas des entrées de données ; un niveau sur un chiffre en est une', () => {
    expect(nameOf(['       88  CPOK-VRAI  VALUE 1.', '       1   CPNIV01-ZONE PIC X.'])).toBe('CPNIV01');
  });

  test.each([
    [':ABCDEFG:', 'ABCDEFG'],
    ['A:BCDEFG:', 'ABCDEFG'],
    ['A:BCDEFG:-ENREG', 'ABCDEFG'],
    [':bcdefg:-xxx', '?BCDEFG'],
    [':CDEFG:-ZONE', '??CDEFG'],
  ])('avec des marqueurs, %s donne %s : ce qui précède le deuxième « : », complété en tête par des « ? »', (entry, name) => {
    expect(nameOf([`       01  ${entry}.`, `           05  ${entry}-CODE PIC X.`])).toBe(name);
  });

  test('la première entrée de données peut suivre d’autres lignes, comme la déclaration d’une table', () => {
    const lines = [
      '           EXEC SQL DECLARE TBCLI TABLE',
      '           ( CODE_CLI   CHAR(4)   NOT NULL',
      '           ) END-EXEC.',
      '       01  DCLTBCLI.',
      '           10 CODE-CLI  PIC X(4).',
    ];

    expect(nameOf(lines)).toBe('DCLTBCL');
  });

  test('un programme est nommé par PROGRAM-ID., pas par ses données', () => {
    const lines = [
      '       IDENTIFICATION DIVISION.',
      '       PROGRAM-ID. PGMTST1.',
      '       DATA DIVISION.',
      '       WORKING-STORAGE SECTION.',
      '       01  WS-COMPTEUR PIC 9(4).',
    ];

    expect(nameOf(lines)).toBe('PGMTST1');
  });
});

describe('sans nom détecté, l’utilisateur le saisit', () => {
  test('une première entrée sans nom (FILLER, ou rien) ne donne pas de nom', () => {
    expect(nameOf(['       01  FILLER.', '           05  CPANON-CODE PIC X.'])).toBeNull();
    expect(nameOf(['       01.', '           05  CPANON-CODE PIC X.'])).toBeNull();
  });

  test('un texte fait de code de la PROCEDURE DIVISION n’a pas de nom', () => {
    expect(nameOf(PGM0_LINES)).toBeNull();
    expect(nameOf(['           MOVE 01 TO WS-CODE', '           PERFORM 1000-INIT'])).toBeNull();
  });

  test('un texte vide, ou fait de commentaires, n’a pas de nom', () => {
    expect(nameOf([])).toBeNull();
    expect(nameOf(['      * PROGRAM-ID. PGMTST1.', '      *    01  CPCLI01.'])).toBeNull();
  });
});

describe('un nom par texte collé', () => {
  test('chaque Avant et chaque Après a son nom détecté ; un texte pas encore collé n’en a pas', () => {
    const program = (name: string) => text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, '       PROCEDURE DIVISION.']);

    const result = computeNetDiff({
      changeSets: [
        { before: program('PGMTST1'), after: program('PGMTST1') },
        { before: program('PGMAUTRE'), after: undefined },
      ],
    });

    expect(result.names).toEqual([
      { before: 'PGMTST1', after: 'PGMTST1' },
      { before: 'PGMAUTRE', after: null },
    ]);
  });
});
