// La saisie d'une source, telle que l'assistant pas à pas la tient : sa chaîne de change sets, l'étape
// où en est le relecteur et la zone qu'il remplace. Des valeurs immuables : chaque geste rend une
// nouvelle saisie, que la page garde sans proxy profond (les textes collés pèsent des mégaoctets).
//
// Les zones d'une chaîne de n change sets sont numérotées dans l'ordre où l'assistant les demande :
// Avant 1 (zone 0), Après 1 (zone 1), Avant 2 (zone 2)… Après n (zone 2n − 1). Une étape est une zone,
// ou le diff net, la dernière étape.

import type { Chain } from '../engine';

/** D'où vient le texte d'une zone. */
export type Origin =
  | { readonly kind: 'pasted' }
  | { readonly kind: 'file'; readonly name: string }
  /** L'Avant 1 vide d'une source créée par le Work Item. */
  | { readonly kind: 'empty' };

/** Le texte d'une zone remplie. */
export interface ZoneText {
  readonly text: string;
  /** Son nombre de lignes, compté comme le moteur découpe le texte. */
  readonly lines: number;
  readonly origin: Origin;
}

export interface ChangeSetInput {
  readonly before?: ZoneText | undefined;
  readonly after?: ZoneText | undefined;
}

export type Step = number | 'net';

export interface SourceInput {
  /** Son identifiant dans la session, qui ne change pas. */
  readonly id: number;
  /**
   * Le nom saisi par le relecteur, tel que tapé ; null tant qu'il n'y a pas touché : la page montre alors
   * le nom détecté par le moteur.
   */
  readonly name: string | null;
  /** Toujours au moins un change set. */
  readonly changeSets: readonly ChangeSetInput[];
  readonly step: Step;
  /** La zone en cours de remplacement : son ancien texte reste en place jusqu'au nouveau collage. */
  readonly replacing: number | null;
}

export function newSource(id: number): SourceInput {
  return { id, name: null, changeSets: [{}], step: 0, replacing: null };
}

/** Le change set d'une zone, à partir de 0, et son côté. */
export function zoneOf(zone: number): { readonly changeSet: number; readonly side: 'before' | 'after' } {
  return { changeSet: zone >> 1, side: zone % 2 === 0 ? 'before' : 'after' };
}

/** « Change set 2 — Avant ». */
export function zoneTitle(zone: number): string {
  const { changeSet, side } = zoneOf(zone);
  return `Change set ${changeSet + 1} — ${side === 'before' ? 'Avant' : 'Après'}`;
}

export function zoneCount(source: SourceInput): number {
  return source.changeSets.length * 2;
}

export function textOf(source: SourceInput, zone: number): ZoneText | undefined {
  const { changeSet, side } = zoneOf(zone);
  return source.changeSets[changeSet]?.[side];
}

/** La chaîne à confier au moteur : un texte absent n'est pas encore collé. */
export function chainOf(changeSets: SourceInput['changeSets']): Chain {
  return { changeSets: changeSets.map(({ before, after }) => ({ before: before?.text, after: after?.text })) };
}

/** Vrai dès qu'une zone est remplie : il faut alors prévenir avant de fermer l'onglet. */
export function hasText(source: SourceInput): boolean {
  return source.changeSets.some(({ before, after }) => before !== undefined || after !== undefined);
}

/**
 * Remplit une zone, puis passe à l'étape suivante : l'Après d'un Avant, l'Avant du change set suivant
 * s'il existe déjà. Après le dernier Après, l'assistant reste sur l'étape et pose la question d'un autre
 * change set.
 */
export function fill(source: SourceInput, zone: number, text: string, origin: Origin): SourceInput {
  const previous = zone > 0 ? textOf(source, zone - 1) : undefined;
  const lines = lineCount(text);
  // Un état identique au précédent (aux fins de ligne près) n'est gardé qu'une fois en mémoire.
  const same = previous !== undefined && previous.lines === lines && sameLines(previous.text, text);
  const filled = withText(source, zone, { text: same ? previous.text : text, lines, origin });
  const next = zone + 1 < zoneCount(filled) ? zone + 1 : zone;
  return { ...filled, step: next, replacing: null };
}

function withText(source: SourceInput, zone: number, zoneText: ZoneText | undefined): SourceInput {
  const { changeSet, side } = zoneOf(zone);
  return { ...source, changeSets: source.changeSets.with(changeSet, { ...source.changeSets[changeSet], [side]: zoneText }) };
}

/** Le nombre de lignes d'un texte collé, comme `splitLines` le découpe : une fin de ligne finale n'ajoute pas de ligne. */
function lineCount(text: string): number {
  let count = 0;
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) count++;
  return text === '' || text.endsWith('\n') ? count : count + 1;
}

function sameLines(a: string, b: string): boolean {
  return a === b || normalized(a) === normalized(b);
}

function normalized(text: string): string {
  const lf = text.replaceAll('\r\n', '\n');
  return lf === '' || lf.endsWith('\n') ? lf : `${lf}\n`;
}

/** « Coller l'Avant suivant » : un change set de plus, dont l'assistant demande l'Avant. */
export function addChangeSet(source: SourceInput): SourceInput {
  return { ...source, changeSets: [...source.changeSets, {}], step: zoneCount(source), replacing: null };
}

export function goTo(source: SourceInput, step: Step): SourceInput {
  return { ...source, step, replacing: null };
}

/** Vide une zone : la chaîne redevient incomplète, et l'assistant redemande ce texte. */
export function clear(source: SourceInput, zone: number): SourceInput {
  return { ...withText(source, zone, undefined), step: zone, replacing: null };
}

/** « remplacer » : la zone attend un nouveau collage, mais son texte reste en place jusque-là. */
export function startReplacing(source: SourceInput, zone: number): SourceInput {
  return { ...source, step: zone, replacing: zone };
}

/** « Annuler » un remplacement : le texte en place est gardé. */
export function cancelReplacing(source: SourceInput): SourceInput {
  return { ...source, replacing: null };
}

/** L'Avant 1 vide d'une source créée par le Work Item. */
export function fillEmptyBefore(source: SourceInput): SourceInput {
  return fill(source, 0, '', { kind: 'empty' });
}

/**
 * Supprime un change set (il en reste toujours un) : l'assistant passe à l'Avant de celui qui prend sa
 * place, ou au dernier Après s'il n'y en a pas.
 */
export function removeChangeSet(source: SourceInput, changeSet: number): SourceInput {
  const changeSets = source.changeSets.toSpliced(changeSet, 1);
  if (changeSets.length === 0) return { ...newSource(source.id), name: source.name };
  return { ...source, changeSets, step: changeSet < changeSets.length ? 2 * changeSet : 2 * changeSets.length - 1, replacing: null };
}

/** « Échanger Avant et Après » : l'Avant et l'Après d'un change set (à partir de 0) échangent leurs textes. */
export function swapSides(source: SourceInput, changeSet: number): SourceInput {
  const { before, after } = source.changeSets[changeSet]!;
  return { ...source, changeSets: source.changeSets.with(changeSet, { before: after, after: before }), replacing: null };
}

/** « Échanger les change sets 2 et 3 » : deux change sets (à partir de 0) échangent leurs places dans la chaîne. */
export function swapChangeSets(source: SourceInput, first: number, second: number): SourceInput {
  const changeSets = source.changeSets.with(first, source.changeSets[second]!).with(second, source.changeSets[first]!);
  return { ...source, changeSets, replacing: null };
}

/** Le nom tapé par le relecteur, qui l'emporte sur le nom détecté. */
export function rename(source: SourceInput, name: string): SourceInput {
  return { ...source, name };
}
