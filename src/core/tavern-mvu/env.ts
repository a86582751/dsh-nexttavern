/** Host-independent dependency seam for the pinned MVU computational core.
 * Implementations and their byte/permission admission belong to the guest host. */
export interface MvuLodashChain {
  sortBy(path:string):MvuLodashChain
  map(iteratee:(value:any)=>any):MvuLodashChain
  value():any
}

/** The upstream algorithm accepts heterogeneous JSON, VWD and template DATA.
 * These signatures preserve that boundary without shipping another library. */
export interface MvuLodash {
  (value:any):MvuLodashChain
  concat(...values:any[]):any[]
  escape(value:string):string
  get(value:any,path:string|string[],defaultValue?:any):any
  has(value:any,path:string|string[]):boolean
  isDate(value:any):boolean
  isEqual(left:any,right:any):boolean
  isObject(value:any):boolean
  isPlainObject(value:any):boolean
  isString(value:any):boolean
  merge(target:any,...sources:any[]):any
  omit(value:any,...paths:string[]):any
  set(value:any,path:string|string[],next:any):any
  toPath(path:string):string[]
  unset(value:any,path:string|string[]):boolean
}

export interface MvuMathNode {
  [property:string]:any
  filter(predicate:(node:MvuMathNode)=>boolean):MvuMathNode[]
  compile():{evaluate(scope:Record<string,unknown>):any}
}

export interface MvuMathInstance {
  parse(expression:string):MvuMathNode
  evaluate(expression:string,scope:Record<string,unknown>):any
}

export interface MvuMath {
  readonly all:unknown
  create(all:unknown):MvuMathInstance
  isSymbolNode(node:MvuMathNode):boolean
  isConstantNode(node:MvuMathNode):boolean
  isAssignmentNode(node:MvuMathNode):boolean
  isFunctionAssignmentNode(node:MvuMathNode):boolean
  isAccessorNode(node:MvuMathNode):boolean
  isFunctionNode(node:MvuMathNode):boolean
  isComplex(value:any):boolean
  isMatrix(value:any):boolean
  [property:string]:any
}

export interface MvuEnvironment {
  readonly lodash:MvuLodash
  readonly clone:<T>(value:T)=>T
  readonly json5:{parse(text:string):any}
  readonly yaml:{parse(text:string):any}
  readonly math:MvuMath
  readonly parseString:(text:string)=>any
  readonly substituteMacros:(text:string)=>string
  readonly translate:(key:string,parameters?:Record<string,unknown>)=>string
  readonly diagnostics:{
    info(...values:any[]):void
    warn(...values:any[]):void
    error(...values:any[]):void
    log(...values:any[]):void
  }
  /** Absence means the actual host's error notifications are disabled. */
  readonly warning?:(message:string,title:string,options:{timeOut:number})=>void
}
