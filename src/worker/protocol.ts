import type { Chain, NetDiff } from '../engine';

export interface EngineRequest {
  readonly id: number;
  readonly chain: Chain;
}

export interface EngineResponse {
  readonly id: number;
  readonly netDiff: NetDiff;
}
