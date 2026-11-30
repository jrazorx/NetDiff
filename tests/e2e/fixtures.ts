// Fixtures Playwright de l'application construite.
//
// `guard` surveille chaque test, sur tout le contexte (popups comprises), avec les signaux de la spec,
// parce que l'événement `request` ne voit pas tout (ni un fetch bloqué par connect-src, ni un
// téléchargement) : requêtes hors de la liste blanche (URL du document, blob:, data:), téléchargements,
// WebSocket, service workers, violations de CSP, messages de CSP ou de Trusted Types dans la console
// et erreurs non rattrapées.
// À la fin du test, tout doit être vide. Un test qui provoque exprès un signal le relève avec `drain()`.

import { test as base, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Le fichier construit, ouvert comme par un double-clic. */
export const FILE_URL = pathToFileURL(fileURLToPath(new URL('../../dist/index.html', import.meta.url))).href;

/**
 * Les pages internes du navigateur, servies par le navigateur lui-même et jamais par le réseau, que
 * Playwright rattache pourtant au contexte : le panneau de téléchargements qu'Edge ouvre à chaque
 * téléchargement charge ainsi des dizaines de ressources edge://downloads-hub/.
 */
const BROWSER_PAGE = /^(?:edge|chrome):\/\//;

export interface CspViolation {
  readonly directive: string;
  readonly blockedURI: string;
}

export interface Signals {
  requests: string[];
  downloads: string[];
  webSockets: string[];
  serviceWorkers: string[];
  cspViolations: CspViolation[];
  console: string[];
  errors: string[];
}

export const noSignals = (): Signals => ({
  requests: [],
  downloads: [],
  webSockets: [],
  serviceWorkers: [],
  cspViolations: [],
  console: [],
  errors: [],
});

export class Guard {
  #signals = noSignals();
  readonly #context: BrowserContext;
  readonly #documentUrls: readonly string[];

  constructor(context: BrowserContext, documentUrls: readonly string[]) {
    this.#context = context;
    this.#documentUrls = documentUrls;
  }

  async install(): Promise<void> {
    const signals = () => this.#signals;
    const context = this.#context;
    context.on('request', (request) => {
      const url = request.url();
      if (
        !url.startsWith('blob:') &&
        !url.startsWith('data:') &&
        !BROWSER_PAGE.test(url) &&
        !this.#documentUrls.includes(url)
      ) {
        signals().requests.push(url);
      }
    });
    context.pages().forEach((page) => this.#watch(page));
    context.on('page', (page) => this.#watch(page));
    context.on('serviceworker', (worker) => signals().serviceWorkers.push(worker.url()));
    context.on('console', (message) => {
      const text = message.text();
      if (message.type() === 'error' || /Content.Security.Policy|Trusted.?Type/i.test(text)) {
        signals().console.push(`${message.type()}: ${text}`);
      }
    });
    context.on('weberror', (error) => signals().errors.push(String(error.error())));
    // Ce script est injecté par Playwright : il n'est pas soumis à la CSP de la page.
    await context.exposeBinding('__netdiffCspViolation', (_source, violation: CspViolation) => {
      signals().cspViolations.push(violation);
    });
    await context.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) => {
        const report = (window as unknown as Record<string, (v: CspViolation) => void>).__netdiffCspViolation;
        report?.({ directive: event.effectiveDirective, blockedURI: event.blockedURI });
      });
    });
  }

  /** Les signaux relevés jusqu'ici, sans les effacer. */
  get signals(): Readonly<Signals> {
    return this.#signals;
  }

  /** Les signaux relevés depuis le début du test, ou depuis le dernier `drain()`, qui les efface. */
  drain(): Signals {
    const signals = this.#signals;
    this.#signals = noSignals();
    return signals;
  }

  #watch(page: Page): void {
    page.on('websocket', (webSocket) => this.#signals.webSockets.push(webSocket.url()));
    page.on('download', (download) => this.#signals.downloads.push(download.url()));
  }
}

/** L'écran de NetDiff, vu par le relecteur. */
export class NetDiffPage {
  readonly before: Locator;
  readonly after: Locator;
  readonly diff: Locator;
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
    this.before = page.getByLabel('Avant');
    this.after = page.getByLabel('Après');
    this.diff = page.getByRole('region', { name: 'Diff net' });
  }

  /** Ouvre l'application : servie en http comme sur GitHub Pages, ou en file:// avec FILE_URL. */
  async open(url = '/'): Promise<void> {
    await this.page.goto(url);
  }

  /** Colle un texte dans une zone : l'application reçoit un événement `input`, comme pour Ctrl+V. */
  async paste(zone: Locator, text: string): Promise<void> {
    await zone.fill(text);
  }

  /** La ligne du diff qui contient exactement `text` (aux blancs près). */
  line(text: string): Locator {
    return this.diff.getByText(text, { exact: true });
  }
}

export const test = base.extend<{ guard: Guard; app: NetDiffPage }>({
  guard: [
    async ({ context, baseURL }, use) => {
      const guard = new Guard(context, [new URL('/', baseURL).href, FILE_URL]);
      await guard.install();
      await use(guard);
      expect(
        guard.drain(),
        'aucune requête, aucun téléchargement, aucun WebSocket, aucune violation de CSP, aucune erreur',
      ).toEqual(noSignals());
    },
    { auto: true },
  ],
  app: async ({ page }, use) => {
    await use(new NetDiffPage(page));
  },
});

export { expect };
