<!--
  La frise de la chaîne d'une source, dans le panneau, à lire de haut en bas : un point par état (l'Avant
  et l'Après de chaque change set), l'écart tiers entre deux change sets, et la dernière étape, « Diff net ».
  Un clic sur un point ou sur « Diff net » y mène ; un clic sur le badge d'un écart tiers ouvre son diff.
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

<!-- Le point d'un état : son côté, et le nom de son fichier s'il vient d'un dossier importé. -->
{#snippet state(zone: number)}
  {@const text = textOf(source, zone)}
  {@const alert = alerts[zone]}
  {@const file = text?.origin.kind === 'imported' ? text.origin.name : undefined}
  <button
    type="button"
    class="state"
    class:filled={text !== undefined}
    class:alert={alert !== undefined}
    aria-current={source.step === zone ? 'step' : undefined}
    aria-label="{zoneTitle(zone)}, {text === undefined ? 'à coller' : text.origin.kind === 'empty' ? 'vide' : (file ?? 'collé')}"
    title={alert ?? (file ? `${zoneTitle(zone)} : ${file}` : zoneTitle(zone))}
    onclick={() => onStep(zone)}
  >
    <span class="dot"></span>
    <span class="side">{sideName(zoneOf(zone).side)}</span>
    {#if file}<span class="file">{file}</span>{/if}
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
  /* Une colonne : le nom de chaque change set à gauche, puis le rail qui relie les points, du premier à
     « Diff net », et le côté de chaque point. Les points, le badge et « Diff net » le cachent. */
  .timeline {
    --name: 92px;
    --rail: calc(var(--name) + 6px + 10px);
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 8px 0;
    list-style: none;
    border-bottom: 1px solid var(--border);
  }

  .timeline::before {
    position: absolute;
    top: 20px;
    bottom: 20px;
    left: calc(var(--rail) - 1px);
    width: 2px;
    content: '';
    background: var(--zone-border);
  }

  button {
    position: relative;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }

  .change-set {
    display: flex;
    align-items: flex-start;
  }

  .name {
    flex: none;
    width: var(--name);
    font-size: 11.5px;
    line-height: 24px;
    color: var(--muted);
    white-space: nowrap;
  }

  .states {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .state {
    display: flex;
    gap: 8px;
    align-items: center;
    max-width: 100%;
    padding: 2px 10px 2px 6px;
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
    width: 20px;
    height: 20px;
    font-size: 11px;
    font-weight: 700;
    color: var(--bg);
    background: var(--bg);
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
    flex: none;
    font-size: 12.5px;
    color: var(--muted);
  }

  /* Le nom du fichier d'un état importé, abrégé s'il est trop long : l'infobulle le donne en entier. */
  .file {
    min-width: 0;
    overflow: hidden;
    font-size: 11.5px;
    color: var(--muted);
    text-overflow: ellipsis;
    white-space: nowrap;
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

  /* L'écart tiers, entre l'Après d'un change set et l'Avant du suivant : son badge, à droite du rail. */
  .gap {
    display: flex;
    align-items: center;
    padding-left: calc(var(--rail) + 18px);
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

  /* « Diff net », au bout du rail. */
  .net {
    display: flex;
    padding: 4px 0 0 var(--name);
  }

  .net button {
    padding: 2px 10px;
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
