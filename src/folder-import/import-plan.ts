// La lecture des noms d'un dossier de sources numérotées, au format de NetDiff (ADR-0007) : chaque
// sous-dossier direct est une source, qui lui donne son nom, et ses fichiers `<n>-avant.<ext>` et
// `<n>-apres.<ext>` sont les états de sa chaîne, rangés par leur numéro. Un module pur : il ne reçoit que
// les chemins relatifs des fichiers, sans le nom du dossier déposé, ne lit aucun texte et ne dépend
// d'aucun navigateur.

/** Un côté d'un change set du plan : le fichier de son état. */
export interface PlannedState {
  readonly kind: 'file';
  /** Son chemin relatif dans le dossier : `PGMTST1/3-avant.cbl`. */
  readonly path: string;
  /** Le nom de son fichier, que l'état affiche : `3-avant.cbl`. */
  readonly name: string;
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
interface NumberedState extends PlannedState {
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

/** La chaîne d'une source : chaque Avant suivi de l'Après du numéro suivant forme un change set. */
function pairs(states: readonly NumberedState[]): PlannedChangeSet[] {
  const ordered = states.toSorted((a, b) => a.number - b.number);
  const changeSets: PlannedChangeSet[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const state = ordered[i]!;
    const next = ordered[i + 1];
    if (state.side === 'before' && next?.side === 'after' && next.number === state.number + 1) {
      changeSets.push({ before: planned(state), after: planned(next) });
      i++;
    }
  }
  return changeSets;
}

function planned({ path, name }: NumberedState): PlannedState {
  return { kind: 'file', path, name };
}
