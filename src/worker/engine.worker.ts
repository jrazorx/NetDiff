// Le Worker du calcul : il reçoit la chaîne d'une source et les options de comparaison, et renvoie son diff net.
// Embarqué dans le fichier unique par `?worker&inline` (URL blob:), il hérite de la CSP de la page.

import { computeNetDiff } from '../engine';
import type { EngineRequest, EngineResponse } from './protocol';

self.onmessage = (event: MessageEvent<EngineRequest>) => {
  const { id, chain, options } = event.data;
  const response: EngineResponse = { id, netDiff: computeNetDiff(chain, options) };
  self.postMessage(response);
};
