// Trusted Types (ADR-0002, défense en profondeur). La CSP exige un objet de confiance pour chaque
// puits du DOM (`innerHTML`, `new Worker(url)`…). La politique `default` ne laisse passer que les
// URL `blob:` du Worker inline, que Vite crée avec une simple chaîne. Tout le reste est refusé :
// le code collé n'est jamais inséré comme HTML.

interface TrustedTypePolicyFactory {
  createPolicy(name: string, rules: { createScriptURL?: (input: string) => string | null }): unknown;
}

declare global {
  var trustedTypes: TrustedTypePolicyFactory | undefined;
}

export function installDefaultPolicy(): void {
  globalThis.trustedTypes?.createPolicy('default', {
    createScriptURL: (url) => (url.startsWith('blob:') ? url : null),
  });
}
