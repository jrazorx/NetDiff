// Les textes de l'affichage, en français, avec le vocabulaire du glossaire. Les numéros de ligne
// s'écrivent sans séparateur de milliers, comme dans la marge du diff et dans RDz.

import type { Difference, DifferenceKind, LineRange, NetDiff } from '../engine';
import type { UnchangedItem } from './display-items';

const KIND: Record<DifferenceKind, string> = {
  addition: 'ajout',
  deletion: 'suppression',
  modification: 'modification',
};

/** « Différence 3 / 8 — modification : ligne 177 de la base → lignes 181 à 183 de l'Après ». */
export function describeDifference(differences: readonly Difference[], index: number): string {
  return `${heading(differences, index)} : ${where(differences[index]!)}`;
}

/**
 * L'infobulle d'un repère du ruban, qui lui sert aussi de nom : « Différence 5 / 10 — modification ·
 * ligne 177 de la base → lignes 181 à 183 de l'Après · Cliquer pour la sélectionner ».
 */
export function markerTitle(differences: readonly Difference[], index: number): string {
  return `${heading(differences, index)} · ${where(differences[index]!)} · Cliquer pour la sélectionner`;
}

/** La ligne d'état : la différence sélectionnée, ou l'absence de sélection. */
export function describeSelection(netDiff: NetDiff, selection: number | null): string {
  if (netDiff.differences.length === 0) return 'Aucune différence';
  return selection === null ? 'Aucune sélection' : describeDifference(netDiff.differences, selection);
}

/** « ⋯ 9 lignes inchangées · base 1–9 · Après 1–9 — cliquer pour déplier ». */
export function foldLabel({ base, after, length }: UnchangedItem): string {
  return (
    `⋯ ${count(length, 'ligne inchangée', 'lignes inchangées')} · base ${base + 1}–${base + length}` +
    ` · Après ${after + 1}–${after + length} — cliquer pour déplier`
  );
}

/** « Différence 3 / 8 — modification ». */
function heading(differences: readonly Difference[], index: number): string {
  return `Différence ${index + 1} / ${differences.length} — ${KIND[differences[index]!.kind]}`;
}

function where({ kind, base, after }: Difference): string {
  switch (kind) {
    case 'modification':
      return `${lines(base)} de la base → ${lines(after)} de l'Après`;
    case 'addition': {
      const position = base.start === 0 ? 'au début de la base' : `après la ligne ${base.start} de la base`;
      return `${lines(after)} de l'Après, ${plural(after, 'insérée', 'insérées')} ${position}`;
    }
    case 'deletion': {
      const position = after.start === 0 ? "au début de l'Après" : `après sa ligne ${after.start}`;
      return `${lines(base)} de la base, ${plural(base, 'absente', 'absentes')} de l'Après (${position})`;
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
