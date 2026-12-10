// Le nom d'une source : celui que le relecteur a tapé, sinon le nom détecté par le moteur sur le premier
// texte collé qui en porte un (spec, stories 31 à 35). Et l'avertissement de chaque texte qui porte un
// autre nom : un texte collé dans la mauvaise source.

import { computedOn, textOf, zoneCount, type Computation, type SourceInput } from './source-input';
import { zoneOf } from './zones';

/**
 * D'où vient le nom : tapé par le relecteur, détecté, détecté ou tapé mais à compléter (des `?` à la place
 * des caractères que fournit le programme appelant), absent après détection (à saisir), ou attendu du
 * premier collage.
 */
export type NameState = 'typed' | 'detected' | 'incomplete' | 'missing' | 'awaiting';

export interface SourceNaming {
  /** Le nom de la source, en majuscules ; '' s'il n'est ni tapé ni détecté. */
  readonly name: string;
  readonly state: NameState;
  /** Le nom détecté du texte de chaque zone : null s'il n'en a pas, undefined s'il n'est pas collé ou pas encore analysé. */
  readonly zones: readonly (string | null | undefined)[];
  /** L'avertissement de chaque zone dont le texte porte un autre nom que la source. */
  readonly warnings: readonly (string | undefined)[];
}

/** Le nom d'une source et de chacun de ses textes, d'après les noms détectés au dernier calcul. */
export function sourceNaming(source: SourceInput, computation: Computation | null): SourceNaming {
  const zones = Array.from({ length: zoneCount(source) }, (_, zone) => detectedName(source, zone, computation));
  const detected = zones.find((name) => typeof name === 'string') ?? null;
  const typed = source.name === null ? null : source.name.trim().toUpperCase();
  const name = typed ?? detected ?? '';
  const warnings = zones.map((zoneName, zone) => (zoneName && name && !sameName(zoneName, name) ? misnamed(source, zone, zoneName, name) : undefined));
  return { name, state: stateOf(source, name, typed !== null, zones), zones, warnings };
}

/**
 * L'avertissement d'un texte qui porte un autre nom que la source : collé dans la mauvaise source, ou, importé,
 * rangé dans le mauvais dossier, celui de la source.
 */
function misnamed(source: SourceInput, zone: number, zoneName: string, name: string): string {
  const where = textOf(source, zone)?.origin.kind === 'imported' ? 'rangé dans le bon dossier' : 'collé dans la bonne source';
  return `Ce texte porte le nom ${zoneName}, pas ${name} : est-il ${where} ?`;
}

/** Le nom détecté du texte d'une zone, s'il a été calculé sur ce texte-là. */
function detectedName(source: SourceInput, zone: number, computation: Computation | null): string | null | undefined {
  if (!computation || !computedOn(source, computation.chain, zone)) return undefined;
  const { changeSet, side } = zoneOf(zone);
  return computation.netDiff.names[changeSet]?.[side] ?? null;
}

function stateOf(source: SourceInput, name: string, typed: boolean, zones: readonly (string | null | undefined)[]): NameState {
  if (name.includes('?')) return 'incomplete';
  if (name !== '') return typed ? 'typed' : 'detected';
  if (typed) return 'missing';
  // Sans nom : à saisir dès qu'un texte collé (pas l'Avant 1 vide d'une source créée, ni l'Après vide
  // d'une source supprimée) a été analysé sans en donner.
  const analysed = zones.some((zoneName, zone) => zoneName === null && textOf(source, zone)?.origin.kind !== 'empty');
  return analysed ? 'missing' : 'awaiting';
}

/** Deux noms de même longueur, dont un `?` peut valoir n'importe quel caractère. */
function sameName(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && a[i] !== '?' && b[i] !== '?') return false;
  return true;
}
