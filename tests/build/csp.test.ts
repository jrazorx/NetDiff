import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { builtHtml } from './built-file.ts';

const sha256 = (content: string) => createHash('sha256').update(content, 'utf8').digest('base64');

function csp(html: string): string {
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
  if (!meta) throw new Error('Aucune CSP en balise <meta>.');
  return meta[1]!;
}

describe('la CSP du fichier construit', () => {
  test('est la CSP de la spec, en balise meta', () => {
    const policy = csp(builtHtml()).replace(/'sha256-[^']+'/g, "'sha256-…'");

    expect(policy).toBe(
      "default-src 'none'; script-src 'sha256-…'; style-src 'sha256-…'; worker-src blob:; connect-src 'none'; " +
        "img-src data:; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; " +
        'trusted-types svelte-trusted-html default',
    );
  });

  test('précède tout script et tout style, puisqu’elle ne s’applique qu’au contenu qui la suit', () => {
    const html = builtHtml();
    const cspAt = html.indexOf('http-equiv="Content-Security-Policy"');

    expect(cspAt).toBeGreaterThan(html.indexOf('<meta charset="utf-8"'));
    expect(cspAt).toBeLessThan(html.indexOf('<script'));
    expect(cspAt).toBeLessThan(html.indexOf('<style'));
  });

  test('porte les empreintes sha256 du script et de la feuille de styles réellement embarqués', () => {
    const html = builtHtml();
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
    const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]!);
    const policy = csp(html);

    expect(scripts).toHaveLength(1);
    expect(styles).toHaveLength(1);
    expect(policy).toContain(`script-src 'sha256-${sha256(scripts[0]!)}';`);
    expect(policy).toContain(`style-src 'sha256-${sha256(styles[0]!)}';`);
  });
});
