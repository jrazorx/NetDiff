// Les clics du relecteur dans le code du diff : sur un mot précis d'une ligne, ou dans le blanc qui suit
// sa fin. Pour la mise en évidence au clic (spec, stories 53 à 67).

import type { NetDiffPage } from './fixtures.ts';

/**
 * Clique au milieu de la première apparition du texte `word` dans la ligne de code `line` : sa première
 * ligne de ce texte, côté base en vue côte à côte, ou la `nth`.
 */
export async function clickWord(app: NetDiffPage, line: string, word: string, nth = 0): Promise<void> {
  const cell = app.line(line).nth(nth);
  await cell.scrollIntoViewIfNeeded();
  const point = await cell.evaluate((cell, word) => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    const nodes: { node: Text; at: number }[] = [];
    let all = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      nodes.push({ node: node as Text, at: all.length });
      all += node.textContent;
    }
    const start = all.indexOf(word);
    if (start < 0) throw new Error(`Mot introuvable : ${word}`);
    const position = (offset: number) => {
      const { node, at } = nodes.findLast(({ at }) => at <= offset)!;
      return [node, offset - at] as const;
    };
    const range = document.createRange();
    range.setStart(...position(start));
    range.setEnd(...position(start + word.length));
    const box = range.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, word);
  await app.page.mouse.click(point.x, point.y);
}

/** Clique dans le blanc qui suit la fin de la ligne de code `line`. */
export async function clickBlank(app: NetDiffPage, line: string): Promise<void> {
  const cell = app.line(line).first();
  await cell.scrollIntoViewIfNeeded();
  const box = (await cell.boundingBox())!;
  await app.page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
}
