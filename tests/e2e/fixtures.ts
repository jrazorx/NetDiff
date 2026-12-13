// Fixtures Playwright de l'application construite.
//
// `guard` surveille chaque test, sur tout le contexte (popups comprises), avec les signaux de la spec,
// parce que l'événement `request` ne voit pas tout (ni un fetch bloqué par connect-src, ni un
// téléchargement) : requêtes hors de la liste blanche (URL du document, blob:, data:), téléchargements,
// WebSocket, service workers, violations de CSP, messages de CSP ou de Trusted Types dans la console
// et erreurs non rattrapées.
// À la fin du test, tout doit être vide. Un test qui provoque exprès un signal le relève avec `drain()`.

import { test as base, expect, type BrowserContext, type ElementHandle, type Locator, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Le fichier construit, ouvert comme par un double-clic. */
export const FILE_URL = pathToFileURL(fileURLToPath(new URL('../../dist/index.html', import.meta.url))).href;

/**
 * La largeur de la colonne de l'outline, à droite du diff (ADR-0008). Un test qui fixe sa fenêtre pour la largeur
 * du diff l'élargit d'autant : la colonne du diff y garde la largeur qu'elle avait avant l'outline.
 */
export const OUTLINE_WIDTH = 260;

/**
 * La zone qui défile autour de l'élément de `locator` : son plus proche ancêtre qui défile en hauteur. Celle du
 * diff pour une ligne ou une différence, celle de l'arbre pour l'outline.
 */
export function scrollerOf(locator: Locator): Promise<ElementHandle<HTMLElement>> {
  return locator.evaluateHandle((element) => {
    let scroller = element.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    return scroller;
  });
}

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
      // Une page interne du navigateur n'est pas la page testée : le panneau de téléchargements d'Edge
      // signale parfois l'échec d'une de ses propres ressources (« net::ERR_FAILED »).
      if (BROWSER_PAGE.test(message.page()?.url() ?? '') || BROWSER_PAGE.test(message.location().url)) return;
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

/**
 * Un dossier de sources à importer, au format de NetDiff (ADR-0007) : le contenu de chaque fichier, par son
 * chemin dans le dossier, `PGMTST1/1-avant.cbl`. Un texte s'écrit en UTF-8, des octets tels quels. Un chemin
 * qui finit par `/`, `Vide/`, est un dossier vide (son contenu, `''`, n'est pas lu).
 */
export type SourceFolder = Readonly<Record<string, string | Uint8Array>>;

/** Ce qu'on glisse depuis l'Explorateur : des fichiers en vrac, par leur nom, et des dossiers, par leur nom. */
export interface Dragged {
  readonly files?: Readonly<Record<string, string>>;
  readonly folders?: Readonly<Record<string, SourceFolder>>;
}

export interface Frame {
  readonly style: string;
  readonly width: string;
  readonly color: string;
  readonly height: string;
}

/** L'écran de NetDiff, vu par le relecteur. */
export class NetDiffPage {
  /** Les zones de collage de l'Avant et de l'Après du change set 1, quand l'assistant les demande. */
  readonly before: Locator;
  readonly after: Locator;
  /** La zone de collage de l'étape en cours, quand elle attend un texte : « Change set 2 — Avant »… */
  readonly zone: Locator;
  /** La frise de la chaîne : un point par état, l'écart tiers entre deux change sets, l'étape « Diff net ». */
  readonly timeline: Locator;
  /**
   * La saisie de la source affichée, dans le panneau de gauche : son nom, la frise, puis la carte de l'étape
   * en cours, ou les alertes de la source à l'étape « Diff net ».
   */
  readonly input: Locator;
  readonly diff: Locator;
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
    this.before = page.getByLabel('Change set 1 — Avant', { exact: true });
    this.after = page.getByLabel('Change set 1 — Après', { exact: true });
    this.zone = page.getByRole('textbox', { name: /^Change set \d+ — (Avant|Après)$/ });
    this.timeline = page.getByRole('list', { name: 'Chaîne' });
    this.input = page.getByRole('region', { name: 'Saisie de la source' });
    this.diff = page.getByRole('region', { name: 'Diff net' });
  }

  /** Ouvre l'application : servie en http comme sur GitHub Pages, ou en file:// avec FILE_URL. */
  async open(url = '/'): Promise<void> {
    await this.page.goto(url);
  }

  /** Colle un texte dans une zone : l'application reçoit un événement `input`, comme pour Ctrl+V. */
  async paste(zone: Locator, text: string): Promise<void> {
    // Pas zone.fill() : il insère le texte par l'édition du navigateur, et met 10 s pour 3 000 lignes.
    await expect(zone).toBeEditable();
    await zone.evaluate((textarea: HTMLTextAreaElement, text) => {
      textarea.value = text;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }, text);
  }

  /**
   * Colle, comme par Ctrl+V (un événement `paste` et son presse-papiers), un texte fabriqué dans la page :
   * la ligne `first`, puis `count` fois la ligne `line`. Un gros volume, des dizaines de mégaoctets, ne passe
   * ainsi pas par le protocole de Playwright.
   */
  async pasteRepeated(zone: Locator, first: string, line: string, count: number): Promise<void> {
    await expect(zone).toBeEditable();
    await zone.evaluate(
      (textarea: HTMLTextAreaElement, { first, line, count }) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain', `${first}\n${`${line}\n`.repeat(count)}`);
        textarea.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
      },
      { first, line, count },
    );
  }

  /**
   * Dépose des fichiers locaux sur une zone, comme un glisser-déposer depuis l'explorateur : l'application
   * reçoit dragenter, dragover puis drop, avec les fichiers dans le DataTransfer.
   */
  async drop(zone: Locator, files: readonly { readonly name: string; readonly text: string }[]): Promise<void> {
    const dataTransfer = await this.page.evaluateHandle((files) => {
      const transfer = new DataTransfer();
      for (const { name, text } of files) transfer.items.add(new File([text], name, { type: 'text/plain' }));
      return transfer;
    }, files);
    for (const type of ['dragenter', 'dragover', 'drop']) await zone.dispatchEvent(type, { dataTransfer });
  }

  /**
   * Colle, change set après change set, les Avant et Après d'une chaîne dans l'assistant, qui passe seul
   * d'une zone à la suivante, puis ouvre le diff net.
   */
  async pasteChain(changeSets: readonly { readonly before: string; readonly after: string }[]): Promise<void> {
    for (const [index, { before, after }] of changeSets.entries()) {
      if (index > 0) await this.nextChangeSet();
      await this.paste(this.zone, before);
      await this.paste(this.zone, after);
    }
    await this.showNetDiff();
  }

  /** Colle l'Avant puis l'Après du change set 1, puis ouvre le diff net. */
  async pasteChangeSet(before: string, after: string): Promise<void> {
    await this.pasteChain([{ before, after }]);
  }

  /** Ouvre l'application, puis le diff net d'un seul change set : son Avant et son Après collés. */
  async openChangeSet(before: string, after: string): Promise<void> {
    await this.open();
    await this.pasteChangeSet(before, after);
  }

  /** Remplace un texte déjà collé : un clic sur son point de la frise, « remplacer », puis le collage. */
  async replace(n: number, side: 'Avant' | 'Après', text: string): Promise<void> {
    await this.state(n, side).click();
    await this.page.getByRole('button', { name: 'remplacer' }).click();
    await this.paste(this.zone, text);
  }

  /** L'Avant 1 vide d'une source créée par le Work Item. */
  async emptyBefore(): Promise<void> {
    await this.page.getByRole('button', { name: 'Avant 1 vide : source créée par le Work Item' }).click();
  }

  /** Après un Après : « Coller l'Avant suivant ». */
  async nextChangeSet(): Promise<void> {
    await this.page.getByRole('button', { name: "Coller l'Avant suivant" }).click();
  }

  /** Après le dernier Après : « Voir le diff net → ». */
  async showNetDiff(): Promise<void> {
    await this.page.getByRole('button', { name: 'Voir le diff net →' }).click();
    // Les alertes prennent la place de la carte : le pointeur laissé là les survolerait.
    await this.page.mouse.move(0, 0);
  }

  /** Remplace l'Avant et l'Après du change set 1 par ceux d'un autre change set, puis ouvre le diff net. */
  async replaceChangeSet(before: string, after: string): Promise<void> {
    await this.replace(1, 'Avant', before);
    await this.replace(1, 'Après', after);
    await this.showNetDiff();
  }

  /** La liste des sources de la session, en haut du panneau. */
  get sources(): Locator {
    return this.page.getByRole('navigation', { name: 'Sources' });
  }

  /**
   * La ligne d'une source dans la liste, d'après son nom : « PGMTST1 », ou « Nouvelle source ». Son nom
   * accessible en dit le reste : « PGMTST1, +1 −1, 1 chevauchement, 1 alerte ».
   */
  sourceRow(name: string): Locator {
    return this.sources.getByRole('button', { name: new RegExp(`^${name.replace(/[?.*+()[\]\\]/g, '\\$&')}(,|$)`) });
  }

  /** « + Source » : une nouvelle source, que l'assistant affiche aussitôt. */
  async addSource(): Promise<void> {
    await this.sources.getByRole('button', { name: 'Ajouter une source' }).click();
  }

  /** « Importer un dossier… », sous la liste des sources, à côté de « + Source » : il ouvre le sélecteur de dossier. */
  get importButton(): Locator {
    return this.sources.getByRole('button', { name: 'Importer un dossier…', exact: true });
  }

  /** Les dossiers temporaires écrits pendant le test, effacés à sa fin. */
  readonly #temporaryFolders: string[] = [];

  /**
   * Écrit un dossier de sources dans un dossier temporaire, sous le nom `revue`, et rend son chemin. Le
   * navigateur ne lit les fichiers qu'à l'import : ils restent jusqu'à la fin du test.
   */
  async writeFolder(folder: SourceFolder): Promise<string> {
    const temporary = await mkdtemp(join(tmpdir(), 'netdiff-'));
    this.#temporaryFolders.push(temporary);
    const root = join(temporary, 'revue');
    await mkdir(root);
    for (const [path, content] of Object.entries(folder)) {
      if (path.endsWith('/')) {
        await mkdir(join(root, path), { recursive: true });
        continue;
      }
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
    }
    return root;
  }

  /**
   * Importe un dossier de sources par le bouton : le dossier est écrit dans un dossier temporaire, puis choisi
   * dans le sélecteur de dossier que le bouton ouvre, comme le ferait le relecteur. Quand du texte est déjà
   * collé, une confirmation précède la lecture : `{ confirm: true }` y répond « Remplacer » ; sans lui, le
   * test y répond lui-même, s'il le faut.
   */
  async importFolder(folder: SourceFolder, { confirm = false }: { readonly confirm?: boolean } = {}): Promise<void> {
    const root = await this.writeFolder(folder);
    const chooser = this.page.waitForEvent('filechooser');
    await this.importButton.click();
    await (await chooser).setFiles(root);
    if (confirm) await this.confirmation.getByRole('button', { name: 'Remplacer', exact: true }).click();
  }

  /**
   * Glisse depuis l'Explorateur, puis lâche sur `target`, des fichiers en vrac et des dossiers, comme le ferait
   * le navigateur. Playwright ne sait pas déposer un vrai dossier (voir `dropFromDisk`) : la page reçoit
   * dragenter, dragover puis drop avec un faux DataTransfer, qui porte les entrées de ce qu'on glisse
   * (`webkitGetAsEntry`) et leurs handles (`getAsFileSystemHandle`, File System Access). Il rend les entrées
   * d'un dossier par lots de `batch` (100 dans Chrome et Edge) ; `handles: false` retire les handles, comme un
   * navigateur qui n'en donne pas. Comme celui du navigateur, il ne donne fichiers, entrées et handles que
   * pendant drop, et un dossier y est aussi un fichier qu'on ne peut pas lire.
   * Comme le navigateur, il n'envoie drop que si dragover l'a accepté : `opened` dit s'il aurait ouvert ce
   * qu'on a lâché à la place de la page (dragover laissé au navigateur, ou drop non annulé). `failing` fait
   * échouer le parcours des dossiers, ou la lecture des fichiers, comme un partage réseau perdu.
   */
  async dragFromExplorer(
    target: Locator,
    dragged: Dragged,
    { batch = 100, handles = true, failing }: { readonly batch?: number; readonly handles?: boolean; readonly failing?: 'entries' | 'files' } = {},
  ): Promise<{ opened: boolean }> {
    type Content = string | number[];
    type Node = { readonly name: string; readonly content?: Content; readonly children?: readonly Node[] };
    const tree = (folder: SourceFolder): Node[] => {
      const root: Node[] = [];
      for (const [path, content] of Object.entries(folder)) {
        const names = path.split('/');
        let level = root;
        for (const name of names.slice(0, -1)) {
          let child = level.find((node) => node.name === name && node.children);
          if (!child) level.push((child = { name, children: [] }));
          level = child.children as Node[];
        }
        // `Vide/` : le dossier seul, sans fichier.
        if (names.at(-1) === '') continue;
        level.push({ name: names.at(-1)!, content: typeof content === 'string' ? content : [...content] });
      }
      return root;
    };
    const nodes: Node[] = [
      ...Object.entries(dragged.files ?? {}).map(([name, content]) => ({ name, content })),
      ...Object.entries(dragged.folders ?? {}).map(([name, folder]) => ({ name, children: tree(folder) })),
    ];
    return target.evaluate(
      (element, { nodes, batch, handles, failing }) => {
        // Le navigateur ne donne fichiers et entrées que pendant drop : ni pendant dragover, ni après.
        let readable = false;
        const later = (callback: () => void) => setTimeout(callback);
        const lost = () => new DOMException('Le dossier n’est plus accessible.', 'NotReadableError');
        const file = (node: Node) => new File([typeof node.content === 'string' ? node.content : new Uint8Array(node.content!)], node.name);
        const unreadable = (node: Node) => {
          const fail = () => Promise.reject(new DOMException('Un dossier ne se lit pas comme un fichier.', 'NotReadableError'));
          return Object.assign(new File([], node.name), { text: fail, arrayBuffer: fail });
        };
        const entry = (node: Node, parent: string): object => {
          const fullPath = `${parent}/${node.name}`;
          if (!node.children) {
            const read = (done: (file: File) => void, fail: (error: DOMException) => void) => later(() => (failing === 'files' ? fail(lost()) : done(file(node))));
            return { name: node.name, fullPath, isFile: true, isDirectory: false, file: read };
          }
          return {
            name: node.name,
            fullPath,
            isFile: false,
            isDirectory: true,
            createReader: () => {
              const entries = node.children!.map((child) => entry(child, fullPath));
              let next = 0;
              return {
                readEntries: (done: (entries: object[]) => void, fail: (error: DOMException) => void) => {
                  if (failing === 'entries') return later(() => fail(lost()));
                  const lot = entries.slice(next, next + batch);
                  next += lot.length;
                  later(() => done(lot));
                },
              };
            },
          };
        };
        const tick = () => new Promise<void>((resolve) => later(resolve));
        const handle = (node: Node): object => {
          if (!node.children) {
            const getFile = async () => {
              await tick();
              if (failing === 'files') throw lost();
              return file(node);
            };
            return { kind: 'file', name: node.name, getFile };
          }
          async function* values() {
            await tick();
            if (failing === 'entries') throw lost();
            for (const child of node.children!) yield handle(child);
          }
          return { kind: 'directory', name: node.name, values };
        };
        const items = nodes.map((node) => ({
          kind: 'file',
          type: '',
          getAsFile: () => (readable ? (node.children ? unreadable(node) : file(node)) : null),
          webkitGetAsEntry: () => (readable ? entry(node, '') : null),
          ...(handles && { getAsFileSystemHandle: () => Promise.resolve(readable ? handle(node) : null) }),
        }));
        const transfer = {
          types: ['Files'],
          items,
          get files() {
            return readable ? items.map((item) => item.getAsFile()!) : [];
          },
          dropEffect: 'none',
          effectAllowed: 'all',
          getData: () => '',
        };
        const send = (type: string) => {
          const event = new DragEvent(type, { bubbles: true, cancelable: true, composed: true });
          Object.defineProperty(event, 'dataTransfer', { value: transfer });
          element.dispatchEvent(event);
          return event;
        };
        transfer.dropEffect = 'copy';
        send('dragenter');
        transfer.dropEffect = 'copy';
        const over = send('dragover');
        if (!over.defaultPrevented) return { opened: true };
        if (transfer.dropEffect === 'none') return { opened: false };
        readable = true;
        const drop = send('drop');
        readable = false;
        return { opened: !drop.defaultPrevented };
      },
      { nodes, batch, handles, failing },
    );
  }

  /**
   * Dépose un dossier de sources sur `target`, une zone de collage ou n'importe où sur la page, comme depuis
   * l'Explorateur (voir `dragFromExplorer`). Quand du texte est déjà collé, `{ confirm: true }` répond
   * « Remplacer » à la confirmation, comme pour `importFolder`.
   */
  async dropFolder(
    target: Locator,
    folder: SourceFolder,
    {
      confirm = false,
      batch,
      handles,
      failing,
    }: { readonly confirm?: boolean; readonly batch?: number; readonly handles?: boolean; readonly failing?: 'entries' | 'files' } = {},
  ): Promise<void> {
    const { opened } = await this.dragFromExplorer(target, { folders: { revue: folder } }, { batch, handles, failing });
    expect(opened, 'le navigateur n’ouvre pas le dossier à la place de la page').toBe(false);
    if (confirm) await this.confirmation.getByRole('button', { name: 'Remplacer', exact: true }).click();
  }

  /**
   * Dépose sur `target` un vrai dossier de sources, écrit sur le disque, comme depuis l'Explorateur : le
   * navigateur reçoit le glisser par son protocole de débogage (`Input.dispatchDragEvent`, Chrome et Edge),
   * avec le chemin du dossier, et le lit lui-même. Seul ce dépôt montre ce que le navigateur laisse vraiment
   * lire, en file:// surtout ; le faux DataTransfer de `dragFromExplorer` couvre le reste.
   */
  async dropFromDisk(target: Locator, folder: SourceFolder): Promise<void> {
    const root = await this.writeFolder(folder);
    const box = await target.boundingBox();
    if (!box) throw new Error('la cible du dépôt n’est pas affichée');
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const cdp = await this.page.context().newCDPSession(this.page);
    // dragOperationsMask 1 : une copie, ce que propose l'Explorateur et qu'accepte la page.
    const data = { items: [], files: [root], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, ...at, data });
    await cdp.detach();
  }

  /** La confirmation qui précède un import quand du texte est déjà collé : « Remplacer » ou « Annuler ». */
  get confirmation(): Locator {
    return this.page.getByRole('dialog', { name: 'Remplacer la session ?' });
  }

  /**
   * Retient, à partir de maintenant, les lectures de fichiers de la page jusqu'à `release()`, comme un disque
   * très lent : de quoi voir un import pendant sa lecture. `count()` dit combien de lectures ont été demandées.
   */
  async holdReading(): Promise<{ readonly count: () => Promise<number>; readonly release: () => Promise<void> }> {
    await this.page.evaluate(() => {
      const read = Blob.prototype.arrayBuffer;
      const held = { count: 0, release: () => {} };
      const released = new Promise<void>((resolve) => (held.release = resolve));
      Object.assign(window, { __heldReading: held });
      Blob.prototype.arrayBuffer = function (this: Blob) {
        held.count++;
        return released.then(() => read.call(this));
      };
    });
    type Held = { __heldReading: { count: number; release: () => void } };
    return {
      count: () => this.page.evaluate(() => (window as unknown as Held).__heldReading.count),
      release: () => this.page.evaluate(() => (window as unknown as Held).__heldReading.release()),
    };
  }

  /**
   * Fait échouer, à partir de maintenant et jusqu'à `restore()`, les lectures de fichiers de la page, comme un
   * dossier qui n'est plus accessible au moment de sa lecture.
   */
  async failReading(): Promise<{ readonly restore: () => Promise<void> }> {
    await this.page.evaluate(() => {
      const read = Blob.prototype.arrayBuffer;
      Object.assign(window, { __restoreReading: () => (Blob.prototype.arrayBuffer = read) });
      Blob.prototype.arrayBuffer = () => Promise.reject(new DOMException('Le dossier n’est plus accessible.', 'NotReadableError'));
    });
    return { restore: () => this.page.evaluate(() => void (window as unknown as { __restoreReading: () => void }).__restoreReading()) };
  }

  /**
   * La région du résumé, sous la liste des sources : toujours dans la page, vide tant qu'aucun import n'a rien à
   * dire, pour que les lecteurs d'écran annoncent le résumé qui y paraît.
   */
  get summaryRegion(): Locator {
    return this.sources.getByRole('status', { name: "Résumé de l'import" });
  }

  /** Le résumé du dernier import, dans sa région : ce qui a été importé, « Annuler » et sa ✕. */
  get summary(): Locator {
    return this.summaryRegion.filter({ hasText: /\S/ });
  }

  /** Efface les dossiers temporaires du test. */
  async removeTemporaryFolders(): Promise<void> {
    for (const folder of this.#temporaryFolders.splice(0)) await rm(folder, { recursive: true, force: true });
  }

  /** La ✕ de la ligne d'une source, qui n'apparaît qu'au survol de la ligne : la retire de la session. */
  async removeSource(name: string): Promise<void> {
    await this.sourceRow(name).hover();
    await this.sources.getByRole('button', { name: `Supprimer la source ${name}`, exact: true }).click();
  }

  /** Le nom de la source affichée, modifiable. */
  get sourceName(): Locator {
    return this.page.getByRole('textbox', { name: 'Nom de la source' });
  }

  /** Le point de la frise d'un état : `state(2, 'Avant')`. */
  state(n: number, side: 'Avant' | 'Après'): Locator {
    return this.timeline.getByRole('button', { name: new RegExp(`^Change set ${n} — ${side}(,|$)`) });
  }

  /** La dernière étape de la frise, « Diff net ». */
  get netDiffStep(): Locator {
    return this.timeline.getByRole('button', { name: /^Diff net/ });
  }

  /** L'écart tiers qui suit le change set `n`, dans la frise : son badge « +12 / −3 » ou « connectés ». */
  gap(n: number): Locator {
    return this.timeline.getByRole('listitem', { name: `Écart tiers entre les change sets ${n} et ${n + 1}` });
  }

  /** L'icône qui bascule le thème, en haut du panneau : enfoncée en thème clair. */
  get themeButton(): Locator {
    return this.page.getByRole('banner').getByRole('button', { name: 'Thème clair' });
  }

  /** Passe dans le thème voulu, par l'icône du haut du panneau : sans fragment d'adresse, la page s'ouvre en sombre. */
  async useTheme(theme: 'dark' | 'light'): Promise<void> {
    const light = String(theme === 'light');
    if ((await this.themeButton.getAttribute('aria-pressed')) !== light) await this.themeButton.click();
    await expect(this.themeButton).toHaveAttribute('aria-pressed', light);
  }

  /** Le bouton ⚙ des réglages, en haut du panneau, à côté du thème. */
  get settingsButton(): Locator {
    return this.page.getByRole('banner').getByRole('button', { name: 'Réglages' });
  }

  /** L'encadré des réglages, qu'ouvre ⚙ : le réglage des guides d'indentation. */
  get settings(): Locator {
    return this.page.getByRole('dialog', { name: 'Réglages' });
  }

  /** Le pas des guides, dans l'encadré des réglages : « tous les [3] caractères ». */
  get guideStep(): Locator {
    return this.settings.getByRole('spinbutton', { name: 'Pas des guides' });
  }

  /** La colonne du premier guide, dans l'encadré des réglages : « à partir de la colonne [12] ». */
  get guideStart(): Locator {
    return this.settings.getByRole('spinbutton', { name: 'Colonne du premier guide' });
  }

  /** Le choix « Aucun guide », dans l'encadré des réglages. */
  get noGuides(): Locator {
    return this.settings.getByRole('checkbox', { name: 'Aucun guide' });
  }

  /** Ouvre l'encadré des réglages d'un clic sur ⚙. */
  async openSettings(): Promise<void> {
    await this.settingsButton.click();
    await expect(this.settings).toBeVisible();
  }

  /** L'adresse de la page, telle que le navigateur l'affiche et qu'un favori la retient. */
  address(): Promise<string> {
    return this.page.evaluate(() => location.href);
  }

  /** La ligne du diff qui contient exactement `text` (aux blancs près). */
  line(text: string): Locator {
    return this.diff.getByText(text, { exact: true });
  }

  /** La différence de rang `n` (à partir de 1) : un seul élément, qui regroupe ses lignes des deux côtés. */
  difference(n: number): Locator {
    return this.diff.getByRole('group', { name: new RegExp(`^Différence ${n} / `) });
  }

  /**
   * Le cadre dessiné autour de chaque côté d'une différence : style, épaisseur, couleur du trait, et hauteur.
   * La spec impose de les dessiner par des pseudo-éléments, au-dessus des cellules de code.
   */
  async frames(difference: Locator): Promise<Record<'base' | 'after', Frame>> {
    return difference.evaluate((element) => {
      const frame = (pseudo: string) => {
        const style = getComputedStyle(element, pseudo);
        return { style: style.borderTopStyle, width: style.borderTopWidth, color: style.borderTopColor, height: style.height };
      };
      return { base: frame('::before'), after: frame('::after') };
    });
  }

  /** La colonne de l'outline, à droite du diff net (ADR-0008). */
  get outline(): Locator {
    return this.page.getByRole('complementary', { name: 'Outline', exact: true });
  }

  /** L'arbre de l'outline, dans sa colonne : ses nœuds, dans l'ordre du texte. */
  get outlineTree(): Locator {
    return this.outline.getByRole('tree', { name: /^Outline / });
  }

  /** Le nœud de l'outline qui porte exactement ce nom : un clic dessus amène le diff sur son en-tête. */
  outlineNode(label: string): Locator {
    return this.outlineTree.getByRole('treeitem', { name: label, exact: true });
  }

  /** Le triangle d'un nœud de l'outline qui a des enfants, ▾ développé ou ▸ réduit : un clic le réduit ou le développe. */
  outlineTwisty(label: string): Locator {
    return this.outlineNode(label).getByText(/^[▾▸]$/);
  }

  /**
   * Les repères du nœud de l'outline qui porte exactement ce nom, sans ceux de ses enfants, dans l'ordre : des
   * images nommées « ajouté », « supprimé », « modifié » ou « chevauchement ».
   */
  outlineMarks(label: string): Locator {
    return this.outlineNode(label).getByRole('img');
  }

  /** Un bouton de la bascule Base / Après, dans l'en-tête de l'outline : enfoncé, c'est le côté affiché. */
  outlineSide(name: 'Base' | 'Après'): Locator {
    return this.outline.getByRole('group', { name: "Côté de l'outline" }).getByRole('button', { name, exact: true });
  }

  /** Les barres des zones inchangées repliées. */
  get folds(): Locator {
    return this.diff.getByRole('button', { name: /cliquer pour déplier$/ });
  }

  /** Le numéro de ligne affiché juste à gauche du point (x, y), début d'une cellule de code ; '' s'il n'y en a pas. */
  async lineNumberLeftOf(x: number, y: number): Promise<string> {
    return this.page.evaluate(
      ([x, y]) => {
        const cell = document.elementFromPoint(x - 8, y);
        const content = cell ? getComputedStyle(cell, '::before').content : 'none';
        return content.startsWith('"') ? (JSON.parse(content) as string) : '';
      },
      [x, y] as const,
    );
  }

  /** Le numéro affiché en face d'une ligne de code. */
  async lineNumber(line: Locator): Promise<string> {
    const box = (await line.boundingBox())!;
    return this.lineNumberLeftOf(box.x, box.y + box.height / 2);
  }

  /**
   * La ligne d'état, qui décrit la différence ou le chevauchement sélectionnés. Hors des groupes de la barre
   * d'outils : le compte des différences y dit aussi « Aucune différence ».
   */
  get selection(): Locator {
    return this.diff.getByText(/^(Aucune (sélection|différence)|(Différence|Chevauchement) \d+ \/ \d+ — )/).and(this.diff.locator(':not([role=group] *)'));
  }

  /** La navigation des différences, à droite de la barre d'outils du diff : son compte, ↑ et ↓. */
  get differenceNavigation(): Locator {
    return this.diff.getByRole('group', { name: 'Navigation des différences', exact: true });
  }

  /** La navigation des chevauchements, à droite de celle des différences, quand la source en a. */
  get overlapNavigation(): Locator {
    return this.diff.getByRole('group', { name: 'Navigation des chevauchements', exact: true });
  }

  /** Le compte d'une navigation, annoncé à chaque changement : « Différence 3 sur 12 », « 12 différences »… */
  count(navigation: Locator): Locator {
    return navigation.locator('[aria-live="polite"]');
  }

  /** La ligne de statut, posée sur le bas du diff : calcul en cours, ou un avis passager. */
  get status(): Locator {
    return this.diff.getByRole('status');
  }

  get expandAll(): Locator {
    return this.diff.getByRole('button', { name: 'Tout déplier' });
  }

  /** Le toggle « Ignorer les espaces », dans la barre d'outils du diff. */
  get ignoreWhitespace(): Locator {
    return this.diff.getByRole('button', { name: 'Ignorer les espaces' });
  }

  /** Le toggle « Ignorer la casse », dans la barre d'outils du diff. */
  get ignoreCase(): Locator {
    return this.diff.getByRole('button', { name: 'Ignorer la casse' });
  }

  /** Le ruban de repères, le long de l'ascenseur du diff. */
  get ribbon(): Locator {
    return this.diff.getByRole('navigation', { name: 'Ruban de repères' });
  }

  /** Les repères des différences, dans l'ordre du document. */
  get markers(): Locator {
    return this.ribbon.getByRole('button', { name: /^Différence \d+ \/ / });
  }

  /** Le repère de la différence de rang `n` (à partir de 1). */
  marker(n: number): Locator {
    return this.ribbon.getByRole('button', { name: new RegExp(`^Différence ${n} / `) });
  }

  /** Le bouton de la vue côte à côte, la vue par défaut. */
  get sideBySide(): Locator {
    return this.diff.getByRole('button', { name: 'Côte à côte' });
  }

  /** Le bouton de la vue unifiée. */
  get unified(): Locator {
    return this.diff.getByRole('button', { name: 'Unifiée' });
  }

  get copyUnified(): Locator {
    return this.diff.getByRole('button', { name: 'Copier en diff unifié' });
  }

  /**
   * Le texte du presse-papiers, fins de ligne LF (Windows les rend en CRLF). Le contexte doit avoir la
   * permission `clipboard-read` ; celui de chaque instance du navigateur sans écran lui est propre.
   */
  async clipboard(): Promise<string> {
    return (await this.page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n');
  }

  /**
   * Ce que fait le navigateur quand Ctrl+F trouve `text` dans une zone `hidden="until-found"` (HTML,
   * « ancestor revealing algorithm ») : il envoie `beforematch` à la zone, lui retire l'attribut `hidden`,
   * puis fait défiler jusqu'au texte. Playwright ne sait pas piloter la barre de recherche du navigateur,
   * et ni `window.find()` ni un fragment `#:~:text=` ne déplient la zone.
   * Comme la recherche du navigateur, elle trouve un texte réparti sur plusieurs éléments en ligne (les
   * `<span>` de la coloration), mais pas d'une ligne à l'autre.
   */
  async findInPage(text: string): Promise<void> {
    await this.diff.evaluate((root, text) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        // La ligne du nœud : son premier ancêtre qui n'est pas un élément en ligne.
        let line = node.parentElement!;
        while (line !== root && getComputedStyle(line).display === 'inline') line = line.parentElement!;
        if (line === root || !line.textContent?.includes(text)) continue;
        for (let element: HTMLElement | null = line; element; element = element.parentElement) {
          if (element.getAttribute('hidden') !== 'until-found') continue;
          element.dispatchEvent(new Event('beforematch', { bubbles: true }));
          element.removeAttribute('hidden');
        }
        line.scrollIntoView({ block: 'center' });
        return;
      }
      throw new Error(`Texte introuvable : ${text}`);
    }, text);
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
    const app = new NetDiffPage(page);
    await use(app);
    await app.removeTemporaryFolders();
  },
});

export { expect };
