// Le réglage des guides d'indentation, pour les vues du diff ouvertes hors de la colonne du diff : le diff
// d'un écart tiers (GapDialog) suit le même réglage que le diff net, sans le recevoir de main en main par
// l'assistant de saisie.

import { getContext, setContext } from 'svelte';
import type { IndentGuides } from '../diff-view/diff-view';

const KEY = Symbol('réglage des guides');

/** Donne aux composants de la page le réglage courant des guides, lu à la demande. */
export function provideIndentGuides(current: () => IndentGuides | null): void {
  setContext(KEY, current);
}

/**
 * De quoi lire le réglage courant des guides, à l'initialisation d'un composant : à appeler au montage d'une
 * vue du diff. undefined hors de la page : le réglage par défaut.
 */
export function indentGuidesSetting(): () => IndentGuides | null | undefined {
  const current = getContext<(() => IndentGuides | null) | undefined>(KEY);
  return () => current?.();
}
