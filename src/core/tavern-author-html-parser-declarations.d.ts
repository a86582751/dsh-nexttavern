/** Compiler-only declarations for the actual narrow css-tree 3.2.1 exports. */
declare namespace NextTavernCssParserV1 {
  interface Position {offset:number;line:number;column:number}
  interface Location {start:Position;end:Position;source:string}
  interface Node {type:string;loc:Location|null;name?:string;value?:string}
  interface DeclarationList extends Node {
    children:Iterable<{type:'Declaration';property:string;value:{loc:Location}}|{type:'Raw'|'Comment'|'Atrule'}>
  }
  interface ParseOptions {
    context:'stylesheet'|'declarationList'
    positions:boolean
    parseCustomProperty:boolean
    onParseError:(error:Error)=>void
    onComment?:(text:string,loc:Location)=>void
  }
  interface WalkContext {atrule:Node|null}
}
declare module 'css-tree/parser' {
  function parse(source:string,options:NextTavernCssParserV1.ParseOptions & {context:'declarationList';positions:true}):
    NextTavernCssParserV1.DeclarationList
  function parse(source:string,options:NextTavernCssParserV1.ParseOptions):NextTavernCssParserV1.Node
  export default parse
}
declare module 'css-tree/utils' {
  export const ident:{decode(text:string):string}
}
declare module 'css-tree/walker' {
  function walk(node:NextTavernCssParserV1.Node,
    visit:(this:NextTavernCssParserV1.WalkContext,node:NextTavernCssParserV1.Node)=>void):void
  export default walk
}
