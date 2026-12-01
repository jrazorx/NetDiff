<!--
  Une alerte en clair : le point orange marqué « ! » de la frise, son texte, et le bouton qui la corrige
  quand il y en a un (« Échanger Avant et Après »).
-->
<script lang="ts">
  import type { AlertFix, ShownAlert } from './source-alerts';

  interface Props {
    alert: ShownAlert;
    /** Sans lui, l'alerte n'a pas de bouton de correction. */
    onFix?: ((fix: AlertFix) => void) | undefined;
  }

  let { alert, onFix }: Props = $props();
</script>

<p class="alert">
  <!-- Un élément, pas un ::before : la marque se lit sans la couleur, et l'audit de contraste la mesure sur son disque. -->
  <span class="mark" aria-hidden="true">!</span>
  <span>{alert.message}</span>
  {#if alert.fix && onFix}
    {@const fix = alert.fix}
    <button type="button" onclick={() => onFix(fix)}>{fix.label}</button>
  {/if}
</p>

<style>
  .alert {
    margin: 0.5rem 0 0;
  }

  .mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    margin-right: 6px;
    font: 700 11px/1 var(--sans);
    vertical-align: -2px;
    color: var(--alert-ink);
    background: var(--alert);
    border-radius: 50%;
  }

  /* La correction en un clic, à la suite du texte. */
  button {
    margin-left: 0.5rem;
    padding: 0.15rem 0.7rem;
    font: inherit;
    font-size: 13px;
    color: var(--accent-text);
    cursor: pointer;
    background: var(--accent-bg);
    border: 1px solid var(--accent);
    border-radius: 6px;
  }
</style>
