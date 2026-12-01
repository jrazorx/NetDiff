// Propriétés du diff net, sur des chaînes produites par le générateur à modèle, qui connaît la vérité
// (spec, « Testing Decisions » ; recherche sur l'algorithme, §3.2). En cas d'échec, fast-check affiche
// `seed` et `path` : les passer à `fc.configureGlobal` rejoue le contre-exemple.

import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import { computeNetDiff, type Chain, type NetDiff } from '../../src/engine/index.ts';
import { chainScript, mergedConnected, runModel } from '../cobol/chain-model.ts';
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

/**
 * La base, sans l'ordre indécidable du piège 2 (lignes toutes distinctes) : chaque suite de lignes que le Work
 * Item a supprimées ou qu'un tiers a insérées, dès qu'elle compte une ligne supprimée par le Work Item, y
 * devient deux parties, ses lignes non tierces dans l'ordre, puis l'ensemble trié de ses lignes tierces.
 * Toute autre ligne garde sa place.
 */
function undecidableOrder(states: readonly (readonly string[])[]): (base: readonly string[]) => string[][] {
  const removedByWorkItem = new Set<string>();
  const insertedByThirdParty = new Set<string>();
  for (let i = 0; i + 1 < states.length; i++) {
    const [current, next] = [new Set(states[i]), new Set(states[i + 1])];
    // L'état 2k - 2 est l'Avant k : de lui à l'état suivant, le change set k du Work Item ; de l'Après k à l'Avant k + 1, l'écart tiers k.
    if (i % 2 === 0) for (const line of current) if (!next.has(line)) removedByWorkItem.add(line);
    if (i % 2 === 1) for (const line of next) if (!current.has(line)) insertedByThirdParty.add(line);
  }
  return (base) => {
    const parts: string[][] = [];
    let run: string[] = [];
    const close = () => {
      if (run.some((line) => removedByWorkItem.has(line))) {
        parts.push(run.filter((line) => !insertedByThirdParty.has(line)), run.filter((line) => insertedByThirdParty.has(line)).sort());
      } else if (run.length > 0) {
        parts.push(run);
      }
      run = [];
    };
    for (const line of base) {
      if (removedByWorkItem.has(line) || insertedByThirdParty.has(line)) run.push(line);
      else {
        close();
        parts.push([line]);
      }
    }
    close();
    return parts;
  };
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
    // Inséré à la place `at`, de 0 (avant le change set 1, sur son Avant) à n (après le dernier, sur son Après).
    const at = position % (changeSets.length + 1);
    const state = at === 0 ? changeSets[0]!.before : changeSets[at - 1]!.after;
    const withEmpty: Chain = { changeSets: changeSets.toSpliced(at, 0, { before: state, after: state }) };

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
    const shift = ({ start, end }: { start: number; end: number }) => ({ start: start + prefix.length, end: end + prefix.length });

    const result = computeNetDiff(prefixed);

    expect(result.reconstructedBase).toEqual(prefixedLines(original.reconstructedBase));
    expect(result.differences).toEqual(original.differences.map((d) => ({ ...d, base: shift(d.base), after: shift(d.after) })));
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
    'fusionner deux change sets connectés en un seul ne change pas la base, à l’ordre près des lignes tierces posées là où le Work Item a supprimé des lignes',
    (script, overlaps, position) => {
      fc.pre(script.transitions.length >= 3);
      const { model, merged } = mergedConnected(script, position, { distinct: true, overlaps });

      // Mêmes lignes, dans le même ordre, sauf (recherche, piège 2) l'ordre d'une ligne qu'un tiers insère là
      // où le Work Item a supprimé des lignes, par rapport à elles : il dépend de la place de la remplaçante, au
      // début de la modification qui l'écrit, et une fois fusionnés les deux change sets, cette modification
      // n'est plus la même. Ces lignes ne sont alors comparées qu'en ensemble, dans chaque suite où elles se
      // côtoient. Avec des lignes répétitives, la fusion peut aussi changer l'attribution : c'est une métrique
      // (net-diff-metrics.test.ts).
      const order = undecidableOrder(model.states);
      expect(order(computeNetDiff(merged).reconstructedBase)).toEqual(order(computeNetDiff(model.chain).reconstructedBase));
    },
  );
});
