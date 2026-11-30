// Le calcul du diff net d'une chaîne (ADR-0003) :
// 1. chaque état de la chaîne est comparé au suivant, et le weave attribue chaque ligne ;
// 2. la base reconstituée en est tirée ;
// 3. le diff affiché est un diff ligne à ligne direct de la base reconstituée vers l'Après n.

import { KeyTable, type PreparedText } from './diff-side';
import type { Chain, NetDiff } from './index';
import { diffPrepared, differencesOf } from './line-diff';
import { ALIVE, BEFORE_1, changeSetOf, isWorkItem, Weave } from './weave';

export function computeNetDiff(chain: Chain): NetDiff {
  const states = chain.changeSets.flatMap((changeSet) => [changeSet.before, changeSet.after]);
  if (states.length === 0) return { reconstructedBase: [], after: [], differences: [] };

  const table = new KeyTable();
  let lines = splitLines(states[0]!);
  let current = table.prepare(lines);
  const weave = new Weave(current.ids, lines);
  const last = states.length - 1;
  // Pour chaque écart tiers, à partir de 1 : vrai s'il est vide, c'est-à-dire si les change sets sont connectés.
  const connected: boolean[] = [];

  for (let transition = 1; transition <= last; transition++) {
    lines = splitLines(states[transition]!);
    const next = table.prepare(lines);
    const changes = diffPrepared(current, next, table.size);
    if (!isWorkItem(transition)) connected[transition / 2] = !changes.removed.includes(1) && !changes.added.includes(1);
    weave.apply(transition, changes, next.ids, lines, transition < last);
    current = next;
  }

  const base = reconstructedBase(weave, lastRunStart(connected, chain.changeSets.length));
  const basePrepared: PreparedText = { ids: base.ids, indents: table.indentsOf(base.ids) };
  const { removed, added } = diffPrepared(basePrepared, current, table.size);
  return { reconstructedBase: base.lines, after: lines, differences: differencesOf(removed, added) };
}

/**
 * Le premier des derniers change sets de la chaîne, connectés entre eux : ils comptent ensemble comme
 * le dernier change set, puisque des change sets connectés peuvent aussi être collés en une seule paire.
 */
function lastRunStart(connected: readonly boolean[], changeSetCount: number): number {
  let start = changeSetCount;
  while (start > 1 && connected[start - 1]) start--;
  return start;
}

/**
 * La base reconstituée, dans l'ordre du weave : les lignes venues d'Avant 1 ou d'un écart tiers,
 * qu'aucun écart tiers n'a supprimées. Sauf (R10) une ligne tierce écrite sur du code du Work Item, puis
 * supprimée par un change set du Work Item autre que le dernier : elle n'aurait pas existé si le Work
 * Item avait livré une seule fois, et un ping-pong garderait sinon dans la base toutes ses versions tierces.
 */
function reconstructedBase(weave: Weave, lastChangeSet: number): { lines: string[]; ids: Int32Array } {
  const lines: string[] = [];
  const ids: number[] = [];
  for (const line of weave.order) {
    const origin = weave.originOf(line);
    const killer = weave.killerOf(line);
    if (isWorkItem(origin)) continue;
    if (killer !== ALIVE && !isWorkItem(killer)) continue;
    if (killer !== ALIVE && origin !== BEFORE_1 && weave.isOverWorkItem(line) && changeSetOf(killer) < lastChangeSet) continue;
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
