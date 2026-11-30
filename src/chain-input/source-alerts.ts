// Les alertes d'une source, toujours non bloquantes : celles d'un état de la chaîne (un texte collé), et
// celles de toute la chaîne. Le relecteur les retrouve en point orange sur l'état concerné dans la frise
// et sur la pastille de la source.

import type { NetDiff } from '../engine';
import type { SourceNaming } from './source-naming';

export interface SourceAlerts {
  /** Les alertes du texte de chaque zone : un point orange sur son état, leur texte au survol et dans l'étape. */
  readonly zones: readonly (readonly string[])[];
  /** Toutes celles qui restent sur la chaîne, celles des zones comprises : un point orange sur la pastille. */
  readonly all: readonly string[];
}

/** Les alertes d'une source : un texte qui porte un autre nom qu'elle, et celles du moteur (code déplacé). */
export function sourceAlerts(naming: SourceNaming, netDiff: NetDiff | null): SourceAlerts {
  const zones = naming.warnings.map((warning) => (warning === undefined ? [] : [warning]));
  return { zones, all: [...zones.flat(), ...(netDiff?.alerts ?? []).map((alert) => alert.message)] };
}
