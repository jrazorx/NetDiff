<!--
  Le résumé du dernier import, sous la liste des sources : ce qui a été importé. Il reste affiché tant que la
  session n'est modifiée que par la navigation (choisir une source ou une étape), et « Annuler » rétablit
  la session d'avant l'import ; sa ✕ le ferme. Une région annoncée aux lecteurs d'écran dès qu'il paraît.
-->
<script lang="ts" module>
  /** Ce que dit le résumé d'un import. */
  export interface ImportSummary {
    /** Le nombre de sources importées. */
    readonly sources: number;
    /** Le nombre de change sets importés, toutes sources confondues. */
    readonly changeSets: number;
    /** Les fichiers qui ne sont pas de l'UTF-8 valide (`PGMTST1/3-avant.cbl`), dont l'état reste à coller. */
    readonly unreadable: readonly string[];
  }
</script>

<script lang="ts">
  import { count } from '../diff-view/texts';

  interface Props {
    summary: ImportSummary;
    onUndo: () => void;
    onClose: () => void;
  }

  let { summary, onUndo, onClose }: Props = $props();
</script>

<div class="summary" role="status" aria-label="Résumé de l'import">
  <p>
    {count(summary.sources, 'source', 'sources')} et {count(summary.changeSets, 'change set', 'change sets')} importés.
    {#if summary.unreadable.length > 0}
      {summary.unreadable.length > 1 ? 'Illisibles' : 'Illisible'} (pas en UTF-8) : {summary.unreadable.join(', ')}.
    {/if}
    <button type="button" class="undo" onclick={onUndo}>Annuler</button>
  </p>
  <button type="button" class="close" aria-label="Fermer le résumé" title="Fermer le résumé" onclick={onClose}>✕</button>
</div>

<style>
  .summary {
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
