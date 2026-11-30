// Les API qu'aucun bundle de NetDiff ne doit contenir (ADR-0002, ADR-0004) : celles qui enverraient
// des données, navigueraient ailleurs ou conserveraient quelque chose dans le navigateur. La CSP bloque
// déjà les connexions, mais ni les navigations ni WebRTC : cette recherche textuelle les couvre, en
// complément de la relecture. Le lien « Version hors-ligne » est un simple <a download>, hors de sa portée.

const RULES: ReadonlyArray<readonly [api: string, pattern: RegExp]> = [
  ['fetch', /\bfetch\s*\(/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['RTCPeerConnection', /RTCPeerConnection\b/],
  // window.open(…), ou open(…) global ; pas une méthode open() d'un autre objet.
  ['window.open', /\bwindow\s*\.\s*open\b|(?:^|[^.\w$])open\s*\(/],
  [
    'navigation (location)',
    /\blocation\s*=(?!=)|\blocation\s*\.\s*(?:href|search|pathname|host|hostname|port|protocol)\s*=(?!=)|\blocation\s*\.\s*(?:assign|replace)\s*\(/,
  ],
  ['import()', /(?:^|[^.\w$])import\s*\(/],
  ['importScripts', /\bimportScripts\b/],
  ['localStorage', /\blocalStorage\b/],
  ['sessionStorage', /\bsessionStorage\b/],
  ['indexedDB', /\bindexedDB\b/],
  ['document.cookie', /\bcookie\b/],
  ['serviceWorker', /\bserviceWorker\b/],
];

/** Les API interdites présentes dans `code`, dans l'ordre de la liste. */
export function findForbiddenApis(code: string): string[] {
  return RULES.filter(([, pattern]) => pattern.test(code)).map(([api]) => api);
}
