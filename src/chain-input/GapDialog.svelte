<!--
  Le diff d'un écart tiers, ouvert d'un clic sur son badge : l'Après d'un change set à gauche, l'Avant
  du suivant à droite, dans la vue du diff (mountDiffView), avec ses replis, son ruban et ses raccourcis.
  Ses lignes et leurs jetons de coloration viennent du moteur, calculés dans un Worker à l'ouverture : la
  fenêtre ne fait que les afficher.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { mountDiffView, type Selection, type SideNames } from '../diff-view/diff-view';
  import { describeSelection } from '../diff-view/texts';
  import type { Chain, NetDiff, ThirdPartyGap, ThirdPartyGapLines } from '../engine';
  import { indentGuidesSetting } from '../settings/guides-context';
  import { computeGapLines } from '../worker/engine-client';
  import Dialog from './Dialog.svelte';

  interface Props {
    /** L'écart tiers et la chaîne dont il a été calculé : ses plages de lignes renvoient à ces textes. */
    gap: ThirdPartyGap;
    chain: Chain;
    onClose: () => void;
  }

  let { gap, chain, onClose }: Props = $props();
  let selection = $state.raw<Selection>({ difference: null, overlap: null });
  /** Les lignes de l'écart et leurs jetons, une fois calculés. */
  let lines = $state.raw<ThirdPartyGapLines | null>(null);
  let failed = $state(false);
  /** Le réglage des guides du diff net : la fenêtre, modale, ne le voit pas changer. */
  const indentGuides = indentGuidesSetting();

  const changeSet = $derived(gap.afterChangeSet);
  const names: SideNames = $derived({
    base: { name: `Après ${changeSet}`, of: `de l'Après ${changeSet}` },
    after: { name: `Avant ${changeSet + 1}`, of: `de l'Avant ${changeSet + 1}` },
  });

  $effect(() =>
    computeGapLines(
      chain.changeSets[changeSet - 1]?.after ?? '',
      chain.changeSets[changeSet]?.before ?? '',
      (computed) => (lines = computed),
      () => (failed = true),
    ),
  );

  // Le diff de l'écart, présenté comme un diff net : l'Après à la place de la base, l'Avant suivant à la place de l'Après.
  const shown: NetDiff | null = $derived(
    lines && {
      reconstructedBase: lines.base,
      after: lines.after,
      differences: gap.differences,
      thirdPartyGaps: [],
      alerts: [],
      notes: [],
      incomplete: null,
      tokens: { reconstructedBase: lines.tokens.base, after: lines.tokens.after },
      // Les lignes d'un écart tiers ne sont pas appariées : une modification y est montrée entière.
      pairs: gap.differences.map(() => []),
      // Les chevauchements sont ceux du diff net, pas d'un écart tiers.
      overlaps: [],
      // Les noms détectés servent à la saisie, pas au diff d'un écart tiers.
      names: [],
      // Le diff d'un écart tiers n'a pas d'outline.
      outlines: { reconstructedBase: [], after: [] },
    },
  );

  function diffView(netDiff: NetDiff): Attachment<HTMLElement> {
    return (container) => {
      const view = mountDiffView(container, netDiff, {
        sideNames: names,
        onSelect: (next) => (selection = next),
        indentGuides: untrack(indentGuides),
      });
      return () => view.destroy();
    };
  }
</script>

<Dialog title="Écart tiers entre les change sets {changeSet} et {changeSet + 1}" {onClose}>
  <p class="summary">
    Ce que les autres Work Items ont changé entre l'Après {changeSet} et l'Avant {changeSet + 1} :
    <span class="badge">{gap.summary}</span>
  </p>
  {#if shown}
    <p class="selection" aria-live="polite">{describeSelection(shown, selection, names)}</p>
    <div class="columns" aria-hidden="true">
      <span>{names.base.name}</span>
      <span>{names.after.name}</span>
    </div>
    <div class="view" {@attach diffView(shown)}></div>
  {:else}
    <p class="selection" role="status">{failed ? "Le diff de cet écart tiers n'a pas pu être calculé." : 'Calcul en cours…'}</p>
  {/if}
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
