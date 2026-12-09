// La lecture d'un dossier de sources par le navigateur, sur le poste : rien n'est envoyé (ADR-0002). Le
// dossier choisi par le bouton, ou déposé sur la page, devient la liste des chemins relatifs de ses
// fichiers, que lit le module pur de lecture des noms (import-plan.ts), et de quoi lire chacun. Les fichiers
// d'un plan ne sont lus qu'ensuite, tous, avant que la session ne soit remplacée.

import type { ImportedSource, StateText } from '../chain-input/source-input';
import type { ImportPlan, PlannedState } from './import-plan';

/** Un dossier choisi ou déposé : les chemins relatifs de ses fichiers, sans le nom du dossier lui-même. */
export interface FolderListing {
  /** `PGMTST1/3-avant.cbl`… */
  readonly paths: readonly string[];
  /** Les octets d'un fichier de la liste. */
  read(path: string): Promise<ArrayBuffer>;
}

/**
 * Le dossier choisi dans le sélecteur de dossier du navigateur (`<input webkitdirectory>`) : le chemin de
 * chaque fichier y commence par le nom du dossier choisi, que le format ignore (ADR-0007).
 */
export function chosenFolder(files: Iterable<File>): FolderListing {
  const byPath = new Map<string, File>();
  for (const file of files) byPath.set(file.webkitRelativePath.split('/').slice(1).join('/'), file);
  return { paths: [...byPath.keys()], read: (path) => byPath.get(path)!.arrayBuffer() };
}

/** Les sources d'un plan, tous leurs fichiers lus : la session ne reçoit rien tant qu'un seul reste à lire. */
export async function readSources(plan: ImportPlan, folder: FolderListing): Promise<ImportedSource[]> {
  // L'état vide d'une source créée ou supprimée n'a pas de fichier à lire ; un état manquant reste à coller.
  const state = async (planned: PlannedState): Promise<StateText | undefined> => {
    switch (planned.kind) {
      case 'empty':
        return { text: '', origin: { kind: 'empty' } };
      case 'missing':
        return undefined;
      case 'file':
        return { text: decode(await folder.read(planned.path)), origin: { kind: 'imported', name: planned.name } };
    }
  };
  return Promise.all(
    plan.sources.map(async ({ name, changeSets }) => ({
      name,
      changeSets: await Promise.all(changeSets.map(async ({ before, after }) => ({ before: await state(before), after: await state(after) }))),
    })),
  );
}

/** Le texte d'un fichier, en UTF-8 ; un BOM en tête n'en fait pas partie. */
function decode(bytes: ArrayBuffer): string {
  return new TextDecoder().decode(bytes);
}
