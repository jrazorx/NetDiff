<!--
  Le résumé du dernier import, sous la liste des sources : ce qui a été importé, et ce qui manque.
  Il reste affiché tant que la session n'est modifiée que par la navigation (choisir une source ou une
  étape), et « Annuler » rétablit la session d'avant l'import ; sa ✕ le ferme. Une région annoncée aux
  lecteurs d'écran dès qu'il paraît : elle est toujours dans la page, vide sans résumé, parce qu'une région
  qui arrive déjà remplie est souvent tue. Chaque import y remplace le résumé, même par le même texte.
-->
<script lang="ts" module>
  import type { DiscardedFolder, MissingNote } from './import-plan';

  /** Ce que dit le résumé d'un import. */
  export interface ImportSummary {
    /** Le nombre de sources importées. */
    readonly sources: number;
    /** Le nombre de change sets importés, toutes sources confondues. */
    readonly changeSets: number;
    /** Les états manquants, que le relecteur colle depuis la frise : leur source et leur numéro. */
    readonly missing: readonly MissingNote[];
    /** Les fichiers qui ne sont pas de l'UTF-8 valide (`PGMTST1/3-avant.cbl`), dont l'état reste à coller. */
    readonly unreadable: readonly string[];
    /** Le nombre de fichiers hors format, ignorés. */
    readonly ignored: number;
    /** Les sous-dossiers écartés, nommés. */
    readonly discarded: readonly DiscardedFolder[];
  }
</script>

<script lang="ts">
  import { count } from '../diff-view/texts';

  /** Un sous-dossier écarté, et pourquoi : « pgmtst1 (même nom que PGMTST1) ». */
  function discarded({ folder, reason }: DiscardedFolder): string {
    return `${folder} (${reason === 'no-state' ? 'sans état' : `même nom que ${folder.toUpperCase()}`})`;
  }

  interface Props {
    /** Le résumé du dernier import, null tant qu'il n'y a rien à dire. */
    summary: ImportSummary | null;
    onUndo: () => void;
    onClose: () => void;
  }

  let { summary, onUndo, onClose }: Props = $props();

  /** Les états manquants, source par source : « CPYTST1 n° 1, PGMTST1 n° 3 et 4 ». */
  function missingStates(missing: readonly MissingNote[]): string {
    const bySource = new Map<string, string[]>();
    for (const { source, number } of missing) bySource.set(source, [...(bySource.get(source) ?? []), String(number)]);
    return [...bySource].map(([source, numbers]) => `${source} n° ${enumeration(numbers)}`).join(', ');
  }

  /** « 3 », « 3 et 4 », « 3, 4 et 7 ». */
  function enumeration(items: readonly string[]): string {
    return items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items.at(-1)}` : (items[0] ?? '');
  }
</script>

<div class="summary" class:shown={summary} role="status" aria-label="Résumé de l'import">
  {#if summary}
    {#key summary}
      <p>
        {count(summary.sources, 'source', 'sources')} et {count(summary.changeSets, 'change set', 'change sets')} importés.
        {#if summary.missing.length > 0}
          {count(summary.missing.length, 'état manquant', 'états manquants')}, à coller depuis la frise : {missingStates(summary.missing)}.
        {/if}
        {#if summary.unreadable.length > 0}
          {summary.unreadable.length > 1 ? 'Illisibles' : 'Illisible'} (pas en UTF-8) : {summary.unreadable.join(', ')}.
        {/if}
        {#if summary.ignored > 0}
          {count(summary.ignored, 'fichier hors format ignoré', 'fichiers hors format ignorés')}.
        {/if}
        {#if summary.discarded.length > 0}
          {summary.discarded.length > 1 ? 'Sous-dossiers écartés' : 'Sous-dossier écarté'} : {summary.discarded.map(discarded).join(', ')}.
        {/if}
        <button type="button" class="undo" onclick={onUndo}>Annuler</button>
      </p>
      <button type="button" class="close" aria-label="Fermer le résumé" title="Fermer le résumé" onclick={onClose}>✕</button>
    {/key}
  {/if}
</div>

<style>
  /* Vide, la région ne prend aucune place, pas même l'écart qui la sépare des boutons du dessus. */
  .summary {
    position: absolute;
  }

  .summary.shown {
    position: static;
    display: flex;
    gap: 0.4rem;
    align-items: flex-start;
    align-self: stretch;
    padding: 6px 4px 6px 10px;
    font-size: 12.5px;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  p {
    flex: 1;
    min-width: 0;
    margin: 0;
    line-height: 1.6;
    /* Un chemin long, sans espace, se coupe plutôt que de pousser la ✕ hors du résumé. */
    overflow-wrap: anywhere;
  }

  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .undo {
    padding: 0 0.5rem;
    color: var(--accent-text);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .close {
    flex: none;
    width: 22px;
    height: 20px;
    padding: 0;
    font-size: 11px;
    color: var(--muted);
    border-radius: 4px;
  }

  .close:hover {
    color: var(--text);
  }
</style>
