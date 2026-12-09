<!--
  L'assistant de saisie pas à pas d'une source, dans le panneau de gauche : il demande un seul texte à la
  fois, dans l'ordre de la chaîne, et passe seul à l'étape suivante après chaque collage. À la dernière
  étape, « Diff net », la carte de collage laisse la place à toutes les alertes de la source. Le diff net
  lui-même est affiché par la page, à droite, à toutes les étapes.
-->
<script lang="ts">
  import type { Chain, ThirdPartyGap } from '../engine';
  import AlertLine from './AlertLine.svelte';
  import GapDialog from './GapDialog.svelte';
  import NameField from './NameField.svelte';
  import StepCard from './StepCard.svelte';
  import Timeline from './Timeline.svelte';
  import type { AlertFix, ShownAlert } from './source-alerts';
  import { clear, goTo, removeChangeSet, rename, type SourceInput } from './source-input';
  import type { SourceNaming } from './source-naming';
  import { zoneTitle } from './zones';

  interface Props {
    source: SourceInput;
    /** Les écarts tiers du dernier calcul : celui d'indice i suit le change set i + 1. */
    gaps: readonly (ThirdPartyGap | null)[];
    /** La chaîne de ce calcul, à laquelle renvoient les plages de lignes des écarts tiers. */
    chain: Chain;
    /** Vrai pendant le calcul du diff net. */
    computing: boolean;
    /** Le nom de la source, et celui de chacun de ses textes. */
    naming: SourceNaming;
    /** Les alertes du texte de chaque zone. */
    alerts: readonly (readonly ShownAlert[])[];
    /** Toutes les alertes de la source, une fois chacune : la liste de l'étape « Diff net ». */
    allAlerts: readonly ShownAlert[];
    /** Les notes de chaque zone, et toutes celles de la source : à lire sans point orange. */
    notes: readonly (readonly string[])[];
    allNotes: readonly string[];
  }

  let { source = $bindable(), gaps, chain, computing, naming, alerts, allAlerts, notes, allNotes }: Props = $props();
  /** Les alertes de chaque état de la frise, en un texte : un point orange, et ce texte au survol. */
  const stateAlerts = $derived(alerts.map((shown) => (shown.length > 0 ? shown.map(({ message }) => message).join('\n') : undefined)));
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
   * Le dernier geste qu'« Annuler » défait (une suppression, une correction en un clic) : la saisie
   * d'avant, et celle d'après, tant que le relecteur n'a rien fait d'autre.
   */
  let lastChange = $state.raw<{ message: string; before: SourceInput; after: SourceInput } | null>(null);
  const undoable = $derived(lastChange?.after === source ? lastChange : null);

  function change(message: string, after: SourceInput) {
    lastChange = { message, before: source, after };
    source = after;
  }

  function undo() {
    if (undoable) source = undoable.before;
    lastChange = null;
  }

  /** La correction en un clic d'une alerte : « Échanger Avant et Après »… */
  function fix({ done, apply }: AlertFix) {
    change(done, apply(source));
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

<!-- Le nom de la source, à toutes les étapes : détecté sur le premier texte collé, modifiable. -->
<p class="source-name">
  Source
  <NameField value={source.name ?? naming.name} state={naming.state} onRename={(name) => (source = rename(source, name))} />
</p>

<Timeline {source} {gaps} alerts={stateAlerts} {computing} onStep={(step) => (source = goTo(source, step))} onGap={showGap} />

{#if openGap}
  <GapDialog gap={openGap.gap} chain={openGap.chain} onClose={() => (openGap = null)} />
{/if}

{#if source.step !== 'net'}
  {#key source.step}
    <StepCard
      bind:source
      zone={source.step}
      {naming}
      alerts={alerts[source.step] ?? []}
      notes={notes[source.step] ?? []}
      onNotice={showNotice}
      onFix={fix}
      onClear={(zone) => change(`${zoneTitle(zone)} : zone vidée.`, clear(source, zone))}
      onRemoveChangeSet={(changeSet) => change(`Change set ${changeSet + 1} supprimé.`, removeChangeSet(source, changeSet))}
    />
  {/key}
{:else}
  <!-- Toutes les alertes de la source, sous les yeux pendant la lecture du diff net, avec leurs corrections. -->
  <div class="alerts">
    {#each allAlerts as alert, index (index)}
      <AlertLine {alert} onFix={fix} />
    {:else}
      <p class="none">Aucune alerte sur la chaîne de cette source.</p>
    {/each}
    {#each allNotes as note (note)}
      <p class="note">{note}</p>
    {/each}
  </div>
{/if}
<p class="notice" role="status">
  {#if undoable}
    {undoable.message} <button type="button" onclick={undo}>Annuler</button>
  {:else}
    {notice}
  {/if}
</p>

<style>
  .source-name {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
    margin: 0;
    padding: 10px 0 4px;
    font-size: 12px;
    color: var(--muted);
  }

  .alerts {
    padding: 4px 0 0;
  }

  .none,
  .note {
    margin: 0.5rem 0 0;
    color: var(--muted);
  }

  .notice {
    min-height: 1.75em;
    margin: 0.5rem 0 0;
    color: var(--muted);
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
