<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import ChainWizard from './chain-input/ChainWizard.svelte';
  import { chainOf, hasText, newSource } from './chain-input/source-input';
  import { mountDiffView, type DiffView, type Selection, type ViewKind } from './diff-view/diff-view';
  import { describeSelection } from './diff-view/texts';
  import { unifiedDiff } from './diff-view/unified-diff';
  import type { Chain, NetDiff } from './engine';
  import Help from './help/Help.svelte';
  import { createEngineClient } from './worker/engine-client';

  // La saisie de la source : une valeur immuable, remplacée à chaque geste, sans proxy sur les textes.
  let source = $state.raw(newSource());
  // Résultat volumineux : jamais de proxy profond sur les lignes du diff.
  let netDiff = $state.raw<NetDiff | null>(null);
  /** La chaîne dont `netDiff` a été calculé : les plages de lignes de ses écarts tiers renvoient à ses textes. */
  let computedChain = $state.raw<Chain>({ changeSets: [] });
  let computing = $state(false);
  const NOTHING: Selection = { difference: null, overlap: null };
  let selection = $state.raw<Selection>(NOTHING);
  let expanded = $state(false);
  let viewKind = $state<ViewKind>('side-by-side');
  // Les toggles de comparaison : désactivés à chaque ouverture, jamais mémorisés (ADR-0002, ADR-0003).
  let ignoreWhitespace = $state(false);
  let ignoreCase = $state(false);
  let notice = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let view: DiffView | undefined;
  // Le thème : sombre à chaque ouverture, comme RDz ; ni le réglage du système ni un choix mémorisé
  // (ADR-0002) n'y changent rien.
  let light = $state(false);

  // Les couleurs des deux thèmes sont dans app.css, sous :root et :root[data-theme='light'].
  $effect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
  });

  const engine = createEngineClient((result, chain) => {
    netDiff = result;
    computedChain = chain;
    selection = NOTHING;
    computing = false;
  });

  const pasted = $derived(hasText(source));
  // Changer d'étape ne relance pas le calcul : seul un changement de la chaîne le fait.
  const changeSets = $derived(source.changeSets);
  const selectionText = $derived(netDiff ? describeSelection(netDiff, selection) : '');

  // Pas de bouton « Calculer » : chaque collage, et chaque toggle, relance le calcul dans le Worker. Le
  // nouveau diff net est affiché par une nouvelle vue : les zones dépliées à la main s'y referment.
  $effect(() => {
    computing = true;
    engine.compute(chainOf(changeSets), { ignoreWhitespace, ignoreCase });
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
        viewKind: untrack(() => viewKind),
        expanded: untrack(() => expanded),
        onSelect: (next) => (selection = next),
        onNotice: showNotice,
      });
      view = mounted;
      // De retour à l'étape « Diff net », la différence sélectionnée l'est toujours.
      const kept = untrack(() => selection);
      if (kept.overlap !== null) mounted.selectOverlap(kept.overlap);
      else mounted.select(kept.difference);
      return () => {
        mounted.destroy();
        view = undefined;
      };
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

  function showView(next: ViewKind) {
    viewKind = next;
    view?.setViewKind(next);
  }

  // Le presse-papiers est le seul endroit où le code quitte la page, et seulement sur ce clic.
  async function copyUnified() {
    if (!netDiff) return;
    try {
      await navigator.clipboard.writeText(unifiedDiff(netDiff));
      showNotice('Diff net copié en diff unifié (texte brut).');
    } catch {
      showNotice('Copie impossible dans ce navigateur.');
    }
  }
</script>

<header>
  <h1>NetDiff</h1>
  <!-- Le fichier publié à côté de la page, jamais une copie de la page affichée, qui contiendrait le
       code collé (ADR-0002). Seule requête permise, sur clic explicite. -->
  <a href="./netdiff.html" download title="Télécharger NetDiff pour l'ouvrir en local, sans réseau">Version hors-ligne</a>
  <Help />
  <button
    type="button"
    class="theme"
    aria-label="Thème clair"
    aria-pressed={light}
    title={light ? 'Passer en thème sombre' : 'Passer en thème clair'}
    onclick={() => (light = !light)}>{light ? '☾' : '☀'}</button
  >
</header>

<main>
  <ChainWizard bind:source gaps={netDiff?.thirdPartyGaps ?? []} chain={computedChain} {computing} />

  <!-- La dernière étape de l'assistant. -->
  <section class="diff" aria-label="Diff net" aria-busy={computing} hidden={source.step !== 'net'}>
    <p class="status" role="status">{computing ? 'Calcul en cours…' : notice}</p>
    {#if netDiff && pasted}
      {#if netDiff.incomplete}
        <p class="note">{netDiff.incomplete.message}</p>
      {/if}
      {#each netDiff.alerts as alert, index (index)}
        <p class="alert">{alert.message}</p>
      {/each}
    {/if}
    {#if netDiff && (netDiff.reconstructedBase.length > 0 || netDiff.after.length > 0)}
      <div class="toolbar">
        <div class="segmented" role="group" aria-label="Vue">
          <button type="button" aria-pressed={viewKind === 'side-by-side'} onclick={() => showView('side-by-side')}>
            Côte à côte
          </button>
          <button type="button" aria-pressed={viewKind === 'unified'} onclick={() => showView('unified')}>Unifiée</button>
        </div>
        <button type="button" aria-pressed={expanded} onclick={toggleExpanded}>Tout déplier</button>
        <button type="button" aria-pressed={ignoreWhitespace} onclick={() => (ignoreWhitespace = !ignoreWhitespace)}>
          Ignorer les espaces
        </button>
        <button type="button" aria-pressed={ignoreCase} onclick={() => (ignoreCase = !ignoreCase)}>Ignorer la casse</button>
        <button type="button" disabled={netDiff.differences.length === 0} onclick={copyUnified}>Copier en diff unifié</button>
      </div>
      <!-- Hauteur fixe : la décrire ne fait jamais bouger l'écran. -->
      <p class="selection" aria-live="polite" title={selectionText}>{selectionText}</p>
      <!-- Présent dans les deux vues : la bascule ne déplace pas le diff à l'écran. -->
      <div class="columns" class:unified={viewKind === 'unified'} aria-hidden="true">
        {#if viewKind === 'unified'}
          <span>Base reconstituée → Après</span>
        {:else}
          <span>Base reconstituée</span>
          <span>Après</span>
        {/if}
      </div>
      <!-- Construit seulement à l'étape « Diff net » : un collage ne reconstruit pas 30 000 lignes de diff. -->
      {#if source.step === 'net'}
        <div class="view" {@attach diffView(netDiff)}></div>
      {/if}
    {/if}
  </section>
</main>

<style>
  :global(#app) {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  /* Une hauteur entière : une hauteur fractionnaire décalerait d'un demi-pixel tout ce qui suit. */
  header {
    display: flex;
    gap: 1rem;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    height: 44px;
    padding: 0 1rem;
    border-bottom: 1px solid var(--border);
  }

  /* Le titre à gauche, le reste de l'en-tête à droite. */
  h1 {
    margin: 0 auto 0 0;
    font-size: 1.1rem;
  }

  header a {
    color: var(--muted);
  }

  /* La petite icône du thème : ☀ pour passer en clair, ☾ pour revenir en sombre. */
  .theme {
    width: 28px;
    height: 26px;
    padding: 0;
    font: 15px/1 var(--sans);
    color: var(--text);
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  main {
    display: flex;
    flex: 1;
    flex-direction: column;
    padding: 1rem;
  }

  /* Le diff occupe le reste de la fenêtre et défile dans son propre cadre. */
  .diff {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-height: 360px;
  }

  .diff[hidden] {
    display: none;
  }

  .status {
    min-height: 1.5em;
    margin: 0.5rem 0;
    color: var(--muted);
  }

  .note,
  .alert {
    margin: 0 0 0.5rem;
  }

  .alert::before {
    content: '● ';
    color: var(--alert);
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

  /* Les deux boutons de vue, accolés : un seul est enfoncé. */
  .segmented {
    display: flex;
  }

  .segmented button:first-child {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
  }

  .segmented button + button {
    margin-left: -1px;
    border-start-start-radius: 0;
    border-end-start-radius: 0;
  }

  .toolbar button:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .toolbar button[aria-pressed='true'] {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }

  /* Un toggle enfoncé se voit aussi sans la couleur : sa case est cochée. La coche n'entre pas dans le nom
     du bouton (texte de remplacement vide) : aria-pressed dit déjà qu'il est enfoncé. */
  .toolbar > button[aria-pressed]::before {
    display: inline-block;
    box-sizing: border-box;
    width: 12px;
    height: 12px;
    margin-right: 5px;
    font: 700 9px/9px var(--sans);
    text-align: center;
    vertical-align: -1px;
    content: '';
    border: 1.5px solid currentColor;
    border-radius: 3px;
  }

  .toolbar > button[aria-pressed='true']::before {
    content: '✓' / '';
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

  /* Vue unifiée : au-dessus de l'unique colonne de code, après les deux colonnes de numéros. */
  .columns.unified {
    grid-template-columns: auto;
  }

  .columns.unified span {
    grid-column: 1;
    padding-left: calc(16px + 12ch);
  }

  /* Le cadre du diff : la vue y place la zone qui défile et le ruban de repères. */
  .view {
    display: flex;
    flex: 1 1 0;
    min-height: 0;
  }
</style>
