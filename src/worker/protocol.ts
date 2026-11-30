import type { Chain, ComparisonOptions, NetDiff, ThirdPartyGapLines } from '../engine';

/** Le diff net d'une chaîne. */
export interface NetDiffRequest {
  readonly kind: 'net-diff';
  readonly id: number;
  readonly chain: Chain;
  /** Les toggles de la barre d'outils, pour tout le calcul. */
  readonly options: ComparisonOptions;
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
