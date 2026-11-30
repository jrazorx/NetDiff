<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { mountDiffView, type DiffView } from './diff-view/diff-view';
  import { describeSelection } from './diff-view/texts';
  import type { NetDiff } from './engine';
  import { createEngineClient } from './worker/engine-client';

  let before = $state('');
  let after = $state('');
  // Résultat volumineux : jamais de proxy profond sur les lignes du diff.
  let netDiff = $state.raw<NetDiff | null>(null);
  let computing = $state(false);
  let selection = $state<number | null>(null);
  let expanded = $state(false);
  let notice = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let view: DiffView | undefined;

  const engine = createEngineClient((result) => {
    netDiff = result;
    selection = null;
    computing = false;
  });

  const pasted = $derived(before !== '' || after !== '');
  const selectionText = $derived(netDiff ? describeSelection(netDiff, selection) : '');

  // Pas de bouton « Calculer » : chaque collage relance le calcul, dans le Worker.
  $effect(() => {
    computing = true;
    engine.compute({ changeSets: [{ before, after }] });
  });

  // Rien n'est conservé : prévenir avant de fermer l'onglet dès qu'un texte est collé.
  $effect(() => {
    if (!pasted) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  });

  function diffView(result: NetDiff): Attachment<HTMLElement> {
    return (container) => {
      const mounted = mountDiffView(container, result, {
        expanded: untrack(() => expanded),
        onSelect: (index) => (selection = index),
        onNotice: showNotice,
      });
      view = mounted;
      return () => mounted.destroy();
    };
  }

  /** Un avis passager, dans la ligne de statut. */
  function showNotice(message: string) {
    notice = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = ''), 2400);
  }

  function toggleExpanded() {
    expanded = !expanded;
    view?.setExpanded(expanded);
  }
</script>

<header>
  <h1>NetDiff</h1>
  <!-- Le fichier publié à côté de la page, jamais une copie de la page affichée, qui contiendrait le
       code collé (ADR-0002). Seule requête permise, sur clic explicite. -->
  <a href="./netdiff.html" download title="Télécharger NetDiff pour l'ouvrir en local, sans réseau">Version hors-ligne</a>
</header>

<main>
  <div class="inputs">
    <label>
      <span>Avant</span>
      <textarea bind:value={before} wrap="off" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
    </label>
    <label>
      <span>Après</span>
      <textarea bind:value={after} wrap="off" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
    </label>
  </div>

  <section class="diff" aria-label="Diff net" aria-busy={computing}>
    <p class="status" role="status">{computing ? 'Calcul en cours…' : notice}</p>
    {#if netDiff && (netDiff.reconstructedBase.length > 0 || netDiff.after.length > 0)}
      <div class="toolbar">
        <button type="button" aria-pressed={expanded} onclick={toggleExpanded}>Tout déplier</button>
      </div>
      <!-- Hauteur fixe : la décrire ne fait jamais bouger l'écran. -->
      <p class="selection" aria-live="polite" title={selectionText}>{selectionText}</p>
      <div class="columns" aria-hidden="true">
        <span>Base reconstituée</span>
        <span>Après</span>
      </div>
      <div class="view" {@attach diffView(netDiff)}></div>
    {/if}
  </section>
</main>

<style>
  :global(#app) {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 0.5rem 1rem;
    border-bottom: 1px solid var(--border);
  }

  h1 {
    margin: 0;
    font-size: 1.1rem;
  }

  header a {
    color: var(--muted);
  }

  main {
    display: flex;
    flex: 1;
    flex-direction: column;
    padding: 1rem;
  }

  .inputs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  textarea {
    /* Sans contention de taille, la grille remesure la largeur de chaque ligne collée (50 000 lignes,
       sans retour à la ligne) à chaque frame où le diff défile : 30 ms par frame. */
    contain: strict;
    height: 8rem;
    resize: vertical;
    font: inherit;
    font-family: var(--mono);
    color: inherit;
    background: var(--panel);
    border: 1px solid var(--border);
  }

  /* Le diff occupe le reste de la fenêtre et défile dans son propre cadre. */
  .diff {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-height: 360px;
  }

  .status {
    min-height: 1.5em;
    margin: 0.5rem 0;
    color: var(--muted);
  }

  .toolbar {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 0.25rem;
  }

  .toolbar button {
    padding: 2px 10px;
    font: inherit;
    font-size: 12.5px;
    color: inherit;
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .toolbar button[aria-pressed='true'] {
    color: #cfe0ff;
    background: #2c3f63;
    border-color: var(--modification);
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

  /* Le cadre du diff : la vue y place la zone qui défile et le ruban de repères. */
  .view {
    display: flex;
    flex: 1 1 0;
    min-height: 0;
  }
</style>
