/** Read-only Native ancestry. Header and inheritance facts come from exact
 * Session observations, never a domain descriptor or an activated ancestor Agent. */
import type {MvuLineageSession} from './roleplay-mvu-lineage.js'
import {keyOf} from './roleplay-data.js'

type NativeEvent=Readonly<{seq:number;type:string;data?:unknown}>
interface NativeHistory {
  header: {id:string;parentSession?:unknown;isSeeded?:unknown}
  inheritedEventCount:number
  events:readonly NativeEvent[]
}
interface Observation extends NativeHistory,Disposable {}
interface ValidatedAncestrySession extends MvuLineageSession {
  header:{id:string;parentSession?:unknown;isSeeded?:unknown}
  inheritedEventCount:number
}
export interface MvuRetainedNativeObservationV1 extends ValidatedAncestrySession {
  snapshotEvents():readonly {readonly seq:number;readonly type:string;readonly data?:unknown}[]
}
/** A real retained carrier attribution, not proof of a status writer or ACK. */
export interface MvuRetainedSourceOwnerFactsV1 {
  readonly schemaVersion:1
  readonly encoding:'native-retained-source-owner-association-v1'
  readonly authority:'consumer-data-only'
  readonly sessionId:string
  readonly sourceOwnerSessionId:string
  readonly sourceSeqs:readonly number[]
  readonly edges:readonly {readonly childSessionId:string;readonly parentSessionId:string;
    readonly inheritedEventCount:number;readonly prefixSha256:string}[]
  assertCurrent():void
}
interface CapturedAncestryV1 {
  readonly session:MvuLineageSession
  readonly headerSha256:string
  readonly inheritedEventCount:number
  readonly inheritedPrefixSha256:string
  readonly edges:MvuRetainedSourceOwnerFactsV1['edges']
}
type ArchivedNativeEdgeV1=MvuRetainedSourceOwnerFactsV1['edges'][number]&{
  readonly parentHeader:NativeHistory['header']
  readonly parentInheritedEventCount:number
  /** Only the parent birth suffix missing from the surviving child's seed. */
  readonly tail:readonly NativeEvent[]
}
interface ArchivedNativeAncestryV1 {
  readonly schemaVersion:1
  readonly encoding:'native-archive-ancestry-v1'
  readonly sessionId:string
  readonly edges:readonly ArchivedNativeEdgeV1[]
}
export const nativeArchiveAncestryKey=(id:string)=>keyOf(id,'native-archive-ancestry-v1')

export function createRoleplayMvuAncestry(deps:{
  live(id:string):MvuLineageSession | undefined
  observe(id:string,options:{projectionMode:'none';signal?:AbortSignal}):Promise<Observation>
  /** Raw events from the actual live Session. Kept separately from projected
   * story bodies and supplied only by Core's installed Native format owner. */
  events?(session:MvuLineageSession,cut?:number):readonly NativeEvent[]
  nativePrefixSha256?(events:readonly unknown[]):string
  readArchive?(id:string):unknown|Promise<unknown>
}) {
  const headers=new Map<string,ValidatedAncestrySession>()
  const retained=new Map<string,MvuRetainedNativeObservationV1>()
  const jobs=new WeakMap<object,Promise<ArchivedNativeAncestryV1|undefined>>()
  let captures=new WeakMap<object,CapturedAncestryV1>()
  const actualLookup=deps.live,actualEvents=deps.events,actualHash=deps.nativePrefixSha256
  let disposed=false
  function valid(value:MvuLineageSession):value is ValidatedAncestrySession {
    return value.header?.id===value.id&&Number.isSafeInteger(value.inheritedEventCount)&&Number(value.inheritedEventCount)>=0
      &&(value.header.parentSession===undefined?value.inheritedEventCount===0:
        typeof value.header.parentSession==='string'&&value.header.isSeeded===true)
  }
  function atBirth(events:readonly NativeEvent[],cut:number):readonly NativeEvent[] {
    return events.length<=cut?events:events.slice(0,cut)
  }
  async function capture(session:MvuLineageSession,signal?:AbortSignal,
    archiveObservation?:Observation):Promise<ArchivedNativeAncestryV1|undefined> {
    if(!valid(session))throw Error('DERIVED_ANCESTRY_UNPROVEN')
    const chain=new Map<string,ValidatedAncestrySession>()
    const observations=new Map<string,MvuRetainedNativeObservationV1>()
    const edges:MvuRetainedSourceOwnerFactsV1['edges'][number][]=[]
    const capturedId=session.id,capturedBirth=session.inheritedEventCount,
      capturedHeaderSha256=actualHash?.([session.header])
    // Ancestry owns the Native birth boundary. The live child may continue its
    // own story while its parent observations are being opened.
    const observed=archiveObservation?.events??deps.events?.(session,capturedBirth)
    const original=observed&&atBirth(observed,capturedBirth)
    if(original&&original.length!==capturedBirth)throw Error('DERIVED_ANCESTRY_PREFIX_CHANGED')
    if(original&&(original.length>131_072||original.some((event,index)=>event.seq!==index)))throw Error('DERIVED_ANCESTRY_BUDGET')
    const bytes=original?Buffer.byteLength(JSON.stringify(original),'utf8'):0
    if(bytes>67_108_864)throw Error('DERIVED_ANCESTRY_BUDGET')
    // Shared bytes are retained once. When a descendant cut lies inside its
    // parent's inherited seed, that parent's own birth needs a longer prefix
    // from the real observation, never invented from the short descendant.
    const pinned=original&&deps.nativePrefixSha256?structuredClone(original):undefined
    const freeze=(value:unknown):void=>{if(value&&typeof value==='object') {
      for(const item of Object.values(value))freeze(item);Object.freeze(value)
    }}
    if(pinned) {
      freeze(pinned)
    }
    const capturedBirthSha256=pinned&&actualHash?.(pinned)
    let comparison=pinned,totalEvents=pinned?.length??0,totalBytes=bytes
    let current:MvuLineageSession=session
    let archiveEdges:ReadonlyMap<string,ArchivedNativeEdgeV1>|undefined
    async function observeParent(parent:string,child:ValidatedAncestrySession,prefix:readonly NativeEvent[]|undefined) {
      try {return await deps.observe(parent,{projectionMode:'none',signal})}
      catch(error) {
        if(!deps.readArchive||!actualHash||!prefix||(error as {code?:string})?.code!=='SESSION_QUERY_SESSION_NOT_FOUND')throw error
        if(!archiveEdges?.has(child.id)) {
          const saved=await deps.readArchive(child.id) as ArchivedNativeAncestryV1|undefined
          if(!saved)throw error
          if(saved.schemaVersion!==1||saved.encoding!=='native-archive-ancestry-v1'||saved.sessionId!==child.id
            ||!Array.isArray(saved.edges)||saved.edges.length>31)throw Error('DERIVED_ANCESTRY_UNPROVEN')
          archiveEdges=new Map(saved.edges.map(edge=>[edge.childSessionId,edge]))
        }
        const cut=child.inheritedEventCount,edge=archiveEdges.get(child.id)
        if(!edge||edge.parentSessionId!==parent||edge.inheritedEventCount!==cut||edge.parentHeader?.id!==parent
          ||!Number.isSafeInteger(edge.parentInheritedEventCount)||edge.parentInheritedEventCount<0
          ||!Array.isArray(edge.tail)||edge.tail.length!==Math.max(0,edge.parentInheritedEventCount-cut))
          throw Error('DERIVED_ANCESTRY_UNPROVEN')
        const inherited=prefix.slice(0,cut)
        if(inherited.length!==cut||actualHash(inherited)!==edge.prefixSha256)throw Error('DERIVED_ANCESTRY_PREFIX_CHANGED')
        return {header:edge.parentHeader,inheritedEventCount:edge.parentInheritedEventCount,
          events:[...inherited,...edge.tail],[Symbol.dispose]() {}}
      }
    }
    while(true) {
      signal?.throwIfAborted()
      if(disposed||chain.size>=32||chain.has(current.id)||!valid(current))throw Error('DERIVED_ANCESTRY_UNPROVEN')
      chain.set(current.id,{id:current.id,header:Object.freeze(structuredClone(current.header)),
        inheritedEventCount:current.inheritedEventCount})
      const parent=current.header.parentSession
      if(parent===undefined)break
      // A cold observation owns only a pinned read. Once Native removes its
      // row, use the exact prior observation held by the surviving seed.
      using observation=await observeParent(parent as string,current,comparison)
      if(observation.header.id!==parent||observation.events.length<current.inheritedEventCount
        ||!Number.isSafeInteger(observation.inheritedEventCount)
        ||observation.inheritedEventCount<0||observation.inheritedEventCount>observation.events.length
        ||observation.events.some((event,index)=>event.seq!==index))throw Error('DERIVED_ANCESTRY_UNPROVEN')
      if(pinned&&actualHash) {
        const cut=current.inheritedEventCount
        if(!comparison||cut>comparison.length)throw Error('DERIVED_ANCESTRY_PREFIX_CHANGED')
        const prefixSha256=current===session?capturedBirthSha256!:actualHash(comparison.slice(0,cut))
        if(actualHash(observation.events.slice(0,cut))!==prefixSha256)throw Error('DERIVED_ANCESTRY_PREFIX_CHANGED')
        edges.push(Object.freeze({childSessionId:current.id,parentSessionId:parent as string,
          inheritedEventCount:cut,prefixSha256}))
        const length=Math.max(cut,observation.inheritedEventCount),rawTail=observation.events.slice(cut,length)
        totalEvents+=rawTail.length
        totalBytes+=Buffer.byteLength(JSON.stringify(rawTail),'utf8')
        if(length>131_072||totalEvents>131_072||totalBytes>67_108_864)throw Error('DERIVED_ANCESTRY_BUDGET')
        const tail=structuredClone(rawTail)
        freeze(tail)
        const events=Object.freeze([...comparison.slice(0,cut),...tail]),header=Object.freeze(structuredClone(observation.header))
        observations.set(parent as string,Object.freeze({id:observation.header.id,header,
          inheritedEventCount:observation.inheritedEventCount,snapshotEvents:()=>events}))
        comparison=events
      }
      current={id:observation.header.id,header:structuredClone(observation.header),
        inheritedEventCount:observation.inheritedEventCount}
    }
    if(disposed)throw Error('DERIVED_ANCESTRY_UNPROVEN')
    if(archiveObservation) {
      const saved:ArchivedNativeAncestryV1={schemaVersion:1,encoding:'native-archive-ancestry-v1',sessionId:session.id,
        edges:edges.map(edge=>{
          const parent=observations.get(edge.parentSessionId)!
          return {...edge,parentHeader:parent.header,parentInheritedEventCount:parent.inheritedEventCount,
            tail:parent.snapshotEvents().slice(edge.inheritedEventCount)}
        })}
      return saved
    }
    if(capturedBirthSha256!==undefined) {
      const liveBirth=atBirth(deps.events!(session,capturedBirth),capturedBirth)
      if(liveBirth.length!==capturedBirth||actualHash!(liveBirth)!==capturedBirthSha256)
        throw Error('DERIVED_ANCESTRY_PREFIX_CHANGED')
    }
    for(const [id,header] of chain)headers.set(id,Object.freeze(header))
    for(const [id,observation] of observations) {
      const previous=retained.get(id)
      if(!previous||previous.snapshotEvents().length<=observation.snapshotEvents().length)retained.set(id,observation)
    }
    if(capturedBirthSha256!==undefined&&typeof capturedHeaderSha256==='string'&&valid(session)
      &&session.id===capturedId&&session.inheritedEventCount===capturedBirth
      &&actualHash!([session.header])===capturedHeaderSha256)captures.set(session,Object.freeze({session,
        headerSha256:capturedHeaderSha256,inheritedEventCount:session.inheritedEventCount,
        inheritedPrefixSha256:capturedBirthSha256,edges:Object.freeze(edges)}))
    return undefined
  }
  async function ready(session:MvuLineageSession,signal?:AbortSignal) {
    if(disposed)throw Error('DERIVED_ANCESTRY_UNPROVEN')
    let job=jobs.get(session)
    if(!job) {
      job=capture(session,signal)
      jobs.set(session,job)
      job.catch(()=>{if(jobs.get(session)===job)jobs.delete(session)})
    }
    await job
    if(disposed)throw Error('DERIVED_ANCESTRY_UNPROVEN')
    signal?.throwIfAborted()
  }
  function retainedSourceOwnerCatalog(session:MvuLineageSession,sourceSeqs:readonly number[])
    :readonly MvuRetainedSourceOwnerFactsV1[] {
    const saved=captures.get(session),sid=session.id
    if(!saved||!actualHash||!actualEvents||sourceSeqs.length!==2
      ||sourceSeqs.some(seq=>!Number.isSafeInteger(seq)||seq<0||Object.is(seq,-0)))return Object.freeze([])
    const selected:MvuRetainedSourceOwnerFactsV1['edges'][number][]=[],seqs=Object.freeze([...sourceSeqs])
    const candidates:{ownerId:string;edges:MvuRetainedSourceOwnerFactsV1['edges']}[]=[]
    let childId=sid
    for(const edge of saved.edges) {
      if(edge.childSessionId!==childId)throw Error('DERIVED_ANCESTRY_OWNER_CHANGED')
      if(seqs.some(seq=>seq>=edge.inheritedEventCount))break
      selected.push(edge)
      childId=edge.parentSessionId
      candidates.push({ownerId:childId,edges:Object.freeze([...selected])})
    }
    const assertCurrent=()=>{
      if(disposed||deps.live!==actualLookup||deps.events!==actualEvents||deps.nativePrefixSha256!==actualHash
        ||actualLookup(sid)!==session||captures.get(session)!==saved||session.id!==sid||!valid(session)
        ||session.inheritedEventCount!==saved.inheritedEventCount||actualHash([session.header])!==saved.headerSha256) {
        throw Error('DERIVED_ANCESTRY_OWNER_CHANGED')
      }
      const birth=atBirth(actualEvents(session,saved.inheritedEventCount),saved.inheritedEventCount)
      if(birth.length!==saved.inheritedEventCount||birth.some((event,index)=>event.seq!==index)
        ||actualHash(birth)!==saved.inheritedPrefixSha256) {
        throw Error('DERIVED_ANCESTRY_PREFIX_CHANGED')
      }
    }
    assertCurrent()
    return Object.freeze(candidates.map(candidate=>Object.freeze({schemaVersion:1 as const,
      encoding:'native-retained-source-owner-association-v1' as const,authority:'consumer-data-only' as const,
      sessionId:sid,sourceOwnerSessionId:candidate.ownerId,sourceSeqs:seqs,edges:candidate.edges,assertCurrent})))
  }
  function retainedSourceOwnerFacts(session:MvuLineageSession,ownerId:string,sourceSeqs:readonly number[]) {
    return retainedSourceOwnerCatalog(session,sourceSeqs).find(fact=>fact.sourceOwnerSessionId===ownerId)
  }
  function ownerForSeq(session:MvuLineageSession,seq:number):string {
    if(disposed)throw Error('DERIVED_ANCESTRY_UNPROVEN')
    // Native headers and seed boundaries are immutable. ready() already proved
    // each inherited prefix; this read follows only those retained headers.
    let current=headers.get(session.id)
    if(!current) {
      if(session.inheritedEventCount===0)return session.id
      throw Error('DERIVED_ANCESTRY_UNPROVEN')
    }
    while(seq<current.inheritedEventCount) {
      const parent=headers.get(current.header.parentSession as string)
      if(!parent)throw Error('DERIVED_ANCESTRY_UNPROVEN')
      current=parent
    }
    return current.id
  }
  async function captureArchive(sessionId:string,inspect?:(observation:Observation)=>void) {
    if(!actualHash)throw Error('DERIVED_ANCESTRY_UNPROVEN')
    using observation=await deps.observe(sessionId,{projectionMode:'none'})
    if(observation.header.id!==sessionId||observation.inheritedEventCount>observation.events.length)
      throw Error('DERIVED_ANCESTRY_UNPROVEN')
    inspect?.(observation)
    const saved=await capture({id:sessionId,header:observation.header,inheritedEventCount:observation.inheritedEventCount},
      undefined,observation)
    if(!saved?.edges.length)throw Error('DERIVED_ANCESTRY_UNPROVEN')
    return saved
  }
  return {ready,captureArchive,ownerForSeq,retainedSourceOwnerFacts,retainedSourceOwnerCatalog,
    readSession:(id:string)=>disposed?undefined:deps.live(id)??headers.get(id),
    readNativeObservation:(id:string):MvuRetainedNativeObservationV1|undefined=>{
      if(disposed)return undefined
      const live=deps.live(id)
      if(live&&valid(live)&&deps.events)return {id:live.id,header:live.header,
        inheritedEventCount:live.inheritedEventCount,snapshotEvents:()=>deps.events!(live)}
      return retained.get(id)
    },
    dispose:()=>{disposed=true;headers.clear();retained.clear();captures=new WeakMap()}}
}
