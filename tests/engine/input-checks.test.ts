// Les contrôles de saisie (spec, stories 36 à 42 ; recherche sur l'algorithme, §4.L) : des alertes, jamais
// bloquantes, que le moteur renvoie avec le diff net, chacune avec les états de la chaîne qu'elle concerne
// (le point orange de la frise). COBOL synthétique uniquement (ADR-0002).
// Repères dans PGM0 (indices à partir de 0) : 4 GOBACK, 9 MOVE ZERO TO WS-CPT, 17 ADD 1 TO WS-CPT, 21 DISPLAY WS-ERR.

import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import { computeNetDiff, type Alert } from '../../src/engine/index.ts';
import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { IN_ORDER, INVERTED_PAIR, OUT_OF_ORDER, S1, S2, S3 } from '../cobol/input-errors.ts';
import { editProgram, seededRandom, syntheticProgram } from '../cobol/synthetic.ts';
import { chainOf, imported, replaced, withOrigin, zoneB } from './chain-notation.ts';

/** PGM0 dont `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`. */
const ADD_2 = replaced(PGM0_LINES, 17, zoneB('ADD 2 TO WS-CPT'));

/** Un autre programme fictif, qui ne partage avec PGM0 que PROCEDURE DIVISION, GOBACK et un point. */
const OTHER = [
  '       PROCEDURE DIVISION.',
  '       0000-AUTRE.',
  '           OPEN INPUT F-ENTREE',
  '           READ F-ENTREE',
  '           CALL "SOUSPGM" USING WS-ZONE',
  '           CLOSE F-ENTREE',
  '           GOBACK',
  '           .',
];

/** Les alertes de saisie d'un diff net, sans l'alerte de code déplacé. */
function inputAlerts(alerts: readonly Alert[]): Alert[] {
  return alerts.filter((alert) => alert.kind !== 'moved-work-item-code');
}

describe('change set vide', () => {
  test('L5 : le même texte collé en Avant 2 et en Après 2 donne un change set vide, avec une alerte sur ses deux états', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, ADD_2));

    expect(inputAlerts(result.alerts)).toEqual([
      {
        kind: 'empty-change-set',
        changeSet: 2,
        states: [
          { changeSet: 2, side: 'before' },
          { changeSet: 2, side: 'after' },
        ],
        message: 'Change set 2 vide : son Avant et son Après sont identiques. Le même texte a-t-il été collé deux fois ?',
      },
    ]);
  });

  test('un change set qui change une ligne n’est pas vide', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });
});

describe('paire Avant / Après inversée', () => {
  test('L1 : l’Avant 2 et l’Après 2 collés à l’envers ; les échanger ramènerait les écarts tiers de 5 lignes à 1', () => {
    const result = computeNetDiff(chainOf(...INVERTED_PAIR));

    expect(inputAlerts(result.alerts)).toEqual([
      {
        kind: 'inverted-pair',
        changeSet: 2,
        gapLines: 5,
        swappedGapLines: 1,
        states: [
          { changeSet: 2, side: 'before' },
          { changeSet: 2, side: 'after' },
        ],
        message:
          'Change set 2 : Avant et Après inversés ? Les échanger ferait passer les écarts tiers voisins de 5 lignes à 1. ' +
          'Sinon, ce change set défait peut-être un écart tiers.',
      },
    ]);
  });

  test('la chaîne collée dans le bon ordre n’a aucune alerte', () => {
    const result = computeNetDiff(chainOf(...IN_ORDER));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });

  test('le premier et le dernier change set n’ont qu’un écart tiers voisin, qui suffit', () => {
    expect(inputAlerts(computeNetDiff(chainOf(S1, PGM0_LINES, S2, S3)).alerts)).toEqual([
      expect.objectContaining({ kind: 'inverted-pair', changeSet: 1, gapLines: 3, swappedGapLines: 1 }),
    ]);
    expect(inputAlerts(computeNetDiff(chainOf(PGM0_LINES, S1, S3, S2)).alerts)).toEqual([
      expect.objectContaining({ kind: 'inverted-pair', changeSet: 2, gapLines: 3, swappedGapLines: 1 }),
    ]);
  });

  test('un tiers qui réécrit une ligne ajoutée par le Work Item ne fait pas une paire inversée : l’échange ne divise l’écart que par 2', () => {
    const after1 = [...PGM0_LINES.slice(0, 10), zoneB('MOVE ZERO TO WS-TOTAL'), ...PGM0_LINES.slice(10)];
    const before2 = after1.map((line) => line.replace('MOVE ZERO TO WS-TOTAL', 'INITIALIZE WS-TOTAL'));

    const result = computeNetDiff(chainOf(PGM0_LINES, after1, before2, before2.with(4, zoneB('STOP RUN'))));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });

  test('un seul change set n’a pas d’écart tiers : aucune alerte possible', () => {
    expect(inputAlerts(computeNetDiff(chainOf(S1, PGM0_LINES)).alerts)).toEqual([]);
  });
});

describe('relation métamorphique : échanger l’Avant et l’Après d’un change set déclenche l’alerte de paire inversée', () => {
  // Des change sets connectés, de 1 à 5 éditions réalistes chacun, sur un programme d'environ 120 lignes.
  test.prop([fc.integer(), fc.integer({ min: 2, max: 5 }), fc.nat()])('sur une chaîne de change sets connectés', (seed, n, pick) => {
    const random = seededRandom(seed);
    const states = [syntheticProgram(random, 120)];
    for (let k = 1; k <= n; k++) states.push(editProgram(random, states.at(-1)!, 1 + Math.floor(random() * 5)));
    const k = 1 + (pick % n);
    // Un change set qui ne change rien n'a pas de sens à échanger.
    fc.pre(states[k - 1]!.join('\n') !== states[k]!.join('\n'));
    const changeSets = states.slice(1).map((after, i) => ({ before: states[i]!, after }));
    const swapped = changeSets.map((changeSet, i) => (i === k - 1 ? { before: changeSet.after, after: changeSet.before } : changeSet));

    const result = computeNetDiff(chainOf(...swapped.flatMap(({ before, after }) => [before, after])));

    // Un autre change set peut être vide, avec son alerte : seuls les échanges suggérés comptent ici.
    const swaps = result.alerts.filter((alert) => alert.kind === 'inverted-pair' || alert.kind === 'change-sets-out-of-order');
    expect(swaps).toEqual([expect.objectContaining({ kind: 'inverted-pair', changeSet: k, swappedGapLines: 0 })]);
  });
});

describe('chaîne incomplète', () => {
  test('les contrôles portent aussi sur les textes collés après le dernier change set complet', () => {
    // L'Avant 2 vient d'un autre programme et a une tabulation ; son Après n'est pas encore collé.
    const other = ['       PROCEDURE DIVISION.', '       0000-AUTRE.', '           CALL "SOUSPGM"\tUSING WS-ZONE', '           GOBACK'];
    const chain = { changeSets: [{ before: text(PGM0_LINES), after: text(ADD_2) }, { before: text(other) }] };

    const result = computeNetDiff(chain);

    expect(result.incomplete).not.toBeNull();
    expect(inputAlerts(result.alerts).map((alert) => [alert.kind, alert.states])).toEqual([
      ['unexpected-characters', [{ changeSet: 2, side: 'before' }]],
      ['low-resemblance', [{ changeSet: 2, side: 'before' }]],
    ]);
  });

  test('une paire inversée se voit dès que l’écart tiers qui la précède est connu', () => {
    const chain = { changeSets: [{ before: text(PGM0_LINES), after: text(S1) }, { before: text(S3), after: text(S2) }, { before: text(S3) }] };

    expect(inputAlerts(computeNetDiff(chain).alerts)).toEqual([
      expect.objectContaining({ kind: 'inverted-pair', changeSet: 2, gapLines: 5, swappedGapLines: 1 }),
    ]);
  });
});

describe('source créée ou supprimée : un texte vide à l’Avant 1 ou au dernier Après est un état voulu', () => {
  test('une source supprimée, seule ou après un écart tiers, n’a aucune alerte', () => {
    const tracer = ['      *', '       8000-TRACER.', "           DISPLAY 'TRACE' WS-CPT", '           .'];

    expect(inputAlerts(computeNetDiff(chainOf(PGM0_LINES, [])).alerts)).toEqual([]);
    expect(inputAlerts(computeNetDiff(chainOf(PGM0_LINES, ADD_2, [...ADD_2, ...tracer], [])).alerts)).toEqual([]);
  });

  test('une source créée puis modifiée après un écart tiers n’a aucune alerte', () => {
    const after1 = PGM0_LINES.slice(0, 7);
    const before2 = [...after1, '      *AJOUT TIERS'];

    expect(inputAlerts(computeNetDiff(chainOf([], after1, before2, replaced(before2, 4, zoneB('STOP RUN')))).alerts)).toEqual([]);
  });

  test('un Avant 1 vide et un Après 1 de 0 ligne : une source créée vide n’est pas un change set vide', () => {
    expect(inputAlerts(computeNetDiff(chainOf([], [])).alerts)).toEqual([]);
  });

  test('un dernier Avant de 0 ligne et un dernier Après vide ne sont pas un change set vide ; l’Avant reste signalé, s’il ressemble trop peu à l’Après précédent', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, [], []));

    expect(inputAlerts(result.alerts).map((alert) => alert.kind)).toEqual(['low-resemblance']);
  });
});

describe('ordre des alertes', () => {
  test('les alertes de saisie et l’alerte de code déplacé viennent dans l’ordre de la chaîne', () => {
    // Le tiers déplace 9000-ERREUR, avec la ligne du Work Item, en tête ; l'Après 2 a une tabulation.
    const after1 = replaced(PGM0_LINES, 21, zoneB('DISPLAY WS-ERR WS-CODE'));
    const before2 = [after1[0]!, ...after1.slice(20), after1[19]!, ...after1.slice(1, 19)];
    const tabbed = replaced(PGM0_LINES, 9, '           MOVE ZERO\tTO WS-CPT');

    const result = computeNetDiff(chainOf(tabbed, after1, before2, before2.with(4, zoneB('STOP RUN'))));

    expect(result.alerts.map((alert) => [alert.kind, alert.states[0]])).toEqual([
      ['unexpected-characters', { changeSet: 1, side: 'before' }],
      ['moved-work-item-code', { changeSet: 2, side: 'before' }],
    ]);
  });
});

describe('change sets dans le désordre', () => {
  test('L2 : les change sets 2 et 3 collés dans le désordre ; les échanger ramènerait les écarts tiers de 7 lignes à 1', () => {
    const result = computeNetDiff(chainOf(...OUT_OF_ORDER));

    expect(inputAlerts(result.alerts)).toEqual([
      {
        kind: 'change-sets-out-of-order',
        changeSets: [2, 3],
        gapLines: 7,
        swappedGapLines: 1,
        states: [
          { changeSet: 2, side: 'before' },
          { changeSet: 2, side: 'after' },
          { changeSet: 3, side: 'before' },
          { changeSet: 3, side: 'after' },
        ],
        message: 'Change sets 2 et 3 dans le désordre ? Les échanger ferait passer les écarts tiers voisins de 7 lignes à 1.',
      },
    ]);
  });
});

describe('un Avant qui ressemble trop peu à l’Après précédent', () => {
  test('L3 : un Avant 2 collé depuis un autre programme, avec une alerte sur l’Avant 2', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, OTHER, OTHER.with(6, zoneB('STOP RUN'))));

    // 3 lignes communes sur 23 + 8 : 2 × 3 / 31 = 19 %.
    expect(inputAlerts(result.alerts)).toEqual([
      {
        kind: 'low-resemblance',
        changeSet: 2,
        resemblance: 6 / 31,
        states: [{ changeSet: 2, side: 'before' }],
        message: "L'Avant 2 ressemble trop peu à l'Après 1 (19 % de lignes en commun) : collé dans la mauvaise source, ou un change set oublié ?",
      },
    ]);
  });

  test('un dernier Avant collé depuis un autre programme ne fait pas une paire inversée, même si l’échange réduirait l’écart', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, S1, OTHER, S2));

    expect(inputAlerts(result.alerts).map((alert) => alert.kind)).toEqual(['low-resemblance']);
  });

  test('A3 : un Avant 1 vide n’a pas d’Après précédent à qui ressembler : aucune alerte', () => {
    const result = computeNetDiff(chainOf([], PGM0_LINES.slice(0, 7)));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });

  test('un écart tiers qui ajoute un paragraphe à l’Après précédent : il lui ressemble assez', () => {
    const tracer = ['      *', '       8000-TRACER.', "           DISPLAY 'TRACE' WS-CPT", '           .'];

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, [...ADD_2, ...tracer], [...ADD_2, ...tracer].with(4, zoneB('STOP RUN'))));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });
});

describe('tabulations et espaces insécables', () => {
  test('M5 : une tabulation et un espace insécable dans un texte donnent une seule alerte, sur son état', () => {
    const odd = replaced(replaced(ADD_2, 9, '           MOVE ZERO\tTO WS-CPT'), 21, '           DISPLAY\u00a0WS-ERR');

    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, odd));

    expect(inputAlerts(result.alerts)).toEqual([
      {
        kind: 'unexpected-characters',
        state: { changeSet: 2, side: 'after' },
        tabs: { lines: 1, firstLine: 10 },
        nonBreakingSpaces: { lines: 1, firstLine: 22 },
        states: [{ changeSet: 2, side: 'after' }],
        message:
          "Après 2 : une tabulation (ligne 10) et un espace insécable (ligne 22) : la copie n'est pas celle attendue, " +
          'et ces caractères comptent comme des différences.',
      },
    ]);
  });

  test('des tabulations sur plusieurs lignes, sans espace insécable', () => {
    const tabbed = ADD_2.map((line) => line.replace('           ', '\t   '));

    const result = computeNetDiff(chainOf(tabbed, tabbed.with(4, '\t   STOP RUN')));

    expect(inputAlerts(result.alerts).map((alert) => alert.message)).toEqual([
      "Avant 1 : des tabulations sur 15 lignes (ligne 3, …) : la copie n'est pas celle attendue, et ces caractères comptent comme des différences.",
      "Après 1 : des tabulations sur 15 lignes (ligne 3, …) : la copie n'est pas celle attendue, et ces caractères comptent comme des différences.",
    ]);
  });
});

describe('copie décalée', () => {
  /** Une copie commencée en colonne 7 : les colonnes 1 à 6 sont perdues, l'indicateur passe en colonne 1. */
  const shifted = (lines: readonly string[]) => lines.map((line) => line.slice(6));

  test('L6 : un état collé sans ses colonnes 1 à 6 a ses commentaires en colonne 1 : une alerte sur son état', () => {
    const result = computeNetDiff(chainOf(PGM0_LINES, ADD_2, shifted(ADD_2), shifted(ADD_2).with(4, '    STOP RUN')));

    const alerts = inputAlerts(result.alerts).filter((alert) => alert.kind === 'shifted-copy');
    // Les trois commentaires `*` de PGM0, lignes 7, 12 et 20.
    expect(alerts).toEqual([
      {
        kind: 'shifted-copy',
        state: { changeSet: 2, side: 'before' },
        comments: { lines: 3, firstLine: 7 },
        states: [{ changeSet: 2, side: 'before' }],
        message:
          'Avant 2 : copie décalée ? 3 commentaires ont leur * en colonne 1 au lieu de 7 (ligne 7, …) : les colonnes comparées seraient fausses.',
      },
      expect.objectContaining({ kind: 'shifted-copy', state: { changeSet: 2, side: 'after' } }),
    ]);
  });

  test('des commentaires surtout en colonne 7 : une ligne isolée avec un * en colonne 1 ne fait pas une copie décalée', () => {
    const stray = replaced(ADD_2, 2, '*AJOUT     PERFORM 1000-INIT');

    const result = computeNetDiff(chainOf(PGM0_LINES, stray));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });

  test('une ligne d’astérisques, de la colonne 1 à la colonne 72, est un commentaire en colonne 7', () => {
    const banner = PGM0_LINES.map((line) => (line === '      *' ? '*'.repeat(72) : line));

    const result = computeNetDiff(chainOf(banner, banner.with(4, zoneB('STOP RUN'))));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });
});

describe('texte au-delà de la colonne 72', () => {
  test('M6 : du code qui dépasse la colonne 72 est ignoré par la comparaison, et signalé sur son état', () => {
    // Collé en format libre : l'instruction déborde sur les colonnes 73 et suivantes.
    const freeFormat = replaced(ADD_2, 9, `${zoneB('MOVE ZERO TO WS-CPT')}${' '.repeat(42)}WS-TOTAL`);

    const result = computeNetDiff(chainOf(PGM0_LINES, freeFormat));

    expect(inputAlerts(result.alerts)).toEqual([
      {
        kind: 'beyond-column-72',
        state: { changeSet: 1, side: 'after' },
        lines: 1,
        firstLine: 10,
        states: [{ changeSet: 1, side: 'after' }],
        message: 'Après 1 : 1 ligne a du texte au-delà de la colonne 72, ignoré par la comparaison (ligne 10).',
      },
    ]);
  });

  test('des blancs au-delà de la colonne 72 ne sont pas du texte, et une lettre accentuée occupe une colonne', () => {
    const padded = PGM0_LINES.map((line) => line.padEnd(80));
    // 72 colonnes exactement, dont une lettre accentuée : rien au-delà.
    const accented = replaced(padded, 6, `      * ${'é'.repeat(64)}`);

    const result = computeNetDiff(chainOf(padded, accented));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });

  test('chaque état est contrôlé : l’alerte compte les lignes de son texte', () => {
    // Une marque de modification en colonnes 73 à 77 sur les lignes 4 et 14 (indices 3 et 13).
    const marked = (lines: readonly string[]) => lines.map((line, i) => (i % 10 === 3 ? `${line.padEnd(72)}T0007` : line));

    const result = computeNetDiff(chainOf(marked(PGM0_LINES), ADD_2));

    expect(inputAlerts(result.alerts)).toEqual([
      expect.objectContaining({ kind: 'beyond-column-72', state: { changeSet: 1, side: 'before' }, lines: 2, firstLine: 4 }),
    ]);
    expect(result.alerts[0]!.message).toBe('Avant 1 : 2 lignes ont du texte au-delà de la colonne 72, ignoré par la comparaison (ligne 4, …).');
  });
});

describe('selon l’origine des états : une chaîne importée d’un dossier (ADR-0007)', () => {
  test('« Avant et Après inversés ? » n’est pas émise quand les deux états du change set sont importés : leurs noms disent lequel est l’Avant', () => {
    const result = computeNetDiff(imported(chainOf(...INVERTED_PAIR)));

    expect(inputAlerts(result.alerts)).toEqual([]);
  });

  test('un change set importé dont le relecteur a remplacé un état par collage garde l’alerte d’une paire inversée', () => {
    const pasted = computeNetDiff(chainOf(...INVERTED_PAIR));

    const result = computeNetDiff(withOrigin(imported(chainOf(...INVERTED_PAIR)), { changeSet: 2, side: 'before' }, 'pasted'));

    expect(inputAlerts(result.alerts)).toEqual(inputAlerts(pasted.alerts));
    expect(result.alerts).toEqual([expect.objectContaining({ kind: 'inverted-pair', changeSet: 2 })]);
  });

  test('« ressemble trop peu » dit qu’un change set manque peut-être, quand l’Avant qu’elle juge est importé', () => {
    const chain = chainOf(PGM0_LINES, ADD_2, OTHER, OTHER.with(6, zoneB('STOP RUN')));

    const result = computeNetDiff(withOrigin(chain, { changeSet: 2, side: 'before' }, 'imported'));

    expect(inputAlerts(result.alerts)).toEqual([
      {
        kind: 'low-resemblance',
        changeSet: 2,
        resemblance: 6 / 31,
        states: [{ changeSet: 2, side: 'before' }],
        message: "L'Avant 2 ressemble trop peu à l'Après 1 (19 % de lignes en commun) : un change set manque peut-être.",
      },
    ]);
  });

  test('« ressemble trop peu » garde son texte d’un texte collé quand l’Avant qu’elle juge est collé, même après un Après importé', () => {
    const chain = imported(chainOf(PGM0_LINES, ADD_2, OTHER, OTHER.with(6, zoneB('STOP RUN'))));

    const result = computeNetDiff(withOrigin(chain, { changeSet: 2, side: 'before' }, 'pasted'));

    expect(inputAlerts(result.alerts).map((alert) => alert.message)).toEqual([
      "L'Avant 2 ressemble trop peu à l'Après 1 (19 % de lignes en commun) : collé dans la mauvaise source, ou un change set oublié ?",
    ]);
  });

  test('un change set importé aux états identiques reste dans la chaîne, avec la note « Avant et Après identiques » à la place de l’alerte', () => {
    const result = computeNetDiff(imported(chainOf(PGM0_LINES, ADD_2, ADD_2, ADD_2)));

    expect(inputAlerts(result.alerts)).toEqual([]);
    expect(result.notes).toEqual([
      {
        kind: 'identical-change-set',
        changeSet: 2,
        states: [
          { changeSet: 2, side: 'before' },
          { changeSet: 2, side: 'after' },
        ],
        message: 'Change set 2 : Avant et Après identiques.',
      },
    ]);
    // Gardé dans la chaîne : son écart tiers est connu, et il ne change rien au diff net.
    expect(result.thirdPartyGaps).toEqual([expect.objectContaining({ afterChangeSet: 1, connected: true })]);
    expect(result.differences).toEqual(computeNetDiff(chainOf(PGM0_LINES, ADD_2)).differences);
  });

  test('une source créée vide, importée d’un Après seul de 0 octet, n’a ni alerte ni note : son Avant 1 vide est voulu', () => {
    const result = computeNetDiff(withOrigin(imported(chainOf([], [])), { changeSet: 1, side: 'before' }, 'empty'));

    expect(inputAlerts(result.alerts)).toEqual([]);
    expect(result.notes).toEqual([]);
  });

  test('le même change set collé garde son alerte « collé deux fois ? », sans note ; un seul de ses états collé aussi', () => {
    const pasted = computeNetDiff(chainOf(PGM0_LINES, ADD_2, ADD_2, ADD_2));
    const replaced = computeNetDiff(withOrigin(imported(chainOf(PGM0_LINES, ADD_2, ADD_2, ADD_2)), { changeSet: 2, side: 'after' }, 'pasted'));

    for (const result of [pasted, replaced]) {
      expect(inputAlerts(result.alerts).map((alert) => alert.message)).toEqual([
        'Change set 2 vide : son Avant et son Après sont identiques. Le même texte a-t-il été collé deux fois ?',
      ]);
      expect(result.notes).toEqual([]);
    }
  });

  describe('les alertes de contenu et celle des change sets dans le désordre restent, avec leur texte', () => {
    const shifted = (lines: readonly string[]) => lines.map((line) => line.slice(6));
    const cases = {
      'change sets dans le désordre': chainOf(...OUT_OF_ORDER),
      'tabulation et espace insécable': chainOf(PGM0_LINES, replaced(replaced(ADD_2, 9, '           MOVE ZERO	TO WS-CPT'), 21, '           DISPLAY WS-ERR')),
      'texte au-delà de la colonne 72': chainOf(PGM0_LINES, replaced(ADD_2, 9, `${zoneB('MOVE ZERO TO WS-CPT')}${' '.repeat(42)}WS-TOTAL`)),
      'copie décalée': chainOf(shifted(PGM0_LINES), shifted(ADD_2)),
    };

    for (const [what, chain] of Object.entries(cases)) {
      test(what, () => {
        const pasted = computeNetDiff(chain);

        const result = computeNetDiff(imported(chain));

        expect(inputAlerts(pasted.alerts)).not.toEqual([]);
        expect(result.alerts).toEqual(pasted.alerts);
      });
    }
  });
});

describe('relation métamorphique : la même chaîne importée plutôt que collée', () => {
  const ERRORS = ['états identiques', 'Avant d’un autre programme', 'Avant et Après inversés', 'tabulation', 'copie décalée'] as const;
  const CONTENT: readonly Alert['kind'][] = ['shifted-copy', 'beyond-column-72', 'unexpected-characters'];

  // Des change sets séparés par des écarts tiers, sur un programme d'environ 120 lignes, et des erreurs de saisie au hasard.
  test.prop([fc.integer(), fc.integer({ min: 1, max: 4 }), fc.array(fc.tuple(fc.constantFrom(...ERRORS), fc.nat()), { maxLength: 3 })])(
    'aucun texte d’alerte ne parle de collage, « inversés » n’est jamais émise, et chaque change set vide devient une note',
    (seed, n, errors) => {
      const random = seededRandom(seed);
      const states = [syntheticProgram(random, 120)];
      while (states.length < 2 * n) states.push(editProgram(random, states.at(-1)!, 1 + Math.floor(random() * 4)));
      for (const [error, at] of errors) {
        const before = 2 * (at % n);
        const after = before + 1;
        if (error === 'états identiques') states[after] = states[before]!;
        else if (error === 'Avant d’un autre programme') states[before] = syntheticProgram(random, 60);
        else if (error === 'Avant et Après inversés') [states[before], states[after]] = [states[after]!, states[before]!];
        else if (error === 'tabulation') states[before] = states[before]!.map((line, i) => (i === 3 ? `	${line.trimStart()}` : line));
        else states[after] = states[after]!.map((line) => line.slice(6));
      }
      const pasted = computeNetDiff(chainOf(...states));

      const result = computeNetDiff(imported(chainOf(...states)));

      for (const { message } of [...result.alerts, ...result.notes]) expect(message).not.toMatch(/coll(é|age)/i);
      expect(result.alerts.map((alert) => alert.kind)).not.toContain('inverted-pair');
      const changeSetsOf = (alerts: readonly Alert[], kind: Alert['kind']) => alerts.flatMap((alert) => (alert.kind === kind && 'changeSet' in alert ? [alert.changeSet] : []));
      expect(result.notes.map((note) => note.changeSet)).toEqual(changeSetsOf(pasted.alerts, 'empty-change-set'));
      expect(changeSetsOf(result.alerts, 'empty-change-set')).toEqual([]);
      expect(changeSetsOf(result.alerts, 'low-resemblance')).toEqual(changeSetsOf(pasted.alerts, 'low-resemblance'));
      const content = (alerts: readonly Alert[]) => alerts.filter((alert) => CONTENT.includes(alert.kind));
      expect(content(result.alerts)).toEqual(content(pasted.alerts));
    },
  );
});
