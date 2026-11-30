// Le calcul du diff net d'une chaîne (ADR-0003) :
// 1. chaque état de la chaîne est comparé au suivant, et le weave attribue chaque ligne ;
// 2. la base reconstituée en est tirée ;
// 3. le diff affiché est un diff ligne à ligne direct de la base reconstituée vers l'Après n.

import { KeyTable, type PreparedText } from './diff-side';
import type { Chain, NetDiff } from './index';
import { diffPrepared, differencesOf } from './line-diff';
import { ALIVE, isWorkItem, Weave } from './weave';

export function computeNetDiff(chain: Chain): NetDiff {
  const states = chain.changeSets.flatMap((changeSet) => [changeSet.before, changeSet.after]);
  if (states.length === 0) return { reconstructedBase: [], after: [], differences: [] };

  const table = new KeyTable();
  let lines = splitLines(states[0]!);
  let current = table.prepare(lines);
  const weave = new Weave(current.ids, lines);
  const last = states.length - 1;

  for (let transition = 1; transition <= last; transition++) {
    lines = splitLines(states[transition]!);
    const next = table.prepare(lines);
    const changes = diffPrepared(current, next, table.size);
    weave.apply(transition, changes, next.ids, lines, transition < last);
    current = next;
  }

  const base = reconstructedBase(weave);
  const basePrepared: PreparedText = { ids: base.ids, indents: table.indentsOf(base.ids) };
  const { removed, added } = diffPrepared(basePrepared, current, table.size);
  return { reconstructedBase: base.lines, after: lines, differences: differencesOf(removed, added) };
}

/** Les lignes venues d'Avant 1 ou d'un écart tiers, qu'aucun écart tiers n'a supprimées, dans l'ordre du weave. */
function reconstructedBase(weave: Weave): { lines: string[]; ids: Int32Array } {
  const lines: string[] = [];
  const ids: number[] = [];
  for (const line of weave.order) {
    const killer = weave.killerOf(line);
    if (isWorkItem(weave.originOf(line))) continue;
    if (killer !== ALIVE && !isWorkItem(killer)) continue;
    lines.push(weave.rawOf(line));
    ids.push(weave.keyOf(line));
  }
  return { lines, ids: Int32Array.from(ids) };
}

/** Les lignes d'un texte collé, sans leurs fins de ligne CRLF ou LF ; une fin de ligne finale n'ajoute pas de ligne. */
export function splitLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}
