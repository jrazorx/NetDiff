// Les réglages de la page (spec #20, « Page : réglages et fragment d'adresse ») : le réglage des guides
// d'indentation et le thème. Deux réglages d'affichage, qui ne disent rien du code collé, et la seule
// mémoire de NetDiff (ADR-0002) : ils s'écrivent dans le fragment de l'adresse de la page, que le relecteur
// met en favori, jamais dans un stockage du navigateur.
//
// Le fragment : des paramètres séparés par `&`, `guides=<colonne>,<pas>` ou `guides=aucun`, et
// `theme=clair` ou `theme=sombre`. Les valeurs par défaut ne s'écrivent pas : aux réglages par défaut,
// l'adresse n'a pas de fragment. Rien d'autre n'y va : ni les toggles (ADR-0003), ni la vue, ni l'état du
// panneau, ni rien du code.

import { DEFAULT_INDENT_GUIDES, LAST_COLUMN, ZONE_A, type IndentGuides } from '../diff-view/diff-view';

export type Theme = 'dark' | 'light';

export interface PageSettings {
  /** Le réglage des guides d'indentation ; null, aucun guide. */
  readonly guides: IndentGuides | null;
  readonly theme: Theme;
}

/** Les réglages par défaut : un guide tous les 3 caractères à partir de la Colonne B, et le thème sombre, comme RDz. */
export const DEFAULT_SETTINGS: PageSettings = { guides: DEFAULT_INDENT_GUIDES, theme: 'dark' };

/** Les bornes d'une valeur entière du réglage. */
export interface Bounds {
  readonly min: number;
  readonly max: number;
}

/** L'écart entre deux guides, en caractères. */
export const GUIDE_STEP: Bounds = { min: 1, max: 12 };

/** La colonne du premier guide : de la zone A à la dernière colonne du code. */
export const GUIDE_START: Bounds = { min: ZONE_A, max: LAST_COLUMN };

/** `value` si c'est un entier dans les bornes ; null sinon, et la valeur d'avant est gardée. */
export function within(value: number, { min, max }: Bounds): number | null {
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Le nom de chaque thème dans le fragment. */
const THEME_NAMES: Readonly<Record<Theme, string>> = { dark: 'sombre', light: 'clair' };

/**
 * Les réglages que donne un fragment d'adresse (`location.hash`), lu une fois, à l'ouverture. Un paramètre
 * inconnu est ignoré ; un paramètre illisible aussi, et sa valeur par défaut s'applique.
 */
export function readSettings(fragment: string): PageSettings {
  let { guides, theme } = DEFAULT_SETTINGS;
  for (const parameter of fragment.replace(/^#/, '').split('&')) {
    const equals = parameter.indexOf('=');
    if (equals < 0) continue;
    const name = parameter.slice(0, equals);
    const value = parameter.slice(equals + 1);
    if (name === 'guides') guides = readGuides(value, guides);
    else if (name === 'theme') theme = (Object.keys(THEME_NAMES) as Theme[]).find((key) => THEME_NAMES[key] === value) ?? theme;
  }
  return { guides, theme };
}

/** Le réglage des guides que dit `value` : `aucun`, ou `<colonne>,<pas>` dans les bornes ; `otherwise` si elle est illisible. */
function readGuides(value: string, otherwise: IndentGuides | null): IndentGuides | null {
  if (value === 'aucun') return null;
  const [, column, every] = /^(\d{1,2}),(\d{1,2})$/.exec(value) ?? [];
  const start = within(Number(column), GUIDE_START);
  const step = within(Number(every), GUIDE_STEP);
  return start !== null && step !== null ? { start, step } : otherwise;
}

/** Le fragment qui retient des réglages, sans « # » : vide aux réglages par défaut. */
export function settingsFragment({ guides, theme }: PageSettings): string {
  const parameters: string[] = [];
  if (guides === null) parameters.push('guides=aucun');
  else if (guides.start !== DEFAULT_INDENT_GUIDES.start || guides.step !== DEFAULT_INDENT_GUIDES.step) {
    parameters.push(`guides=${guides.start},${guides.step}`);
  }
  if (theme !== DEFAULT_SETTINGS.theme) parameters.push(`theme=${THEME_NAMES[theme]}`);
  return parameters.join('&');
}

/**
 * Réécrit le fragment de l'adresse de la page avec ces réglages, en remplaçant l'entrée courante de
 * l'historique : ni navigation, ni nouvelle entrée, et le code collé reste là. Aucune affectation de
 * `location` (test des API interdites).
 */
export function rememberSettings(settings: PageSettings): void {
  const address = new URL(window.location.href);
  address.hash = settingsFragment(settings);
  history.replaceState(history.state, '', address);
}
