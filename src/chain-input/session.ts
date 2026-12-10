// La session : un Work Item, avec ses sources, chacune avec sa chaîne, et la source affichée. Une valeur
// immuable, comme la saisie de chaque source : chaque geste rend une nouvelle session.

import { edited, importedSource, newSource, type ImportedSource, type SourceInput } from './source-input';

export interface Session {
  /** Toujours au moins une source, dans l'ordre où le relecteur les a ajoutées, ou dans celui de l'import. */
  readonly sources: readonly SourceInput[];
  /** L'identifiant de la source affichée. */
  readonly current: number;
  /** L'identifiant de la prochaine source : jamais celui d'une source retirée. */
  readonly nextId: number;
}

export function newSession(): Session {
  return { sources: [newSource(1)], current: 1, nextId: 2 };
}

export function currentSource(session: Session): SourceInput {
  return session.sources.find(({ id }) => id === session.current) ?? session.sources[0]!;
}

/** Une nouvelle source, vide, que l'assistant affiche aussitôt. */
export function addSource(session: Session): Session {
  const source = newSource(session.nextId);
  return { sources: [...session.sources, source], current: source.id, nextId: session.nextId + 1 };
}

/**
 * Retire une source. Si c'était la source affichée, sa voisine prend sa place ; s'il n'en reste aucune,
 * une nouvelle source vide.
 */
export function removeSource(session: Session, id: number): Session {
  const index = session.sources.findIndex((source) => source.id === id);
  if (index === -1) return session;
  const sources = session.sources.toSpliced(index, 1);
  if (sources.length === 0) return { sources: [newSource(session.nextId)], current: session.nextId, nextId: session.nextId + 1 };
  const current = id === session.current ? sources[Math.min(index, sources.length - 1)]!.id : session.current;
  return { ...session, sources, current };
}

/**
 * Importer un dossier : la session est remplacée par ses sources (au moins une), dans leur ordre, chacune à
 * l'étape « Diff net » ; la première est affichée. Leurs identifiants sont neufs : rien de ce qui a été
 * calculé pour l'ancienne session ne peut leur être attribué.
 */
export function importSources(session: Session, sources: readonly ImportedSource[]): Session {
  const imported = sources.map((source, index) => importedSource(session.nextId + index, source));
  return { sources: imported, current: imported[0]!.id, nextId: session.nextId + imported.length };
}

/**
 * Rétablit une session antérieure, celle d'avant un import : ses sources et la source affichée. Son prochain
 * identifiant reste celui de la session actuelle s'il est plus grand : aucun identifiant donné depuis ne
 * resservira.
 */
export function restoreSession(session: Session, earlier: Session): Session {
  return { ...earlier, nextId: Math.max(earlier.nextId, session.nextId) };
}

/**
 * Vrai si un geste a modifié les sources de la session : en a ajouté ou retiré une, ou changé la chaîne ou le
 * nom de l'une d'elles. Choisir une source ou une étape, ouvrir un remplacement ou y renoncer n'est que de la
 * navigation.
 */
export function sourcesEdited(before: Session, after: Session): boolean {
  return (
    after.sources.length !== before.sources.length ||
    after.sources.some((source, index) => source.id !== before.sources[index]!.id || edited(before.sources[index]!, source))
  );
}

export function selectSource(session: Session, id: number): Session {
  return { ...session, current: id };
}

/** Remplace la saisie d'une source, reconnue à son identifiant. */
export function updateSource(session: Session, source: SourceInput): Session {
  return { ...session, sources: session.sources.map((existing) => (existing.id === source.id ? source : existing)) };
}
