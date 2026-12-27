import {recordSha256, sha256} from './roleplay-data.js'
import {sessionEvents,sessionRecordPrefixSha256} from './session-history.js'
import type {MvuNativeOpeningReceipt, MvuOpeningIdentity} from './roleplay-mvu-initialization.js'
import type {OpeningIntent, OpeningInitializedIntent} from './roleplay-opening-selection.js'
import type {OpeningIntentV5} from './roleplay-mvu-schema-opening-types.js'
import type {OpeningIntentV6,PromptTemplateOnlyInheritedSourceInputV2} from './roleplay-prompt-template-only-types.js'
import {validatePromptTemplateOnlyOpeningIntentV6} from './roleplay-prompt-template-only-data.js'
import {verifyProgrammaticCardCopySpanV1} from './roleplay-program-copy-span.js'
import {createSelectedHistoryReader} from '../memory/memory-history.js'
import type {ReadBranchSession, StoryEvent, WorldlineMessageEdits} from './roleplay-worldline-types.js'

export interface RoleplayMvuNativeDeps {
  getSession(sessionId:string):ReadBranchSession | undefined
  archivedMessage?(session:ReadBranchSession,seq:number):boolean|undefined
  /** Actual retained Native bytes and registered pure projections. This
   * narrow factual view is never used by opening writes or live permissions. */
  getInheritedNativeObservation?(sessionId:string):RoleplayInheritedNativeObservationV2|undefined
  readIntent(sessionId:string,importId:string):OpeningIntent | undefined
  messageEdits:WorldlineMessageEdits
  deletedMessageIds(session:ReadBranchSession):readonly string[]
  /** Owning actual Agent lookup/flush, outside native hooks and source/import locks. */
  lookup(identity:MvuOpeningIdentity,text:string):Promise<{status:'committed';turn:number} | {status:'absent' | 'unknown'}>
}
export interface RoleplayInheritedNativeObservationV2 {
  readonly id:string
  readonly header:{readonly parentSession?:unknown}
  readonly inheritedEventCount:number
  readonly events:readonly StoryEvent[]
  readonly surfaceNodes:readonly number[]
  archivedMessage?(seq:number):boolean|undefined
  readonly deletedMessageIds:readonly string[]
  deriveEventMessage(event:StoryEvent):unknown
}
export type RoleplayMvuNativeRead = {status:'committed';receipt:MvuNativeOpeningReceipt} | {status:'unknown'}
export interface RoleplayInheritedOpeningSpanInputV2 {
  readonly childSessionId:string
  readonly parentSessionId:string
  readonly frozenOpening:Pick<PromptTemplateOnlyInheritedSourceInputV2['frozenOpening'],
    'ownerSessionId'|'intent'|'nativeReceipt'>
  readonly actualChildCut:Omit<PromptTemplateOnlyInheritedSourceInputV2['actualChildCut'],'cut'>&{
    readonly cut:PromptTemplateOnlyInheritedSourceInputV2['actualChildCut']['cut']
      |Pick<Extract<PromptTemplateOnlyInheritedSourceInputV2['actualChildCut']['cut'],{kind:'native-fork'}>,
        'kind'|'seedLength'|'prefixSha256'>
  }
}
const unknown = (): {status:'unknown'} => ({status:'unknown'})
const same = (a:unknown,b:unknown) => recordSha256(a) === recordSha256(b)
const integer = (value:unknown):value is number => typeof value === 'number' && Number.isSafeInteger(value)
  && value >= 0 && !Object.is(value,-0)
const hash = (value:unknown):value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const sourceOf = (event:StoryEvent) => event.data?.message?.source as Record<string,unknown> | undefined
const programmaticOf = (event:StoryEvent) => event.data?.['programmatic'] as Record<string,unknown> | undefined
type NativeOpeningIntent=OpeningInitializedIntent|OpeningIntentV5|OpeningIntentV6
const identityOf = (row:NativeOpeningIntent):MvuOpeningIdentity => ({sessionId:row.sessionId,source:row.source,
  operationId:row.operationId,messageId:row.messageId,index:row.index,sourcePointer:row.sourcePointer,
  sourceSha256:row.sourceSha256,renderedSha256:row.renderedSha256})

/** Reads original/native ownership only. Source/plan currency is a separate owner
 * check; this receipt does not encode the entire old Source identity. No cached
 * message projection, id/text match or flush flag replaces the original events. */
export function createRoleplayMvuNative(deps:RoleplayMvuNativeDeps) {
  function intent(identity:MvuOpeningIdentity,turn?:number):NativeOpeningIntent | undefined {
    if (!identity || !identity.source || identity.source.sessionId !== identity.sessionId
      || !integer(identity.index) || !hash(identity.sourceSha256) || !hash(identity.renderedSha256)) return undefined
    const row = deps.readIntent(identity.sessionId,identity.source.importId)
    if (!row || row.schemaVersion !== 3 && row.schemaVersion !== 4 && row.schemaVersion !== 5 && row.schemaVersion!==6
      || row.status !== 'native-committed' && row.status !== 'completed' || !row.textRetained
      || !integer(row.committedTurn) || turn !== undefined && row.committedTurn !== turn
      || !same(identityOf(row),identity) || typeof row.renderedText !== 'string'
      || Buffer.byteLength(row.renderedText,'utf8') > 65_536 || sha256(row.renderedText) !== identity.renderedSha256) return undefined
    if(row.schemaVersion===6) {
      try {validatePromptTemplateOnlyOpeningIntentV6(row)}catch{return undefined}
    }
    return row
  }

  function read(identity:MvuOpeningIdentity,acknowledgedTurn?:number):RoleplayMvuNativeRead {
    try {
      // A row with matching text is not an acknowledgement. read callers must
      // supply the durable committedTurn; verify supplies an actual SDK ACK.
      if (!integer(acknowledgedTurn)) return unknown()
      const row = intent(identity,acknowledgedTurn), session = deps.getSession(identity.sessionId)
      if (!row || !session || session.id !== identity.sessionId) return unknown()
      const events = sessionEvents<StoryEvent>(session), boundary = session.inheritedEventCount
      if (!integer(boundary)) return unknown()
      // Keep the original strict intent owner above. The shared helper reads
      // only actual bytes/projections; it cannot authorize a v7 intent cast.
      const matched = verifyProgrammaticCardCopySpanV1({identity:{sessionId:identity.sessionId,
        importId:identity.source.importId,operationId:identity.operationId,requestedMessageId:identity.messageId,
        renderedText:row.renderedText,renderedSha256:identity.renderedSha256},acknowledgedTurn,
        observation:{id:session.id,header:session.header,inheritedEventCount:boundary,seq:session.seq,events,
          surfaceNodes:session.surface?.nodes,archivedMessage:seq=>deps.archivedMessage?.(session,seq),
          deletedMessageIds:()=>deps.deletedMessageIds(session),
          ...(session.deriveEventMessage?{deriveEventMessage:(event:StoryEvent)=>session.deriveEventMessage!(event)}:{})},
        messageEdits:deps.messageEdits})
      if (matched.kind !== 'matched') return unknown()
      const receipt:MvuNativeOpeningReceipt = {...matched.facts,flushed:true}
      if (row.nativeReceipt && !same(row.nativeReceipt,receipt)) return unknown()
      return {status:'committed',receipt}
    } catch {return unknown()}
  }

  function current(receipt:MvuNativeOpeningReceipt):boolean {
    try {
      if (!receipt || receipt.flushed !== true || !integer(receipt.turnStartSeq)) return false
      const session = deps.getSession(receipt.sessionId)
      if (!session || session.id !== receipt.sessionId) return false
      const start = sessionEvents<StoryEvent>(session)[receipt.turnStartSeq]
      const origin = start && programmaticOf(start)?.['origin']
      if (typeof origin !== 'string' || !origin.startsWith('card-opening:')) return false
      const importId = origin.slice('card-opening:'.length)
      const row = deps.readIntent(receipt.sessionId,importId)
      if (!row || row.schemaVersion !== 3 && row.schemaVersion !== 4 && row.schemaVersion !== 5 && row.schemaVersion!==6) return false
      const observed = read(identityOf(row),receipt.turn)
      return observed.status === 'committed' && same(observed.receipt,receipt)
    } catch {return false}
  }

  async function verify(identity:MvuOpeningIdentity):Promise<RoleplayMvuNativeRead | {status:'absent'}> {
    try {
      const before = intent(identity)
      if (!before) return unknown()
      const rowHash = recordSha256(before), text = before.renderedText
      const found = await deps.lookup(identity,text)
      // Re-read after every SDK/flush await. Never promote pending/unknown rows
      // or infer a lost ACK; selection owns lookup -> native-committed storage.
      const after = intent(identity)
      if (!after || recordSha256(after) !== rowHash) return unknown()
      if (found.status === 'absent') {
        const session = deps.getSession(identity.sessionId)
        if (!session || session.id !== identity.sessionId) return unknown()
        const events = sessionEvents<StoryEvent>(session)
        if (events.some(event => event.type === 'turn/start' && (programmaticOf(event)?.['operationId'] === identity.operationId
          || programmaticOf(event)?.['messageId'] === identity.messageId)
          || event.type === 'assistant/message' && (event.data?.message?.id === identity.messageId
            || sourceOf(event)?.['operationId'] === identity.operationId))) return unknown()
        return {status:'absent'}
      }
      return found.status === 'committed' ? read(identity,found.turn) : unknown()
    } catch {return unknown()}
  }
  /** Read the real child's inherited prefix against the frozen original
   * opening. There is no fabricated root Session, ancestor-head lookup, SDK
   * ACK or replacement receipt; the original flushed receipt stays intact. */
  function readInheritedOpeningSpan(input:RoleplayInheritedOpeningSpanInputV2):RoleplayMvuNativeRead {
    try {
      const row=input.frozenOpening.intent,receipt=input.frozenOpening.nativeReceipt
      const cut=input.actualChildCut,observation=deps.getInheritedNativeObservation?.(input.childSessionId),
        session=deps.getSession(input.childSessionId),actual=observation??session
      if(deps.getInheritedNativeObservation&&!observation)return unknown()
      if(!actual||actual.id!==input.childSessionId||actual.header?.parentSession!==input.parentSessionId
        ||row.status!=='completed'||!row.textRetained||row.sessionId!==input.frozenOpening.ownerSessionId
        ||row.schemaVersion===4&&(row.mode!=='plain'||!row.absenceScopeProof||row.initialization)
        ||row.schemaVersion!==4&&row.schemaVersion!==6||!same(row.nativeReceipt,receipt)
        ||receipt.sessionId!==row.sessionId||receipt.operationId!==row.operationId||receipt.messageId!==row.messageId
        ||receipt.flushed!==true||receipt.turn!==row.committedTurn||receipt.renderedSha256!==row.renderedSha256
        ||sha256(row.renderedText)!==row.renderedSha256||!integer(receipt.turnStartSeq)||!integer(receipt.assistantSeq)
        ||!integer(receipt.turnEndSeq)||cut.sessionId!==actual.id||cut.parentSessionId!==input.parentSessionId
        ||cut.cut.kind!=='native-fork'||cut.inheritedEventCount!==cut.cut.seedLength
        ||actual.inheritedEventCount!==cut.inheritedEventCount)return unknown()
      if(row.schemaVersion===6)validatePromptTemplateOnlyOpeningIntentV6(row)
      const events=observation?.events??sessionEvents<StoryEvent>(session),
        surfaceNodes=observation?.surfaceNodes??session?.surface?.nodes,
        deleted=observation?.deletedMessageIds??(session?deps.deletedMessageIds(session):[])
      if(!integer(cut.inheritedEventCount)||cut.inheritedEventCount>events.length
        ||!observation&&session?.seq!==undefined&&session.seq!==events.length
        ||sessionRecordPrefixSha256(events,cut.inheritedEventCount)!==cut.childPrefixSha256
        ||cut.childPrefixSha256!==cut.cut.prefixSha256||receipt.turnEndSeq>=cut.inheritedEventCount)return unknown()
      const start=events[receipt.turnStartSeq],assistant=events[receipt.assistantSeq],end=events[receipt.turnEndSeq]
      const expectedMarker={schemaVersion:1,operationId:row.operationId,messageId:row.messageId,
        producer:'dsh-nexttavern',origin:`card-opening:${row.source.importId}`,textSha256:row.renderedSha256}
      const expectedSource={kind:'programmatic',schemaVersion:1,producer:'dsh-nexttavern',
        origin:`card-opening:${row.source.importId}`,operationId:row.operationId}
      const message=assistant?.data?.message
      if(start?.type!=='turn/start'||start.data?.turn!==receipt.turn||!same(programmaticOf(start),expectedMarker)
        ||assistant?.type!=='assistant/message'||assistant.data?.turn!==receipt.turn||assistant.data?.step!==1
        ||!same(assistant.data?.['stream'],[])||message?.id!==row.messageId||message.role!=='assistant'
        ||!same(message.source,expectedSource)||!same(message.content,[{type:'text',text:row.renderedText}])
        ||end?.type!=='turn/end'||end.data?.turn!==receipt.turn||!same(end.data?.reason,{kind:'completed'})
        ||cut.openingEventSeq!==assistant.seq||cut.openingEventSha256!==recordSha256(assistant)
        ||cut.originalMessageVersionSha256!==receipt.messageVersion.eventSha256
        ||receipt.messageVersion.kind!=='original'||receipt.messageVersion.eventSha256!==cut.openingEventSha256
        ||!(start.seq<assistant.seq&&assistant.seq<end.seq))return unknown()
      // The verified opening already accounts for the one allowed match.
      // Detect duplicate identities in the same pass as the event sequence.
      for(let index=0;index<events.length;index++){
        const event=events[index]!
        if(event.seq!==index)return unknown()
        if(event.type==='turn/start'&&index!==receipt.turnStartSeq){
          const marker=programmaticOf(event)
          if(marker?.['operationId']===row.operationId||marker?.['messageId']===row.messageId
            ||index<cut.inheritedEventCount&&event.data?.turn===receipt.turn)return unknown()
        }
        if(event.type==='assistant/message'&&index!==receipt.assistantSeq
          &&(event.data?.message?.id===row.messageId||sourceOf(event)?.['operationId']===row.operationId))return unknown()
      }
      const span=events.slice(start.seq,end.seq+1),stepStarts=span.filter(event=>event.type==='step/start')
      const stepEnds=span.filter(event=>event.type==='step/end'),stepStart=stepStarts[0],stepEnd=stepEnds[0]
      if(span.filter(event=>event.type==='turn/start').length!==1||span.filter(event=>event.type==='turn/end').length!==1
        ||span.filter(event=>event.type==='assistant/message').length!==1||stepStarts.length!==1||stepEnds.length!==1
        ||!stepStart||!stepEnd||stepStart.data?.turn!==receipt.turn||stepEnd.data?.turn!==receipt.turn
        ||stepStart.data?.step!==1||stepEnd.data?.step!==1
        ||!(start.seq<stepStart.seq&&stepStart.seq<assistant.seq&&assistant.seq<stepEnd.seq&&stepEnd.seq<end.seq)
        ||span.some(event=>!['turn/start','step/start','system/message','assistant/message','step/end','turn/end'].includes(event.type))
        ||!Array.isArray(surfaceNodes)||!createSelectedHistoryReader(events,surfaceNodes,observation?.archivedMessage)(assistant.seq)
        ||deps.messageEdits.latest(events,assistant.seq)!==null||deleted.includes(row.messageId)
        ||(observation?!same(observation.deriveEventMessage(assistant),message)
          :session?.deriveEventMessage!==undefined&&!same(session.deriveEventMessage(assistant),message)))return unknown()
      return {status:'committed',receipt}
    }catch{return unknown()}
  }
  return {read,current,verify,readInheritedOpeningSpan}
}
