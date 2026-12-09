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

/**
 * Les dossiers lâchés sur la page, parmi ce que porte un dépôt. À demander pendant le gestionnaire de drop,
 * avant toute attente : le navigateur n'en donne plus rien dès que le gestionnaire lui rend la main.
 */
export function droppedFolders(transfer: DataTransfer | null): FileSystemDirectoryEntry[] {
  return [...(transfer?.items ?? [])].flatMap((item) => {
    const entry = item.kind === 'file' ? item.webkitGetAsEntry() : null;
    return entry?.isDirectory ? [entry as FileSystemDirectoryEntry] : [];
  });
}

/**
 * Le dossier lâché sur la page, parcouru en entier : comme pour le bouton, les chemins de ses fichiers
 * partent de ses sous-dossiers, sans son propre nom.
 */
export async function droppedFolder(folder: FileSystemDirectoryEntry): Promise<FolderListing> {
  const byPath = new Map<string, FileSystemFileEntry>();
  const visit = async (directory: FileSystemDirectoryEntry, prefix: string): Promise<void> => {
    const entries = await entriesOf(directory);
    await Promise.all(
      entries.map(async (entry) => {
        if (entry.isDirectory) await visit(entry as FileSystemDirectoryEntry, `${prefix}${entry.name}/`);
        else if (entry.isFile) byPath.set(`${prefix}${entry.name}`, entry as FileSystemFileEntry);
      }),
    );
  };
  await visit(folder, '');
  return {
    paths: [...byPath.keys()],
    read: async (path) => (await new Promise<File>((resolve, reject) => byPath.get(path)!.file(resolve, reject))).arrayBuffer(),
  };
}

/** Les entrées d'un dossier : le navigateur les rend par lots (environ 100), jusqu'à un lot vide. */
async function entriesOf(directory: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = directory.createReader();
  const lot = () => new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
  const entries: FileSystemEntry[] = [];
  for (let next = await lot(); next.length > 0; next = await lot()) entries.push(...next);
  return entries;
}

/** Les sources d'un plan, tous leurs fichiers lus : la session ne reçoit rien tant qu'un seul reste à lire. */
export async function readSources(plan: ImportPlan, folder: FolderListing): Promise<ImportedSource[]> {
  // L'état vide d'une source créée ou supprimée n'a pas de fichier à lire.
  const state = async (planned: PlannedState): Promise<StateText> =>
    planned.kind === 'empty'
      ? { text: '', origin: { kind: 'empty' } }
      : { text: decode(await folder.read(planned.path)), origin: { kind: 'imported', name: planned.name } };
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
