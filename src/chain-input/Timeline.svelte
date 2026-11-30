<!--
  La frise de la chaîne d'une source : un point par état (l'Avant et l'Après de chaque change set),
  l'écart tiers entre deux change sets, et la dernière étape, « Diff net ». Un clic sur un point ou sur
  « Diff net » y mène ; un clic sur le badge d'un écart tiers ouvre son diff.
-->
<script lang="ts">
  import { sideName, type ThirdPartyGap } from '../engine';
  import { textOf, type SourceInput, type Step } from './source-input';
  import { zoneAt, zoneOf, zoneTitle } from './zones';

  interface Props {
    source: SourceInput;
    /** Les écarts tiers calculés par le moteur : celui d'indice i suit le change set i + 1. */
    gaps: readonly (ThirdPartyGap | null)[];
    /** L'alerte de chaque état, par zone : un point orange, et son texte au survol. */
    alerts?: readonly (string | undefined)[];
    /** Vrai pendant le calcul du diff net, dans le Worker. */
    computing: boolean;
    onStep: (step: Step) => void;
    onGap: (gap: number) => void;
  }

  let { source, gaps, alerts = [], computing, onStep, onGap }: Props = $props();
</script>

{#snippet state(zone: number)}
  {@const text = textOf(source, zone)}
  {@const alert = alerts[zone]}
  <button
    type="button"
    class="state"
    class:filled={text !== undefined}
    class:alert={alert !== undefined}
    aria-current={source.step === zone ? 'step' : undefined}
    aria-label="{zoneTitle(zone)}, {text === undefined ? 'à coller' : text.origin.kind === 'empty' ? 'vide' : 'collé'}"
    title={alert ?? zoneTitle(zone)}
    onclick={() => onStep(zone)}
  >
    <span class="dot"></span>
    <span class="side">{sideName(zoneOf(zone).side)}</span>
  </button>
{/snippet}

<ol class="timeline" aria-label="Chaîne">
  {#each source.changeSets as _, index (index)}
    {#if index > 0}
      {@const gap = gaps[index - 1]}
      <li class="gap" aria-label="Écart tiers entre les change sets {index} et {index + 1}">
        {#if !gap}
          <span class="badge pending" title="Écart tiers entre l'Après {index} et l'Avant {index + 1} : il faut les deux textes">?</span>
        {:else if gap.connected}
          <span class="badge connected" title="Écart tiers vide entre l'Après {index} et l'Avant {index + 1}">{gap.summary}</span>
        {:else}
          <button
            type="button"
            class="badge"
            title="Écart tiers entre l'Après {index} et l'Avant {index + 1} : cliquer pour voir son diff"
            onclick={() => onGap(index - 1)}>{gap.summary}</button
          >
        {/if}
      </li>
    {/if}
    <li class="change-set">
      <span class="name">Change set {index + 1}</span>
      <span class="states">
        {@render state(zoneAt(index, 'before'))}
        <span class="link"></span>
        {@render state(zoneAt(index, 'after'))}
      </span>
    </li>
  {/each}
  <li class="net">
    <button type="button" aria-current={source.step === 'net' ? 'step' : undefined} aria-busy={computing} onclick={() => onStep('net')}
      >Diff net</button
    >
  </li>
</ol>

<style>
  .timeline {
    display: flex;
    flex-wrap: wrap;
    row-gap: 0.75rem;
    align-items: center;
    justify-content: center;
    margin: 0;
    padding: 0.75rem 1rem;
    list-style: none;
    border-bottom: 1px solid var(--border);
  }

  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
  }

  .change-set {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .name {
    font-size: 11.5px;
    color: var(--muted);
    white-space: nowrap;
  }

  .states {
    display: flex;
    align-items: center;
  }

  .state {
    display: flex;
    flex-direction: column;
    gap: 2px;
    align-items: center;
    min-width: 52px;
    padding: 3px 4px;
    background: none;
    border: 0;
    border-radius: 8px;
  }

  .state:hover {
    background: var(--hover-row);
  }

  .dot {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    font-size: 12px;
    font-weight: 700;
    color: var(--bg);
    border: 2px solid var(--zone-border);
    border-radius: 50%;
  }

  .filled .dot {
    background: var(--ok);
    border-color: var(--ok);
  }

  .filled .dot::before {
    content: '✓';
  }

  /* Une alerte sur l'état : un point orange, et son texte au survol (title) et dans l'étape. */
  .alert .dot {
    color: var(--alert-ink);
    background: var(--alert);
    border-color: var(--alert);
  }

  .alert .dot::before {
    content: '!';
  }

  .side {
    font-size: 11.5px;
    color: var(--muted);
  }

  [aria-current='step'] .dot {
    box-shadow: 0 0 0 4px var(--accent-bg);
  }

  .state[aria-current='step']:not(.filled) .dot {
    border-color: var(--accent);
  }

  [aria-current='step'] .side {
    font-weight: 700;
    color: var(--accent-text);
  }

  .link {
    width: 12px;
    height: 2px;
    margin-bottom: 18px;
    background: var(--zone-border);
  }

  .gap {
    display: flex;
    align-items: center;
    margin: 14px 6px 0;
  }

  .gap::before,
  .gap::after {
    width: 8px;
    height: 2px;
    content: '';
    background: var(--zone-border);
  }

  .badge {
    padding: 1px 8px;
    font: 12px var(--mono);
    white-space: nowrap;
    background: var(--panel-2);
    border: 1px solid var(--zone-border);
    border-radius: 12px;
  }

  button.badge:hover {
    border-color: var(--accent);
  }

  .badge.pending,
  .badge.connected {
    font-family: var(--sans);
    color: var(--muted);
    border-style: dashed;
  }

  .net {
    display: flex;
    align-items: center;
    margin-top: 14px;
  }

  .net::before {
    width: 14px;
    height: 2px;
    content: '';
    background: var(--zone-border);
  }

  .net button {
    padding: 3px 10px;
    font-size: 12.5px;
    background: var(--panel-2);
    border: 2px solid var(--zone-border);
    border-radius: 6px;
  }

  .net button[aria-busy='true'] {
    cursor: progress;
  }

  .net button[aria-current='step'] {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }
</style>
