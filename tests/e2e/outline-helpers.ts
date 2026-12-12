// Les aides communes aux tests de l'outline (spec #46) : de quoi écrire leurs programmes fictifs, et y trouver les
// lignes de l'Après. COBOL synthétique uniquement (ADR-0002).

import type { Locator } from '@playwright/test';
import type { NetDiffPage } from './fixtures.ts';

/** `count` instructions toutes différentes, en colonne B : de quoi remplir un paragraphe. */
export function statements(paragraph: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `           DISPLAY '${paragraph} ${i + 1}'`);
}

/** La ligne de l'Après qui contient exactement `text` : la seconde du côte à côte, la seule de la vue unifiée. */
export function afterLine(app: NetDiffPage, text: string): Locator {
  return app.line(text).last();
}
