// Côté page : envoie chaque chaîne au Worker et ne rend que le résultat de la dernière demande,
// pour que l'interface reste réactive pendant le calcul et qu'un collage en remplace un autre.

import type { Chain, NetDiff } from '../engine';
import EngineWorker from './engine.worker.ts?worker&inline';
import type { EngineRequest, EngineResponse } from './protocol';

export interface EngineClient {
  compute(chain: Chain): void;
}

export function createEngineClient(onResult: (netDiff: NetDiff) => void): EngineClient {
  const worker = new EngineWorker();
  let latest = 0;
  worker.onmessage = (event: MessageEvent<EngineResponse>) => {
    if (event.data.id === latest) onResult(event.data.netDiff);
  };
  return {
    compute(chain) {
      const request: EngineRequest = { id: ++latest, chain };
      worker.postMessage(request);
    },
  };
}
