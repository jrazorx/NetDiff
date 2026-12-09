<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import ChainWizard from './chain-input/ChainWizard.svelte';
  import {
    addSource,
    currentSource,
    importSources,
    newSession,
    removeSource,
    restoreSession,
    selectSource,
    updateSource,
    type Session,
  } from './chain-input/session';
  import { sourceAlerts, volumeAlert, type SourceAlerts, type VolumeAlert } from './chain-input/source-alerts';
  import { edited, hasText, netDiffTexts, type Computation, type SourceInput } from './chain-input/source-input';
  import { sourceNaming, type SourceNaming } from './chain-input/source-naming';
  import SourceList, { type SourceItem } from './chain-input/SourceList.svelte';
  import { mountDiffView, type DiffView, type Selection, type Target, type ViewKind } from './diff-view/diff-view';
  import { describeHighlight, describeSelection, differenceCount, overlapCount } from './diff-view/texts';
  import { unifiedDiff } from './diff-view/unified-diff';
  import type { Chain, ComparisonOptions, NetDiff } from './engine';
  import { readSources, type FolderListing } from './folder-import/folder-reading';
  import FolderDrop from './folder-import/FolderDrop.svelte';
  import { planImport } from './folder-import/import-plan';
  import ImportConfirmation from './folder-import/ImportConfirmation.svelte';
  import type { ImportSummary } from './folder-import/ImportSummary.svelte';
  import Help from './help/Help.svelte';
  import { provideIndentGuides } from './settings/guides-context';
  import { readSettings, rememberSettings, type PageSettings } from './settings/page-settings';
  import Settings from './settings/Settings.svelte';
  import SourceEngine from './worker/SourceEngine.svelte';

  /**
   * Où en est le calcul d'une source : le dernier abouti, le diff net qu'il donne à afficher et celui qui l'est,
   * et le calcul qui est en cours ou qui a échoué.
   */
  interface ComputeState {
    /** Le dernier calcul abouti. Résultat volumineux : jamais de proxy profond sur les lignes du diff. */
    readonly computation: Computation | null;
    /** Le diff net que ce calcul donne à afficher, null tant que le change set 1 n'est pas complet. */
    readonly next: Display | null;
    /** Le diff net affiché : le précédent, jusqu'à ce que le calcul se repose (`showNext`). */
    readonly displayed: Display | null;
    readonly computing: boolean;
    /** Le dernier calcul a échoué : le diff net affiché, s'il y en a un, est celui du calcul précédent. */
    readonly failed: boolean;
  }

  /**
   * Un diff net à afficher, et ce dont il est tiré : les textes des change sets complets et les toggles. Un
   * calcul qui part des mêmes (un Avant collé seul, un change set ajouté) ne remplace pas celui affiché : la
   * vue n'est reconstruite que si le diff net change (ADR-0006).
   */
  interface Display {
    readonly netDiff: NetDiff;
    readonly texts: readonly string[];
    readonly options: ComparisonOptions;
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
  let computed = $state.raw<ReadonlyMap<number, ComputeState>>(new Map());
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
  /**
   * Le refus d'un dossier sans source décrit la disposition attendue, l'échec de la lecture d'un dossier ce
   * qu'il faut vérifier : ils restent le temps de se lire.
   */
  const REFUSAL_DURATION = 9000;
  const UNREADABLE_FOLDER = "Le dossier n'a pas pu être lu : rien n'est importé. Vérifie qu'il est toujours accessible, puis réessaie.";
  let view: DiffView | undefined;
  let columns = $state<HTMLElement>();
  // Les réglages d'affichage : les guides d'indentation et le thème, sombre par défaut comme RDz. À
  // l'ouverture, ceux du fragment de l'adresse, lu une seule fois (ADR-0002) ; le réglage du système n'y
  // change rien.
  let settings = $state.raw<PageSettings>(readSettings(window.location.hash));
  const light = $derived(settings.theme === 'light');
  // Le diff d'un écart tiers suit le même réglage des guides.
  provideIndentGuides(() => settings.guides);
  // Le panneau replié en une bande : déplié à chaque ouverture, l'état replié n'est retenu nulle part.
  let folded = $state(false);
  let foldButton = $state<HTMLButtonElement>();
  let unfoldButton = $state<HTMLButtonElement>();

  // Les couleurs des deux thèmes sont dans app.css, sous :root et :root[data-theme='light'].
  $effect(() => {
    document.documentElement.dataset.theme = settings.theme;
  });

  /**
   * Un réglage change : il s'applique aussitôt, au diff affiché sans le reconstruire, et s'écrit dans le
   * fragment de l'adresse, pour un favori.
   */
  function changeSettings(next: PageSettings) {
    settings = next;
    view?.setIndentGuides(next.guides);
    rememberSettings(next);
  }

  const source = $derived(currentSource(session));
  const current = $derived(computed.get(source.id));
  const netDiff = $derived(current?.computation?.netDiff ?? null);
  const computing = $derived(current?.computing ?? false);
  const failed = $derived(current?.failed ?? false);
  const selection = $derived(selections.get(source.id) ?? NOTHING);
  const pasted = $derived(session.sources.some(hasText));
  /** Le diff net affiché, qui n'est pas toujours celui du dernier calcul (`netDiff`). */
  const displayedDiff = $derived(current?.displayed?.netDiff ?? null);
  const selectionText = $derived(displayedDiff ? describeSelection(displayedDiff, selection) : '');

  // Le volume total collé, sur toute la session : son alerte se pose sur la zone qui le fait dépasser 100 Mo.
  const volume = $derived(volumeAlert(session.sources));
  const states = $derived(new Map(session.sources.map((input) => [input.id, stateOf(input, computed.get(input.id), volume)])));
  const naming = $derived(states.get(source.id)!.naming);
  const alerts = $derived(states.get(source.id)!.alerts);
  const sourceItems = $derived(session.sources.map((input) => sourceItemOf(input, states.get(input.id)!, computed.get(input.id))));
  /** Le nom de la source affichée, celui de sa ligne dans la liste : la bande du panneau replié le garde. */
  const listedName = $derived(sourceItems.find((item) => item.id === source.id)!.label);

  function stateOf(input: SourceInput, result: ComputeState | undefined, volume: VolumeAlert | null): SourceState {
    const computation = result?.computation ?? null;
    const naming = sourceNaming(input, computation);
    return { naming, alerts: sourceAlerts(input, naming, computation, volume) };
  }

  /** La ligne d'une source dans la liste : son nom, `+x −y`, ses chevauchements et ses alertes. */
  function sourceItemOf(input: SourceInput, { naming, alerts }: SourceState, result: ComputeState | undefined): SourceItem {
    const diff = result?.computation?.netDiff;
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
    const previous = computed.get(id);
    computed = new Map(computed).set(id, {
      computation: previous?.computation ?? null,
      next: previous?.next ?? null,
      displayed: previous?.displayed ?? null,
      computing: true,
      failed: false,
    });
  }

  /** Le calcul a échoué : le précédent reste affiché, et la ligne de statut le dit jusqu'au calcul suivant. */
  function computeFailed(id: number) {
    const previous = computed.get(id);
    if (!previous) return;
    computed = new Map(computed).set(id, { ...previous, computing: false, failed: true });
    showNext(id);
  }

  function computeEnded(id: number, computation: Computation) {
    if (!session.sources.some((input) => input.id === id)) return;
    const previous = computed.get(id);
    const next = displayOf(computation, previous?.next ?? null);
    computed = new Map(computed).set(id, { computation, next, displayed: previous?.displayed ?? null, computing: false, failed: false });
    showNext(id);
  }

  /**
   * Affiche le diff net du dernier calcul d'une source, s'il a changé, à la frame suivante, et seulement si
   * aucun calcul n'est reparti entre-temps : une rafale de collages ne reconstruit le diff qu'une fois, à la
   * fin, au lieu de bloquer la page au milieu de la saisie (30 000 lignes à construire). Un nouveau diff net
   * affiché l'est par une nouvelle vue : la sélection s'y perd, et les zones dépliées à la main s'y referment.
   */
  function showNext(id: number) {
    requestAnimationFrame(() =>
      setTimeout(() => {
        const result = computed.get(id);
        if (!result || result.computing || result.next === result.displayed) return;
        computed = new Map(computed).set(id, { ...result, displayed: result.next });
        if (selections.has(id)) {
          const kept = new Map(selections);
          kept.delete(id);
          selections = kept;
        }
      }),
    );
  }

  /** Le diff net à afficher après un calcul : celui d'avant, s'il est tiré des mêmes textes avec les mêmes toggles. */
  function displayOf({ netDiff, chain, options }: Computation, previous: Display | null): Display | null {
    const texts = netDiffTexts(chain);
    if (texts.length === 0) return null;
    const same =
      previous !== null &&
      previous.options.ignoreWhitespace === options.ignoreWhitespace &&
      previous.options.ignoreCase === options.ignoreCase &&
      previous.texts.length === texts.length &&
      previous.texts.every((text, index) => text === texts[index]);
    return same ? previous : { netDiff, texts, options };
  }

  /** La dernière source retirée, qu'« Annuler » rétablit tant que le relecteur n'a rien fait d'autre. */
  let removal = $state.raw<{ id: number; message: string; before: Session; after: Session } | null>(null);
  const undoable = $derived(removal?.after === session ? removal : null);

  function remove(id: number) {
    const label = sourceItems.find((item) => item.id === id)?.label ?? 'Source';
    const after = removeSource(session, id);
    removal = { id, message: `${label} supprimée.`, before: session, after };
    session = after;
    lastImport = null;
    const next = new Map(computed);
    next.delete(id);
    computed = next;
  }

  function undo() {
    if (undoable) session = undoable.before;
    removal = null;
  }

  /**
   * Le dernier import : son résumé, et la session d'avant, avec ses calculs et ses sélections, qu'« Annuler »
   * rétablit. Il tient tant que la session n'est modifiée que par la navigation (choisir une source ou une
   * étape), et jusqu'à ce que le relecteur ferme le résumé.
   */
  let lastImport = $state.raw<{
    summary: ImportSummary;
    before: { session: Session; computed: ReadonlyMap<number, ComputeState>; selections: ReadonlyMap<number, Selection> };
  } | null>(null);

  /** Un geste de l'assistant sur la source affichée : s'il modifie sa chaîne ou son nom, le résumé de l'import se ferme. */
  function changeSource(next: SourceInput) {
    if (edited(source, next)) lastImport = null;
    session = updateSource(session, next);
  }

  /**
   * « Annuler » du résumé : la session d'avant l'import, source affichée comprise. Les identifiants des
   * sources importées ne resserviront pas : un calcul tardif de l'une d'elles ne trouve aucune source.
   */
  function undoImport() {
    if (!lastImport) return;
    const { before } = lastImport;
    session = restoreSession(session, before.session);
    computed = before.computed;
    selections = before.selections;
    lastImport = null;
  }

  /** L'import en cours, de sa confirmation à la fin de la lecture de ses fichiers : un seul à la fois. */
  let importing = $state<'confirming' | 'reading' | null>(null);
  /** Ce que dit la ligne de statut. Pendant la lecture d'un import, un avis passe devant, le temps de se lire. */
  const status = $derived(
    importing === 'reading' ? notice || 'Import en cours…' : computing ? 'Calcul en cours…' : failed ? COMPUTE_FAILED : notice,
  );
  /** La confirmation en attente d'une réponse, avant un import sur une session où du texte est collé. */
  let confirmation = $state.raw<{ sources: number; answer: (replace: boolean) => void } | null>(null);

  /** Demande s'il faut remplacer la session par les sources d'un dossier. */
  function confirmReplacement(sources: number): Promise<boolean> {
    return new Promise((resolve) => {
      confirmation = {
        sources,
        answer: (replace) => {
          confirmation = null;
          resolve(replace);
        },
      };
    });
  }

  /**
   * Importe un dossier de sources (ADR-0007), choisi ou déposé (dont le parcours peut être encore en cours) :
   * le plan d'après les seuls chemins ; si du texte est déjà collé, la confirmation, avant toute lecture ; puis
   * la lecture de tous ses fichiers, et seulement alors la session remplacée. Les calculs et les sélections de
   * l'ancienne session sont abandonnés : un résultat tardif ne retrouve aucune de ses sources. Un dossier que
   * le navigateur ne parvient pas à lire ne change rien à la session.
   */
  async function importFolder(listing: FolderListing | Promise<FolderListing>) {
    // Un dossier que le navigateur ne parvient pas à parcourir, ou à lire : rien ne change.
    const folder = await Promise.resolve(listing).catch(() => null);
    if (!folder) return showNotice(UNREADABLE_FOLDER, REFUSAL_DURATION);
    if (importing) return showNotice("Un seul import à la fois : ce dossier n'est pas importé.");
    const plan = planImport(folder.paths, folder.emptyFolders);
    // Un dossier sans source, celui qui contient le dossier des sources par exemple : refusé, sans
    // confirmation, et sans rien changer, ni à la session, ni au résumé du dernier import.
    if (plan.refusal !== null) return showNotice(plan.refusal, REFUSAL_DURATION);
    importing = 'confirming';
    try {
      if (pasted && !(await confirmReplacement(plan.sources.length))) return;
      importing = 'reading';
      const read = await readSources(plan, folder).catch(() => null);
      if (!read) return showNotice(UNREADABLE_FOLDER, REFUSAL_DURATION);
      const { sources, unreadable } = read;
      const before = { session, computed, selections };
      session = importSources(session, sources);
      computed = new Map();
      selections = new Map();
      removal = null;
      const changeSets = plan.sources.reduce((total, { changeSets }) => total + changeSets.length, 0);
      lastImport = {
        summary: { sources: plan.sources.length, changeSets, missing: plan.missing, unreadable, ignored: plan.ignored, discarded: plan.discarded },
        before,
      };
    } finally {
      importing = null;
    }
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
        indentGuides: untrack(() => settings.guides),
        // Appelé aussi pendant le montage, qui rétablit la sélection : sans suivre `selections`.
        onSelect: (next) => (selections = new Map(untrack(() => selections)).set(id, next)),
        onNotice: showNotice,
        onHighlight: (summary) => (highlightText = summary ? describeHighlight(summary) : ''),
      });
      view = mounted;
      // De retour sur une source, sa différence sélectionnée l'est toujours.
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
  function showNotice(message: string, duration = 2400) {
    notice = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = ''), duration);
  }

  function toggleExpanded() {
    expanded = !expanded;
    view?.setExpanded(expanded);
  }

  function showView(next: ViewKind) {
    viewKind = next;
    view?.setViewKind(next);
  }

  /** Replie ou rouvre le panneau : le focus passe au bouton qui fait l'inverse, à la place de celui qui disparaît. */
  async function fold(next: boolean) {
    folded = next;
    await tick();
    (next ? unfoldButton : foldButton)?.focus();
  }

  // Le presse-papiers est le seul endroit où le code quitte la page, et seulement sur ce clic.
  async function copyUnified() {
    if (!displayedDiff) return;
    try {
      await navigator.clipboard.writeText(unifiedDiff(displayedDiff));
      showNotice('Diff net copié en diff unifié (texte brut).');
    } catch {
      showNotice('Copie impossible dans ce navigateur.');
    }
  }
</script>

<!-- Un bouton de navigation : il fait ce que fait son raccourci, qu'il donne dans son infobulle. -->
{#snippet navigationButton(target: Target, direction: 1 | -1, name: string, shortcut: string, keys: string, disabled = false)}
  <button
    type="button"
    aria-label={name}
    title="{name} ({shortcut})"
    aria-keyshortcuts={keys}
    {disabled}
    onclick={() => view?.navigate(target, direction)}>{direction > 0 ? '↓' : '↑'}</button
  >
{/snippet}

<!-- Un dossier lâché sur la page s'importe comme par le bouton ; tout autre objet lâché hors d'une zone de
     collage est refusé. -->
<FolderDrop onFolder={importFolder} onNotice={showNotice} />

<!-- Le panneau de gauche (ADR-0006) : tout ce qui gère les sources, de haut en bas. Le diff net garde la
     hauteur de la fenêtre, dans la colonne de droite. Replié, le panneau reste dans la page, caché : il se
     rouvre tel qu'il était. -->
<div class="panel" id="panel" hidden={folded}>
  <!-- Le haut du panneau : le titre, et ce qui vaut pour toute la page. -->
  <header>
    <div class="title">
      <h1>NetDiff</h1>
      <!-- Le fichier publié à côté de la page, jamais une copie de la page affichée, qui contiendrait le
           code collé (ADR-0002). Seule requête permise, sur clic explicite. -->
      <a href="./netdiff.html" download title="Télécharger NetDiff pour l'ouvrir en local, sans réseau">Version hors-ligne</a>
    </div>
    <Help />
    <button
      type="button"
      class="theme"
      aria-label="Thème clair"
      aria-pressed={light}
      title={light ? 'Passer en thème sombre' : 'Passer en thème clair'}
      onclick={() => changeSettings({ ...settings, theme: light ? 'dark' : 'light' })}>{light ? '☾' : '☀'}</button
    >
    <Settings guides={settings.guides} onChange={(guides) => changeSettings({ ...settings, guides })} />
  </header>

  <!-- La liste des sources, une par ligne. -->
  <SourceList
    items={sourceItems}
    current={session.current}
    removed={undoable}
    onSelect={(id) => (session = selectSource(session, id))}
    onAdd={() => {
      session = addSource(session);
      lastImport = null;
    }}
    onRemove={remove}
    onUndo={undo}
    onImport={importFolder}
    summary={lastImport?.summary ?? null}
    onUndoImport={undoImport}
    onCloseSummary={() => (lastImport = null)}
  />

  <!-- La source affichée : son nom, la frise de sa chaîne, puis la carte de l'étape en cours, ou ses alertes
       à l'étape « Diff net ». Une source à la fois : ses notes et ses fenêtres ne passent pas à la suivante. -->
  <section class="input" aria-label="Saisie de la source">
    {#key source.id}
      <ChainWizard
        bind:source={() => source, changeSource}
        gaps={netDiff?.thirdPartyGaps ?? []}
        chain={current?.computation?.chain ?? NO_CHAIN}
        {computing}
        {naming}
        alerts={alerts.zones}
        allAlerts={alerts.all}
        notes={alerts.zoneNotes}
        allNotes={alerts.notes}
        emptySession={!pasted}
      />
    {/key}
  </section>
</div>

<!-- Sous le panneau, le bouton qui le replie ; replié, la bande étroite qui le remplace, sur toute la hauteur.
     Le diff net prend la largeur libérée. Pas de raccourci clavier : Ctrl+B est pris par Firefox. -->
{#if folded}
  <div class="band">
    <p class="name" title={listedName}>{listedName}</p>
    <button
      type="button"
      aria-label="Rouvrir le panneau"
      aria-expanded="false"
      aria-controls="panel"
      title="Rouvrir le panneau"
      bind:this={unfoldButton}
      onclick={() => fold(false)}>»</button
    >
  </div>
{:else}
  <div class="fold">
    <button type="button" aria-expanded="true" aria-controls="panel" bind:this={foldButton} onclick={() => fold(true)}>
      <span aria-hidden="true">«</span> Replier le panneau
    </button>
  </div>
{/if}

{#each session.sources as input (input.id)}
  <!-- Ses change sets seuls : une nouvelle valeur seulement quand la chaîne change, pas quand le relecteur
       change d'étape ou de nom. Chaque nouvelle valeur relance le calcul. -->
  {@const changeSets = input.changeSets}
  <SourceEngine
    {changeSets}
    {ignoreWhitespace}
    {ignoreCase}
    displayed={input.id === session.current}
    onCompute={() => computeStarted(input.id)}
    onResult={(computation) => computeEnded(input.id, computation)}
    onFailure={() => computeFailed(input.id)}
  />
{/each}

<main>
  <!-- Le diff net, toujours affiché, pendant la saisie comme après (ADR-0006). -->
  <section class="diff" aria-label="Diff net" aria-busy={computing}>
    {#if displayedDiff}
      {#if netDiff?.incomplete}
        <p class="note">{netDiff.incomplete.message}</p>
      {/if}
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
        <button type="button" disabled={displayedDiff.differences.length === 0} onclick={copyUnified}>Copier en diff unifié</button>
        <!-- À droite, la navigation : chaque groupe dit où en est la sélection, annoncé à chaque changement. -->
        <div class="navigation">
          <div class="stepper" role="group" aria-label="Navigation des différences">
            <span class="count" aria-live="polite">{differenceCount(displayedDiff, selection)}</span>
            <!-- Sans différence, rien à parcourir : les boutons sont sans effet. -->
            {@render navigationButton('difference', -1, 'Différence précédente', 'P ou Ctrl+,', 'P Control+,', displayedDiff.differences.length === 0)}
            {@render navigationButton('difference', 1, 'Différence suivante', 'N ou Ctrl+.', 'N Control+.', displayedDiff.differences.length === 0)}
          </div>
          <!-- Seulement si la source a des chevauchements : bandeaux compris, comme C et ⇧C. -->
          {#if displayedDiff.overlaps.length > 0}
            <div class="stepper" role="group" aria-label="Navigation des chevauchements">
              <span class="count" aria-live="polite">{overlapCount(displayedDiff, selection)}</span>
              {@render navigationButton('overlap', -1, 'Chevauchement précédent', '⇧C', 'Shift+C')}
              {@render navigationButton('overlap', 1, 'Chevauchement suivant', 'C', 'C')}
            </div>
          {/if}
        </div>
      </div>
      <!-- Hauteur fixe : la décrire ne fait jamais bouger l'écran. La mise en évidence s'ajoute à côté. -->
      <p class="selection" aria-live="polite">
        <span title={selectionText}>{selectionText}</span>
        {#if highlightText}<span class="occurrences">{highlightText}</span>{/if}
      </p>
      <!-- Présent dans les deux vues : la bascule ne déplace pas le diff à l'écran. Il suit le défilement
           horizontal du diff, plus large que sa colonne quand le panneau est ouvert. -->
      <div class="columns" class:unified={viewKind === 'unified'} aria-hidden="true" bind:this={columns}>
        {#if viewKind === 'unified'}
          <span>Base reconstituée → Après</span>
        {:else}
          <span>Base reconstituée</span>
          <span>Après</span>
        {/if}
      </div>
      <div class="view" {@attach diffView(displayedDiff)} onscrollcapture={(event) => columns && (columns.scrollLeft = (event.target as Element).scrollLeft)}></div>
    {:else}
      <p class="waiting">Le diff net s'affichera ici dès que le change set 1 sera complet.</p>
    {/if}
    <!-- L'import ou le calcul en cours, l'échec du calcul, ou un avis passager : par-dessus le diff, sans lui
         prendre de hauteur. -->
    <p class="status" role="status">{status}</p>
  </section>
</main>

<!-- La confirmation d'un import, hors du panneau : elle s'affiche même quand il est replié. -->
{#if confirmation}
  <ImportConfirmation sources={confirmation.sources} onAnswer={confirmation.answer} />
{/if}

<style>
  /* Deux colonnes (ADR-0006) : le panneau, de largeur fixe, et le diff, qui prend le reste. Chacune défile
     dans son propre cadre : la page, elle, ne défile pas. La colonne du panneau a la largeur de ce qu'elle
     montre : le panneau et, sous lui, le bouton qui le replie ; ou, replié, la bande étroite. */
  :global(#app) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto;
    height: 100vh;
    min-height: 400px;
  }

  .panel {
    display: flex;
    grid-area: 1 / 1;
    flex-direction: column;
    box-sizing: border-box;
    width: 280px;
    min-height: 0;
    overflow-y: auto;
    border-right: 1px solid var(--border);
  }

  .panel[hidden] {
    display: none;
  }

  /* Le bas du panneau : le bouton qui le replie, toujours en vue, quel que soit le défilement du panneau. */
  .fold {
    grid-area: 2 / 1;
    padding: 6px 12px;
    border-top: 1px solid var(--border);
    border-right: 1px solid var(--border);
  }

  .fold button {
    padding: 2px 8px;
    font: inherit;
    font-size: 12.5px;
    color: var(--muted);
    cursor: pointer;
    background: none;
    border: 1px solid transparent;
    border-radius: 6px;
  }

  .fold button:hover {
    color: var(--text);
    background: var(--panel-2);
    border-color: var(--border);
  }

  /* Le panneau replié : une bande étroite, sur toute la hauteur. En haut, le nom de la source affichée, à
     lire de haut en bas ; en bas, à la place du bouton qui a replié le panneau, celui qui le rouvre. */
  .band {
    display: flex;
    grid-area: 1 / 1 / 3;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    width: 34px;
    min-height: 0;
    padding: 12px 0 7px;
    border-right: 1px solid var(--border);
  }

  .band .name {
    min-height: 0;
    margin: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
    writing-mode: vertical-rl;
  }

  .band button {
    flex: none;
    width: 26px;
    height: 24px;
    padding: 0;
    font: 15px/1 var(--sans);
    color: var(--text);
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  /* Le titre et la version hors-ligne à gauche, l'aide, le thème et les réglages (⚙) à droite. */
  header {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 10px 12px;
    border-bottom: 1px solid var(--border);
  }

  .title {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  h1 {
    margin: 0;
    font-size: 1.1rem;
  }

  header a {
    font-size: 12.5px;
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

  .input {
    padding: 0 12px 12px;
  }

  /* La colonne du diff : la barre d'outils en haut de la fenêtre, puis le diff, jusqu'en bas. Le côte à
     côte, plus large qu'elle à côté du panneau, défile dans son cadre : la page ne déborde jamais. */
  main {
    display: flex;
    grid-area: 1 / 2 / 3;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    padding: 8px 1rem 0.75rem;
    overflow: hidden;
  }

  .diff {
    position: relative;
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    min-height: 0;
  }

  /* La place du diff, tant qu'il n'y en a pas. */
  .waiting {
    margin: auto;
    padding: 0 1rem;
    color: var(--muted);
    text-align: center;
  }

  /* Un avis posé sur le bas du diff, à gauche du ruban ; vide, il ne se voit pas. Il ne capte pas la souris. */
  .status {
    position: absolute;
    right: 28px;
    bottom: 12px;
    z-index: 2;
    max-width: min(560px, calc(100% - 56px));
    margin: 0;
    padding: 6px 12px;
    color: var(--text);
    pointer-events: none;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
  }

  .status:empty {
    padding: 0;
    border: 0;
    box-shadow: none;
  }

  .note {
    margin: 0 0 0.5rem;
  }

  /* Une rangée : les commandes à gauche, la navigation à droite. Elle passe à la ligne si la colonne est trop
     étroite. */
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin-bottom: 0.25rem;
  }

  /* Poussée à droite par la place libre ; seule sur sa ligne, elle reste à droite. */
  .navigation {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-left: auto;
  }

  .stepper {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  /* Assez large pour ses deux formes (« Chevauchement 12 sur 40 », « 40 chevauchements ») : un clic qui
     change le compte ne déplace pas les boutons sous la souris. */
  .count {
    min-width: 11.5em;
    margin-right: 2px;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }

  .stepper button {
    padding-inline: 7px;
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

  /* Mêmes colonnes que le diff : marge 16px, numéro 6ch et code 69ch, gouttière 22px. Aussi large que la
     zone visible du diff, sans son ascenseur (13 px) ni le ruban (26 px). */
  .columns {
    display: grid;
    grid-template-columns: calc(16px + 75ch) 22px 75ch;
    margin-right: 39px;
    overflow: hidden;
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

  /* Le cadre du diff : la vue y place la zone qui défile et le ruban de repères. Une grille dont la case
     ne dépasse jamais le cadre : un document plus large que la colonne y défile, ascenseur et ruban en vue. */
  .view {
    display: grid;
    flex: 1 1 0;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    min-height: 0;
  }
</style>
