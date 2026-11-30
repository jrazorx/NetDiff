// Le calcul du diff net d'une chaîne (ADR-0003) :
// 1. chaque état de la chaîne est comparé au suivant, et le weave attribue chaque ligne ;
// 2. la base reconstituée en est tirée ;
// 3. le diff affiché est un diff ligne à ligne direct de la base reconstituée vers l'Après n.
// Une chaîne incomplète s'arrête au dernier change set complet.

import { lexSource } from '../cobol-lexer';
import { KeyTable, type PreparedText } from './diff-side';
import type { Alert, Chain, ChangeSet, ComparisonOptions, IncompleteChain, NetDiff, Overlap, ThirdPartyGap } from './index';
import { diffPrepared, differencesOf, sameIds, type LineChanges } from './line-diff';
import { NO_TOGGLES } from './line-key';
import { linePairs } from './line-pairs';
import { OverlapDetector } from './overlaps';
import { detectName } from './source-name';
import { ALIVE, BEFORE_1, changeSetOf, isWorkItem, Weave } from './weave';

export function computeNetDiff(chain: Chain, options: ComparisonOptions = NO_TOGGLES): NetDiff {
  const { changeSets } = chain;
  let complete = 0;
  while (complete < changeSets.length && isComplete(changeSets[complete]!)) complete++;

  // Une seule table, donc une seule clé de comparaison, pour tout le calcul (ADR-0003).
  const table = new KeyTable(options);
  const net = complete > 0 ? attributedNetDiff(changeSets.slice(0, complete) as CompleteChangeSet[], table) : null;
  const thirdPartyGaps: (ThirdPartyGap | null)[] = net ? [...net.thirdPartyGaps] : [];
  for (let gap = Math.max(complete, 1); gap < changeSets.length; gap++) {
    thirdPartyGaps.push(gapOutsideNetDiff(gap, changeSets[gap - 1]!.after, changeSets[gap]!.before, table, net));
  }
  const reconstructedBase = net?.reconstructedBase ?? [];
  const after = net?.after ?? [];
  const differences = net?.differences ?? [];
  const tokens = tokensOf(reconstructedBase, after);
  return {
    reconstructedBase,
    after,
    differences,
    thirdPartyGaps,
    overlaps: net?.overlaps ?? [],
    alerts: net?.alerts ?? [],
    incomplete: complete < changeSets.length ? incompleteChain(complete + 1) : null,
    tokens,
    pairs: linePairs(
      differences,
      { lines: reconstructedBase, tokens: tokens.reconstructedBase },
      { lines: after, tokens: tokens.after },
      options,
    ),
    names: changeSets.map(({ before, after }) => ({ before: nameOf(before), after: nameOf(after) })),
  };
}

function nameOf(text: string | undefined): string | null {
  return text === undefined ? null : detectName(text);
}

/** Les jetons de coloration des deux côtés affichés, chacun analysé sur son propre texte. */
function tokensOf(reconstructedBase: readonly string[], after: readonly string[]): NetDiff['tokens'] {
  return { reconstructedBase: lexSource(reconstructedBase), after: lexSource(after) };
}

interface CompleteChangeSet {
  readonly before: string;
  readonly after: string;
}

function isComplete(changeSet: ChangeSet): changeSet is CompleteChangeSet {
  return changeSet.before !== undefined && changeSet.after !== undefined;
}

interface AttributedNetDiff {
  readonly reconstructedBase: readonly string[];
  readonly after: readonly string[];
  readonly differences: NetDiff['differences'];
  readonly overlaps: readonly Overlap[];
  readonly thirdPartyGaps: readonly ThirdPartyGap[];
  readonly alerts: readonly Alert[];
  /** L'Après du dernier change set, préparé, et son texte. */
  readonly lastAfter: PreparedText;
  readonly lastAfterText: string;
}

/** Le diff net d'une chaîne complète d'au moins un change set. */
function attributedNetDiff(changeSets: readonly CompleteChangeSet[], table: KeyTable): AttributedNetDiff {
  const states = changeSets.flatMap((changeSet) => [changeSet.before, changeSet.after]);
  let lines = splitLines(states[0]!);
  let current = table.prepare(lines);
  const weave = new Weave(current.ids, lines);
  const overlaps = new OverlapDetector(weave);
  const last = states.length - 1;
  const thirdPartyGaps: ThirdPartyGap[] = [];
  const alerts: Alert[] = [];
  // L'Avant du dernier change set, et son diff vers l'Après.
  let lastBefore = current;
  let lastChanges: LineChanges | null = null;

  for (let transition = 1; transition <= last; transition++) {
    // Un texte identique au précédent (un Après et l'Avant suivant, ou un change set vide) n'est ni
    // découpé ni préparé une seconde fois : on garde celui du précédent, et rien ne change.
    const identical = states[transition] === states[transition - 1];
    const next = identical ? current : table.prepare((lines = splitLines(states[transition]!)));
    const changes = identical ? unchanged(current.ids.length) : diffPrepared(current, next, table.size);
    if (transition === last) {
      lastBefore = current;
      lastChanges = changes;
    }
    if (!isWorkItem(transition)) thirdPartyGaps.push(thirdPartyGap(transition / 2, changes));
    if (!identical) {
      const before = weave.alive;
      const moved = weave.apply(transition, changes, { ids: next.ids, lines }, table, transition < last);
      overlaps.observe(transition, before, changes, weave.alive);
      if (moved.moved > 0) alerts.push(movedWorkItemCodeAlert(transition / 2, moved.moved, moved.reattributed));
    }
    current = next;
  }

  const base = reconstructedBase(weave, lastRunStart(thirdPartyGaps, changeSets.length));
  // Quand la base reconstituée est l'Avant du dernier change set (toujours pour un seul change set),
  // le diff net est le diff de ce change set, déjà calculé.
  const { removed, added } =
    lastChanges && sameIds(base.ids, lastBefore.ids)
      ? lastChanges
      : diffPrepared({ ids: base.ids, indents: table.indentsOf(base.ids) }, current, table.size);
  const differences = differencesOf(removed, added);
  return {
    reconstructedBase: base.lines,
    after: lines,
    differences,
    overlaps: overlaps.overlaps(base.weaveLines, differences),
    thirdPartyGaps,
    alerts,
    lastAfter: current,
    lastAfterText: states[last]!,
  };
}

/** Un écart tiers hors de la partie complète de la chaîne : connu si ses deux textes sont collés. */
function gapOutsideNetDiff(
  gap: number,
  after: string | undefined,
  before: string | undefined,
  table: KeyTable,
  net: AttributedNetDiff | null,
): ThirdPartyGap | null {
  if (after === undefined || before === undefined) return null;
  const prepare = (text: string) => (net && text === net.lastAfterText ? net.lastAfter : table.prepare(splitLines(text)));
  const afterText = prepare(after);
  const beforeText = before === after ? afterText : prepare(before);
  return thirdPartyGap(gap, diffPrepared(afterText, beforeText, table.size));
}

function incompleteChain(changeSet: number): IncompleteChain {
  const lastCompleteChangeSet = changeSet - 1;
  const message =
    lastCompleteChangeSet === 0
      ? `Change set ${changeSet} incomplet : pas encore de diff net`
      : `Change set ${changeSet} incomplet : ce diff net s'arrête à l'Après ${lastCompleteChangeSet}`;
  return { changeSet, lastCompleteChangeSet, message };
}

/** Le diff d'un texte vers lui-même. */
function unchanged(length: number): LineChanges {
  return { removed: new Uint8Array(length), added: new Uint8Array(length) };
}

function thirdPartyGap(afterChangeSet: number, changes: LineChanges): ThirdPartyGap {
  const added = countOnes(changes.added);
  const removed = countOnes(changes.removed);
  const connected = added === 0 && removed === 0;
  const summary = connected ? 'connectés' : `+${added} / −${removed}`;
  return { afterChangeSet, added, removed, connected, summary, differences: differencesOf(changes.removed, changes.added) };
}

function countOnes(flags: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < flags.length; i++) count += flags[i]!;
  return count;
}

function movedWorkItemCodeAlert(gap: number, lines: number, reattributed: number): Alert {
  const repeated = lines - reattributed;
  const message =
    `Code du Work Item déplacé par un tiers entre les change sets ${gap} et ${gap + 1} (${count(lines, 'ligne')})` +
    (repeated > 0
      ? ` : ${count(repeated, 'ligne répétée', 'lignes répétées')} dans la source, montrée${repeated > 1 ? 's' : ''} comme du contexte tiers`
      : '');
  return { kind: 'moved-work-item-code', gap, lines, reattributed, message };
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n > 1 ? many : one}`;
}

/**
 * Le premier des derniers change sets de la chaîne, connectés entre eux : ils comptent ensemble comme
 * le dernier change set, puisque des change sets connectés peuvent aussi être collés en une seule paire.
 */
function lastRunStart(thirdPartyGaps: readonly ThirdPartyGap[], changeSetCount: number): number {
  let start = changeSetCount;
  while (start > 1 && thirdPartyGaps[start - 2]!.connected) start--;
  return start;
}

/**
 * La base reconstituée, dans l'ordre du weave : les lignes venues d'Avant 1 ou d'un écart tiers,
 * qu'aucun écart tiers n'a supprimées. Sauf (R10) une ligne tierce écrite sur du code du Work Item, puis
 * supprimée par un change set du Work Item autre que le dernier : elle n'aurait pas existé si le Work
 * Item avait livré une seule fois, et un ping-pong garderait sinon dans la base toutes ses versions tierces.
 */
function reconstructedBase(weave: Weave, lastChangeSet: number): { lines: string[]; ids: Int32Array; weaveLines: Int32Array } {
  const lines: string[] = [];
  const ids: number[] = [];
  const weaveLines: number[] = [];
  for (const line of weave.order) {
    const origin = weave.originOf(line);
    const killer = weave.killerOf(line);
    if (isWorkItem(origin)) continue;
    if (killer !== ALIVE && !isWorkItem(killer)) continue;
    if (killer !== ALIVE && origin !== BEFORE_1 && weave.isOverWorkItem(line) && changeSetOf(killer) < lastChangeSet) continue;
    lines.push(weave.rawOf(line));
    ids.push(weave.keyOf(line));
    weaveLines.push(line);
  }
  return { lines, ids: Int32Array.from(ids), weaveLines: Int32Array.from(weaveLines) };
}

/** Les lignes d'un texte collé, sans leurs fins de ligne CRLF ou LF ; une fin de ligne finale n'ajoute pas de ligne. */
export function splitLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}
