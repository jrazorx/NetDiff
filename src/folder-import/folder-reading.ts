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
  /** Ses sous-dossiers directs qui n'ont aucun fichier, même plus bas : aucun chemin ne les montre. */
  readonly emptyFolders: readonly string[];
  /** Les octets d'un fichier de la liste. */
  read(path: string): Promise<ArrayBuffer>;
}

/**
 * Le dossier choisi dans le sélecteur de dossier du navigateur (`<input webkitdirectory>`) : le chemin de
 * chaque fichier y commence par le nom du dossier choisi, que le format ignore (ADR-0007). Le sélecteur ne
 * donne que des fichiers : un sous-dossier vide n'y paraît pas, et l'import ne peut pas le nommer. Le dépôt,
 * lui, le voit.
 */
export function chosenFolder(files: Iterable<File>): FolderListing {
  const byPath = new Map<string, File>();
  for (const file of files) byPath.set(file.webkitRelativePath.split('/').slice(1).join('/'), file);
  return { paths: [...byPath.keys()], emptyFolders: [], read: (path) => byPath.get(path)!.arrayBuffer() };
}

/**
 * Les entrées des dossiers lâchés sur la page, parmi ce que porte un dépôt : `droppedFolder` en parcourt une.
 * À demander pendant le gestionnaire de drop, avant toute attente : le navigateur n'en donne plus rien dès que
 * le gestionnaire lui rend la main.
 */
export function droppedDirectories(transfer: DataTransfer | null): FileSystemDirectoryEntry[] {
  return [...(transfer?.items ?? [])].flatMap((item) => {
    const entry = item.kind === 'file' ? item.webkitGetAsEntry() : null;
    return entry?.isDirectory ? [entry as FileSystemDirectoryEntry] : [];
  });
}

/**
 * Le dossier lâché sur la page, parcouru en entier : comme pour le bouton, les chemins de ses fichiers
 * partent de ses sous-dossiers, sans son propre nom. Ses sous-dossiers directs sans aucun fichier sont
 * donnés à part.
 */
export async function droppedFolder(folder: FileSystemDirectoryEntry): Promise<FolderListing> {
  const byPath = new Map<string, FileSystemFileEntry>();
  const subfolders: string[] = [];
  const visit = async (directory: FileSystemDirectoryEntry, prefix: string): Promise<void> => {
    const entries = await entriesOf(directory);
    await Promise.all(
      entries.map(async (entry) => {
        if (entry.isDirectory) {
          if (prefix === '') subfolders.push(entry.name);
          await visit(entry as FileSystemDirectoryEntry, `${prefix}${entry.name}/`);
        } else if (entry.isFile) byPath.set(`${prefix}${entry.name}`, entry as FileSystemFileEntry);
      }),
    );
  };
  await visit(folder, '');
  const paths = [...byPath.keys()];
  const filled = new Set(paths.map((path) => path.split('/')[0]));
  return {
    paths,
    emptyFolders: subfolders.filter((name) => !filled.has(name)),
    read: async (path) => (await new Promise<File>((resolve, reject) => byPath.get(path)!.file(resolve, reject))).arrayBuffer(),
  };
}

/** Les entrées d'un dossier : le navigateur les rend par lots (environ 100), jusqu'à un lot vide. */
async function entriesOf(directory: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = directory.createReader();
  const batch = () => new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
  const entries: FileSystemEntry[] = [];
  for (let next = await batch(); next.length > 0; next = await batch()) entries.push(...next);
  return entries;
}

/** Les fichiers d'un plan, lus. */
export interface FolderRead {
  readonly sources: readonly ImportedSource[];
  /**
   * Les fichiers qui ne sont pas de l'UTF-8 valide, dans l'ordre des sources et de leur chaîne :
   * `PGMTST1/3-avant.cbl`. Leur état n'est pas importé : il reste à coller.
   */
  readonly unreadable: readonly string[];
}

/** Les sources d'un plan, tous leurs fichiers lus : la session ne reçoit rien tant qu'un seul reste à lire. */
export async function readSources(plan: ImportPlan, folder: FolderListing): Promise<FolderRead> {
  const unreadable = new Set<string>();
  // L'état vide d'une source créée ou supprimée n'a pas de fichier à lire ; un état manquant reste à coller.
  const state = async (planned: PlannedState): Promise<StateText | undefined> => {
    switch (planned.kind) {
      case 'empty':
        return { text: '', origin: { kind: 'empty' } };
      case 'missing':
        return undefined;
      case 'file': {
        const text = decode(await folder.read(planned.path));
        if (text === null) {
          unreadable.add(planned.path);
          return undefined;
        }
        return { text, origin: { kind: 'imported', name: planned.name } };
      }
    }
  };
  const sources = await Promise.all(
    plan.sources.map(async ({ name, changeSets }) => ({
      name,
      changeSets: await Promise.all(changeSets.map(async ({ before, after }) => ({ before: await state(before), after: await state(after) }))),
    })),
  );
  // Les lectures, en parallèle, finissent dans n'importe quel ordre : celui du plan ne change pas.
  const states = plan.sources.flatMap(({ changeSets }) => changeSets.flatMap(({ before, after }) => [before, after]));
  const paths = states.flatMap((planned) => (planned.kind === 'file' ? [planned.path] : []));
  return { sources, unreadable: paths.filter((path) => unreadable.has(path)) };
}

/**
 * Le texte d'un fichier, en UTF-8 strict ; un BOM en tête n'en fait pas partie. Null s'il n'est pas de
 * l'UTF-8 valide : un décodage tolérant remplacerait des octets par « � » sans rien dire, et le diff net
 * montrerait des différences fantômes.
 */
function decode(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
