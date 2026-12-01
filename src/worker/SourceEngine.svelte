<!--
  Le calcul d'une source, dans son propre Worker : chaque changement de sa chaîne, et chaque toggle, le
  relance. Ne rend rien ; le Worker s'arrête quand la source quitte la session.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { chainOf, type SourceInput } from '../chain-input/source-input';
  import type { Chain, ComparisonOptions, NetDiff } from '../engine';
  import { createEngineClient } from './engine-client';

  interface Props {
    /** Les change sets de la source : chaque nouvelle valeur relance le calcul. */
    changeSets: SourceInput['changeSets'];
    ignoreWhitespace: boolean;
    ignoreCase: boolean;
    /** Un calcul part : son résultat suivra. */
    onCompute: () => void;
    /** Le diff net de la dernière chaîne demandée, avec cette chaîne et les options de comparaison du calcul. */
    onResult: (netDiff: NetDiff, chain: Chain, options: ComparisonOptions) => void;
    /** Le calcul de la dernière chaîne demandée a échoué. */
    onFailure: () => void;
  }

  let { changeSets, ignoreWhitespace, ignoreCase, onCompute, onResult, onFailure }: Props = $props();

  const engine = createEngineClient({
    onResult: (netDiff, chain, options) => onResult(netDiff, chain, options),
    onFailure: () => onFailure(),
  });

  // Pas de bouton « Calculer » : chaque collage, et chaque toggle, relance le calcul dans le Worker.
  $effect(() => {
    untrack(onCompute);
    engine.compute(chainOf(changeSets), { ignoreWhitespace, ignoreCase });
  });

  onDestroy(() => engine.dispose());
</script>
