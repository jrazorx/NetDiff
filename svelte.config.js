/** @type {import("@sveltejs/vite-plugin-svelte").SvelteConfig} */
export default {
  compilerOptions: {
    // Mode runes partout : la syntaxe Svelte 4 devient une erreur de compilation.
    runes: true,
  },
};
