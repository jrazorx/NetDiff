// Le contraste de ce que le relecteur voit, selon WCAG 2.2 (critères 1.4.3 et 1.4.11) : la couleur de
// chaque texte, lue dans le style calculé, face au fond réellement peint sous lui, lu dans une capture.
// Les voiles du survol et de la sélection, les cadres et les pseudo-éléments posés par-dessus les
// cellules y sont donc comptés, comme dans l'outil de contraste d'axe-core, qui se rabat sur les pixels
// quand le fond n'est pas une simple couleur.
//
// Le fond d'un texte est la couleur la plus fréquente de la boîte de son élément : le texte n'en couvre
// qu'une petite part, lissage compris.

import type { Page } from '@playwright/test';
import { hex, pixels, type Rgb } from './pixels.ts';

/** La luminance relative d'une couleur sRGB (WCAG 2.2, « relative luminance »). */
function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Le rapport de contraste WCAG 2.2 entre deux couleurs opaques, de 1 à 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Une couleur calculée par le navigateur, `rgb(…)` ou `rgba(…)`, avec son opacité. */
export function parseColor(color: string): { rgb: Rgb; alpha: number } {
  const [r = 0, g = 0, b = 0, alpha = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return { rgb: [r, g, b], alpha };
}

/** Une zone de la page, en pixels CSS. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Un texte à l'écran : son début, sa couleur calculée, et la partie visible de la boîte où il est peint. */
interface ShownText {
  readonly text: string;
  readonly color: string;
  readonly box: Box;
}

/**
 * Les textes visibles sous `root` (un sélecteur) et dans `clip` : le texte propre de chaque élément, celui
 * de ses pseudo-éléments ::before et ::after (signes, numéros de ligne, lettres des chevauchements),
 * la valeur ou le texte indicatif d'une zone de saisie. Les commandes désactivées, que WCAG exempte, sont
 * laissées de côté.
 */
function shownTexts(page: Page, root: string, clip: Box): Promise<ShownText[]> {
  return page.evaluate(
    ({ root, clip }) => {
      const texts: ShownText[] = [];
      // Le texte affiché par `content`, sans son éventuel texte de remplacement (`"✓" / ""`).
      const quoted = (content: string) => {
        const shown = /^"(?:[^"\\]|\\.)*"/.exec(content);
        return shown ? (JSON.parse(shown[0]) as string) : '';
      };
      /** La partie de la boîte visible à l'écran, dans `clip` et dans les zones qui défilent autour d'elle. */
      const visible = (element: Element): Box | null => {
        const rect = element.getBoundingClientRect();
        let [left, top, right, bottom] = [
          Math.max(rect.left, clip.x, 0),
          Math.max(rect.top, clip.y, 0),
          Math.min(rect.right, clip.x + clip.width, innerWidth),
          Math.min(rect.bottom, clip.y + clip.height, innerHeight),
        ];
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          if (getComputedStyle(parent).overflow === 'visible') continue;
          const box = parent.getBoundingClientRect();
          [left, top, right, bottom] = [Math.max(left, box.left), Math.max(top, box.top), Math.min(right, box.right), Math.min(bottom, box.bottom)];
        }
        // Moins de 3 px : le bord d'une boîte voisine de `clip`, où ne se lit aucun texte.
        return right - left >= 3 && bottom - top >= 3 ? { x: left, y: top, width: right - left, height: bottom - top } : null;
      };
      const add = (element: Element, text: string, color: string) => {
        if (text.trim() === '') return;
        const box = visible(element);
        if (box) texts.push({ text: text.trim().slice(0, 40), color, box });
      };
      for (const scope of document.querySelectorAll(root)) {
        for (const element of [scope, ...scope.querySelectorAll('*')]) {
          // Hors de `clip` : rien à lire, et pas de style à calculer pour les milliers de lignes du diff.
          const rect = element.getBoundingClientRect();
          if (rect.right <= clip.x || rect.left >= clip.x + clip.width || rect.bottom <= clip.y || rect.top >= clip.y + clip.height) continue;
          if (!element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
          if (element.closest(':disabled')) continue;
          const style = getComputedStyle(element);
          const own = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join('');
          add(element, own, style.color);
          for (const pseudo of ['::before', '::after']) {
            const pseudoStyle = getComputedStyle(element, pseudo);
            if (pseudoStyle.display !== 'none') add(element, quoted(pseudoStyle.content), pseudoStyle.color);
          }
          if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
            if (element.value) add(element, element.value, style.color);
            else add(element, element.placeholder, getComputedStyle(element, '::placeholder').color);
          }
        }
      }
      return texts;
    },
    { root, clip },
  );
}

/** La couleur la plus fréquente de la zone `box` d'une capture de la zone `clip`. */
function backgroundIn(image: Rgb[][], clip: Box, box: Box): Rgb {
  const counts = new Map<number, number>();
  const [left, top] = [Math.ceil(box.x - clip.x), Math.ceil(box.y - clip.y)];
  const [right, bottom] = [Math.floor(box.x + box.width - clip.x), Math.floor(box.y + box.height - clip.y)];
  for (let y = Math.max(top, 0); y < Math.min(bottom, image.length); y++) {
    for (let x = Math.max(left, 0); x < Math.min(right, image[y]!.length); x++) {
      const [r, g, b] = image[y]![x]!;
      const key = (r << 16) | (g << 8) | b;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const [key = 0] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  return [(key >> 16) & 0xff, (key >> 8) & 0xff, key & 0xff];
}

/** Un texte dont le contraste n'atteint pas le minimum. */
export interface ContrastFailure {
  readonly text: string;
  readonly color: string;
  readonly background: string;
  readonly ratio: number;
}

/** La zone `clip` (par défaut, toute la fenêtre) en pixels entiers, dans la fenêtre. */
function captureArea(page: Page, clip?: Box): Box {
  const viewport = page.viewportSize()!;
  const x = Math.max(0, Math.floor(clip?.x ?? 0));
  const y = Math.max(0, Math.floor(clip?.y ?? 0));
  const right = Math.min(viewport.width, Math.ceil(clip ? clip.x + clip.width : viewport.width));
  const bottom = Math.min(viewport.height, Math.ceil(clip ? clip.y + clip.height : viewport.height));
  return { x, y, width: right - x, height: bottom - y };
}

/** Une capture de la zone `clip` (par défaut, toute la fenêtre), en pixels entiers. */
async function capture(page: Page, clip?: Box): Promise<{ image: Rgb[][]; clip: Box }> {
  const area = captureArea(page, clip);
  return { image: await pixels(page, area.x, area.y, area.width, area.height), clip: area };
}

/** Les essais d'une capture qui montre les textes lus, quand la page change pendant qu'on la prend. */
const CAPTURE_ATTEMPTS = 5;

/**
 * Une capture de la zone `clip` et les textes visibles qu'elle montre, lus juste avant et juste après elle.
 * Si la page change entre-temps (le résultat du Worker qui arrive, une marque ✓ ou ! qui apparaît dans la
 * frise), la capture ne montre pas les textes lus : leur fond y serait faux, et elle est refaite.
 */
async function stableCapture(page: Page, root: string, clip?: Box): Promise<{ image: Rgb[][]; clip: Box; texts: ShownText[] }> {
  const area = captureArea(page, clip);
  for (let attempt = 1; ; attempt++) {
    const before = JSON.stringify(await shownTexts(page, root, area));
    const { image } = await capture(page, area);
    const texts = await shownTexts(page, root, area);
    if (JSON.stringify(texts) === before || attempt === CAPTURE_ATTEMPTS) return { image, clip: area, texts };
  }
}

/**
 * Les textes visibles sous `root` et dans `clip` dont le contraste avec leur fond peint est inférieur à
 * `minimum` (4,5:1 pour un texte, WCAG 1.4.3 AA), avec, pour chacun, sa couleur, son fond et le rapport.
 */
export async function lowContrastTexts(page: Page, { root = 'body', clip, minimum = 4.5 }: { root?: string; clip?: Box; minimum?: number } = {}): Promise<ContrastFailure[]> {
  const shot = await stableCapture(page, root, clip);
  const failures: ContrastFailure[] = [];
  for (const { text, color, box } of shot.texts) {
    const background = backgroundIn(shot.image, shot.clip, box);
    const ink = parseColor(color);
    const blended = ink.rgb.map((channel, i) => Math.round(background[i]! + (channel - background[i]!) * ink.alpha)) as unknown as Rgb;
    const ratio = contrastRatio(blended, background);
    if (ratio < minimum) failures.push({ text, color: hex(ink.rgb), background: hex(background), ratio: Math.round(ratio * 100) / 100 });
  }
  return failures;
}

/** Les couleurs des textes visibles sous `root`, en `#rrggbb` : de quoi vérifier ce qu'un audit a couvert. */
export async function shownColors(page: Page, root = 'body'): Promise<Set<string>> {
  const viewport = page.viewportSize()!;
  const texts = await shownTexts(page, root, { x: 0, y: 0, width: viewport.width, height: viewport.height });
  return new Set(texts.map(({ color }) => hex(parseColor(color).rgb)));
}

/** La couleur la plus fréquente de la zone `box` de la page : le fond d'un ruban, d'une barre. */
export async function paintedBackground(page: Page, box: Box): Promise<Rgb> {
  const shot = await capture(page, box);
  return backgroundIn(shot.image, shot.clip, box);
}
