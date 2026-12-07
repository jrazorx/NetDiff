// Oracle hors CI : la taille et la position des différences de NetDiff, comparées à celles de
// `git diff --histogram` (git 2.54 ou ultérieur, qui intègre le re-diff après glissement, e417277)
// sur un corpus fixe. Lancer `npm run test:oracle` ; sans git assez récent, le test est ignoré.
// Avec « Ignorer les espaces », la référence est `git diff --histogram -w`, qui place lui aussi une
// différence d'après l'indentation réelle de ses lignes (cas pb1 de la spec v1.1).
//
// NetDiff met de côté le début et la fin communs des deux textes avant histogram, comme JGit et
// imara-diff, et non comme git. Sur des lignes très répétitives, histogram voit alors une région plus
// petite, où une ligne peut descendre sous le seuil de 64 occurrences et servir d'ancre, et une
// différence peut glisser autrement : quelques différences y sont donc tolérées.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { computeNetDiff, type ComparisonOptions } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';
import { oracleCorpus, type OraclePair } from './corpus.ts';

/** Une différence réduite à ses deux plages, comme un bloc de `git diff -U0`. */
interface Hunk {
  readonly base: readonly [number, number];
  readonly after: readonly [number, number];
}

function gitVersion(): readonly number[] | null {
  const result = spawnSync('git', ['--version'], { encoding: 'utf8' });
  const match = /git version (\d+)\.(\d+)/.exec(result.stdout ?? '');
  return match ? [Number(match[1]), Number(match[2])] : null;
}

const version = gitVersion();
const gitIsRecent = version !== null && (version[0]! > 2 || (version[0] === 2 && version[1]! >= 54));

const workDir = gitIsRecent ? mkdtempSync(join(tmpdir(), 'netdiff-oracle-')) : '';
afterAll(() => {
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

/**
 * Les blocs de git sur les lignes entières, ou sur leurs clés (colonnes 7 et suivantes) si `keysOnly`.
 * Avec `ignoreAllSpace`, git compare les lignes sans aucun blanc (`-w`).
 */
function gitHunks(pair: OraclePair, keysOnly = false, ignoreAllSpace = false): Hunk[] {
  const lines = (side: readonly string[]) => (keysOnly ? side.map((line) => line.slice(6)) : side);
  writeFileSync(join(workDir, 'avant'), text(lines(pair.before)));
  writeFileSync(join(workDir, 'apres'), text(lines(pair.after)));
  const result = spawnSync(
    'git',
    ['-c', 'core.autocrlf=false', '-c', 'diff.indentHeuristic=true', 'diff', '--no-index', '--no-color', '--no-ext-diff', '--histogram', '-U0', ...(ignoreAllSpace ? ['-w'] : []), 'avant', 'apres'],
    { cwd: workDir, encoding: 'utf8' },
  );
  if (result.status !== 0 && result.status !== 1) throw new Error(`git diff a échoué : ${result.stderr}`);
  const hunks: Hunk[] = [];
  for (const match of result.stdout.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const range = (line: string, count: string | undefined): [number, number] => {
      const length = count === undefined ? 1 : Number(count);
      // Un bloc vide commence après la ligne indiquée ; sinon, à la ligne indiquée (numérotée à partir de 1).
      const start = length === 0 ? Number(line) : Number(line) - 1;
      return [start, start + length];
    };
    hunks.push({ base: range(match[1]!, match[2]), after: range(match[3]!, match[4]) });
  }
  return hunks;
}

function netDiffHunks(pair: OraclePair, options?: ComparisonOptions): Hunk[] {
  const { differences } = computeNetDiff({ changeSets: [{ before: text(pair.before), after: text(pair.after) }] }, options);
  return differences.map((d) => ({ base: [d.base.start, d.base.end], after: [d.after.start, d.after.end] }));
}

const size = (hunks: readonly Hunk[]) =>
  hunks.reduce((total, h) => total + (h.base[1] - h.base[0]) + (h.after[1] - h.after[0]), 0);

describe.skipIf(!gitIsRecent)(`oracle git diff --histogram (git ${version?.join('.') ?? 'absent'})`, () => {
  const corpus = oracleCorpus();
  const results = corpus.map((pair) => {
    const git = gitHunks(pair);
    const gitOnKeys = gitHunks(pair, true);
    const ours = netDiffHunks(pair);
    return {
      pair,
      git,
      gitOnKeys,
      ours,
      same: JSON.stringify(git) === JSON.stringify(ours),
      sameSize: size(git) === size(ours),
    };
  });

  test('résumé : différences identiques, même taille, par famille', () => {
    const families = [...new Set(corpus.map((pair) => pair.family))];
    const rows = families.map((family) => {
      const rowsOfFamily = results.filter((r) => r.pair.family === family);
      return {
        famille: family,
        paires: rowsOfFamily.length,
        'différences identiques': rowsOfFamily.filter((r) => r.same).length,
        'même taille': rowsOfFamily.filter((r) => r.sameSize).length,
        'NetDiff plus petit': rowsOfFamily.filter((r) => size(r.ours) < size(r.git)).length,
        'NetDiff plus grand': rowsOfFamily.filter((r) => size(r.ours) > size(r.git)).length,
        'identiques à git sur les clés': rowsOfFamily.filter((r) => JSON.stringify(r.gitOnKeys) === JSON.stringify(r.ours)).length,
      };
    });
    console.table(rows);
    for (const r of results.filter((r) => !r.same).slice(0, 10)) {
      console.log(`≠ ${r.pair.name}\n  git     ${JSON.stringify(r.git)}\n  NetDiff ${JSON.stringify(r.ours)}`);
    }
    expect(results.length).toBe(corpus.length);
  });

  test('les cas de référence donnent exactement les différences de git', () => {
    const references = results.filter((r) => r.pair.family === 'référence');
    for (const r of references) expect(r.ours, r.pair.name).toEqual(r.git);
  });

  test('avec « Ignorer les espaces », les cas de référence donnent exactement les différences de git diff -w', () => {
    // git -w ignore aussi les blancs des littéraux : aucun cas de référence n'en change.
    const ignoreSpaces: ComparisonOptions = { ignoreWhitespace: true, ignoreCase: false };
    for (const r of results.filter((r) => r.pair.family === 'référence')) {
      expect(netDiffHunks(r.pair, ignoreSpaces), r.pair.name).toEqual(gitHunks(r.pair, false, true));
    }
  });

  test('sur les éditions réalistes et les grandes sources, les différences sont celles de git', () => {
    const realistic = results.filter((r) => r.pair.family === 'éditions réalistes' || r.pair.family === 'grandes sources');
    for (const r of realistic) expect(r.ours, r.pair.name).toEqual(r.git);
  });

  test('sur des lignes très répétitives, les différences sont celles de git au moins 9 fois sur 10', () => {
    const repetitive = results.filter((r) => r.pair.family === 'lignes répétitives');
    expect(repetitive.filter((r) => r.same).length / repetitive.length).toBeGreaterThanOrEqual(0.9);
  });

  test('hors des lignes très répétitives, git appliqué aux clés de ligne (colonnes 7 et suivantes) donne exactement les différences de NetDiff', () => {
    for (const r of results.filter((r) => r.pair.family !== 'lignes répétitives')) expect(r.ours, r.pair.name).toEqual(r.gitOnKeys);
  });
});
