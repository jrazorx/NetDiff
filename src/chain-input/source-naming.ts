// Le nom d'une source : celui que le relecteur a tapé, sinon le nom détecté par le moteur sur le premier
// texte collé qui en porte un (spec, stories 31 à 35). Et l'avertissement de chaque texte qui porte un
// autre nom : un texte collé dans la mauvaise source.

import type { Chain, DetectedNames } from '../engine';
import { textOf, zoneCount, zoneOf, type SourceInput } from './source-input';

/** Les noms détectés au dernier calcul d'une source, avec la chaîne de ce calcul. */
export interface Detection {
  readonly chain: Chain;
  readonly names: readonly DetectedNames[];
}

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

export function sourceNaming(source: SourceInput, detection: Detection | null): SourceNaming {
  const zones = Array.from({ length: zoneCount(source) }, (_, zone) => detectedName(source, zone, detection));
  const detected = zones.find((name) => typeof name === 'string') ?? null;
  const typed = source.name === null ? null : source.name.trim().toUpperCase();
  const name = typed ?? detected ?? '';
  const warnings = zones.map((zoneName) =>
    zoneName && name && !sameName(zoneName, name)
      ? `Ce texte porte le nom ${zoneName}, pas ${name} : est-il collé dans la bonne source ?`
      : undefined,
  );
  return { name, state: stateOf(source, name, typed !== null, zones), zones, warnings };
}

/** Le nom détecté du texte d'une zone, s'il a été calculé sur ce texte-là. */
function detectedName(source: SourceInput, zone: number, detection: Detection | null): string | null | undefined {
  const text = textOf(source, zone);
  if (!text || !detection) return undefined;
  const { changeSet, side } = zoneOf(zone);
  if (detection.chain.changeSets[changeSet]?.[side] !== text.text) return undefined;
  return detection.names[changeSet]?.[side] ?? null;
}

function stateOf(source: SourceInput, name: string, typed: boolean, zones: readonly (string | null | undefined)[]): NameState {
  if (name.includes('?')) return 'incomplete';
  if (name !== '') return typed ? 'typed' : 'detected';
  if (typed) return 'missing';
  // Sans nom : à saisir dès qu'un texte collé (pas un Avant 1 vide) a été analysé sans en donner.
  const analysed = zones.some((zoneName, zone) => zoneName === null && textOf(source, zone)?.origin.kind !== 'empty');
  return analysed ? 'missing' : 'awaiting';
}

/** Deux noms de même longueur, dont un `?` peut valoir n'importe quel caractère. */
function sameName(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && a[i] !== '?' && b[i] !== '?') return false;
  return true;
}
