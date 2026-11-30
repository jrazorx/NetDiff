<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { renderSideBySide } from './diff-view/side-by-side';
  import type { NetDiff } from './engine';
  import { createEngineClient } from './worker/engine-client';

  let before = $state('');
  let after = $state('');
  // Résultat volumineux : jamais de proxy profond sur les lignes du diff.
  let netDiff = $state.raw<NetDiff | null>(null);
  let computing = $state(false);

  const engine = createEngineClient((result) => {
    netDiff = result;
    computing = false;
  });

  const pasted = $derived(before !== '' || after !== '');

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

  function sideBySide(result: NetDiff): Attachment<HTMLElement> {
    return (container) => renderSideBySide(container, result);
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
    <p class="status" role="status">{computing ? 'Calcul en cours…' : ''}</p>
    {#if netDiff && (netDiff.reconstructedBase.length > 0 || netDiff.after.length > 0)}
      <div class="columns" aria-hidden="true">
        <span>Base reconstituée</span>
        <span>Après</span>
      </div>
      <div class="rows" {@attach sideBySide(netDiff)}></div>
    {/if}
  </section>
</main>

<style>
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
    height: 8rem;
    resize: vertical;
    font: inherit;
    font-family: var(--mono);
    color: inherit;
    background: var(--panel);
    border: 1px solid var(--border);
  }

  .status {
    min-height: 1.5em;
    margin: 0.5rem 0;
    color: var(--muted);
  }

  .columns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    color: var(--muted);
  }
</style>
