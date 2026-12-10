<!--
  L'étape en cours de l'assistant, dans le panneau sous la frise : la zone qu'il demande, ou son étiquette
  compacte une fois remplie. Après l'Après du dernier change set, la question d'un autre change set sur
  cette source.
-->
<script lang="ts">
  import { sideName } from '../engine';
  import AlertLine from './AlertLine.svelte';
  import Dialog from './Dialog.svelte';
  import PasteZone from './PasteZone.svelte';
  import {
    addChangeSet,
    cancelReplacing,
    fill,
    fillEmptyBefore,
    goTo,
    startReplacing,
    textOf,
    zoneCount,
    type Origin,
    type SourceInput,
    type ZoneText,
  } from './source-input';
  import type { AlertFix, ShownAlert } from './source-alerts';
  import type { SourceNaming } from './source-naming';
  import { zoneOf, zoneTitle } from './zones';

  interface Props {
    source: SourceInput;
    /** La zone de l'étape. */
    zone: number;
    /** Le nom de la source, et celui de chacun de ses textes. */
    naming: SourceNaming;
    /** Les alertes du texte de la zone, en clair dans l'étape, avec leur correction en un clic. */
    alerts: readonly ShownAlert[];
    /** Les notes sur le texte de la zone, sans point orange : « Change set 2 : Avant et Après identiques. » */
    notes: readonly string[];
    /** Vrai tant qu'aucun texte n'est collé dans la session : sa première zone rappelle qu'un dossier s'y dépose. */
    emptySession: boolean;
    onNotice: (message: string) => void;
    /** Le bouton qui corrige une alerte : « Échanger Avant et Après »… */
    onFix: (fix: AlertFix) => void;
    /** ✕ : vider la zone. */
    onClear: (zone: number) => void;
    onRemoveChangeSet: (changeSet: number) => void;
  }

  let { source = $bindable(), zone, naming, alerts, notes, emptySession, onNotice, onFix, onClear, onRemoveChangeSet }: Props = $props();
  let viewing = $state(false);

  const title = $derived(zoneTitle(zone));
  const { changeSet, side } = $derived(zoneOf(zone));
  const text = $derived(textOf(source, zone));
  const zones = $derived(zoneCount(source));
  const lastAfter = $derived(zone === zones - 1);
  const replacing = $derived(source.replacing === zone);
  // La première zone d'une session vide rappelle qu'un dossier de sources se dépose aussi.
  const placeholder = $derived(
    `Colle ici l'${sideName(side)} du change set ${changeSet + 1} (Ctrl+V), ou dépose un fichier` +
      (zone === 0 && emptySession ? ', ou dépose un dossier de sources' : ''),
  );

  function received(pasted: string, origin: Origin) {
    source = fill(source, zone, pasted, origin);
  }

  const focus = (button: HTMLButtonElement) => button.focus();

  /** « 30 000 lignes ». */
  function count(lines: number): string {
    return `${lines.toLocaleString('fr-FR')} ${lines > 1 ? 'lignes' : 'ligne'}`;
  }

  /**
   * L'étiquette compacte : « PGMFACT1 — 30 000 lignes — collé ✓ », avec le nom détecté sur ce texte, ou à
   * défaut celui de la source.
   */
  function describe({ lines, origin }: ZoneText): string {
    if (origin.kind === 'empty') return `Vide — source ${side === 'before' ? 'créée' : 'supprimée'} par le Work Item ✓`;
    const name = naming.zones[zone] || naming.name;
    return `${name ? `${name} — ` : ''}${count(lines)} — ${provenance(origin)} ✓`;
  }

  /** D'où vient le texte : « collé », « fichier PGMFACT1.cbl », « importé de 3-avant.cbl ». */
  function provenance(origin: Origin): string {
    if (origin.kind === 'file') return `fichier ${origin.name}`;
    if (origin.kind === 'imported') return `importé de ${origin.name}`;
    return 'collé';
  }
</script>

<section class="step">
  <p class="kicker">Étape {zone + 1} sur {zones}</p>
  <h2>{title}</h2>

  {#if text && !replacing}
    <div class="filled">
      <span class="label">{describe(text)}</span>
      <span class="grow"></span>
      {#if text.origin.kind !== 'empty'}
        <button type="button" class="ghost" title="Voir le texte" onclick={() => (viewing = true)}>voir</button>
      {/if}
      <button
        type="button"
        class="ghost"
        title="Remplacer le texte : il reste en place jusqu'au nouveau collage"
        onclick={() => (source = startReplacing(source, zone))}>remplacer</button
      >
      <button type="button" class="ghost" aria-label="Vider la zone" title="Vider la zone" onclick={() => onClear(zone)}>✕</button>
    </div>
  {:else}
    <PasteZone label={title} {placeholder} onText={received} {onNotice} />
    {#if replacing}
      <div class="actions">
        <button type="button" onclick={() => (source = cancelReplacing(source))}>Annuler</button>
      </div>
    {:else if zone === 0}
      <div class="actions">
        <button type="button" onclick={() => (source = fillEmptyBefore(source))}>Avant 1 vide : source créée par le Work Item</button>
      </div>
    {/if}
  {/if}

  {#each alerts as alert (alert.message)}
    <AlertLine {alert} {onFix} />
  {/each}
  {#each notes as note (note)}
    <p class="note">{note}</p>
  {/each}

  {#if lastAfter && text && !replacing}
    <div class="decide">
      <p><strong>Change set {changeSet + 1} complet.</strong> Ce Work Item a-t-il un autre change set sur cette source ?</p>
      <button type="button" class="primary" onclick={() => (source = addChangeSet(source))} {@attach focus}>Coller l'Avant suivant</button>
      <button type="button" onclick={() => (source = goTo(source, 'net'))}>Voir le diff net →</button>
    </div>
  {/if}

  <nav class="step-nav" aria-label="Étapes">
    <button type="button" class="ghost" disabled={zone === 0} onclick={() => (source = goTo(source, zone - 1))}>← Précédent</button>
    <span class="grow"></span>
    {#if !lastAfter}
      <button type="button" disabled={!text} onclick={() => (source = goTo(source, zone + 1))}>Suivant →</button>
    {/if}
    {#if source.changeSets.length > 1}
      <button type="button" class="ghost remove" onclick={() => onRemoveChangeSet(changeSet)}>Supprimer le change set {changeSet + 1}</button>
    {/if}
  </nav>
</section>

{#if viewing && text}
  <Dialog title="{title} ({count(text.lines)})" onClose={() => (viewing = false)}>
    <textarea class="view" readonly wrap="off" spellcheck="false" value={text.text}></textarea>
  </Dialog>
{/if}

<style>
  .step {
    margin: 12px 0 0;
    padding: 12px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  .kicker {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }

  h2 {
    margin: 0.15rem 0 0.6rem;
    font-size: 16px;
  }

  /* Une note, sous les alertes : un fait à savoir, sans le point orange d'une alerte. */
  .note {
    margin: 0.5rem 0 0;
    color: var(--muted);
  }

  /* L'étiquette sur toute la largeur de la carte, ses boutons dessous, à droite. */
  .filled {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    align-items: center;
    margin: 0;
    padding: 0.5rem 0.4rem 0.3rem 0.75rem;
    background: var(--ok-bg);
    border: 1px solid var(--ok-border);
    border-radius: 8px;
  }

  .label {
    flex-basis: 100%;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  button.ghost {
    padding: 0.2rem 0.5rem;
    font-size: 13px;
    background: transparent;
    border-color: transparent;
  }

  button.ghost:hover {
    background: var(--hover-row);
    border-color: var(--border);
  }

  .actions {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .step-nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
    margin-top: 0.9rem;
    padding-top: 0.6rem;
    border-top: 1px solid var(--border);
  }

  .grow {
    flex: 1;
  }

  /* Sur sa propre rangée, sous Précédent et Suivant. */
  .remove {
    flex-basis: 100%;
    text-align: start;
  }

  button:disabled {
    cursor: default;
    opacity: 0.45;
  }

  .view {
    flex: 1;
    /* 30 000 lignes sans retour à la ligne : la fenêtre ne remesure pas la page. */
    contain: strict;
    font: 13px/20px var(--mono);
    color: var(--code-text);
    resize: none;
    background: var(--panel);
    border: 1px solid var(--border);
  }

  .decide {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin-top: 0.75rem;
    padding: 0.7rem;
    background: var(--panel-2);
    border-radius: 8px;
  }

  .decide p {
    flex-basis: 100%;
    margin: 0;
  }

  button {
    padding: 0.3rem 0.7rem;
    font: inherit;
    font-size: 13px;
    color: inherit;
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .decide button {
    padding: 0.45rem 0.8rem;
    font-size: 13.5px;
  }

  button.primary {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }
</style>
