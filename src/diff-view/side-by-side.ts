// Module « affichage du diff » : TypeScript pur sur le DOM. Il construit les lignes avec
// createElement et textContent, jamais innerHTML : le code collé n'est jamais interprété comme HTML.
// Svelte ne fait que lui confier un conteneur, par {@attach}.

import type { DifferenceKind, NetDiff } from '../engine';

/** Affiche le diff net côte à côte : la base reconstituée à gauche, l'Après à droite. */
export function renderSideBySide(container: HTMLElement, netDiff: NetDiff): void {
  const rows = document.createDocumentFragment();
  const { reconstructedBase: base, after, differences } = netDiff;
  let i = 0;
  let j = 0;

  for (const difference of differences) {
    for (; i < difference.base.start; i++, j++) rows.append(row(base, i, after, j));
    const height = Math.max(difference.base.end - i, difference.after.end - j);
    for (let r = 0; r < height; r++) {
      rows.append(
        row(
          base,
          i + r < difference.base.end ? i + r : null,
          after,
          j + r < difference.after.end ? j + r : null,
          difference.kind,
        ),
      );
    }
    i = difference.base.end;
    j = difference.after.end;
  }
  for (; i < base.length; i++, j++) rows.append(row(base, i, after, j));

  container.replaceChildren(rows);
}

function row(
  base: readonly string[],
  baseIndex: number | null,
  after: readonly string[],
  afterIndex: number | null,
  kind?: DifferenceKind,
): HTMLElement {
  const element = document.createElement('div');
  element.className = kind ? `row row--${kind}` : 'row';
  element.append(...side(base, baseIndex, 'base'), ...side(after, afterIndex, 'after'));
  return element;
}

function side(lines: readonly string[], index: number | null, name: 'base' | 'after'): HTMLElement[] {
  const number = document.createElement('span');
  const code = document.createElement('span');
  number.className = `number number--${name}`;
  code.className = `code code--${name}`;
  if (index === null) {
    code.classList.add('code--filler');
  } else {
    number.textContent = String(index + 1);
    code.textContent = lines[index] ?? '';
  }
  return [number, code];
}
