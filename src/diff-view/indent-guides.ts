// Les guides d'indentation (spec #20, décision « guides d'indentation ») : de petites barres verticales
// aux colonnes `départ`, `départ + pas`, `départ + 2 × pas`… dessinées seulement dans les blancs en tête
// de ligne. Un guide en colonne c se dessine sur une ligne dont le premier caractère non blanc des
// colonnes 8 à 72 est à droite de c ; la colonne 7 (`D`, `*`, `-`) ne compte pas.
//
// Le calcul se partage en deux, pour que changer le réglage redessine les guides sans reconstruire le diff :
// - l'indentation de chaque ligne, calculée une fois depuis son texte, sans lire le DOM (`indentations`),
//   que chaque cellule de code porte dans la propriété CSS `--indent` ;
// - le réglage, posé sur le cadre de la vue (`applyIndentGuides`), d'où le CSS tire les guides de chaque
//   cellule (diff-view.css, « Guides d'indentation »).

/** Le réglage des guides : un guide tous les `step` caractères à partir de la colonne `start`. */
export interface IndentGuides {
  /** La colonne du premier guide, de 8 à 72. */
  readonly start: number;
  /** L'écart entre deux guides, en caractères, de 1 à 12. */
  readonly step: number;
}

/** Le réglage par défaut : un guide tous les 3 caractères à partir de la Colonne B. */
export const DEFAULT_INDENT_GUIDES: IndentGuides = { start: 12, step: 3 };

/**
 * Les colonnes des traits qui couvrent toute la hauteur du diff, et avec lesquels un guide se confond : la
 * zone A et la Colonne B. Celui de la colonne 72 passe après elle : aucun guide n'y tombe.
 */
const ZONE_A = 8;
const COLUMN_B = 12;

/** Une colonne au-delà de la dernière : aucun guide n'y est à gauche d'un caractère. */
const NO_COLUMN = 73;

const SPACE = 0x20;

/**
 * L'indentation de chaque ligne d'une source : la colonne de son premier caractère non blanc des colonnes
 * 8 à 72. Une ligne blanche dans ces colonnes prend l'indentation la plus grande de ses deux voisines non
 * blanches les plus proches, ou celle de sa seule voisine en début ou en fin de source ; 0 si toute la
 * source est blanche.
 */
export function indentations(lines: readonly string[]): Uint8Array {
  // L'indentation propre de chaque ligne, 0 pour une ligne blanche.
  const own = Uint8Array.from(lines, indentOf);
  const indents = new Uint8Array(lines.length);
  // De bas en haut : une ligne blanche prend celle de sa voisine non blanche du dessous…
  let below = 0;
  for (let i = lines.length - 1; i >= 0; i--) indents[i] = below = own[i] || below;
  // … de haut en bas : ou celle de sa voisine du dessus, si elle est plus grande.
  let above = 0;
  for (let i = 0; i < lines.length; i++) {
    if (own[i]) above = own[i];
    else if (above > indents[i]!) indents[i] = above;
  }
  return indents;
}

/** La colonne du premier caractère non blanc des colonnes 8 à 72, comptée en caractères ; 0 s'il n'y en a pas. */
function indentOf(line: string): number {
  let column = 0;
  for (let i = 0; i < line.length; i++) {
    const code = line.charCodeAt(i);
    // La seconde moitié d'une paire de substitution n'est pas un caractère de plus.
    if ((code & 0xfc00) === 0xdc00) continue;
    if (++column > 72) return 0;
    if (column >= ZONE_A && code !== SPACE) return column;
  }
  return 0;
}

/**
 * Donne à une cellule de code l'indentation de sa ligne, d'où le CSS tire ses guides. Une ligne indentée
 * en colonne 8 ou moins n'a jamais de guide, quel que soit le réglage : rien à poser.
 */
export function setIndent(cell: HTMLElement, indent: number): void {
  if (indent > ZONE_A) cell.style.setProperty('--indent', String(indent));
}

/**
 * Pose le réglage des guides sur `element`, le cadre de la vue : toutes les cellules de code qu'il contient
 * se redessinent, sans que rien d'autre change. `null` : aucun guide.
 *
 * Le CSS dessine les guides de chaque cellule en deux suites régulières, au pas du réglage : celle des
 * guides entre les colonnes 8 et 12, et celle des guides au-delà de la colonne 12. Un guide en colonne 8
 * ou 12 n'est pas dessiné : il se confondrait avec le trait de sa colonne.
 */
export function applyIndentGuides(element: HTMLElement, guides: IndentGuides | null): void {
  const low = guides ? firstGuideAfter(guides, ZONE_A) : COLUMN_B;
  const high = guides ? firstGuideAfter(guides, COLUMN_B) : NO_COLUMN;
  element.style.setProperty('--indent-guide-low', String(Math.min(low, COLUMN_B)));
  element.style.setProperty('--indent-guide-high', String(Math.min(high, NO_COLUMN)));
  element.style.setProperty('--indent-guide-step', String(guides?.step ?? 1));
}

/** La colonne du premier guide à droite de `column`. */
function firstGuideAfter({ start, step }: IndentGuides, column: number): number {
  return start > column ? start : start + (Math.floor((column - start) / step) + 1) * step;
}
