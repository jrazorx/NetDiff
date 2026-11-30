// Module « analyseur lexical COBOL » : TypeScript pur, sans DOM ni dépendance. Il sert à la coloration,
// et servira aux toggles (repérer les littéraux), à l'appariement et au surlignage par mots (distinguer
// noms de données et mots réservés), au mode débogage et à la détection du nom de la source.
//
// - `lexLine(ligne, état)` : les jetons d'une ligne et l'état suivant (`lexLineInto` les passe à une
//   fonction au lieu de les allouer) ;
// - `lexSource(lignes)` : les jetons de toute une source, avec les règles qui portent sur la source
//   entière (`WITH DEBUGGING MODE`, `DECIMAL-POINT IS COMMA`), en tableaux typés ; `lineTokens` les relit ;
// - `isReservedKind(catégorie)` : vrai pour les mots réservés, que l'appariement ignore.

export {
  INITIAL_STATE,
  lexLine,
  lexLineInto,
  type Division,
  type ExecBlock,
  type LexResult,
  type LexState,
  type Quote,
  type TokenSink,
} from './lexer';
export { lexSource } from './source';
export { isReservedKind, lineTokens, TOKEN_KINDS, type SourceTokens, type Token, type TokenKind } from './tokens';
