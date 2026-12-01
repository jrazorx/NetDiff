// Les zones d'une chaîne, numérotées dans l'ordre où l'assistant les demande : Avant 1 (zone 0), Après 1
// (zone 1), Avant 2 (zone 2)… Après n (zone 2n − 1). Une zone est le rang d'un état dans la chaîne.
//
// La saisie compte les change sets à partir de 0, comme les tableaux ; le moteur, dans ses états et ses
// messages, et l'écran les comptent à partir de 1. Toute conversion passe par ce module.

import { sideName, type ChainState } from '../engine';

/** Le côté d'un change set : son Avant ou son Après. */
export type Side = ChainState['side'];

/** Le change set d'une zone, à partir de 0, et son côté. */
export function zoneOf(zone: number): { readonly changeSet: number; readonly side: Side } {
  return { changeSet: zone >> 1, side: zone % 2 === 0 ? 'before' : 'after' };
}

/** La zone d'un côté d'un change set compté à partir de 0. */
export function zoneAt(changeSet: number, side: Side): number {
  return 2 * changeSet + (side === 'after' ? 1 : 0);
}

/** La zone d'un état de la chaîne tel que le moteur le désigne, change set compté à partir de 1. */
export function zoneOfState({ changeSet, side }: ChainState): number {
  return zoneAt(changeSet - 1, side);
}

/** « Change set 2 — Avant ». */
export function zoneTitle(zone: number): string {
  const { changeSet, side } = zoneOf(zone);
  return `Change set ${changeSet + 1} — ${sideName(side)}`;
}
