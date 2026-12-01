<!--
  Le calcul d'une source, dans son propre Worker : chaque changement de sa chaîne, et chaque toggle, le
  relance. Ne rend rien ; le Worker s'arrête quand la source quitte la session.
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
    /** Un calcul part : son résultat suivra. */
    onCompute: () => void;
    /** Le calcul de la dernière chaîne demandée : son diff net, cette chaîne et les options de comparaison. */
    onResult: (computation: Computation) => void;
    /** Le calcul de la dernière chaîne demandée a échoué. */
    onFailure: () => void;
  }

  let { changeSets, ignoreWhitespace, ignoreCase, onCompute, onResult, onFailure }: Props = $props();

  const engine = createEngineClient({
    onResult: (computation) => onResult(computation),
    onFailure: () => onFailure(),
  });

  // Pas de bouton « Calculer » : chaque collage, et chaque toggle, relance le calcul dans le Worker.
  $effect(() => {
    untrack(onCompute);
    engine.compute(chainOf(changeSets), { ignoreWhitespace, ignoreCase });
  });

  onDestroy(() => engine.dispose());
</script>
