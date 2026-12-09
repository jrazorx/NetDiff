// La notation des scénarios de la recherche (docs/research/diff-net-algorithme-et-cas-de-test.md, §4) :
// une chaîne s'écrit comme la suite de ses états (Avant 1, Après 1, Avant 2, …), et un diff net se lit
// comme la liste de ses lignes changées, `-X` pour une ligne de la base, `+X` pour une ligne de l'Après.

import type { Chain, ChainState, NetDiff, OverlapEventKind, OverlapNature, StateOrigin } from '../../src/engine/index.ts';
import { text } from '../cobol/pgm0.ts';

/** La chaîne dont les états sont, dans l'ordre, Avant 1, Après 1, Avant 2, Après 2… */
export function chainOf(...states: (readonly string[])[]): Chain {
  const changeSets = [];
  for (let i = 0; i < states.length; i += 2) {
    changeSets.push({ before: text(states[i]!), after: text(states[i + 1]!) });
  }
  return { changeSets };
}

/** La même chaîne, tous ses états importés d'un dossier (ADR-0007). */
export function imported(chain: Chain): Chain {
  return { changeSets: chain.changeSets.map((changeSet) => ({ ...changeSet, origins: { before: 'imported', after: 'imported' } })) };
}

/** La même chaîne, dont un état a une autre origine : un état importé remplacé par un collage, par exemple. */
export function withOrigin(chain: Chain, { changeSet, side }: ChainState, origin: StateOrigin): Chain {
  const changeSets = chain.changeSets.map((current, index) =>
    index === changeSet - 1 ? { ...current, origins: { ...current.origins, [side]: origin } } : current,
  );
  return { changeSets };
}

/** Le texte d'une ligne dans ses colonnes 7 à 72, sans blancs autour : `ADD 1 TO WS-CPT`, `*`. */
export function code(line: string): string {
  return line.slice(6, 72).trim();
}

/** Les lignes changées du diff net, dans l'ordre : pour chaque différence, ses `-` puis ses `+`. */
export function changes(netDiff: NetDiff): string[] {
  return netDiff.differences.flatMap((difference) => [
    ...netDiff.reconstructedBase.slice(difference.base.start, difference.base.end).map((line) => `-${code(line)}`),
    ...netDiff.after.slice(difference.after.start, difference.after.end).map((line) => `+${code(line)}`),
  ]);
}

const LETTER: Record<OverlapNature, string> = { 'probable-overwrite': 'É', reintroduction: 'R', ambiguous: '?', other: '!' };

const CASE: Record<OverlapEventKind, string> = {
  'third-party-modification': '(i)',
  'third-party-deletion': '(ii)',
  'work-item-modification': '(iii)',
  'work-item-deletion': '(iii)',
  reintroduction: 'R',
};

/**
 * Les chevauchements du diff net, en clair, dans l'ordre du document :
 * - leur nature, par la lettre de leur marqueur (`É`, `R`, `?`, `!`) ;
 * - où ils sont posés : `=X` une ligne de contexte, `-X` une ligne de la base dans une différence, `+X`
 *   une ligne de l'Après dans une différence, `×X` les lignes d'un bandeau ;
 * - ce qui s'y est passé, avec les cas de la recherche : `(i) écart 1 : X → Y` un tiers modifie une ligne
 *   du Work Item, `(ii) écart 1 : X` un tiers en supprime une, `(iii) change set 2 : X → Y` (ou `: X`) le
 *   Work Item modifie (ou supprime) une ligne tierce, `R change set 2 : X` le Work Item réintroduit une ligne.
 */
export function overlapsOf(netDiff: NetDiff): { nature: string; at: string; events: string[] }[] {
  return netDiff.overlaps.map(({ nature, place, difference, events }) => {
    let at: string;
    if (place.kind === 'banner') {
      at = `×${place.lines.map(code).join(' / ')}`;
    } else {
      const lines = place.side === 'base' ? netDiff.reconstructedBase : netDiff.after;
      const sign = place.side === 'after' ? '+' : difference === null ? '=' : '-';
      at = sign + lines.slice(place.lines.start, place.lines.end).map(code).join(' / ');
    }
    return {
      nature: LETTER[nature],
      at,
      events: events.map((event) => {
        const where = event.kind.startsWith('third-party') ? `écart ${event.changeSet}` : `change set ${event.changeSet}`;
        const touched = event.lines.map(code).join(' / ');
        const by = event.replacement.length > 0 ? ` → ${event.replacement.map(code).join(' / ')}` : '';
        return `${CASE[event.kind]} ${where} : ${touched}${event.kind.endsWith('modification') ? by : ''}`;
      }),
    };
  });
}

/** Une instruction en zone B (colonne 12). */
export function zoneB(statement: string): string {
  return `           ${statement}`;
}

/** Une instruction imbriquée d'un niveau (colonne 15). */
export function nested(statement: string): string {
  return `              ${statement}`;
}

/** `lines` dont la ligne d'indice `index` est remplacée par `replacement` (aucune ligne pour la supprimer). */
export function replaced(lines: readonly string[], index: number, ...replacement: string[]): string[] {
  return [...lines.slice(0, index), ...replacement, ...lines.slice(index + 1)];
}

/** `lines` avec `insertion` insérées avant la ligne d'indice `index`. */
export function inserted(lines: readonly string[], index: number, ...insertion: string[]): string[] {
  return [...lines.slice(0, index), ...insertion, ...lines.slice(index)];
}
