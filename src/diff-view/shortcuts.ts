// Les raccourcis clavier de la navigation, comme dans le comparateur d'Eclipse (et donc de RDz) :
// `N` / `P` et `Ctrl+.` / `Ctrl+,` pour la différence suivante ou précédente, `C` / `⇧C` pour le
// chevauchement suivant ou précédent (bandeaux compris), `Échap` pour désélectionner. Et, comme dans
// VS Code, `F7` / `⇧F7` pour l'occurrence suivante ou précédente de la mise en évidence active.

/** Ce qu'on parcourt au clavier. */
export type Target = 'difference' | 'overlap' | 'occurrence';

/** Ce que demande un raccourci : la cible suivante ou précédente d'un genre, ou ne plus rien sélectionner. */
export type Shortcut = { readonly target: Target; readonly direction: 1 | -1 } | 'deselect';

/** Le raccourci d'une touche, ou null. Jamais pendant une saisie : N et P s'y tapent. */
export function shortcut(event: KeyboardEvent): Shortcut | null {
  if (event.defaultPrevented || isTyping(event.target) || event.altKey || event.metaKey) return null;
  // Ctrl+. et Ctrl+, : Maj comprise, puisque le point demande Maj sur un clavier AZERTY.
  if (event.ctrlKey) {
    if (event.key === '.') return { target: 'difference', direction: 1 };
    if (event.key === ',') return { target: 'difference', direction: -1 };
    return null;
  }
  switch (event.key) {
    case 'n':
    case 'N':
      return { target: 'difference', direction: 1 };
    case 'p':
    case 'P':
      return { target: 'difference', direction: -1 };
    // ⇧C : la Maj, et non la casse de la lettre, qui suit aussi le verrouillage des majuscules.
    case 'c':
    case 'C':
      return { target: 'overlap', direction: event.shiftKey ? -1 : 1 };
    case 'F7':
      return { target: 'occurrence', direction: event.shiftKey ? -1 : 1 };
    case 'Escape':
      return 'deselect';
    default:
      return null;
  }
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;
}
