// Le calcul du diff net d'une chaîne (ADR-0003) :
// 1. chaque état de la chaîne est comparé au suivant, et le weave attribue chaque ligne ;
// 2. la base reconstituée en est tirée ;
// 3. le diff affiché est un diff ligne à ligne direct de la base reconstituée vers l'Après n.
// Une chaîne incomplète s'arrête au dernier change set complet.
// Les contrôles de saisie portent sur toute la chaîne, partie incomplète comprise.

import { lexSource } from '../cobol-lexer';
import { ChainStates, countOnes, splitLines, stateIndex } from './chain-states';
import { indentsOf, KeyTable } from './diff-side';
import type { Alert, Chain, ChangeSet, ComparisonOptions, IncompleteChain, NetDiff, Overlap, ThirdPartyGap, ThirdPartyGapLines } from './index';
import { inputChecks } from './input-checks';
import { diffPrepared, differencesOf, samePrepared, type LineChanges } from './line-diff';
import { NO_TOGGLES } from './line-key';
import { linePairs } from './line-pairs';
import { outlineOf } from './outline';
import { markOutlines } from './outline-marks';
import { OverlapDetector } from './overlaps';
import { detectName } from './source-name';
import { ALIVE, BEFORE_1, changeSetOf, isWorkItem, Weave } from './weave';

export function computeNetDiff(chain: Chain, options: ComparisonOptions = NO_TOGGLES): NetDiff {
  const { changeSets } = chain;
  let complete = 0;
  while (complete < changeSets.length && isComplete(changeSets[complete]!)) complete++;

  // Une seule table, donc une seule clé de comparaison, pour tout le calcul (ADR-0003).
  const states = new ChainStates(chain, new KeyTable(options));
  const net = complete > 0 ? attributedNetDiff(changeSets.slice(0, complete) as CompleteChangeSet[], states) : null;
  const thirdPartyGaps: (ThirdPartyGap | null)[] = net ? [...net.thirdPartyGaps] : [];
  for (let gap = Math.max(complete, 1); gap < changeSets.length; gap++) thirdPartyGaps.push(gapOutsideNetDiff(gap, states));
  const reconstructedBase = net?.reconstructedBase ?? [];
  const after = net?.after ?? [];
  const differences = net?.differences ?? [];
  const overlaps = net?.overlaps ?? [];
  const tokens = tokensOf(reconstructedBase, after);
  const checks = inputChecks(states);
  return {
    reconstructedBase,
    after,
    differences,
    thirdPartyGaps,
    overlaps,
    alerts: inChainOrder([...(net?.alerts ?? []), ...checks.alerts]),
    notes: checks.notes,
    incomplete: complete < changeSets.length ? incompleteChain(complete + 1) : null,
    tokens,
    pairs: linePairs(
      differences,
      { lines: reconstructedBase, tokens: tokens.reconstructedBase },
      { lines: after, tokens: tokens.after },
      options,
    ),
    outlines: markOutlines(
      { reconstructedBase: outlineOf(reconstructedBase, tokens.reconstructedBase), after: outlineOf(after, tokens.after) },
      { differences, overlaps },
    ),
    names: changeSets.map(({ before, after }) => ({ before: nameOf(before), after: nameOf(after) })),
  };
}

/** Les lignes et les jetons de coloration du diff d'un écart tiers, de l'Après `after` d'un change set vers l'Avant `nextBefore` du suivant. */
export function thirdPartyGapLines(after: string, nextBefore: string): ThirdPartyGapLines {
  const base = splitLines(after);
  const next = splitLines(nextBefore);
  return { base, after: next, tokens: { base: lexSource(base), after: lexSource(next) } };
}

/** Les alertes dans l'ordre de la chaîne : celui du premier état de chacune. */
function inChainOrder(alerts: Alert[]): Alert[] {
  return alerts.sort((a, b) => stateIndex(a.states[0]!) - stateIndex(b.states[0]!));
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
}

/**
 * Le diff net d'une chaîne complète d'au moins un change set : les premiers change sets de `states`.
 * Chaque état y est préparé, et le diff de chaque transition retenu.
 */
function attributedNetDiff(changeSets: readonly CompleteChangeSet[], states: ChainStates): AttributedNetDiff {
  const { table } = states;
  const texts = changeSets.flatMap((changeSet) => [changeSet.before, changeSet.after]);
  let lines = splitLines(texts[0]!);
  let current = table.prepare(lines);
  states.remember(0, current);
  const weave = new Weave(current.ids, lines);
  const overlaps = new OverlapDetector(weave);
  const last = texts.length - 1;
  const thirdPartyGaps: ThirdPartyGap[] = [];
  const alerts: Alert[] = [];
  // L'Avant du dernier change set, et son diff vers l'Après.
  let lastBefore = current;
  let lastChanges: LineChanges | null = null;

  for (let transition = 1; transition <= last; transition++) {
    // Un texte identique au précédent (un Après et l'Avant suivant, ou un change set vide) n'est ni
    // découpé ni préparé une seconde fois : on garde celui du précédent, et rien ne change.
    const identical = texts[transition] === texts[transition - 1];
    const next = identical ? current : table.prepare((lines = splitLines(texts[transition]!)));
    states.remember(transition, next);
    const changes = identical ? unchanged(current.ids.length) : diffPrepared(current, next, table.size);
    states.rememberSize(transition - 1, transition, changes);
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
  // La base est préparée sur ses propres lignes : avec un toggle, une ligne de la base peut avoir la clé de
  // comparaison d'une ligne de l'Avant du dernier change set sans en avoir l'indentation.
  const prepared = { ids: base.ids, indents: indentsOf(base.lines) };
  // Quand la base reconstituée est l'Avant du dernier change set (toujours pour un seul change set),
  // le diff net est le diff de ce change set, déjà calculé.
  const { removed, added } = lastChanges && samePrepared(prepared, lastBefore) ? lastChanges : diffPrepared(prepared, current, table.size);
  const differences = differencesOf(removed, added);
  return {
    reconstructedBase: base.lines,
    after: lines,
    differences,
    overlaps: overlaps.overlaps(base.weaveLines, differences),
    thirdPartyGaps,
    alerts,
  };
}

/** Un écart tiers hors de la partie complète de la chaîne : connu si ses deux textes sont collés. */
function gapOutsideNetDiff(gap: number, states: ChainStates): ThirdPartyGap | null {
  const after = 2 * gap - 1;
  if (states.text(after) === undefined || states.text(after + 1) === undefined) return null;
  return thirdPartyGap(gap, states.diff(after, after + 1));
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

function movedWorkItemCodeAlert(gap: number, lines: number, reattributed: number): Alert {
  const repeated = lines - reattributed;
  const message =
    `Code du Work Item déplacé par un tiers entre les change sets ${gap} et ${gap + 1} (${count(lines, 'ligne')})` +
    (repeated > 0
      ? ` : ${count(repeated, 'ligne répétée', 'lignes répétées')} dans la source, montrée${repeated > 1 ? 's' : ''} comme du contexte tiers`
      : '');
  return { kind: 'moved-work-item-code', gap, lines, reattributed, states: [{ changeSet: gap + 1, side: 'before' }], message };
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
