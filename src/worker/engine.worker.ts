// Le Worker du calcul : il reçoit la chaîne d'une source et les options de comparaison, et renvoie son
// diff net ; ou les deux textes d'un écart tiers, et renvoie leurs lignes et leurs jetons de coloration.
// Embarqué dans le fichier unique par `?worker&inline` (URL blob:), il hérite de la CSP de la page.

import { computeNetDiff, thirdPartyGapLines } from '../engine';
import { StateTextDecoder, type EngineRequest, type EngineResponse } from './protocol';

/** Les textes de la dernière chaîne reçue : la page ne renvoie pas ceux qui n'ont pas changé. */
const states = new StateTextDecoder();

self.onmessage = (event: MessageEvent<EngineRequest>) => {
  const request = event.data;
  const response: EngineResponse =
    request.kind === 'net-diff'
      ? { kind: 'net-diff', id: request.id, netDiff: computeNetDiff(states.decode(request.states, request.origins), request.options) }
      : { kind: 'gap-lines', lines: thirdPartyGapLines(request.after, request.nextBefore) };
  self.postMessage(response);
};
