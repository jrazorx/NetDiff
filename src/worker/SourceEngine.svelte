<!--
  Le calcul d'une source, dans son propre Worker : chaque changement de sa chaîne, et chaque toggle, le
  relance. Ne rend rien ; le Worker s'arrête quand la source quitte la session.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { chainOf, type SourceInput } from '../chain-input/source-input';
  import type { Chain, NetDiff } from '../engine';
  import { createEngineClient } from './engine-client';

  interface Props {
    changeSets: SourceInput['changeSets'];
    ignoreWhitespace: boolean;
    ignoreCase: boolean;
    /** Un calcul part : son résultat suivra. */
    onCompute: () => void;
    /** Le diff net de la dernière chaîne demandée, avec cette chaîne. */
    onResult: (netDiff: NetDiff, chain: Chain) => void;
    /** Le calcul de la dernière chaîne demandée a échoué. */
    onFailure: () => void;
  }

  let { changeSets, ignoreWhitespace, ignoreCase, onCompute, onResult, onFailure }: Props = $props();

  const engine = createEngineClient({ onResult: (netDiff, chain) => onResult(netDiff, chain), onFailure: () => onFailure() });
  // Changer d'étape ou de nom ne relance pas le calcul : seul un changement de la chaîne le fait.
  const chain = $derived(changeSets);

  // Pas de bouton « Calculer » : chaque collage, et chaque toggle, relance le calcul dans le Worker.
  $effect(() => {
    untrack(onCompute);
    engine.compute(chainOf(chain), { ignoreWhitespace, ignoreCase });
  });

  onDestroy(() => engine.dispose());
</script>
