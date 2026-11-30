// Les textes de l'affichage, en français, avec le vocabulaire du glossaire. Les numéros de ligne
// s'écrivent sans séparateur de milliers, comme dans la marge du diff et dans RDz.

import type { Difference, DifferenceKind, LineRange, NetDiff } from '../engine';
import type { UnchangedItem } from './display-items';

/**
 * Le nom des deux côtés d'un diff : seul, dans une barre de repli (« base 1–9 »), et après « de »
 * (« ligne 177 de la base »). Le diff net compare la base reconstituée à l'Après ; le diff d'un écart
 * tiers, l'Après d'un change set à l'Avant du suivant.
 */
export interface Sides {
  readonly base: SideName;
  readonly after: SideName;
}

export interface SideName {
  /** « base », « Après 1 ». */
  readonly name: string;
  /** « de la base », « de l'Après 1 ». */
  readonly of: string;
}

export const NET_DIFF_SIDES: Sides = {
  base: { name: 'base', of: 'de la base' },
  after: { name: 'Après', of: "de l'Après" },
};

const KIND: Record<DifferenceKind, string> = {
  addition: 'ajout',
  deletion: 'suppression',
  modification: 'modification',
};

/** « Différence 3 / 8 — modification : ligne 177 de la base → lignes 181 à 183 de l'Après ». */
export function describeDifference(differences: readonly Difference[], index: number, sides = NET_DIFF_SIDES): string {
  return `${heading(differences, index)} : ${where(differences[index]!, sides)}`;
}

/**
 * L'infobulle d'un repère du ruban, qui lui sert aussi de nom : « Différence 5 / 10 — modification ·
 * ligne 177 de la base → lignes 181 à 183 de l'Après · Cliquer pour la sélectionner ».
 */
export function markerTitle(differences: readonly Difference[], index: number, sides = NET_DIFF_SIDES): string {
  return `${heading(differences, index)} · ${where(differences[index]!, sides)} · Cliquer pour la sélectionner`;
}

/** La ligne d'état : la différence sélectionnée, ou l'absence de sélection. */
export function describeSelection(netDiff: NetDiff, selection: number | null, sides = NET_DIFF_SIDES): string {
  if (netDiff.differences.length === 0) return 'Aucune différence';
  return selection === null ? 'Aucune sélection' : describeDifference(netDiff.differences, selection, sides);
}

/** « ⋯ 9 lignes inchangées · base 1–9 · Après 1–9 — cliquer pour déplier ». */
export function foldLabel({ base, after, length }: UnchangedItem, sides = NET_DIFF_SIDES): string {
  return (
    `⋯ ${count(length, 'ligne inchangée', 'lignes inchangées')} · ${sides.base.name} ${base + 1}–${base + length}` +
    ` · ${sides.after.name} ${after + 1}–${after + length} — cliquer pour déplier`
  );
}

/** « Différence 3 / 8 — modification ». */
function heading(differences: readonly Difference[], index: number): string {
  return `Différence ${index + 1} / ${differences.length} — ${KIND[differences[index]!.kind]}`;
}

function where({ kind, base, after }: Difference, sides: Sides): string {
  switch (kind) {
    case 'modification':
      return `${lines(base)} ${sides.base.of} → ${lines(after)} ${sides.after.of}`;
    case 'addition': {
      const position = base.start === 0 ? `au début ${sides.base.of}` : `après la ligne ${base.start} ${sides.base.of}`;
      return `${lines(after)} ${sides.after.of}, ${plural(after, 'insérée', 'insérées')} ${position}`;
    }
    case 'deletion': {
      const position = after.start === 0 ? `au début ${sides.after.of}` : `après sa ligne ${after.start}`;
      return `${lines(base)} ${sides.base.of}, ${plural(base, 'absente', 'absentes')} ${sides.after.of} (${position})`;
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

function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;
}
