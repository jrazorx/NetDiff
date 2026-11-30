<!--
  L'assistant de saisie pas à pas d'une source (variante B du prototype de saisie) : il demande un seul
  texte à la fois, dans l'ordre de la chaîne, et passe seul à l'étape suivante après chaque collage.
  La dernière étape, le diff net, est affichée par la page.
-->
<script lang="ts">
  import type { ThirdPartyGap } from '../engine';
  import StepCard from './StepCard.svelte';
  import Timeline from './Timeline.svelte';
  import { clear, goTo, removeChangeSet, zoneTitle, type SourceInput } from './source-input';

  interface Props {
    source: SourceInput;
    /** Les écarts tiers du dernier calcul : celui d'indice i suit le change set i + 1. */
    gaps: readonly (ThirdPartyGap | null)[];
    /** Vrai pendant le calcul du diff net. */
    computing: boolean;
  }

  let { source = $bindable(), gaps, computing }: Props = $props();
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
</script>

<Timeline {source} {gaps} {computing} onStep={(step) => (source = goTo(source, step))} onGap={() => {}} />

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
