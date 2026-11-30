import type { Chain, ComparisonOptions, NetDiff } from '../engine';

export interface EngineRequest {
  readonly id: number;
  readonly chain: Chain;
  /** Les toggles de la barre d'outils, pour tout le calcul. */
  readonly options: ComparisonOptions;
}

export interface EngineResponse {
  readonly id: number;
  readonly netDiff: NetDiff;
}
