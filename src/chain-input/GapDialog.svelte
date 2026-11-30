<!--
  Le diff d'un écart tiers, ouvert d'un clic sur son badge : l'Après d'un change set à gauche, l'Avant
  du suivant à droite, dans la vue du diff (mountDiffView), avec ses replis, son ruban et ses raccourcis.
-->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { mountDiffView, type Sides } from '../diff-view/diff-view';
  import { describeSelection } from '../diff-view/texts';
  import { splitLines, type Chain, type NetDiff, type ThirdPartyGap } from '../engine';
  import Dialog from './Dialog.svelte';

  interface Props {
    /** L'écart tiers et la chaîne dont il a été calculé : ses plages de lignes renvoient à ces textes. */
    gap: ThirdPartyGap;
    chain: Chain;
    onClose: () => void;
  }

  let { gap, chain, onClose }: Props = $props();
  let selection = $state<number | null>(null);

  const changeSet = $derived(gap.afterChangeSet);
  const sides: Sides = $derived({
    base: { name: `Après ${changeSet}`, of: `de l'Après ${changeSet}` },
    after: { name: `Avant ${changeSet + 1}`, of: `de l'Avant ${changeSet + 1}` },
  });
  // Le diff de l'écart, présenté comme un diff net : l'Après à la place de la base, l'Avant suivant à la place de l'Après.
  const shown: NetDiff = $derived({
    reconstructedBase: splitLines(chain.changeSets[changeSet - 1]?.after ?? ''),
    after: splitLines(chain.changeSets[changeSet]?.before ?? ''),
    differences: gap.differences,
    thirdPartyGaps: [],
    alerts: [],
    incomplete: null,
  });

  const diffView: Attachment<HTMLElement> = (container) => {
    const view = mountDiffView(container, shown, { sides, onSelect: (index) => (selection = index) });
    return () => view.destroy();
  };
</script>

<Dialog title="Écart tiers entre les change sets {changeSet} et {changeSet + 1}" {onClose}>
  <p class="summary">
    Ce que les autres Work Items ont changé entre l'Après {changeSet} et l'Avant {changeSet + 1} :
    <span class="badge">{gap.summary}</span>
  </p>
  <p class="selection" aria-live="polite">{describeSelection(shown, selection, sides)}</p>
  <div class="columns" aria-hidden="true">
    <span>{sides.base.name}</span>
    <span>{sides.after.name}</span>
  </div>
  <div class="view" {@attach diffView}></div>
</Dialog>

<style>
  .summary {
    margin: 0;
  }

  .badge {
    padding: 1px 8px;
    font: 12px var(--mono);
    border: 1px solid var(--zone-border);
    border-radius: 12px;
  }

  .selection {
    height: 20px;
    margin: 0;
    overflow: hidden;
    font: 12px/20px var(--mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Mêmes colonnes que le diff : marge 16px, numéro 6ch et code 69ch, gouttière 22px. */
  .columns {
    display: grid;
    grid-template-columns: calc(16px + 75ch) 22px 75ch;
    font: 13px/20px var(--mono);
    color: var(--muted);
  }

  .columns span {
    padding-left: calc(16px + 6ch);
  }

  .columns span:last-child {
    grid-column: 3;
    padding-left: 6ch;
  }

  .view {
    display: flex;
    flex: 1 1 0;
    min-height: 0;
  }
</style>
