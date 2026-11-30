<!--
  L'assistant de saisie pas à pas d'une source (variante B du prototype de saisie) : il demande un seul
  texte à la fois, dans l'ordre de la chaîne, et passe seul à l'étape suivante après chaque collage.
  La dernière étape, le diff net, est affichée par la page.
-->
<script lang="ts">
  import type { Chain, ThirdPartyGap } from '../engine';
  import GapDialog from './GapDialog.svelte';
  import StepCard from './StepCard.svelte';
  import Timeline from './Timeline.svelte';
  import { clear, goTo, removeChangeSet, zoneTitle, type SourceInput } from './source-input';

  interface Props {
    source: SourceInput;
    /** Les écarts tiers du dernier calcul : celui d'indice i suit le change set i + 1. */
    gaps: readonly (ThirdPartyGap | null)[];
    /** La chaîne de ce calcul, à laquelle renvoient les plages de lignes des écarts tiers. */
    chain: Chain;
    /** Vrai pendant le calcul du diff net. */
    computing: boolean;
  }

  let { source = $bindable(), gaps, chain, computing }: Props = $props();
  /** L'écart tiers dont le diff est ouvert, avec la chaîne de son calcul : un calcul suivant n'y change rien. */
  let openGap = $state.raw<{ gap: ThirdPartyGap; chain: Chain } | null>(null);

  function showGap(index: number) {
    const gap = gaps[index];
    if (gap) openGap = { gap, chain };
  }
  let notice = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;

  function showNotice(message: string) {
    notice = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = ''), 4000);
  }

  /**
   * La dernière suppression, qu'« Annuler » défait : la saisie d'avant, et celle d'après, tant que le
   * relecteur n'a rien fait d'autre.
   */
  let removal = $state.raw<{ message: string; before: SourceInput; after: SourceInput } | null>(null);
  const undoable = $derived(removal?.after === source ? removal : null);

  function remove(message: string, after: SourceInput) {
    removal = { message, before: source, after };
    source = after;
  }

  function undo() {
    if (undoable) source = undoable.before;
    removal = null;
  }

  // Un fichier lâché à côté d'une zone de collage : le navigateur l'ouvrirait à la place de la page, et
  // toute la saisie serait perdue.
  function refuseDrop(event: DragEvent) {
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
  }
</script>

<svelte:window ondragover={refuseDrop} ondrop={refuseDrop} />

<Timeline {source} {gaps} {computing} onStep={(step) => (source = goTo(source, step))} onGap={showGap} />

{#if openGap}
  <GapDialog gap={openGap.gap} chain={openGap.chain} onClose={() => (openGap = null)} />
{/if}

{#if source.step !== 'net'}
  {#key source.step}
    <StepCard
      bind:source
      zone={source.step}
      onNotice={showNotice}
      onClear={(zone) => remove(`${zoneTitle(zone)} : zone vidée.`, clear(source, zone))}
      onRemoveChangeSet={(changeSet) => remove(`Change set ${changeSet + 1} supprimé.`, removeChangeSet(source, changeSet))}
    />
  {/key}
  <p class="notice" role="status">
    {#if undoable}
      {undoable.message} <button type="button" onclick={undo}>Annuler</button>
    {:else}
      {notice}
    {/if}
  </p>
{/if}

<style>
  .notice {
    min-height: 1.75em;
    margin: 0;
    color: var(--muted);
    text-align: center;
  }

  .notice button {
    padding: 0.1rem 0.6rem;
    font: inherit;
    color: var(--accent-text);
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
</style>
