// Le bundle construit, Worker compris, ne contient aucune API qui enverrait des données, naviguerait
// ailleurs ou conserverait quelque chose (spec, « Test de build »). Témoins : la recherche reconnaît bien
// chacune de ces API dans un bout de bundle, et laisse passer un bundle qui ne fait que calculer et afficher.

import { describe, expect, test } from 'vitest';
import { builtHtml } from './built-file.ts';
import { findForbiddenApis } from './forbidden-apis.ts';

test('le fichier construit, Worker compris, ne contient aucune API d’envoi, de navigation ou de stockage', () => {
  expect(findForbiddenApis(builtHtml())).toEqual([]);
});

describe('témoins : la recherche des API d’envoi, de navigation et de stockage', () => {
  test.each([
    ['fetch("https://example.com",{method:"POST",body:t})', 'fetch'],
    ['let x=new XMLHttpRequest;x.open("POST",u)', 'XMLHttpRequest'],
    ['new WebSocket("wss://example.com")', 'WebSocket'],
    ['new EventSource("https://example.com/e")', 'EventSource'],
    ['navigator.sendBeacon("https://example.com",t)', 'sendBeacon'],
    ['const c=new RTCPeerConnection({iceServers:[]})', 'RTCPeerConnection'],
    ['window.open("https://example.com/?q="+t)', 'window.open'],
    ['open("https://example.com")', 'window.open'],
    ['location.href="https://example.com/?q="+t', 'navigation (location)'],
    ['document.location="https://example.com"', 'navigation (location)'],
    ['location.assign(u)', 'navigation (location)'],
    ['self.location.replace(u)', 'navigation (location)'],
    ['import("https://example.com/m.js")', 'import()'],
    ['importScripts("https://example.com/w.js")', 'importScripts'],
    ['localStorage.setItem("k",t)', 'localStorage'],
    ['sessionStorage.setItem("k",t)', 'sessionStorage'],
    ['indexedDB.open("db")', 'indexedDB'],
    ['document.cookie="k="+t', 'document.cookie'],
    ['navigator.serviceWorker.register("sw.js")', 'serviceWorker'],
  ])('refuse %s', (code, api) => {
    expect(findForbiddenApis(code)).toEqual([api]);
  });

  test('accepte un bundle qui ne fait que calculer et afficher', () => {
    const code =
      'let w=new Worker(URL.createObjectURL(b));w.postMessage({id:1});' +
      'e.textContent=t;(self.URL||self.webkitURL).revokeObjectURL(self.location.href);' +
      'if(location.protocol==="file:")x=1;d.open=!0';

    expect(findForbiddenApis(code)).toEqual([]);
  });
});
