// La chaîne telle que la saisie minimale la tient : un texte par zone de saisie, vide tant que rien
// n'est collé. Une zone de saisie ne distingue pas un texte vide d'un texte pas encore collé : seul
// l'Avant 1 vide compte comme un texte (une source créée par le Work Item).

import type { Chain } from '../engine';

export interface PastedChangeSet {
  before: string;
  after: string;
}

export function chainOf(changeSets: readonly PastedChangeSet[]): Chain {
  return {
    changeSets: changeSets.map(({ before, after }, index) => ({
      before: index === 0 || before !== '' ? before : undefined,
      after: after !== '' ? after : undefined,
    })),
  };
}

/** Vrai dès qu'un texte est collé : il faut alors prévenir avant de fermer l'onglet. */
export function hasPastedText(changeSets: readonly PastedChangeSet[]): boolean {
  return changeSets.some(({ before, after }) => before !== '' || after !== '');
}
