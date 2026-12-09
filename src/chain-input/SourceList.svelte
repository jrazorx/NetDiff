<!--
  La liste des sources de la session, en haut du panneau : une ligne par source, dans l'ordre où le relecteur
  les a ajoutées, ou dans celui de l'import. Chacune donne le nom de la source, le `+x −y` de son diff net, son nombre de chevauchements et
  un point orange s'il reste une alerte sur sa chaîne. Un clic affiche la source ; « + Source », sous la
  dernière ligne, en ajoute une, et « Importer un dossier… », à côté, remplace la session par les sources
  d'un dossier, dont le résumé s'affiche dessous (« Annuler » rétablit la session d'avant) ; la ✕ d'une ligne
  retire sa source (« Annuler » la rétablit).
-->
<script lang="ts" module>
  export interface SourceItem {
    readonly id: number;
    /** Le nom de la source, ou ce qui en tient lieu (« Nouvelle source »). */
    readonly label: string;
    /** Les lignes ajoutées et supprimées par son diff net, null tant qu'il n'y a pas de diff net. */
    readonly stat: { readonly added: number; readonly removed: number } | null;
    /** Son nombre de chevauchements, null tant qu'il n'est pas connu. */
    readonly overlaps: number | null;
    /** Les alertes qui restent sur sa chaîne. */
    readonly alerts: readonly string[];
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { count } from '../diff-view/texts';
  import FolderButton from '../folder-import/FolderButton.svelte';
  import type { FolderListing } from '../folder-import/folder-reading';
  import Summary, { type ImportSummary } from '../folder-import/ImportSummary.svelte';

  interface Props {
    items: readonly SourceItem[];
    /** L'identifiant de la source affichée. */
    current: number;
    /** La dernière source retirée et son message, tant qu'« Annuler » peut la rétablir. */
    removed: { readonly id: number; readonly message: string } | null;
    onSelect: (id: number) => void;
    onAdd: () => void;
    onRemove: (id: number) => void;
    onUndo: () => void;
    /** Un dossier de sources est choisi. */
    onImport: (folder: FolderListing) => void;
    /** Le résumé du dernier import, tant qu'il reste affiché. */
    summary: ImportSummary | null;
    /** « Annuler » du résumé : la session d'avant l'import. */
    onUndoImport: () => void;
    /** La ✕ du résumé. */
    onCloseSummary: () => void;
  }

  let { items, current, removed, onSelect, onAdd, onRemove, onUndo, onImport, summary, onUndoImport, onCloseSummary }: Props = $props();

  /** Le bouton de chaque ligne, par source, pour lui rendre le focus. */
  const rows: Record<number, HTMLButtonElement> = {};
  let undoButton = $state<HTMLButtonElement>();

  // La ligne retirée emporte le focus avec elle : il passe sur « Annuler », puis sur la ligne rétablie. Le
  // clavier reste dans la liste, même quand la source qui s'affiche à la place prend le focus dans sa zone de
  // collage.
  async function remove(id: number) {
    onRemove(id);
    await tick();
    undoButton?.focus();
  }

  async function undo() {
    const id = removed?.id;
    onUndo();
    await tick();
    if (id !== undefined) rows[id]?.focus();
  }

  // Le résumé emporte le focus avec lui : il passe sur la ligne de la source affichée, celle d'avant
  // l'import après « Annuler ».
  async function leaveSummary(action: () => void) {
    action();
    await tick();
    rows[current]?.focus();
  }

  /** Ce que la ligne dit, en clair : « PGMFACT1, +12 −3, 2 chevauchements, 1 alerte ». */
  function describe({ label, stat, overlaps, alerts }: SourceItem): string {
    return [
      label,
      stat && `+${stat.added} −${stat.removed}`,
      overlaps !== null && count(overlaps, 'chevauchement', 'chevauchements'),
      alerts.length > 0 && count(alerts.length, 'alerte', 'alertes'),
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

<nav aria-label="Sources">
  <ul>
    {#each items as item (item.id)}
      <li class:current={item.id === current}>
        <button
          type="button"
          class="select"
          aria-label={describe(item)}
          aria-current={item.id === current ? 'true' : undefined}
          title={[describe(item), ...item.alerts].join('\n')}
          onclick={() => onSelect(item.id)}
          bind:this={rows[item.id]}
        >
          <span class="name">{item.label}</span>
          {#if item.stat}
            <span class="stat"><span class="added">+{item.stat.added}</span> <span class="removed">−{item.stat.removed}</span></span>
          {/if}
          {#if item.overlaps !== null}
            <span class="overlaps" class:some={item.overlaps > 0}>◆ {item.overlaps}</span>
          {/if}
          {#if item.alerts.length > 0}
            <span class="alert" aria-hidden="true">!</span>
          {/if}
        </button>
        <button type="button" class="remove" aria-label="Supprimer la source {item.label}" title="Supprimer la source {item.label}" onclick={() => remove(item.id)}
          >✕</button
        >
      </li>
    {/each}
  </ul>
  <div class="actions">
    <button type="button" class="add" aria-label="Ajouter une source" title="Ajouter une source" onclick={onAdd}>+ Source</button>
    <FolderButton onFolder={onImport} />
  </div>
  {#if removed}
    <p class="removed-notice" role="status">{removed.message} <button type="button" onclick={undo} bind:this={undoButton}>Annuler</button></p>
  {/if}
  {#if summary}
    <Summary {summary} onUndo={() => leaveSummary(onUndoImport)} onClose={() => leaveSummary(onCloseSummary)} />
  {/if}
</nav>

<style>
  /* En haut du panneau, sous son titre : des lignes de 28 px, l'une sous l'autre, sur sa largeur. Le panneau
     défile quand elles ne tiennent plus dans sa hauteur. */
  nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: flex-start;
    min-width: 0;
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 2px;
    align-self: stretch;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    min-width: 0;
    border-radius: 6px;
  }

  li:hover {
    background: var(--hover-row);
  }

  li.current {
    background: var(--accent-bg);
  }

  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .select {
    display: flex;
    flex: 1;
    gap: 8px;
    align-items: center;
    min-width: 0;
    height: 28px;
    padding: 0 4px 0 10px;
    font-size: 12px;
    text-align: left;
    white-space: nowrap;
    border-radius: 6px 0 0 6px;
  }

  /* La source affichée : un trait à gauche de sa ligne, pas seulement un autre fond. */
  .current .select {
    box-shadow: inset 3px 0 0 var(--accent);
  }

  /* Le nom prend la place qui reste, et s'abrège plutôt que de pousser les chiffres hors de la ligne. */
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font: 600 12.5px var(--mono);
    text-overflow: ellipsis;
  }

  .current .name {
    color: var(--accent-text);
  }

  .stat {
    font-family: var(--mono);
  }

  .added {
    color: var(--addition-text);
  }

  .removed {
    color: var(--deletion-text);
  }

  .overlaps {
    color: var(--muted);
  }

  .overlaps.some {
    color: var(--overlap-text);
  }

  /* Une alerte reste sur la chaîne : un point orange marqué « ! », comme dans la frise, et son texte au
     survol (title). */
  .alert {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    font: 700 10px/1 var(--sans);
    color: var(--alert-ink);
    background: var(--alert);
    border-radius: 50%;
  }

  /* La ✕ garde sa place, mais ne se montre qu'au survol de sa ligne, ou quand le clavier est sur la ligne. Elle
     reste une commande de la page, que Tab atteint et qu'un lecteur d'écran annonce : réduite à rien, pas
     masquée (`visibility: hidden` la retirerait du focus au moment même où il quitte la ligne pour elle). Un
     clic de souris sur la ligne ne la laisse pas affichée. */
  .remove {
    flex: none;
    width: 24px;
    height: 28px;
    padding: 0;
    font-size: 11px;
    color: var(--muted);
    border-radius: 0 6px 6px 0;
    transform: scale(0);
  }

  li:hover .remove,
  li:has(:focus-visible) .remove {
    transform: none;
  }

  .remove:hover {
    color: var(--text);
  }

  /* « + Source » et « Importer un dossier… », côte à côte sous la dernière ligne. */
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .add {
    height: 26px;
    padding: 0 10px;
    font-size: 12.5px;
    color: var(--muted);
    border: 1px dashed var(--zone-border);
    border-radius: 6px;
  }

  .add:hover {
    color: var(--text);
    border-color: var(--accent);
  }

  .removed-notice {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    margin: 0;
    font-size: 12.5px;
    color: var(--muted);
  }

  .removed-notice button {
    padding: 0 0.5rem;
    color: var(--accent-text);
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
</style>
