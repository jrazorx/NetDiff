// Propriétés du diff net, sur des chaînes produites par le générateur à modèle, qui connaît la vérité
// (spec, « Testing Decisions » ; recherche sur l'algorithme, §3.2). En cas d'échec, fast-check affiche
// `seed` et `path` : les passer à `fc.configureGlobal` rejoue le contre-exemple.

import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import { computeNetDiff, type Chain, type NetDiff } from '../../src/engine/index.ts';
import { chainScript, runModel } from '../cobol/chain-model.ts';
import { seededRandom } from '../cobol/synthetic.ts';
import { expectValidDiff } from './diff-checks.ts';

/** Les lignes ajoutées du diff net (`+`), dans l'ordre. */
function added(netDiff: NetDiff): string[] {
  return netDiff.differences.flatMap((d) => netDiff.after.slice(d.after.start, d.after.end));
}

/** Les lignes supprimées du diff net (`-`), dans l'ordre. */
function removed(netDiff: NetDiff): string[] {
  return netDiff.differences.flatMap((d) => netDiff.reconstructedBase.slice(d.base.start, d.base.end));
}

/** Les colonnes 7 à 72 d'une ligne, sans blancs de fin. */
function key(line: string): string {
  return line.slice(6, 72).trimEnd();
}

/** Ce qui compte dans un diff net : la base en clés de ligne et les différences. */
function essence(netDiff: NetDiff) {
  return { base: netDiff.reconstructedBase.map(key), differences: netDiff.differences };
}

function text(lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join('');
}

/**
 * Les bruits cosmétiques d'un texte collé : numéros de séquence en colonnes 1-6, marques en 73-80,
 * blancs de fin, CRLF, fin de ligne finale présente ou non.
 */
function withCosmeticNoise(lines: readonly string[], seed: number): string {
  const random = seededRandom(seed);
  const noisy = lines.map((line, i) => {
    const sequence = random() < 0.5 ? String((i + 1) * 100).padStart(6, '0') : line.slice(0, 6);
    let code = line.slice(6);
    const r = random();
    if (r < 0.3) code = `${code.padEnd(66)}T${String(i % 10000).padStart(4, '0')}   `;
    else if (r < 0.6) code += ' '.repeat(1 + Math.floor(random() * 20));
    return sequence + code;
  });
  const end = random() < 0.5 ? '\r\n' : '\n';
  return noisy.join(end) + (random() < 0.5 ? end : '');
}

describe('sur toute chaîne', () => {
  test.prop([chainScript(), fc.boolean()])(
    'le côté droit du diff net est l’Après du dernier change set, et le côté gauche la base reconstituée',
    (script, overlaps) => {
      const model = runModel(script, { overlaps });

      const result = computeNetDiff(model.chain);

      expect(result.after).toEqual(model.states.at(-1));
      expectValidDiff(result.reconstructedBase, result.after, result.differences);
    },
  );

  test.prop([chainScript(), fc.boolean()])(
    'si tous les écarts tiers sont vides, le diff net est le diff de l’Avant 1 vers l’Après n',
    (script, overlaps) => {
      const model = runModel(script, { overlaps, emptyGaps: true });

      const result = computeNetDiff(model.chain);

      const direct = computeNetDiff({ changeSets: [{ before: text(model.states[0]!), after: text(model.states.at(-1)!) }] });
      expect(result.reconstructedBase).toEqual(model.states[0]);
      expect(result.differences).toEqual(direct.differences);
    },
  );

  test.prop([chainScript(1)])('avec un seul change set, la base est son Avant', (script) => {
    const model = runModel(script);

    const result = computeNetDiff(model.chain);

    expect(result.reconstructedBase).toEqual(model.states[0]);
    expect(result.after).toEqual(model.states[1]);
  });

  test.prop([chainScript(), fc.boolean(), fc.nat()])('un change set vide inséré n’importe où ne change rien', (script, overlaps, position) => {
    const model = runModel(script, { overlaps });
    const { changeSets } = model.chain;
    const at = position % changeSets.length;
    const after = changeSets[at]!.after;
    const withEmpty: Chain = { changeSets: changeSets.toSpliced(at + 1, 0, { before: after, after }) };

    expect(essence(computeNetDiff(withEmpty))).toEqual(essence(computeNetDiff(model.chain)));
  });


  test.prop([chainScript(), fc.boolean(), fc.nat()])(
    'les bruits cosmétiques (colonnes 1-6 et 73-80, blancs de fin, CRLF, fin de ligne finale) ne changent rien',
    (script, overlaps, seed) => {
      const model = runModel(script, { overlaps });
      const noisy: Chain = {
        changeSets: model.chain.changeSets.map((_, k) => ({
          before: withCosmeticNoise(model.states[2 * k]!, seed + 2 * k),
          after: withCosmeticNoise(model.states[2 * k + 1]!, seed + 2 * k + 1),
        })),
      };

      const result = computeNetDiff(noisy);
      const clean = computeNetDiff(model.chain);

      expect(essence(result)).toEqual(essence(clean));
      expect(result.thirdPartyGaps.map((gap) => gap?.summary)).toEqual(clean.thirdPartyGaps.map((gap) => gap?.summary));
    },
  );
});

describe('relations métamorphiques', () => {
  test.prop([chainScript(), fc.boolean()])(
    'renommer une donnée de façon cohérente dans tous les états, à longueur constante, donne un résultat isomorphe',
    (script, overlaps) => {
      const model = runModel(script, { overlaps });
      const rename = (value: string) => value.replaceAll('WS-CLIENT', 'WS-TIERSX');
      const renamed: Chain = {
        changeSets: model.chain.changeSets.map(({ before, after }) => ({ before: rename(before!), after: rename(after!) })),
      };

      const original = computeNetDiff(model.chain);
      const result = computeNetDiff(renamed);

      expect(result.reconstructedBase).toEqual(original.reconstructedBase.map(rename));
      expect(result.differences).toEqual(original.differences);
      expect(result.thirdPartyGaps).toEqual(original.thirdPartyGaps);
    },
  );

  test.prop([chainScript(), fc.boolean()])('préfixer tous les états d’un paragraphe inchangé n’ajoute que du contexte', (script, overlaps) => {
    const model = runModel(script, { overlaps });
    const prefix = ['       0500-PREFIXE.', "           MOVE 'PREFIXE' TO WS-PREFIXE.", '      *----------------------------------------*'];
    const prefixedLines = (lines: readonly string[]) => [...prefix, ...lines];
    const prefixed: Chain = {
      changeSets: model.chain.changeSets.map((_, k) => ({
        before: text(prefixedLines(model.states[2 * k]!)),
        after: text(prefixedLines(model.states[2 * k + 1]!)),
      })),
    };
    const original = computeNetDiff(model.chain);
    // Le diff ligne à ligne lui-même ne garantit pas la relation : histogram choisit d'abord la plus
    // longue suite commune de lignes rares, et le préfixe allonge celle du début (git n'élague pas non
    // plus le début commun ; JGit, si). La relation vérifie que la chaîne n'y ajoute rien : elle vaut
    // dès que chaque diff qu'elle enchaîne, et le diff affiché, la vérifient.
    const shift = ({ start, end }: { start: number; end: number }) => ({ start: start + prefix.length, end: end + prefix.length });
    const shifted = (netDiff: NetDiff) => netDiff.differences.map((d) => ({ ...d, base: shift(d.base), after: shift(d.after) }));
    const lineDiffIsPrefixInvariant = (before: readonly string[], after: readonly string[]) => {
      const plain = computeNetDiff({ changeSets: [{ before: text(before), after: text(after) }] });
      const withPrefix = computeNetDiff({ changeSets: [{ before: text(prefixedLines(before)), after: text(prefixedLines(after)) }] });
      return JSON.stringify(withPrefix.differences) === JSON.stringify(shifted(plain));
    };
    fc.pre(model.states.every((state, i) => i === 0 || lineDiffIsPrefixInvariant(model.states[i - 1]!, state)));
    fc.pre(lineDiffIsPrefixInvariant(original.reconstructedBase, original.after));

    const result = computeNetDiff(prefixed);

    expect(result.reconstructedBase).toEqual(prefixedLines(original.reconstructedBase));
    expect(result.differences).toEqual(shifted(original));
  });
});

describe('avec des lignes toutes distinctes', () => {
  test.prop([chainScript(), fc.boolean()])(
    'l’attribution égale la vérité du générateur : la base, les ajouts du Work Item et ses suppressions',
    (script, overlaps) => {
      const model = runModel(script, { distinct: true, overlaps });

      const result = computeNetDiff(model.chain);

      expect(result.reconstructedBase).toEqual(model.base);
      expect(added(result)).toEqual(model.workItemLines);
      expect(removed(result)).toEqual(model.removedByWorkItem);
    },
  );

  test.prop([chainScript(), fc.boolean()])('aucune ligne tierce n’apparaît en ajout, même déplacée par un tiers', (script, overlaps) => {
    const model = runModel(script, { distinct: true, overlaps, moves: true });

    const result = computeNetDiff(model.chain);

    const thirdParty = new Set(model.thirdPartyLines);
    expect(added(result).filter((line) => thirdParty.has(line))).toEqual([]);
  });

  test.prop([chainScript(), fc.boolean()])('du code du Work Item déplacé par un tiers reste dans ses ajouts', (script, overlaps) => {
    const model = runModel(script, { distinct: true, overlaps, moves: true });

    const result = computeNetDiff(model.chain);

    expect(added(result)).toEqual(model.workItemLines);
  });

  test.prop([chainScript(), fc.boolean(), fc.nat()])(
    'fusionner deux change sets connectés en un seul ne change pas le contenu de la base',
    (script, overlaps, position) => {
      fc.pre(script.transitions.length >= 3);
      // L'écart tiers k (transition 2k) est vidé : les change sets k et k + 1 sont connectés.
      const k = 1 + (position % ((script.transitions.length - 1) / 2));
      const model = runModel({ ...script, transitions: script.transitions.with(2 * k - 1, []) }, { distinct: true, overlaps });
      const { changeSets } = model.chain;
      const merged: Chain = {
        changeSets: changeSets.toSpliced(k - 1, 2, { before: changeSets[k - 1]!.before, after: changeSets[k]!.after }),
      };

      // L'ordre peut changer (recherche, piège 2) : une ligne que le Work Item a remplacée et une ligne
      // qu'un tiers a insérée juste avant la remplaçante n'ont pas d'ordre décidable une fois fusionnés
      // les change sets qui disaient si la remplaçante précédait la ligne remplacée.
      const content = (netDiff: NetDiff) => netDiff.reconstructedBase.toSorted();
      expect(content(computeNetDiff(merged))).toEqual(content(computeNetDiff(model.chain)));
    },
  );
});
