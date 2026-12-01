<!--
  Les pastilles des sources de la session, dans l'en-tête : une par source, qui passent à la ligne quand
  elles ne tiennent plus sur la largeur. Chacune montre le nom de la source, le `+x / −y` de son diff net,
  son nombre de chevauchements et un point orange s'il reste une alerte sur sa chaîne. Un clic affiche la
  source ; « + Source » en ajoute une, ✕ la retire (« Annuler » la rétablit).
-->
<script lang="ts" module>
  export interface SourcePill {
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
  interface Props {
    pills: readonly SourcePill[];
    /** L'identifiant de la source affichée. */
    current: number;
    /** Le message de la dernière source retirée, tant qu'« Annuler » peut la rétablir. */
    removed: string | null;
    onSelect: (id: number) => void;
    onAdd: () => void;
    onRemove: (id: number) => void;
    onUndo: () => void;
  }

  let { pills, current, removed, onSelect, onAdd, onRemove, onUndo }: Props = $props();

  function plural(count: number, word: string): string {
    return `${count} ${word}${count > 1 ? 's' : ''}`;
  }

  /** Ce que la pastille dit, en clair : « PGMFACT1, +12 / −3, 2 chevauchements, 1 alerte ». */
  function describe({ label, stat, overlaps, alerts }: SourcePill): string {
    return [
      label,
      stat && `+${stat.added} / −${stat.removed}`,
      overlaps !== null && plural(overlaps, 'chevauchement'),
      alerts.length > 0 && plural(alerts.length, 'alerte'),
    ]
      .filter(Boolean)
      .join(', ');
  }
</script>

<nav aria-label="Sources">
  {#each pills as pill (pill.id)}
    <span class="pill" class:current={pill.id === current}>
      <button
        type="button"
        class="select"
        aria-label={describe(pill)}
        aria-current={pill.id === current ? 'true' : undefined}
        title={[describe(pill), ...pill.alerts].join('\n')}
        onclick={() => onSelect(pill.id)}
      >
        <span class="name">{pill.label}</span>
        {#if pill.stat}
          <span class="stat"><span class="added">+{pill.stat.added}</span> / <span class="removed">−{pill.stat.removed}</span></span>
        {/if}
        {#if pill.overlaps !== null}
          <span class="overlaps" class:some={pill.overlaps > 0}>◆ {pill.overlaps}</span>
        {/if}
        {#if pill.alerts.length > 0}
          <span class="alert" aria-hidden="true">!</span>
        {/if}
      </button>
      <button type="button" class="remove" aria-label="Supprimer la source {pill.label}" title="Supprimer la source {pill.label}" onclick={() => onRemove(pill.id)}
        >✕</button
      >
    </span>
  {/each}
  <button type="button" class="add" aria-label="Ajouter une source" title="Ajouter une source" onclick={onAdd}>+ Source</button>
  {#if removed}
    <span class="removed-notice" role="status">{removed} <button type="button" onclick={onUndo}>Annuler</button></span>
  {/if}
</nav>

<style>
  /* Des rangées de hauteur entière (26 px, 4 px entre deux, 9 px au-dessus, 8 px au-dessous, puis le trait
     de l'en-tête) : l'en-tête garde une hauteur entière quand les pastilles passent à la ligne, 44 px pour
     une rangée, 30 px de plus par rangée. */
  nav {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 4px 6px;
    align-items: center;
    min-width: 0;
    padding: 9px 0 8px;
  }

  .pill,
  .add,
  .removed-notice {
    box-sizing: border-box;
    height: 26px;
  }

  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: none;
    border: 0;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    font-size: 12.5px;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 14px;
  }

  .pill:hover {
    border-color: var(--zone-border);
  }

  /* La source affichée : un trait double, et l'anneau de l'étape en cours, sur le fond des autres pastilles. */
  .pill.current {
    border-color: var(--accent);
    box-shadow:
      0 0 0 1px var(--accent),
      0 0 0 3px var(--accent-bg);
  }

  .select {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    padding: 2px 4px 2px 10px;
    white-space: nowrap;
    border-radius: 14px 0 0 14px;
  }

  .name {
    font-family: var(--mono);
    font-weight: 600;
  }

  .current .name {
    color: var(--accent-text);
  }

  .stat {
    font-family: var(--mono);
    color: var(--muted);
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
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    font: 700 10px/1 var(--sans);
    color: var(--alert-ink);
    background: var(--alert);
    border-radius: 50%;
  }

  .remove {
    padding: 2px 8px 2px 4px;
    font-size: 11px;
    color: var(--muted);
    border-radius: 0 14px 14px 0;
  }

  .remove:hover {
    color: var(--text);
  }

  .add {
    padding: 2px 10px;
    font-size: 12.5px;
    color: var(--muted);
    border: 1px dashed var(--zone-border);
    border-radius: 14px;
  }

  .add:hover {
    color: var(--text);
    border-color: var(--accent);
  }

  .removed-notice {
    display: inline-flex;
    gap: 0.4rem;
    align-items: center;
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
