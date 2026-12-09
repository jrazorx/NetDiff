// Les messages entre la page et le Worker du calcul, et la façon dont les textes d'une chaîne y passent :
// chacun une seule fois.

import type { Chain, ChangeSet, ComparisonOptions, NetDiff, StateOrigin, ThirdPartyGapLines } from '../engine';

/** Le diff net d'une chaîne. */
export interface NetDiffRequest {
  readonly kind: 'net-diff';
  readonly id: number;
  /** Les textes des états de la chaîne : Avant 1, Après 1, Avant 2… */
  readonly states: readonly StateText[];
  /** L'origine de chacun de ces états, pour les contrôles de saisie : quelques octets, envoyés à chaque fois. */
  readonly origins: readonly StateOrigin[];
  /** Les toggles de la barre d'outils, pour tout le calcul. */
  readonly options: ComparisonOptions;
}

/**
 * Le texte d'un état de la chaîne, tel qu'il passe au Worker, qui n'en reçoit qu'une copie : le texte
 * lui-même, `null` s'il n'est pas encore collé, ou un renvoi à un texte que le Worker a déjà. Le clonage
 * structuré de postMessage copierait deux fois deux chaînes égales.
 */
export type StateText = string | null | SameText;

/**
 * Le même texte que l'état précédent de la chaîne (`previous`), un Avant identique à l'Après d'avant : le
 * Worker n'en garde qu'une copie. Ou le même texte que cet état dans la demande précédente (`unchanged`) :
 * un toggle ou un collage ailleurs dans la chaîne ne recopie pas tous les textes.
 */
export interface SameText {
  readonly same: 'previous' | 'unchanged';
}

/** Les lignes et les jetons de coloration d'un écart tiers, quand le relecteur ouvre son diff. */
export interface GapLinesRequest {
  readonly kind: 'gap-lines';
  /** L'Après du change set qui ouvre l'écart. */
  readonly after: string;
  /** L'Avant du change set suivant. */
  readonly nextBefore: string;
}

export type EngineRequest = NetDiffRequest | GapLinesRequest;

export interface NetDiffResponse {
  readonly kind: 'net-diff';
  readonly id: number;
  readonly netDiff: NetDiff;
}

export interface GapLinesResponse {
  readonly kind: 'gap-lines';
  readonly lines: ThirdPartyGapLines;
}

export type EngineResponse = NetDiffResponse | GapLinesResponse;

const PREVIOUS: SameText = { same: 'previous' };
const UNCHANGED: SameText = { same: 'unchanged' };

/** Côté page : les textes d'une chaîne à envoyer au Worker, chacun une seule fois. */
export class StateTextEncoder {
  /** Le texte de chaque état dans la dernière demande envoyée : le Worker l'a gardé. */
  #sent: readonly (string | undefined)[] = [];

  encode({ changeSets }: Chain): StateText[] {
    const texts = changeSets.flatMap(({ before, after }) => [before, after]);
    const states = texts.map((text, state): StateText => {
      if (text === undefined) return null;
      if (state > 0 && text === texts[state - 1]) return PREVIOUS;
      return text === this.#sent[state] ? UNCHANGED : text;
    });
    this.#sent = texts;
    return states;
  }

  /** Le Worker a été remplacé par un neuf, qui n'a encore aucun texte. */
  forget(): void {
    this.#sent = [];
  }
}

/** L'origine de chaque état d'une chaîne, dans l'ordre de ses textes : collé si rien ne la dit. */
export function stateOrigins({ changeSets }: Chain): StateOrigin[] {
  return changeSets.flatMap(({ origins }) => [origins?.before ?? 'pasted', origins?.after ?? 'pasted']);
}

/** Côté Worker : la chaîne d'une demande, dont les textes sont gardés pour la demande suivante. */
export class StateTextDecoder {
  #received: readonly (string | undefined)[] = [];

  decode(states: readonly StateText[], origins: readonly StateOrigin[]): Chain {
    const texts: (string | undefined)[] = [];
    for (const [state, sent] of states.entries()) {
      if (sent === null) texts.push(undefined);
      else if (typeof sent === 'string') texts.push(sent);
      else texts.push(sent.same === 'previous' ? texts[state - 1] : this.#received[state]);
    }
    this.#received = texts;
    const changeSets: ChangeSet[] = [];
    for (let state = 0; state < texts.length; state += 2) {
      changeSets.push({ before: texts[state], after: texts[state + 1], origins: { before: origins[state], after: origins[state + 1] } });
    }
    return { changeSets };
  }
}
