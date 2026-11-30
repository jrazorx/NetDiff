import { describe, expect, test } from 'vitest';
import { injectCsp } from './inject-csp.ts';

const page = (head: string) => `<!doctype html><html lang="fr"><head><meta charset="utf-8" />${head}</head><body></body></html>`;

describe('génération de la CSP après le build', () => {
  test('insère la CSP de la spec juste après meta charset, avec les empreintes du script et du style', () => {
    const html = page('<title>t</title><script type="module">console.log(1)</script><style>body{color:red}</style>');

    expect(injectCsp(html)).toBe(
      page(
        '<meta http-equiv="Content-Security-Policy" content="' +
          "default-src 'none'; " +
          "script-src 'sha256-CihokcEcBW4atb/CW/XWsvWwbTjqwQlE9nj9ii5ww5M='; " +
          "style-src 'sha256-FcQqt3aNlV7AZnGV4zkQRVeCeJOxbMPnQSx258L803E='; " +
          'worker-src blob:; ' +
          "connect-src 'none'; " +
          'img-src data:; ' +
          "base-uri 'none'; " +
          "form-action 'none'; " +
          "require-trusted-types-for 'script'; " +
          'trusted-types svelte-trusted-html default">' +
          '<title>t</title><script type="module">console.log(1)</script><style>body{color:red}</style>',
      ),
    );
  });

  test('refuse un HTML qui n’a pas exactement un script et une feuille de styles', () => {
    expect(() => injectCsp(page('<script>a()</script><script>b()</script><style>p{}</style>'))).toThrow(
      /1 script et 1 style/,
    );
    expect(() => injectCsp(page('<script>a()</script>'))).toThrow(/1 script et 1 style/);
  });

  test('refuse un HTML sans meta charset, puisque la CSP doit précéder tout script et tout style', () => {
    expect(() => injectCsp('<html><head><script>a()</script><style>p{}</style></head></html>')).toThrow(
      /meta charset/,
    );
  });
});
