<!--
  Le bouton ⚙ du haut du panneau et le petit encadré qu'il ouvre : le réglage des guides d'indentation. Un
  encadré non modal (popover), sous le haut du panneau et dans sa largeur : le diff reste visible, et chaque
  réglage s'y applique aussitôt. Échap ou un clic ailleurs le ferment.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { DEFAULT_INDENT_GUIDES, type IndentGuides } from '../diff-view/diff-view';
  import { GUIDE_START, GUIDE_STEP, within, type Bounds } from './page-settings';

  interface Props {
    /** Le réglage des guides à l'ouverture de la page ; null, aucun guide. */
    guides: IndentGuides | null;
    /** Appelé à chaque changement accepté du réglage. */
    onChange: (guides: IndentGuides | null) => void;
  }

  let { guides, onChange }: Props = $props();
  const id = $props.id();

  // Seul cet encadré change le réglage : il part de celui de l'ouverture. Le pas et la colonne de départ
  // restent pendant « Aucun guide » : décocher rend les guides d'avant.
  const opened = untrack(() => guides);
  let step = $state(opened?.step ?? DEFAULT_INDENT_GUIDES.step);
  let start = $state(opened?.start ?? DEFAULT_INDENT_GUIDES.start);
  let none = $state(opened === null);
  /** Le champ dont la valeur saisie est hors bornes : refusée, l'ancienne est gardée. */
  let refused = $state<'step' | 'start' | null>(null);

  const apply = () => onChange(none ? null : { start, step });

  /**
   * Une saisie dans un champ : appliquée aussitôt si c'est un entier dans les bornes, refusée sinon. Le
   * champ montre la saisie refusée, marquée, jusqu'à ce qu'on le quitte, puis reprend l'ancienne valeur.
   */
  function typed(field: 'step' | 'start', bounds: Bounds, input: HTMLInputElement) {
    const value = within(input.valueAsNumber, bounds);
    refused = value === null ? field : null;
    if (value === null) return;
    if (field === 'step') step = value;
    else start = value;
    apply();
  }

  /** On quitte un champ (ou Entrée) : il montre la valeur du réglage, et une saisie refusée s'efface. */
  function left(value: number, input: HTMLInputElement) {
    input.value = String(value);
    refused = null;
  }

  let box = $state<HTMLElement>();

  /**
   * Échap ferme d'abord l'encadré ouvert, avant les raccourcis du diff, qui désélectionneraient la
   * différence (et empêcheraient le navigateur de fermer l'encadré) : sur la page, en phase de capture.
   */
  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !box?.matches(':popover-open')) return;
    event.preventDefault();
    box.hidePopover();
  }
</script>

<svelte:window onkeydowncapture={closeOnEscape} />

<button type="button" class="gear" popovertarget="{id}-settings" aria-label="Réglages" title="Réglages : guides d'indentation"
  >⚙</button
>

<div id="{id}-settings" class="settings" popover role="dialog" aria-label="Réglages" bind:this={box}>
  <!-- Une phrase sur trois lignes, dans la largeur du panneau. -->
  <div role="group" aria-label="Guides d'indentation">
    <p class="title">Guides d'indentation :</p>
    <p>
      tous les
      <input
        type="number"
        aria-label="Pas des guides"
        min={GUIDE_STEP.min}
        max={GUIDE_STEP.max}
        value={step}
        disabled={none}
        aria-invalid={refused === 'step'}
        oninput={(event) => typed('step', GUIDE_STEP, event.currentTarget)}
        onchange={(event) => left(step, event.currentTarget)}
      />
      caractères
    </p>
    <p>
      à partir de la colonne
      <input
        type="number"
        aria-label="Colonne du premier guide"
        min={GUIDE_START.min}
        max={GUIDE_START.max}
        value={start}
        disabled={none}
        aria-invalid={refused === 'start'}
        oninput={(event) => typed('start', GUIDE_START, event.currentTarget)}
        onchange={(event) => left(start, event.currentTarget)}
      />
    </p>
  </div>
  <label>
    <input
      type="checkbox"
      checked={none}
      onchange={(event) => {
        none = event.currentTarget.checked;
        apply();
      }}
    />
    Aucun guide
  </label>
  <p class="bounds">Pas de {GUIDE_STEP.min} à {GUIDE_STEP.max}, colonne de {GUIDE_START.min} à {GUIDE_START.max} : une autre valeur est refusée.</p>
</div>

<style>
  /* Comme l'icône du thème, à sa droite. L'encadré s'y accroche. */
  .gear {
    width: 28px;
    height: 26px;
    padding: 0;
    font: 15px/1 var(--sans);
    color: var(--text);
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
    anchor-name: --settings;
  }

  /* Sous ⚙, aligné sur son bord droit, dans la largeur du panneau (280 px, marges de 12 px) : il couvre le
     panneau, jamais le diff. */
  .settings {
    position-anchor: --settings;
    inset: auto;
    top: calc(anchor(bottom) + 6px);
    right: anchor(right);
    box-sizing: border-box;
    width: 256px;
    margin: 0;
    padding: 10px 12px;
    font-size: 13px;
    line-height: 1.8;
    color: var(--text);
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
  }

  p {
    margin: 0;
  }

  .title {
    font-weight: 600;
  }

  input[type='number'] {
    box-sizing: border-box;
    width: 3.6em;
    padding: 1px 4px;
    font: inherit;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 4px;
  }

  input[type='number']:disabled {
    opacity: 0.5;
  }

  /* Une saisie hors bornes, refusée : marquée jusqu'à ce qu'on quitte le champ. */
  input[aria-invalid='true'] {
    outline: 2px solid var(--deletion);
    outline-offset: 0;
  }

  label {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .bounds {
    margin-top: 2px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--muted);
  }
</style>
