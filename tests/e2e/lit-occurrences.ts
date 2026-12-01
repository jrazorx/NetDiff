// Les occurrences allumées par une mise en évidence, telles que le relecteur les voit dans le document : les
// `<mark>` de chaque ligne, rangés par côté. Pour la mise en évidence au clic (highlight.spec.ts) et celle
// d'une sélection (selection.spec.ts).

import type { Page } from '@playwright/test';

/** Une occurrence allumée : son côté, le texte de sa ligne, et son propre texte. */
export interface Lit {
  readonly side: 'base' | 'after';
  readonly line: string;
  readonly text: string;
}

/**
 * Les occurrences allumées dans le document, dans l'ordre : en vue côte à côte, celles dont la ligne est
 * dans la moitié droite de sa rangée sont dans l'Après ; en vue unifiée, toutes sont comptées côté base.
 */
export async function lit(page: Page): Promise<Lit[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('mark')].map((mark) => {
      // La ligne : le premier ancêtre qui n'est pas un élément en ligne ; sa rangée la contient.
      let line: Element = mark.parentElement!;
      while (getComputedStyle(line).display === 'inline') line = line.parentElement!;
      const row = line.parentElement!.getBoundingClientRect();
      return {
        side: line.getBoundingClientRect().left >= row.left + row.width / 2 ? ('after' as const) : ('base' as const),
        line: line.textContent!.trim(),
        text: mark.textContent!,
      };
    }),
  );
}

/** Les occurrences allumées d'un côté : le texte de leur ligne, sans les blancs de tête. */
export async function litLines(page: Page, side: 'base' | 'after'): Promise<string[]> {
  return (await lit(page)).filter((occurrence) => occurrence.side === side).map(({ line }) => line);
}
