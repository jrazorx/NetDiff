// L'import d'un dossier de sources, de bout en bout (ADR-0007), choisi par le bouton ou déposé sur la page :
// le plan d'après les seuls chemins, le refus d'un dossier sans source, la confirmation quand du texte est
// déjà collé, la lecture de tous les fichiers, et seulement alors la session remplacée, d'un coup ; puis le
// résumé et son « Annuler ». Un seul import à la fois. Un dossier que le navigateur ne parvient pas à lire,
// un refus ou une confirmation refusée ne changent rien à la session. La page ne fait que remplacer la
// session, et dire les avis.

import type { ImportedSource } from '../chain-input/source-input';
import { OfflineDropUnsupported, readSources, type FolderListing } from './folder-reading';
import { planImport, type ImportPlan } from './import-plan';
import type { ImportSummary } from './ImportSummary.svelte';

/** Ce que l'import demande à la page. */
export interface ImportHost {
  /** Vrai si du texte est déjà collé dans la session : l'import demande alors confirmation. */
  readonly pasted: () => boolean;
  /** Remplace la session par les sources lues, et rend ce qui rétablit la session d'avant l'import. */
  readonly replace: (sources: readonly ImportedSource[]) => () => void;
  /** Un avis passager dans la ligne d'état, pour `duration` millisecondes s'il le faut. */
  readonly notice: (message: string, duration?: number) => void;
}

/** La confirmation qui attend une réponse : le nombre de sources du dossier, et de quoi répondre. */
export interface PendingConfirmation {
  readonly sources: number;
  /** Vrai pour remplacer la session. */
  readonly answer: (replace: boolean) => void;
}

/**
 * Le refus d'un dossier sans source décrit la disposition attendue, l'échec de la lecture d'un dossier ce qu'il
 * faut vérifier ou faire : ils restent le temps de se lire.
 */
const LONG_NOTICE = 9000;
const UNREADABLE = "Le dossier n'a pas pu être lu : rien n'est importé. Vérifie qu'il est toujours accessible, puis réessaie.";
const OFFLINE_DROP =
  "Ce navigateur ne lit pas un dossier déposé sur la version hors-ligne : rien n'est importé. Choisis-le avec « Importer un dossier… ».";
const ONE_AT_A_TIME = "Un seul import à la fois : ce dossier n'est pas importé.";

export class FolderImport {
  readonly #host: ImportHost;
  /** Où en est l'import en cours : un seul à la fois. */
  #step = $state<'confirming' | 'reading' | null>(null);
  #confirmation = $state.raw<PendingConfirmation | null>(null);
  /**
   * Le dernier import : son résumé, et ce qui rétablit la session d'avant. Il tient jusqu'à ce que le résumé
   * se ferme.
   */
  #last = $state.raw<{ readonly summary: ImportSummary; readonly undo: () => void } | null>(null);

  constructor(host: ImportHost) {
    this.#host = host;
  }

  /** Vrai pendant la lecture des fichiers d'un import : la ligne d'état dit « Import en cours… ». */
  get reading(): boolean {
    return this.#step === 'reading';
  }

  /** La confirmation qui attend une réponse, avant un import sur une session où du texte est collé. */
  get confirmation(): PendingConfirmation | null {
    return this.#confirmation;
  }

  /** Le résumé du dernier import, tant qu'il reste affiché. */
  get summary(): ImportSummary | null {
    return this.#last?.summary ?? null;
  }

  /**
   * Importe un dossier choisi, ou déposé, dont le parcours peut être encore en cours. Les calculs et les
   * sélections de l'ancienne session sont abandonnés par la page : un résultat tardif ne retrouve aucune de
   * ses sources.
   */
  async start(listing: FolderListing | Promise<FolderListing>): Promise<void> {
    const { notice } = this.#host;
    let folder: FolderListing;
    try {
      folder = await listing;
    } catch (error) {
      return notice(error instanceof OfflineDropUnsupported ? OFFLINE_DROP : UNREADABLE, LONG_NOTICE);
    }
    if (this.#step) return notice(ONE_AT_A_TIME);
    const plan = planImport(folder.paths, folder.emptyFolders);
    // Un dossier sans source, celui qui contient le dossier des sources par exemple : refusé, sans
    // confirmation, et sans rien changer, ni à la session, ni au résumé du dernier import.
    if (plan.refusal !== null) return notice(plan.refusal, LONG_NOTICE);
    this.#step = 'confirming';
    try {
      if (this.#host.pasted() && !(await this.#confirm(plan.sources.length))) return;
      this.#step = 'reading';
      const read = await readSources(plan, folder).catch(() => null);
      if (!read) return notice(UNREADABLE, LONG_NOTICE);
      this.#last = { summary: summaryOf(plan, read.unreadable), undo: this.#host.replace(read.sources) };
    } finally {
      this.#step = null;
    }
  }

  /**
   * « Annuler » du résumé : la session d'avant l'import, source affichée comprise. Les identifiants des
   * sources importées ne resserviront pas.
   */
  undo(): void {
    const last = this.#last;
    this.#last = null;
    last?.undo();
  }

  /** Ferme le résumé : sa ✕, ou un geste qui modifie la session. « Annuler » n'est plus possible. */
  close(): void {
    this.#last = null;
  }

  /** Demande s'il faut remplacer la session par les sources d'un dossier. */
  #confirm(sources: number): Promise<boolean> {
    return new Promise((resolve) => {
      this.#confirmation = {
        sources,
        answer: (replace) => {
          this.#confirmation = null;
          resolve(replace);
        },
      };
    });
  }
}

/** Le résumé d'un import : ce que le plan en dit, et les fichiers illisibles. */
function summaryOf(plan: ImportPlan, unreadable: readonly string[]): ImportSummary {
  return {
    sources: plan.sources.length,
    changeSets: plan.sources.reduce((total, { changeSets }) => total + changeSets.length, 0),
    missing: plan.missing,
    unreadable,
    ignored: plan.ignored,
    discarded: plan.discarded,
  };
}
