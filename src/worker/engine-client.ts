// Côté page : envoie chaque chaîne au Worker, avec les options de comparaison, et ne rend que le
// résultat de la dernière demande, pour que l'interface reste réactive pendant le calcul et qu'un
// collage ou un toggle en remplace un autre.
//
// Un seul calcul à la fois : une demande faite pendant un calcul attend la fin de celui-ci, et seule
// la dernière attend. Dix collages rapides ne font que deux calculs, pas dix à la suite, et le résultat
// d'un calcul déjà dépassé n'est jamais lu (ni donc recopié dans la page).
//
// Chaque texte ne passe qu'une fois au Worker, qui le garde : un Avant identique à l'Après précédent, ou
// un texte qui n'a pas changé depuis la demande précédente, n'y est qu'un renvoi.
//
// Un calcul qui échoue (la mémoire manque près de 100 Mo, par exemple) ne répond pas : le Worker est
// remplacé par un neuf, et la page en est prévenue, sauf si une demande plus récente attendait déjà.
//
// Les calculs des sources de la session passent par une même file (compute-queue.ts) : celui de la source
// affichée part tout de suite, les autres attendent leur tour.

import type { Computation } from '../chain-input/source-input';
import { stateOrigins, type Chain, type ComparisonOptions, type ThirdPartyGapLines } from '../engine';
import { createComputeQueue, type Turn } from './compute-queue';
import EngineWorker from './engine.worker.ts?worker&inline';
import { StateTextEncoder, type EngineRequest, type EngineResponse } from './protocol';

export interface EngineClient {
  compute(chain: Chain, options: ComparisonOptions): void;
  /** La source affichée a changé : le calcul de celle-ci, s'il attendait son tour, part. */
  displayChanged(): void;
  /** Arrête le Worker : la source est retirée de la session. */
  dispose(): void;
}

export interface EngineCallbacks {
  /** Vrai si la source est la source affichée : son calcul n'attend pas son tour. */
  readonly displayed: () => boolean;
  /** Le calcul de la dernière chaîne demandée : son diff net, cette chaîne et les options de comparaison. */
  readonly onResult: (computation: Computation) => void;
  /** Le calcul de la dernière chaîne demandée a échoué. */
  readonly onFailure: () => void;
}

/**
 * La file des calculs de toutes les sources. Les autres sources n'ont que la moitié des cœurs du poste :
 * l'autre moitié reste à la page, qui construit, peint et fait défiler le diff affiché. Avec un Worker par cœur,
 * la première peinture d'un diff de 30 000 lignes attend les calculs des autres sources.
 */
const queue = createComputeQueue(Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

interface Demand {
  readonly chain: Chain;
  readonly options: ComparisonOptions;
}

export function createEngineClient({ displayed, onResult, onFailure }: EngineCallbacks): EngineClient {
  let worker = start();
  const states = new StateTextEncoder();
  let latest = 0;
  let latestDemand: Demand | null = null;
  /** Un calcul est dans le Worker. */
  let busy = false;
  /** La demande qui attend la fin du calcul en cours, ou son tour dans la file. */
  let waiting: Demand | null = null;
  /** Sa place dans la file : la demande qui attend part à son tour, et la place se libère à la fin du calcul. */
  let queued = false;
  const turn: Turn = {
    displayed,
    start: () => {
      queued = false;
      if (!sendWaiting()) queue.finish(turn);
    },
  };

  function start(): Worker {
    const started = new EngineWorker();
    started.onmessage = received;
    started.onerror = failed;
    return started;
  }

  const send = (demand: Demand) => {
    const { chain, options } = demand;
    busy = true;
    latestDemand = demand;
    const request: EngineRequest = { kind: 'net-diff', id: ++latest, states: states.encode(chain), origins: stateOrigins(chain), options };
    worker.postMessage(request);
  };

  /** Une demande plus récente attend : le calcul qui vient de finir est dépassé. Vrai si elle part. */
  const sendWaiting = () => {
    const next = waiting;
    waiting = null;
    if (next) send(next);
    return next !== null;
  };

  function received(event: MessageEvent<EngineResponse>) {
    // Une réponse que la page n'a pas demandée ne libère rien : la demande qui attend son tour dans la file y reste.
    if (!busy || sendWaiting() || event.data.kind !== 'net-diff') return;
    const { id, netDiff } = event.data;
    if (id !== latest || !latestDemand) return;
    busy = false;
    queue.finish(turn);
    onResult({ netDiff, chain: latestDemand.chain, options: latestDemand.options });
  }

  function failed(event: ErrorEvent) {
    // L'erreur est signalée à la page : inutile de la répéter dans la console.
    event.preventDefault();
    worker.terminate();
    worker = start();
    states.forget();
    busy = false;
    if (sendWaiting()) return;
    queue.finish(turn);
    onFailure();
  }

  return {
    compute(chain, options) {
      waiting = { chain, options };
      if (busy || queued) return;
      queued = true;
      queue.enqueue(turn);
    },
    displayChanged() {
      queue.reorder();
    },
    dispose() {
      worker.terminate();
      queue.finish(turn);
    },
  };
}

/**
 * Les lignes et les jetons de coloration d'un écart tiers, de l'Après d'un change set vers l'Avant du
 * suivant, calculés dans un Worker à part le temps d'une réponse : le calcul du diff net n'attend pas, et
 * la page n'analyse rien. Renvoie de quoi l'abandonner, quand la fenêtre de l'écart se ferme avant.
 */
export function computeGapLines(
  after: string,
  nextBefore: string,
  onResult: (lines: ThirdPartyGapLines) => void,
  onFailure: () => void,
): () => void {
  const worker = new EngineWorker();
  worker.onmessage = (event: MessageEvent<EngineResponse>) => {
    worker.terminate();
    if (event.data.kind === 'gap-lines') onResult(event.data.lines);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    worker.terminate();
    onFailure();
  };
  const request: EngineRequest = { kind: 'gap-lines', after, nextBefore };
  worker.postMessage(request);
  return () => worker.terminate();
}
