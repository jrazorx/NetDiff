// Les sélections du relecteur dans le code du diff, à la souris : un glisser sur un texte d'une ligne, ou
// d'une ligne à une autre, et le double-clic sur un mot. Pour la mise en évidence d'une sélection (spec,
// stories 68 à 73).

import type { NetDiffPage } from './fixtures.ts';

/** Un point de l'écran. */
interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Les bords gauche et droit, à mi-hauteur, de la première apparition du texte `text` dans la ligne de code
 * `line` : sa première ligne de ce texte, côté base en vue côte à côte, ou la `nth`.
 */
async function edges(app: NetDiffPage, line: string, text: string, nth: number): Promise<{ left: Point; right: Point }> {
  const cell = app.line(line).nth(nth);
  await cell.scrollIntoViewIfNeeded();
  return cell.evaluate((cell, text) => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    const nodes: { node: Text; at: number }[] = [];
    let all = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      nodes.push({ node: node as Text, at: all.length });
      all += node.textContent;
    }
    const start = all.indexOf(text);
    if (start < 0) throw new Error(`Texte introuvable : ${text}`);
    // La boîte d'un caractère du texte de la cellule.
    const box = (offset: number) => {
      const { node, at } = nodes.findLast(({ at }) => at <= offset)!;
      const range = document.createRange();
      range.setStart(node, offset - at);
      range.setEnd(node, offset - at + 1);
      return range.getBoundingClientRect();
    };
    const first = box(start);
    const last = box(start + text.length - 1);
    // Juste à l'intérieur du premier et du dernier caractère : le glisser part avant l'un et finit après l'autre.
    return {
      left: { x: first.left + 1, y: first.top + first.height / 2 },
      right: { x: last.right - 1, y: last.top + last.height / 2 },
    };
  }, text);
}

/** Glisse la souris d'un point à un autre, bouton enfoncé, comme pour sélectionner du texte. */
async function drag(app: NetDiffPage, from: Point, to: Point): Promise<void> {
  const { mouse } = app.page;
  await mouse.move(from.x, from.y);
  await mouse.down();
  await mouse.move(to.x, to.y, { steps: 5 });
  await mouse.up();
}

/** Sélectionne à la souris le texte `text` dans la ligne de code `line` (sa première ligne de ce texte, ou la `nth`). */
export async function selectText(app: NetDiffPage, line: string, text: string, nth = 0): Promise<void> {
  const { left, right } = await edges(app, line, text, nth);
  await drag(app, left, right);
}

/** Sélectionne à la souris, d'une ligne de code à une autre, du début du texte `from` à la fin du texte `to`. */
export async function selectAcross(app: NetDiffPage, from: { line: string; text: string }, to: { line: string; text: string }): Promise<void> {
  const start = await edges(app, from.line, from.text, 0);
  const end = await edges(app, to.line, to.text, 0);
  await drag(app, start.left, end.right);
}

/** Double-clique au milieu de la première apparition du texte `text` dans la ligne de code `line`. */
export async function doubleClick(app: NetDiffPage, line: string, text: string): Promise<void> {
  const { left, right } = await edges(app, line, text, 0);
  await app.page.mouse.dblclick((left.x + right.x) / 2, left.y);
}

/** Le texte sélectionné dans la page. */
export async function selectedText(app: NetDiffPage): Promise<string> {
  return app.page.evaluate(() => document.getSelection()?.toString() ?? '');
}
