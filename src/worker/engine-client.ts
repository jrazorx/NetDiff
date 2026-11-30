// Côté page : envoie chaque chaîne au Worker, avec les options de comparaison, et ne rend que le
// résultat de la dernière demande, pour que l'interface reste réactive pendant le calcul et qu'un
// collage ou un toggle en remplace un autre.
//
// Un seul calcul à la fois : une demande faite pendant un calcul attend la fin de celui-ci, et seule
// la dernière attend. Dix collages rapides ne font que deux calculs, pas dix à la suite, et le résultat
// d'un calcul déjà dépassé n'est jamais lu (ni donc recopié dans la page).

import type { Chain, ComparisonOptions, NetDiff } from '../engine';
import EngineWorker from './engine.worker.ts?worker&inline';
import type { EngineRequest, EngineResponse } from './protocol';

export interface EngineClient {
  compute(chain: Chain, options: ComparisonOptions): void;
  /** Arrête le Worker : la source est retirée de la session. */
  dispose(): void;
}

interface Demand {
  readonly chain: Chain;
  readonly options: ComparisonOptions;
}

/** Le diff net de la dernière chaîne demandée, avec cette chaîne : les plages de lignes renvoient à ses textes. */
export function createEngineClient(onResult: (netDiff: NetDiff, chain: Chain) => void): EngineClient {
  const worker = new EngineWorker();
  let latest = 0;
  let latestChain: Chain = { changeSets: [] };
  let busy = false;
  let waiting: Demand | null = null;

  const send = ({ chain, options }: Demand) => {
    busy = true;
    latestChain = chain;
    const request: EngineRequest = { id: ++latest, chain, options };
    worker.postMessage(request);
  };

  worker.onmessage = (event: MessageEvent<EngineResponse>) => {
    if (waiting) {
      // Une demande plus récente attend : ce résultat est dépassé.
      const next = waiting;
      waiting = null;
      send(next);
      return;
    }
    const { id, netDiff } = event.data;
    if (id !== latest) return;
    busy = false;
    onResult(netDiff, latestChain);
  };

  // Un calcul qui échoue ne répond pas : le suivant ne doit pas l'attendre indéfiniment.
  worker.onerror = () => {
    busy = false;
    const next = waiting;
    waiting = null;
    if (next) send(next);
  };

  return {
    compute(chain, options) {
      if (busy) waiting = { chain, options };
      else send({ chain, options });
    },
    dispose() {
      worker.terminate();
    },
  };
}
