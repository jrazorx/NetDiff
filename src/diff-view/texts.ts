// Les textes de l'affichage, en français, avec le vocabulaire du glossaire. Les numéros de ligne
// s'écrivent sans séparateur de milliers, comme dans la marge du diff et dans RDz.

import type { Difference, DifferenceKind, LineRange, NetDiff, Overlap, OverlapEvent, OverlapNature } from '../engine';
import type { UnchangedItem } from './display-items';
import type { SideKind } from './occurrences';

/**
 * Le nom des deux côtés d'un diff : seul, dans une barre de repli (« base 1–9 »), et après « de »
 * (« ligne 177 de la base »). Le diff net compare la base reconstituée à l'Après ; le diff d'un écart
 * tiers, l'Après d'un change set à l'Avant du suivant.
 */
export interface SideNames {
  readonly base: SideName;
  readonly after: SideName;
}

export interface SideName {
  /** « base », « Après 1 ». */
  readonly name: string;
  /** « de la base », « de l'Après 1 ». */
  readonly of: string;
}

export const NET_DIFF_SIDE_NAMES: SideNames = {
  base: { name: 'base', of: 'de la base' },
  after: { name: 'Après', of: "de l'Après" },
};

/** Ce qui est sélectionné : une différence, un chevauchement, ou les deux quand le chevauchement est dans la différence. */
export interface Selection {
  readonly difference: number | null;
  readonly overlap: number | null;
}

const KIND: Record<DifferenceKind, string> = {
  addition: 'ajout',
  deletion: 'suppression',
  modification: 'modification',
};

/** « Différence 3 / 8 — modification (2 lignes modifiées, 1 ajoutée) : ligne 177 de la base → lignes 181 à 183 de l'Après ». */
export function describeDifference(netDiff: NetDiff, index: number, names = NET_DIFF_SIDE_NAMES): string {
  return `${heading(netDiff, index)} : ${where(netDiff.differences[index]!, names)}`;
}

/**
 * L'infobulle d'un repère du ruban, qui lui sert aussi de nom : « Différence 5 / 10 — modification ·
 * ligne 177 de la base → lignes 181 à 183 de l'Après · Cliquer pour la sélectionner ».
 */
export function markerTitle(netDiff: NetDiff, index: number, names = NET_DIFF_SIDE_NAMES): string {
  return `${heading(netDiff, index)} · ${where(netDiff.differences[index]!, names)} · Cliquer pour la sélectionner`;
}

/** La ligne d'état : le chevauchement ou la différence sélectionnés, ou l'absence de sélection. */
export function describeSelection(netDiff: NetDiff, { difference, overlap }: Selection, names = NET_DIFF_SIDE_NAMES): string {
  if (overlap !== null) return describeOverlap(netDiff, overlap);
  if (netDiff.differences.length === 0) return 'Aucune différence';
  return difference === null ? 'Aucune sélection' : describeDifference(netDiff, difference, names);
}

/**
 * Le compte des différences, à côté des boutons de navigation : « Différence 3 sur 12 » avec une différence
 * sélectionnée, « 12 différences » sinon, « Aucune différence » sur un diff net vide.
 */
export function differenceCount({ differences }: NetDiff, { difference }: Selection): string {
  if (differences.length === 0) return 'Aucune différence';
  if (difference !== null) return `Différence ${number(difference + 1)} sur ${number(differences.length)}`;
  return count(differences.length, 'différence', 'différences');
}

/** Le compte des chevauchements : « Chevauchement 1 sur 2 » avec un chevauchement sélectionné, « 2 chevauchements » sinon. */
export function overlapCount({ overlaps }: NetDiff, { overlap }: Selection): string {
  if (overlap !== null) return `Chevauchement ${number(overlap + 1)} sur ${number(overlaps.length)}`;
  return count(overlaps.length, 'chevauchement', 'chevauchements');
}

/**
 * Ce que la ligne d'état dit d'une mise en évidence : son nom, le nombre de ses occurrences (une ligne
 * inchangée compte une fois), combien d'entre elles sont dans une zone repliée, et le rang, à partir de 0,
 * de celle où F7 a mené (null avant le premier F7).
 */
export interface HighlightSummary {
  readonly label: string;
  readonly count: number;
  readonly folded: number;
  readonly position: number | null;
}

/** « WS-CPT : 12 occurrences, dont 3 repliées » ; pendant F7, « WS-CPT : 4 sur 12 ». */
export function describeHighlight({ label, count: n, folded, position }: HighlightSummary): string {
  if (position !== null) return `${label} : ${number(position + 1)} sur ${number(n)}`;
  const hidden = folded > 0 ? `, dont ${count(folded, 'repliée', 'repliées')}` : '';
  return `${label} : ${count(n, 'occurrence', 'occurrences')}${hidden}`;
}

/**
 * L'infobulle d'un repère gris du ruban, qui lui sert aussi de nom : « WS-CPT : occurrence 3 sur 12 ·
 * ligne 42 de l'Après · Cliquer pour y aller », ou, pour des occurrences voisines, « WS-CPT : occurrences
 * 3 à 5 sur 12 · Cliquer pour y aller ».
 */
export function occurrenceMarkerTitle(
  label: string,
  first: number,
  last: number,
  total: number,
  where: { readonly side: SideKind; readonly line: number },
  names = NET_DIFF_SIDE_NAMES,
): string {
  const of = number(total);
  const rank = (n: number) => number(n + 1);
  return first === last
    ? `${label} : occurrence ${rank(first)} sur ${of} · ligne ${where.line + 1} ${names[where.side].of} · Cliquer pour y aller`
    : `${label} : occurrences ${rank(first)} à ${rank(last)} sur ${of} · Cliquer pour y aller`;
}

/** La lettre du marqueur de chaque nature de chevauchement (spec, story 57). */
export const OVERLAP_LETTER: Record<OverlapNature, string> = {
  'probable-overwrite': 'É',
  reintroduction: 'R',
  ambiguous: '?',
  other: '!',
};

const NATURE: Record<OverlapNature, string> = {
  'probable-overwrite': 'écrasement probable',
  reintroduction: 'réintroduction',
  ambiguous: 'chevauchement ambigu',
  other: 'autre chevauchement',
};

/** « Chevauchement 2 / 4 — écrasement probable : ligne 15 de la base · dans la différence 2 ». */
export function describeOverlap(netDiff: NetDiff, index: number): string {
  const overlap = netDiff.overlaps[index]!;
  const inDifference = overlap.difference === null ? '' : ` · dans la différence ${overlap.difference + 1}`;
  return `${overlapHeading(netDiff, index)} : ${overlapWhere(overlap)}${inDifference}`;
}

/** L'infobulle du repère d'un chevauchement dans le ruban, qui lui sert aussi de nom. */
export function overlapMarkerTitle(netDiff: NetDiff, index: number): string {
  return `${overlapHeading(netDiff, index)} · ${overlapWhere(netDiff.overlaps[index]!)} · Cliquer pour le sélectionner`;
}

/** L'infobulle du marqueur d'un chevauchement, dans la marge : où il est, puis ce qui s'y est passé, modification par modification. */
export function overlapTooltip(netDiff: NetDiff, index: number): string {
  const overlap = netDiff.overlaps[index]!;
  const lines = [describeOverlap(netDiff, index)];
  if (overlap.nature === 'ambiguous') {
    lines.push(
      'La source contient des lignes identiques voisines : une autre lecture des modifications, aussi plausible, ' +
        'ferait disparaître ce chevauchement. NetDiff ne tranche pas.',
    );
  }
  lines.push(...overlap.events.map(eventText));
  if (overlap.place.kind === 'lines' && overlap.difference === null && overlap.events.some((e) => e.kind === 'third-party-modification')) {
    lines.push("Cette ligne tierce fait partie de la base reconstituée : elle n'est pas attribuée au WI.");
  }
  return lines.join('\n');
}

/** Le texte de la barre d'un bandeau : « 3 lignes du WI supprimées par un tiers ». */
export function bannerLabel(overlap: Overlap): string {
  const n = overlap.place.kind === 'banner' ? overlap.place.lines.length : 0;
  return overlap.events.every((event) => event.kind.startsWith('third-party'))
    ? `${count(n, 'ligne du WI supprimée', 'lignes du WI supprimées')} par un tiers`
    : `${count(n, 'ligne touchée', 'lignes touchées')} par le WI et un tiers, ${n > 1 ? 'absentes' : 'absente'} du diff net`;
}

/** « Chevauchement 2 / 4 — écrasement probable ». */
function overlapHeading(netDiff: NetDiff, index: number): string {
  return `Chevauchement ${index + 1} / ${netDiff.overlaps.length} — ${NATURE[netDiff.overlaps[index]!.nature]}`;
}

/** « ligne 15 de la base », « ligne 9 de l'Après », ou, pour un bandeau, son texte et sa place. */
function overlapWhere(overlap: Overlap): string {
  const { place } = overlap;
  if (place.kind === 'lines') return `${lines(place.lines)} ${place.side === 'base' ? 'de la base' : "de l'Après"}`;
  const position = place.base === 0 ? 'au début de la base' : `après la ligne ${place.base} de la base`;
  return `${bannerLabel(overlap)}, ${position}`;
}

/** Ce qu'une modification a fait, en une phrase. */
function eventText(event: OverlapEvent): string {
  const k = event.changeSet;
  const touched = quoted(event.lines);
  const written = quoted(event.replacement);
  const some = (one: string, many: string) => count(event.lines.length, one, many);
  switch (event.kind) {
    case 'third-party-modification':
      return `Écart tiers ${k} → ${k + 1} : un tiers réécrit ${some('ligne', 'lignes')} du WI, ${touched}, en ${written}.`;
    case 'third-party-deletion':
      return `Écart tiers ${k} → ${k + 1} : un tiers supprime ${some('ligne', 'lignes')} du WI, ${touched}.`;
    case 'work-item-modification':
      return event.nature === 'probable-overwrite'
        ? `Change set ${k} : le WI remet une ligne tierce dans l'état où elle était avant l'écart tiers, ${touched} redevient ${written}. ` +
            "Trace typique d'une fusion qui a écrasé le travail d'un autre Work Item."
        : `Change set ${k} : le WI modifie ${some('ligne tierce', 'lignes tierces')}, ${touched}, en ${written}.`;
    case 'work-item-deletion':
      return `Change set ${k} : le WI supprime ${some('ligne tierce', 'lignes tierces')}, ${touched}.`;
    case 'reintroduction':
      return `Change set ${k} : le WI rajoute ${touched}, que l'écart tiers ${k - 1} → ${k} venait de supprimer au même endroit.`;
  }
}

/** « « MOVE ZERO TO WS-TOTAL » », au plus trois lignes, puis le nombre des autres. */
function quoted(texts: readonly string[]): string {
  const shown = texts.slice(0, 3).map((text) => `« ${Array.from(text).slice(6, 72).join('').trim()} »`);
  const others = texts.length - shown.length;
  return others > 0 ? `${shown.join(', ')} et ${count(others, 'autre', 'autres')}` : shown.join(', ');
}

/** « ⋯ 9 lignes inchangées · base 1–9 · Après 1–9 — cliquer pour déplier ». */
export function foldLabel({ base, after, length }: UnchangedItem, names = NET_DIFF_SIDE_NAMES): string {
  return (
    `⋯ ${count(length, 'ligne inchangée', 'lignes inchangées')} · ${names.base.name} ${base + 1}–${base + length}` +
    ` · ${names.after.name} ${after + 1}–${after + length} — cliquer pour déplier`
  );
}

/** « Différence 3 / 8 — modification (2 lignes modifiées, 1 ajoutée) ». */
function heading({ differences, pairs }: NetDiff, index: number): string {
  const difference = differences[index]!;
  return `Différence ${index + 1} / ${differences.length} — ${KIND[difference.kind]}${composition(difference, pairs[index]!.length)}`;
}

/**
 * La composition d'une modification dont une partie des lignes seulement est appariée : « (2 lignes
 * modifiées, 1 ajoutée) ». Rien pour une modification toute en paires, ni pour une modification montrée
 * entière, sans paire.
 */
function composition({ kind, base, after }: Difference, paired: number): string {
  const removed = base.end - base.start - paired;
  const added = after.end - after.start - paired;
  if (kind !== 'modification' || paired === 0 || (removed === 0 && added === 0)) return '';
  const parts = [paired > 1 ? `${paired} lignes modifiées` : '1 ligne modifiée'];
  if (added > 0) parts.push(`${added} ${added > 1 ? 'ajoutées' : 'ajoutée'}`);
  if (removed > 0) parts.push(`${removed} ${removed > 1 ? 'supprimées' : 'supprimée'}`);
  return ` (${parts.join(', ')})`;
}

function where({ kind, base, after }: Difference, names: SideNames): string {
  switch (kind) {
    case 'modification':
      return `${lines(base)} ${names.base.of} → ${lines(after)} ${names.after.of}`;
    case 'addition': {
      const position = base.start === 0 ? `au début ${names.base.of}` : `après la ligne ${base.start} ${names.base.of}`;
      return `${lines(after)} ${names.after.of}, ${plural(after, 'insérée', 'insérées')} ${position}`;
    }
    case 'deletion': {
      const position = after.start === 0 ? `au début ${names.after.of}` : `après sa ligne ${after.start}`;
      return `${lines(base)} ${names.base.of}, ${plural(base, 'absente', 'absentes')} ${names.after.of} (${position})`;
    }
  }
}

/** « ligne 177 », « lignes 181 à 183 ». */
function lines({ start, end }: LineRange): string {
  return end - start > 1 ? `lignes ${start + 1} à ${end}` : `ligne ${start + 1}`;
}

function plural({ start, end }: LineRange, one: string, many: string): string {
  return end - start > 1 ? many : one;
}

/** Un nombre et ce qu'il compte, au singulier ou au pluriel : « 1 occurrence », « 12 345 occurrences ». */
export function count(n: number, one: string, many: string): string {
  return `${number(n)} ${n > 1 ? many : one}`;
}

/** Un nombre écrit à la française : « 12 345 ». */
function number(n: number): string {
  return n.toLocaleString('fr-FR');
}
