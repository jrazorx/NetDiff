<!--
  Le résumé du dernier import, sous la liste des sources : ce qui a été importé, ignoré ou écarté. Il reste
  affiché tant que la session n'est modifiée que par la navigation (choisir une source ou une étape), et
  « Annuler » rétablit la session d'avant l'import ; sa ✕ le ferme. Une région annoncée aux lecteurs d'écran
  dès qu'il paraît.
-->
<script lang="ts" module>
  import type { DiscardedFolder } from './import-plan';

  /** Ce que dit le résumé d'un import. */
  export interface ImportSummary {
    /** Le nombre de sources importées. */
    readonly sources: number;
    /** Le nombre de change sets importés, toutes sources confondues. */
    readonly changeSets: number;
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
    summary: ImportSummary;
    onUndo: () => void;
    onClose: () => void;
  }

  let { summary, onUndo, onClose }: Props = $props();
</script>

<div class="summary" role="status" aria-label="Résumé de l'import">
  <div class="lines">
    <p>
      {count(summary.sources, 'source', 'sources')} et {count(summary.changeSets, 'change set', 'change sets')} importés.
      <button type="button" class="undo" onclick={onUndo}>Annuler</button>
    </p>
    {#if summary.ignored > 0}
      <p>{count(summary.ignored, 'fichier hors format ignoré', 'fichiers hors format ignorés')}.</p>
    {/if}
    {#if summary.discarded.length > 0}
      <p>
        {summary.discarded.length > 1 ? 'Sous-dossiers écartés' : 'Sous-dossier écarté'} : {summary.discarded.map(discarded).join(', ')}.
      </p>
    {/if}
  </div>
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

  .lines {
    flex: 1;
    min-width: 0;
  }

  p {
    margin: 0;
    line-height: 1.6;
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
