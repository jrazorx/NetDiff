// Module « analyseur lexical COBOL » : TypeScript pur, sans DOM ni dépendance. Il sert à la coloration,
// et servira aux toggles (repérer les littéraux), à l'appariement et au surlignage par mots (distinguer
// noms de données et mots réservés), au mode débogage et à la détection du nom de la source.
//
// - `lexLine(ligne, état)` : les jetons d'une ligne et l'état suivant (`lexLineInto` les passe à une
//   fonction au lieu de les allouer) ;
// - `lexSource(lignes)` : les jetons de toute une source, avec les règles qui portent sur la source
//   entière (`WITH DEBUGGING MODE`, `DECIMAL-POINT IS COMMA`), en tableaux typés ; `lineTokens` les relit ;
//   `lexSource(lignes, { debuggingMode: true })` lit ses lignes `D` comme du code, clause ou non ;
// - `isReservedKind(catégorie)` : vrai pour les mots réservés, que l'appariement ignore ;
// - `forEachWord(ligne, jetons, i, visite)` : les mots COBOL d'une ligne, un nom prolongé par ses marqueurs
//   :XXXXXX: ne formant qu'un mot, pour les mots changés et la mise en évidence d'un mot cliqué.
//
// Les blocs `EXEC SQL` et `EXEC CICS` suivent les règles de leur langage : mots SQL de Db2 13, variables
// hôtes et commentaires `--` ; commandes et options de CICS TS 6.x, arguments entre parenthèses.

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
export { forEachWord, isNameKind } from './cobol-words';
export { lexSource, type SourceOptions } from './source';
export { isReservedKind, lineTokens, TOKEN_KINDS, type SourceTokens, type Token, type TokenKind } from './tokens';
