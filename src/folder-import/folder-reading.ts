// La lecture d'un dossier de sources par le navigateur, sur le poste : rien n'est envoyé (ADR-0002). Le
// dossier choisi par le bouton, ou déposé sur la page, devient la liste des chemins relatifs de ses
// fichiers, que lit le module pur de lecture des noms (import-plan.ts), et de quoi lire chacun. Les fichiers
// d'un plan ne sont lus qu'ensuite, tous, avant que la session ne soit remplacée.

import type { ImportedSource, StateText } from '../chain-input/source-input';
import { statesOf, type ImportPlan, type PlannedState } from './import-plan';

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

declare global {
  interface DataTransferItem {
    /** File System Access, dans Chrome et Edge en contexte sécurisé (https, localhost, file://) : absent de lib.dom. */
    getAsFileSystemHandle?(): Promise<FileSystemHandle | null>;
  }
}

/**
 * Le dossier déposé ne se lit pas dans ce navigateur, sur la version hors-ligne : sans handle (Brave retire File
 * System Access), il ne reste que ses entrées, que Chromium ne liste pas en file://. Le bouton, lui, le lit.
 */
export class OfflineDropUnsupported extends Error {}

/** Un dossier lâché sur la page : son nom, et de quoi le parcourir. */
export interface DroppedFolder {
  readonly name: string;
  /** Le parcourt en entier ; échoue si le dossier n'est plus accessible. */
  list(): Promise<FolderListing>;
}

/** Les éléments d'un dépôt qui sont des dossiers, avec leur entrée. */
function directoryItems(transfer: DataTransfer | null): [DataTransferItem, FileSystemDirectoryEntry][] {
  return [...(transfer?.items ?? [])].flatMap((item) => {
    const entry = item.kind === 'file' ? item.webkitGetAsEntry() : null;
    return entry?.isDirectory ? [[item, entry as FileSystemDirectoryEntry] as [DataTransferItem, FileSystemDirectoryEntry]] : [];
  });
}

/** Le dépôt porte au moins un dossier. À demander pendant le gestionnaire de drop. */
export function holdsFolder(transfer: DataTransfer | null): boolean {
  return directoryItems(transfer).length > 0;
}

/**
 * Les dossiers lâchés sur la page. À demander pendant le gestionnaire de drop, avant toute attente : le
 * navigateur n'en donne plus rien dès que le gestionnaire lui rend la main. Chacun se parcourt ensuite par
 * son handle (File System Access) quand le navigateur en donne un : en file://, Chrome et Edge refusent de
 * lister un dossier déposé par ses entrées. Sans handle, il se parcourt par ses entrées : en file://, leur
 * échec est `OfflineDropUnsupported`.
 */
export function droppedFolders(transfer: DataTransfer | null): DroppedFolder[] {
  return directoryItems(transfer).map(([item, entry]) => {
    const handle = item.getAsFileSystemHandle?.();
    const list = async () => {
      if (handle) return handleListing(handle);
      try {
        return await entryListing(entry);
      } catch (error) {
        throw location.protocol === 'file:' ? new OfflineDropUnsupported('Dossier déposé illisible en file://', { cause: error }) : error;
      }
    };
    return { name: entry.name, list };
  });
}

/** Le dossier parcouru par son handle : les chemins de ses fichiers partent de ses sous-dossiers. */
async function handleListing(handle: Promise<FileSystemHandle | null>): Promise<FolderListing> {
  const folder = await handle;
  if (folder?.kind !== 'directory') throw new DOMException('Le dossier déposé ne se lit plus.', 'NotFoundError');
  const files = new Map<string, () => Promise<File>>();
  const subfolders: string[] = [];
  const visit = async (directory: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    const children: (FileSystemDirectoryHandle | FileSystemFileHandle)[] = [];
    for await (const child of directory.values()) children.push(child);
    await Promise.all(
      children.map(async (child) => {
        if (child.kind === 'directory') {
          if (prefix === '') subfolders.push(child.name);
          await visit(child, `${prefix}${child.name}/`);
        } else files.set(`${prefix}${child.name}`, () => child.getFile());
      }),
    );
  };
  await visit(folder as FileSystemDirectoryHandle, '');
  return listing(files, subfolders);
}

/** Le dossier parcouru par ses entrées : les chemins de ses fichiers partent de ses sous-dossiers. */
async function entryListing(folder: FileSystemDirectoryEntry): Promise<FolderListing> {
  const files = new Map<string, () => Promise<File>>();
  const subfolders: string[] = [];
  const visit = async (directory: FileSystemDirectoryEntry, prefix: string): Promise<void> => {
    const entries = await entriesOf(directory);
    await Promise.all(
      entries.map(async (entry) => {
        if (entry.isDirectory) {
          if (prefix === '') subfolders.push(entry.name);
          await visit(entry as FileSystemDirectoryEntry, `${prefix}${entry.name}/`);
        } else if (entry.isFile) {
          const file = entry as FileSystemFileEntry;
          files.set(`${prefix}${entry.name}`, () => new Promise<File>((resolve, reject) => file.file(resolve, reject)));
        }
      }),
    );
  };
  await visit(folder, '');
  return listing(files, subfolders);
}

/** Les entrées d'un dossier : le navigateur les rend par lots (environ 100), jusqu'à un lot vide. */
async function entriesOf(directory: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = directory.createReader();
  const batch = () => new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
  const entries: FileSystemEntry[] = [];
  for (let next = await batch(); next.length > 0; next = await batch()) entries.push(...next);
  return entries;
}

/** Le dossier parcouru : ses fichiers, par chemin, et, à part, ses sous-dossiers directs sans aucun fichier. */
function listing(files: ReadonlyMap<string, () => Promise<File>>, subfolders: readonly string[]): FolderListing {
  const paths = [...files.keys()];
  const filled = new Set(paths.map((path) => path.split('/')[0]));
  return {
    paths,
    emptyFolders: subfolders.filter((name) => !filled.has(name)),
    read: async (path) => (await files.get(path)!()).arrayBuffer(),
  };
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
  const paths = plan.sources.flatMap(statesOf).flatMap((planned) => (planned.kind === 'file' ? [planned.path] : []));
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
