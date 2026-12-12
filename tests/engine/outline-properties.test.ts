// Propriétés de l'outline de chaque côté du diff net et de ses repères : sur les chaînes du générateur à
// modèle, et sur des sources faites d'en-têtes de toutes sortes, dans n'importe quel ordre, valides ou non. En cas d'échec,
// fast-check affiche `seed` et `path` : les passer à `fc.configureGlobal` rejoue le contre-exemple.

import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import { computeNetDiff, deepestNode, placeOn, type NetDiff, type Outline } from '../../src/engine/index.ts';
import { chainScript, runModel } from '../cobol/chain-model.ts';
import { text } from '../cobol/pgm0.ts';

/** Vérifie qu'une outline de `length` lignes est dans l'ordre du texte, et que ses portées sont emboîtées ou disjointes. */
function expectWellFormed(outline: Outline, length: number): void {
  outline.forEach((node, index) => {
    expect(node.line, 'une portée commence à son en-tête et n’est jamais vide').toBeLessThan(node.end);
    expect(node.end).toBeLessThanOrEqual(length);
    if (index > 0) expect(node.line, 'les nœuds sont dans l’ordre du texte').toBeGreaterThan(outline[index - 1]!.line);
    if (node.parent !== null) {
      const parent = outline[node.parent]!;
      expect(node.parent, 'un parent précède ses enfants').toBeLessThan(index);
      expect(node.line, 'un enfant est dans la portée de son parent').toBeGreaterThan(parent.line);
      expect(node.end).toBeLessThanOrEqual(parent.end);
    }
  });
  for (const a of outline) {
    for (const b of outline) {
      const disjoint = a.end <= b.line || b.end <= a.line;
      const nested = (a.line <= b.line && b.end <= a.end) || (b.line <= a.line && a.end <= b.end);
      expect(disjoint || nested, 'deux portées sont emboîtées ou disjointes').toBe(true);
    }
  }
}

/** Des lignes d'en-tête de toutes sortes, des lignes de code et des commentaires : de quoi faire n'importe quelle source. */
const LINES = [
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMFIC.',
  '       ENVIRONMENT DIVISION.',
  '       CONFIGURATION SECTION.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  WS-CPT PIC 9(4).',
  '       PROCEDURE DIVISION.',
  '       DECLARATIVES.',
  '       ERR-FIC SECTION.',
  '       END DECLARATIVES.',
  '       TRAITEMENT SECTION.',
  '       1000-INIT.',
  '       2000-TRAITER.',
  '           ADD 1 TO WS-CPT.',
  '      * 3000-CONTROLER.',
  '',
];

/**
 * Vérifie que chaque ligne d'une source de `length` lignes a au plus un nœud le plus profond : les nœuds qui la
 * contiennent descendent chacun du précédent, et c'est le dernier que rend la lecture ; aucun, s'il n'y en a pas.
 */
function expectOneDeepestNode(outline: Outline, length: number): void {
  for (let line = 0; line < length; line++) {
    const containing = outline.flatMap((node, index) => (node.line <= line && line < node.end ? [index] : []));
    containing.slice(1).forEach((node, k) => {
      let ancestor = outline[node]!.parent;
      while (ancestor !== null && ancestor !== containing[k]) ancestor = outline[ancestor]!.parent;
      expect(ancestor, `ligne ${line} : les nœuds qui la contiennent descendent l’un de l’autre`).toBe(containing[k]);
    });
    expect(deepestNode(outline, line), `ligne ${line}`).toBe(containing.at(-1) ?? null);
  }
}

/**
 * Vérifie que, du côté `side`, aucun nœud sans repère n'a de ligne touchée : une ligne d'une différence, ou la
 * place d'une différence qui n'a aucune ligne de ce côté.
 */
function expectUnmarkedUntouched(result: NetDiff, side: 'base' | 'after'): void {
  const outline = side === 'base' ? result.outlines.reconstructedBase : result.outlines.after;
  const touched = result.differences.flatMap((difference, index) => {
    const { start, end } = difference[side];
    const place = placeOn(result, side, { difference: index });
    return start < end ? Array.from({ length: end - start }, (_, k) => start + k) : place === null ? [] : [place];
  });
  for (const node of outline.filter(({ mark }) => mark === null)) {
    expect(
      touched.filter((line) => node.line <= line && line < node.end),
      `${node.label} : un nœud sans repère n’a aucune ligne touchée`,
    ).toEqual([]);
  }
}

describe('sur toute chaîne', () => {
  test.prop([chainScript()])('l’outline de chaque côté est dans l’ordre du texte, ses portées emboîtées ou disjointes', (script) => {
    const result = computeNetDiff(runModel(script).chain);

    expectWellFormed(result.outlines.reconstructedBase, result.reconstructedBase.length);
    expectWellFormed(result.outlines.after, result.after.length);
  });

  test.prop([chainScript()])('chaque ligne de chaque côté a au plus un nœud le plus profond', (script) => {
    const result = computeNetDiff(runModel(script).chain);

    expectOneDeepestNode(result.outlines.reconstructedBase, result.reconstructedBase.length);
    expectOneDeepestNode(result.outlines.after, result.after.length);
  });
});

describe('les repères, sur toute chaîne', () => {
  test.prop([chainScript(), fc.boolean()])('de chaque côté, un nœud sans repère n’a aucune ligne touchée', (script, overlaps) => {
    const result = computeNetDiff(runModel(script, { overlaps }).chain);

    expectUnmarkedUntouched(result, 'base');
    expectUnmarkedUntouched(result, 'after');
  });

  test.prop([chainScript(), fc.boolean()])(
    'si tous les écarts tiers sont vides, l’outline et ses repères sont ceux du diff de l’Avant 1 vers l’Après n',
    (script, overlaps) => {
      const model = runModel(script, { overlaps, emptyGaps: true });

      const result = computeNetDiff(model.chain);

      const direct = computeNetDiff({ changeSets: [{ before: text(model.states[0]!), after: text(model.states.at(-1)!) }] });
      expect(result.outlines).toEqual(direct.outlines);
    },
  );
});

describe('sur toute source', () => {
  test.prop([fc.array(fc.constantFrom(...LINES), { maxLength: 40 })])(
    'l’outline est dans l’ordre du texte, ses portées emboîtées ou disjointes, quel que soit l’ordre des en-têtes',
    (lines) => {
      const result = computeNetDiff({ changeSets: [{ before: '', after: text(lines) }] });

      expectWellFormed(result.outlines.after, result.after.length);
    },
  );

  test.prop([fc.array(fc.constantFrom(...LINES), { maxLength: 40 })])(
    'chaque ligne a au plus un nœud le plus profond, quel que soit l’ordre des en-têtes',
    (lines) => {
      const result = computeNetDiff({ changeSets: [{ before: '', after: text(lines) }] });

      expectOneDeepestNode(result.outlines.after, result.after.length);
    },
  );
});
