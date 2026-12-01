<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import AlertLine from './chain-input/AlertLine.svelte';
  import ChainWizard from './chain-input/ChainWizard.svelte';
  import { addSource, currentSource, newSession, removeSource, selectSource, updateSource, type Session } from './chain-input/session';
  import { sourceAlerts, volumeAlert, type SourceAlerts, type VolumeAlert } from './chain-input/source-alerts';
  import { hasText, type Computation, type SourceInput } from './chain-input/source-input';
  import { sourceNaming, type SourceNaming } from './chain-input/source-naming';
  import SourcePills, { type SourcePill } from './chain-input/SourcePills.svelte';
  import { mountDiffView, type DiffView, type Selection, type ViewKind } from './diff-view/diff-view';
  import { describeHighlight, describeSelection } from './diff-view/texts';
  import { unifiedDiff } from './diff-view/unified-diff';
  import type { Chain, NetDiff } from './engine';
  import Help from './help/Help.svelte';
  import SourceEngine from './worker/SourceEngine.svelte';

  /** Où en est le calcul d'une source : le dernier abouti, et celui qui est en cours ou qui a échoué. */
  interface Computed {
    /** Résultat volumineux : jamais de proxy profond sur les lignes du diff. */
    readonly last: Computation | null;
    readonly computing: boolean;
    /** Le dernier calcul a échoué : le diff net affiché, s'il y en a un, est celui du calcul précédent. */
    readonly failed: boolean;
  }

  /** Ce que la page tire du dernier calcul d'une source : son nom, et ses alertes. */
  interface SourceState {
    readonly naming: SourceNaming;
    readonly alerts: SourceAlerts;
  }

  // La session, un Work Item : ses sources, chacune une valeur immuable, remplacée à chaque geste, sans
  // proxy sur les textes.
  let session = $state.raw(newSession());
  /** Le dernier calcul de chaque source, par identifiant. */
  let computed = $state.raw<ReadonlyMap<number, Computed>>(new Map());
  const NOTHING: Selection = { difference: null, overlap: null };
  const NO_CHAIN: Chain = { changeSets: [] };
  const COMPUTE_FAILED =
    'Le calcul du diff net a échoué, sans doute faute de mémoire. Les textes collés restent en place : un nouveau collage ou un toggle le relance.';
  /** La sélection dans le diff net de chaque source, retrouvée quand on revient sur elle. */
  let selections = $state.raw<ReadonlyMap<number, Selection>>(new Map());
  let expanded = $state(false);
  let viewKind = $state<ViewKind>('side-by-side');
  // Les toggles de comparaison : désactivés à chaque ouverture, jamais mémorisés (ADR-0002, ADR-0003).
  let ignoreWhitespace = $state(false);
  let ignoreCase = $state(false);
  let notice = $state('');
  /** Ce que la ligne d'état dit de la mise en évidence : « WS-CPT : 12 occurrences, dont 3 repliées ». */
  let highlightText = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let view: DiffView | undefined;
  // Le thème : sombre à chaque ouverture, comme RDz ; ni le réglage du système ni un choix mémorisé
  // (ADR-0002) n'y changent rien.
  let light = $state(false);

  // Les couleurs des deux thèmes sont dans app.css, sous :root et :root[data-theme='light'].
  $effect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
  });

  const source = $derived(currentSource(session));
  const current = $derived(computed.get(source.id));
  const netDiff = $derived(current?.last?.netDiff ?? null);
  const computing = $derived(current?.computing ?? false);
  const failed = $derived(current?.failed ?? false);
  const selection = $derived(selections.get(source.id) ?? NOTHING);
  const pasted = $derived(session.sources.some(hasText));
  const selectionText = $derived(netDiff ? describeSelection(netDiff, selection) : '');

  // Le volume total collé, sur toute la session : son alerte se pose sur la zone qui le fait dépasser 100 Mo.
  const volume = $derived(volumeAlert(session.sources));
  const states = $derived(new Map(session.sources.map((input) => [input.id, stateOf(input, computed.get(input.id), volume)])));
  const naming = $derived(states.get(source.id)!.naming);
  const alerts = $derived(states.get(source.id)!.alerts);
  const pills = $derived(session.sources.map((input) => pillOf(input, states.get(input.id)!, computed.get(input.id))));

  function stateOf(input: SourceInput, result: Computed | undefined, volume: VolumeAlert | null): SourceState {
    const last = result?.last ?? null;
    const naming = sourceNaming(input, last);
    return { naming, alerts: sourceAlerts(input, naming, last, volume) };
  }

  function pillOf(input: SourceInput, { naming, alerts }: SourceState, result: Computed | undefined): SourcePill {
    const diff = result?.last?.netDiff;
    // Le diff net existe dès le premier change set complet.
    const available = diff != null && diff.incomplete?.lastCompleteChangeSet !== 0;
    let added = 0;
    let removed = 0;
    for (const { base, after } of diff?.differences ?? []) {
      added += after.end - after.start;
      removed += base.end - base.start;
    }
    return {
      id: input.id,
      label: naming.name || (hasText(input) ? 'Source sans nom' : 'Nouvelle source'),
      stat: available ? { added, removed } : null,
      overlaps: available ? diff.overlaps.length : null,
      alerts: alerts.all.map((alert) => alert.message),
    };
  }

  function computeStarted(id: number) {
    computed = new Map(computed).set(id, { last: computed.get(id)?.last ?? null, computing: true, failed: false });
  }

  /** Le calcul a échoué : le précédent reste affiché, et la ligne de statut le dit jusqu'au calcul suivant. */
  function computeFailed(id: number) {
    const previous = computed.get(id);
    if (!previous) return;
    computed = new Map(computed).set(id, { ...previous, computing: false, failed: true });
  }

  // Le nouveau diff net est affiché par une nouvelle vue : les zones dépliées à la main s'y referment.
  function computeEnded(id: number, netDiff: NetDiff, chain: Chain) {
    if (!session.sources.some((input) => input.id === id)) return;
    computed = new Map(computed).set(id, { last: { netDiff, chain }, computing: false, failed: false });
    if (selections.has(id)) {
      const next = new Map(selections);
      next.delete(id);
      selections = next;
    }
  }

  /** La dernière source retirée, qu'« Annuler » rétablit tant que le relecteur n'a rien fait d'autre. */
  let removal = $state.raw<{ message: string; before: Session; after: Session } | null>(null);
  const undoable = $derived(removal?.after === session ? removal : null);

  function remove(id: number) {
    const label = pills.find((pill) => pill.id === id)?.label ?? 'Source';
    const after = removeSource(session, id);
    removal = { message: `${label} supprimée.`, before: session, after };
    session = after;
    const next = new Map(computed);
    next.delete(id);
    computed = next;
  }

  function undo() {
    if (undoable) session = undoable.before;
    removal = null;
  }

  // Rien n'est conservé : prévenir avant de fermer l'onglet dès qu'un texte est collé.
  $effect(() => {
    if (!pasted) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  });

  function diffView(result: NetDiff): Attachment<HTMLElement> {
    return (container) => {
      const id = untrack(() => source.id);
      const mounted = mountDiffView(container, result, {
        viewKind: untrack(() => viewKind),
        expanded: untrack(() => expanded),
        // Appelé aussi pendant le montage, qui rétablit la sélection : sans suivre `selections`.
        onSelect: (next) => (selections = new Map(untrack(() => selections)).set(id, next)),
        onNotice: showNotice,
        onHighlight: (summary) => (highlightText = summary ? describeHighlight(summary) : ''),
      });
      view = mounted;
      // De retour à l'étape « Diff net », la différence sélectionnée l'est toujours.
      const kept = untrack(() => selection);
      if (kept.overlap !== null) mounted.selectOverlap(kept.overlap);
      else mounted.select(kept.difference);
      return () => {
        mounted.destroy();
        view = undefined;
        // Un nouveau diff net efface la mise en évidence.
        highlightText = '';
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
  <SourcePills
    {pills}
    current={session.current}
    removed={undoable?.message ?? null}
    onSelect={(id) => (session = selectSource(session, id))}
    onAdd={() => (session = addSource(session))}
    onRemove={remove}
    onUndo={undo}
  />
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

{#each session.sources as input (input.id)}
  <!-- Ses change sets seuls : une nouvelle valeur seulement quand la chaîne change, pas quand le relecteur
       change d'étape ou de nom. Chaque nouvelle valeur relance le calcul. -->
  {@const changeSets = input.changeSets}
  <SourceEngine
    {changeSets}
    {ignoreWhitespace}
    {ignoreCase}
    onCompute={() => computeStarted(input.id)}
    onResult={(result, chain) => computeEnded(input.id, result, chain)}
    onFailure={() => computeFailed(input.id)}
  />
{/each}

<main>
  <!-- Une source à la fois : ses notes et ses fenêtres ne passent pas à la suivante. -->
  {#key source.id}
    <ChainWizard
      bind:source={() => source, (next) => (session = updateSource(session, next))}
      gaps={netDiff?.thirdPartyGaps ?? []}
      chain={current?.last?.chain ?? NO_CHAIN}
      {computing}
      {naming}
      alerts={alerts.zones}
    />
  {/key}

  <!-- La dernière étape de l'assistant. -->
  <section class="diff" aria-label="Diff net" aria-busy={computing} hidden={source.step !== 'net'}>
    <p class="status" role="status">{computing ? 'Calcul en cours…' : failed ? COMPUTE_FAILED : notice}</p>
    {#if netDiff && hasText(source)}
      {#if netDiff.incomplete}
        <p class="note">{netDiff.incomplete.message}</p>
      {/if}
      <!-- Toutes les alertes de la source, avant de lire son diff net. Seulement à cette étape : ailleurs,
           l'étape en cours montre déjà celles de son texte. -->
      {#if source.step === 'net'}
        {#if alerts.all.length > 0}
          <div class="alerts">
            {#each alerts.all as alert, index (index)}
              <AlertLine {alert} />
            {/each}
          </div>
        {/if}
      {/if}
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
      <!-- Hauteur fixe : la décrire ne fait jamais bouger l'écran. La mise en évidence s'ajoute à côté. -->
      <p class="selection" aria-live="polite">
        <span title={selectionText}>{selectionText}</span>
        {#if highlightText}<span class="occurrences">{highlightText}</span>{/if}
      </p>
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

  /* Une hauteur entière : une hauteur fractionnaire décalerait d'un demi-pixel tout ce qui suit. 44 px, et
     30 px de plus par rangée de pastilles quand elles passent à la ligne (SourcePills). */
  header {
    display: flex;
    gap: 1rem;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    min-height: 44px;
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

  .note {
    margin: 0 0 0.5rem;
  }

  .alerts {
    margin: -0.5rem 0 0.5rem;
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
    display: flex;
    gap: 2ch;
    height: 20px;
    margin: 0;
    overflow: hidden;
    font: 12px/20px var(--mono);
    white-space: nowrap;
  }

  /* La description s'abrège la première : le compte des occurrences reste lisible en entier. */
  .selection > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .selection > .occurrences {
    flex: none;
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
