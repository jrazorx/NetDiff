// La lecture des noms d'un dossier de sources numérotées, au format de NetDiff (ADR-0007) : chaque
// sous-dossier direct est une source, qui lui donne son nom, et ses fichiers `<n>-avant.<ext>` et
// `<n>-apres.<ext>` sont les états de sa chaîne, rangés par leur numéro. Un module pur : il ne reçoit que
// les chemins relatifs des fichiers, sans le nom du dossier déposé, ne lit aucun texte et ne dépend
// d'aucun navigateur.

/** Un côté d'un change set du plan : le fichier de son état, ou un état vide. */
export type PlannedState = PlannedFile | EmptyState;

/** Le fichier d'un état. */
export interface PlannedFile {
  readonly kind: 'file';
  /** Son chemin relatif dans le dossier : `PGMTST1/3-avant.cbl`. */
  readonly path: string;
  /** Le nom de son fichier, que l'état affiche : `3-avant.cbl`. */
  readonly name: string;
}

/** L'Avant 1 vide d'une source créée par le Work Item, ou l'Après vide d'une source supprimée. */
export interface EmptyState {
  readonly kind: 'empty';
}

export interface PlannedChangeSet {
  readonly before: PlannedState;
  readonly after: PlannedState;
}

export interface PlannedSource {
  /** Le nom de la source : celui de son sous-dossier, en majuscules. */
  readonly name: string;
  /** Sa chaîne, dans l'ordre des numéros. */
  readonly changeSets: readonly PlannedChangeSet[];
}

/** Ce que le dossier donne à importer. */
export interface ImportPlan {
  readonly sources: readonly PlannedSource[];
}

/** Un état lu dans un nom de fichier : son numéro et son côté. */
interface NumberedState extends PlannedFile {
  readonly number: number;
  readonly side: 'before' | 'after';
}

const STATE_NAME = /^(\d+)-(avant|apres)\.[^.]+$/i;

/** Le plan d'import d'un dossier, d'après les chemins relatifs de ses fichiers. */
export function planImport(paths: readonly string[]): ImportPlan {
  const folders = new Map<string, NumberedState[]>();
  for (const path of paths) {
    const [folder, name, ...deeper] = path.split('/');
    if (folder === undefined || name === undefined || deeper.length > 0) continue;
    const match = STATE_NAME.exec(name);
    if (!match) continue;
    const state: NumberedState = { kind: 'file', path, name, number: Number(match[1]), side: match[2]!.toLowerCase() === 'avant' ? 'before' : 'after' };
    folders.set(folder, [...(folders.get(folder) ?? []), state]);
  }
  // L'ordre alphabétique des noms en majuscules, caractère par caractère : le même sur tous les postes,
  // quelle que soit la langue du navigateur. Une source a toujours au moins un change set.
  const sources = [...folders]
    .map(([folder, states]) => ({ folder, name: folder.toUpperCase(), changeSets: pairs(states) }))
    .filter(({ changeSets }) => changeSets.length > 0)
    .toSorted((a, b) => compare(a.name, b.name) || compare(a.folder, b.folder))
    .map(({ name, changeSets }) => ({ name, changeSets }));
  return { sources };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const EMPTY: EmptyState = { kind: 'empty' };

/**
 * La chaîne d'une source : chaque Avant suivi de l'Après du numéro suivant forme un change set. Un Après
 * seul est un change set à Avant vide (une source créée), un Avant seul un change set à Après vide (une
 * source supprimée).
 */
function pairs(states: readonly NumberedState[]): PlannedChangeSet[] {
  // Deux états de même numéro (`2-avant.cbl` et `2-apres.cbl`) se rangent par leur chemin : le plan ne
  // dépend pas de l'ordre où le navigateur énumère les fichiers.
  const ordered = states.toSorted((a, b) => a.number - b.number || compare(a.path, b.path));
  const changeSets: PlannedChangeSet[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const state = ordered[i]!;
    const next = ordered[i + 1];
    if (state.side === 'before' && next?.side === 'after' && next.number === state.number + 1) {
      changeSets.push({ before: planned(state), after: planned(next) });
      i++;
    } else if (state.side === 'after') {
      changeSets.push({ before: EMPTY, after: planned(state) });
    } else {
      changeSets.push({ before: planned(state), after: EMPTY });
    }
  }
  return changeSets;
}

function planned({ path, name }: NumberedState): PlannedFile {
  return { kind: 'file', path, name };
}
