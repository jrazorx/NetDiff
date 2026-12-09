<!--
  Le calcul d'une source, dans son propre Worker : chaque changement de sa chaîne, et chaque toggle, le
  relance. Celui de la source affichée part tout de suite, ceux des autres attendent leur tour
  (compute-queue.ts). Ne rend rien ; le Worker s'arrête quand la source quitte la session.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { chainOf, type Computation, type SourceInput } from '../chain-input/source-input';
  import { createEngineClient } from './engine-client';

  interface Props {
    /** Les change sets de la source : chaque nouvelle valeur relance le calcul. */
    changeSets: SourceInput['changeSets'];
    ignoreWhitespace: boolean;
    ignoreCase: boolean;
    /** La source est la source affichée : son calcul passe avant ceux des autres sources. */
    displayed: boolean;
    /** Un calcul est demandé : son résultat suivra. */
    onCompute: () => void;
    /** Le calcul de la dernière chaîne demandée : son diff net, cette chaîne et les options de comparaison. */
    onResult: (computation: Computation) => void;
    /** Le calcul de la dernière chaîne demandée a échoué. */
    onFailure: () => void;
  }

  let { changeSets, ignoreWhitespace, ignoreCase, displayed, onCompute, onResult, onFailure }: Props = $props();

  const engine = createEngineClient({
    displayed: () => displayed,
    onResult: (computation) => onResult(computation),
    onFailure: () => onFailure(),
  });

  // Pas de bouton « Calculer » : chaque collage, et chaque toggle, relance le calcul dans le Worker.
  $effect(() => {
    untrack(onCompute);
    engine.compute(chainOf(changeSets), { ignoreWhitespace, ignoreCase });
  });

  $effect(() => {
    if (displayed) engine.displayChanged();
  });

  onDestroy(() => engine.dispose());
</script>
