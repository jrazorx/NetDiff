// Propriétés des chevauchements, sur des chaînes produites par le générateur à modèle, qui connaît la
// vérité (spec, « Testing Decisions » ; recherche sur l'algorithme, §3.2, I7 et I11). En cas d'échec,
// fast-check affiche `seed` et `path` : les passer à `fc.configureGlobal` rejoue le contre-exemple.

import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import { computeNetDiff, type NetDiff } from '../../src/engine/index.ts';
import { chainScript, runModel, type TrueOverlap } from '../cobol/chain-model.ts';

/** Les modifications qui font chevauchement, sans leur nature ni leur place, dans un ordre canonique. */
function events(overlaps: readonly Pick<TrueOverlap, 'kind' | 'changeSet' | 'lines' | 'replacement'>[]): string[] {
  return overlaps.map(({ kind, changeSet, lines, replacement }) => JSON.stringify([changeSet, kind, lines, replacement])).toSorted();
}

function eventsOf(netDiff: NetDiff): string[] {
  return events(netDiff.overlaps.flatMap((overlap) => overlap.events));
}

describe('chevauchements', () => {
  test.prop([chainScript(), fc.boolean()])('sans écart tiers non vide, aucun chevauchement', (script, overlaps) => {
    const model = runModel(script, { overlaps, emptyGaps: true });

    expect(computeNetDiff(model.chain).overlaps).toEqual([]);
  });

  test.prop([chainScript(), fc.boolean()])(
    'avec des lignes toutes distinctes, les chevauchements égalent la vérité du générateur',
    (script, overlaps) => {
      const model = runModel(script, { distinct: true, overlaps });

      expect(eventsOf(computeNetDiff(model.chain))).toEqual(events(model.overlaps));
    },
  );

  test.prop([chainScript(), fc.boolean()])(
    'chaque chevauchement est posé sur des lignes affichées, ou sur un bandeau entre deux rangées hors des différences',
    (script, overlaps) => {
      const model = runModel(script, { overlaps });

      const result = computeNetDiff(model.chain);

      for (const { place, difference } of result.overlaps) {
        if (place.kind === 'banner') {
          expect(difference).toBeNull();
          expect(place.lines.length).toBeGreaterThan(0);
          // Entre deux rangées : hors des différences, les lignes se correspondent une à une.
          const inside = result.differences.some(
            (d) => (place.base > d.base.start && place.base < d.base.end) || (place.after > d.after.start && place.after < d.after.end),
          );
          expect(inside).toBe(false);
          const before = result.differences.filter((d) => d.base.end <= place.base && d.after.end <= place.after);
          const shift = before.reduce((sum, d) => sum + (d.after.end - d.after.start) - (d.base.end - d.base.start), 0);
          expect(place.after).toBe(place.base + shift);
        } else {
          const lines = place.side === 'base' ? result.reconstructedBase : result.after;
          expect(place.lines.start).toBeGreaterThanOrEqual(0);
          expect(place.lines.end).toBeLessThanOrEqual(lines.length);
          expect(place.lines.end).toBeGreaterThan(place.lines.start);
          if (place.side === 'after') expect(difference).not.toBeNull();
        }
      }
    },
  );
});
