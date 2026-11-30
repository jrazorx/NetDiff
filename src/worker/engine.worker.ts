// Le Worker du calcul : il reçoit la chaîne d'une source et les options de comparaison, et renvoie son
// diff net ; ou les deux textes d'un écart tiers, et renvoie leurs lignes et leurs jetons de coloration.
// Embarqué dans le fichier unique par `?worker&inline` (URL blob:), il hérite de la CSP de la page.

import { computeNetDiff, thirdPartyGapLines } from '../engine';
import type { EngineRequest, EngineResponse } from './protocol';

self.onmessage = (event: MessageEvent<EngineRequest>) => {
  const request = event.data;
  const response: EngineResponse =
    request.kind === 'net-diff'
      ? { kind: 'net-diff', id: request.id, netDiff: computeNetDiff(request.chain, request.options) }
      : { kind: 'gap-lines', lines: thirdPartyGapLines(request.after, request.nextBefore) };
  self.postMessage(response);
};
