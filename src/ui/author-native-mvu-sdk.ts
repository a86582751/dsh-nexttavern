import {AUTHOR_NATIVE_MVU_HOOK_EVENTS} from '../core/author-native-mvu-hook-types.js'
import type {AuthorNativeSnapshotDataV1} from '../core/author-native-helper-types.js'
import type {MvuPlayerEditExpected,MvuMessageTargetV1,MvuPlayerEditResponse}
  from '../core/roleplay-mvu-player-types.js'
import type {MvuJsonObject} from '../core/tavern-mvu-initvar.js'

export type AuthorNativeMvuWriteV1 = {
  readonly expected:MvuPlayerEditExpected
  readonly target?:MvuMessageTargetV1
} & ({readonly action:'replace-envelope';readonly envelope:MvuJsonObject}
    |{readonly action:'replace-values';readonly values:MvuJsonObject})
type Message = AuthorNativeSnapshotDataV1['messages'][number]
interface MvuReadBasis {
  readonly readScope:string
  readonly numerical:AuthorNativeSnapshotDataV1['numerical']
}
type MvuRealmWriteReply = MvuPlayerEditResponse & {readonly readBasis?:MvuReadBasis;readonly notify?:()=>Promise<void>}
interface MessageDraft {
  readonly generation:string
  readonly target:MvuMessageTargetV1
  basis:MvuReadBasis|undefined
  values:MvuJsonObject
  revision:number
  tail:Promise<void>
  waiting?:{proposal:{values:MvuJsonObject};done:Promise<void>}
  failed?:true
}

/** Serialized into both native realms. A cloned MVU DTO keeps the last
 * explicit read for its actual target; display broadcasts never promote it.
 * The numerical owner publishes the complete replacement at that read cut. */
export function createAuthorNativeMvuApi(options:{
  snapshot():AuthorNativeSnapshotDataV1
  readScope():string
  variables(options:unknown):unknown
  messageDrafts?:boolean
  parse?(message:string,oldData:MvuJsonObject):Promise<MvuJsonObject>
  replace(value:AuthorNativeMvuWriteV1,readScope:string):Promise<MvuRealmWriteReply>
},hookEvents:typeof AUTHOR_NATIVE_MVU_HOOK_EVENTS=AUTHOR_NATIVE_MVU_HOOK_EVENTS) {
  const retained=new WeakMap<object,MvuReadBasis>(),reads=new Map<string,MvuReadBasis>()
  let messageReadKey:string|undefined
  let draft:MessageDraft|undefined
  const targetForMessage=(row:Message):MvuMessageTargetV1|undefined=>row.nativeSeq===null?undefined:{kind:'message',
    ownerSessionId:row.ownerSessionId,nativeSeq:row.nativeSeq,messageId:row.messageId,messageVersionSha256:row.messageVersionSha256}
  function selection(input:any={type:'chat'}) {
    const snapshot=options.snapshot(),type=input.type??'chat'
    if(type==='chat') {
      return {key:'chat',scope:'chat' as const,target:undefined}
    }
    if(type!=='message')throw Error('AUTHOR_NATIVE_MVU_REPLACEMENT_UNSUPPORTED')
    const id=input.message_id,rows=snapshot.messages,
      row=id===undefined||id==='latest'?rows.findLast(row=>(row.role as string)!=='system')
        :rows[id<0?rows.length+id:id]
    if(!row)throw Error('AUTHOR_NATIVE_MVU_MESSAGE_UNAVAILABLE')
    const target=targetForMessage(row)
    return {key:JSON.stringify([row.ownerSessionId,row.nativeSeq,row.messageId,row.messageVersionSha256]),
      scope:'message' as const,target}
  }
  function read(input:any={type:'chat'}) {
    if(input.type&&input.type!=='chat'&&input.type!=='message')return options.variables(input)
    const selected=selection(input),data=options.variables(input),
      basis:MvuReadBasis={readScope:options.readScope(),numerical:options.snapshot().numerical}
    const numerical=basis.numerical,carrier=numerical.kind==='ready'||numerical.kind==='schema-ready'
      ?numerical.currentMessageCarrier:undefined
    if(selected.scope==='chat'||selected.target&&same(selected.target,carrier)) {
      // Historical messages are readable but have no write target. Retain only
      // chat and the owner's current message basis, not one snapshot per turn.
      if(selected.scope==='message') {
        if(messageReadKey&&messageReadKey!==selected.key)reads.delete(messageReadKey)
        messageReadKey=selected.key
      }
      reads.set(selected.key,basis)
    }
    retained.set(data as object,basis)
    return data
  }
  const same=(left:unknown,right:unknown):boolean=>{
    if(left===right)return true
    if(!left||!right||typeof left!=='object'||typeof right!=='object')return false
    if(Array.isArray(left)!==Array.isArray(right))return false
    const record=left as Record<string,unknown>,other=right as Record<string,unknown>
    const keys=Object.keys(record).filter(key=>record[key]!==undefined)
    return keys.length===Object.keys(other).filter(key=>other[key]!==undefined).length
      &&keys.every(key=>Object.hasOwn(other,key)&&same(record[key],other[key]))
  }
  const publish=async(operation:AuthorNativeMvuWriteV1,readScope:string):Promise<MvuRealmWriteReply>=>{
    const result=await options.replace(operation,readScope)
    if(!result.ok||result.operation?.outcome==='refused'||result.operation?.outcome==='unknown')
      throw Error(result.code??result.operation?.refusalCode??'AUTHOR_NATIVE_MVU_REPLACEMENT_REFUSED')
    return result
  }
  const save=async(operation:AuthorNativeMvuWriteV1,readScope:string):Promise<void>=>{
    const result=await publish(operation,readScope)
    await result.notify?.()
  }
  function draftForTarget(target:MvuMessageTargetV1|undefined):MessageDraft|undefined {
    return draft&&!draft.failed&&target&&draft.generation===options.snapshot().generation&&same(draft.target,target)
      ?draft:undefined
  }
  function draftBasis(lane:MessageDraft) {
    const {generation,numerical}=options.snapshot(),previous=lane.basis
    if(generation===lane.generation&&previous?.numerical.kind==='schema-ready'
      &&options.readScope()===previous.readScope&&numerical.kind==='schema-ready'
      &&same(numerical.currentMessageCarrier,lane.target)&&same(numerical.expected,previous.numerical.expected))
      return {readScope:previous.readScope,numerical:previous.numerical}
  }
  function queueMessageValues(target:MvuMessageTargetV1,basis:MvuReadBasis,values:MvuJsonObject):Promise<void> {
    // This projection supplies immediate reads inside this realm while the
    // numerical owner still commits against its exact last acknowledged basis.
    const next=structuredClone(values),lane:MessageDraft=draftForTarget(target)??{
      target,generation:options.snapshot().generation,basis,values:next,revision:0,tail:Promise.resolve(),
    }
    draft=lane;lane.values=next;lane.revision++
    // A complete replacement can supersede an edit still waiting in this
    // realm. Once sent, the proposal and its exact receipt remain independent.
    if(lane.waiting) {
      lane.waiting.proposal.values=next
      return lane.waiting.done
    }
    const proposal={values:next}
    const commit=lane.tail.then(async()=>{
      lane.waiting=undefined
      const previous=draftBasis(lane)
      if(!previous)throw Error('AUTHOR_NATIVE_READ_BASIS_CHANGED')
      const reply=await publish({action:'replace-values',values:proposal.values,expected:previous.numerical.expected,target},previous.readScope)
      lane.basis=reply.readBasis
      return reply
    })
    const tail=commit.then(()=>{},error=>{lane.failed=true;throw error})
    lane.tail=tail
    const release=()=>{if(draft===lane&&lane.tail===tail)draft=undefined}
    void tail.then(release,release)
    // A notification can itself authorize and await another write. Dispatch
    // after the confirmed basis has moved forward and released this commit.
    const done=commit.then(async reply=>{await reply.notify?.()})
    lane.waiting={proposal,done}
    return done
  }
  const replaceAtBasis=(envelope:MvuJsonObject,selected:{scope:'chat'|'message';target?:MvuMessageTargetV1},
    basis:MvuReadBasis):Promise<void>=>{
    if(selected.scope==='message'&&!selected.target)throw Error('AUTHOR_NATIVE_MVU_MESSAGE_UNAVAILABLE')
    if(basis.numerical.kind!=='ready'&&basis.numerical.kind!=='schema-ready')
      throw Error('AUTHOR_NATIVE_MVU_NOT_READY')
    return save({action:'replace-envelope',envelope,expected:basis.numerical.expected,
      ...selected.target?{target:selected.target}:{}},basis.readScope)
  }
  const api={events:{VARIABLE_INITIALIZED:hookEvents['initialized'],
    VARIABLE_UPDATE_STARTED:hookEvents['update-started'],COMMAND_PARSED:hookEvents['command-parsed'],
    COMMAND_PARSED_FOR_ZOD:hookEvents['command-parsed-for-zod'],COMMAND_PARSED_ENDED_FOR_ZOD:hookEvents['command-parsed-ended-for-zod'],
    VARIABLE_UPDATE_ENDED_FOR_ZOD:hookEvents['update-ended-for-zod'],
    SINGLE_VARIABLE_UPDATED:hookEvents['single-variable-updated'],VARIABLE_UPDATE_ENDED:hookEvents['update-ended'],
    BEFORE_MESSAGE_UPDATE:hookEvents['before-message-update']},
    getMvuData:read,
    async parseMessage(message:string,oldData:MvuJsonObject):Promise<MvuJsonObject> {
      if(!options.parse)throw Error('AUTHOR_NATIVE_MVU_TRIAL_UNAVAILABLE')
      return options.parse(message,oldData)
    },
    async replaceMvuData(data:any,input:any={type:'chat'}):Promise<void> {
      const selected=selection(input)
      const basis=retained.get(data)??reads.get(selected.key)??{
        readScope:options.readScope(),numerical:options.snapshot().numerical}
      await replaceAtBasis(data,selected,basis)
    },
    /** The envelope owner replaces chat context together with the numbers. */
    captureChatVariableReplacement() {
      const snapshot=options.snapshot(),chat=snapshot.scopeFrame.scopes.chat
      const previousStatData=chat?.kind==='available'?chat.variables.stat_data:undefined
      const basis={readScope:options.readScope(),numerical:snapshot.numerical}
      return (next:MvuJsonObject):false|Promise<void>=>same(previousStatData,next.stat_data)
        ?false:replaceAtBasis(next,{scope:'chat'},basis)
    },
    /** The current schema floor uses its numeric owner. Keep ordinary or mixed
     * updates on their original path to avoid duplicating message fields in chat. */
    captureMessageVariableReplacement(message:Message|undefined,previous:MvuJsonObject) {
      const numerical=options.snapshot().numerical,target=message&&targetForMessage(message)
      if(numerical.kind!=='schema-ready'||!target||!same(target,numerical.currentMessageCarrier))return
      const readScope=options.readScope(),prior=draftForTarget(target),priorRevision=prior?.revision
      return (next:MvuJsonObject):false|Promise<void>=>{
        const values=next.stat_data
        if(!values||typeof values!=='object'||Array.isArray(values))return false
        const {stat_data:_old,...ordinary}=previous,{stat_data:_new,...nextOrdinary}=next
        if(!same(ordinary,nextOrdinary))return false
        const pending=draftForTarget(target)
        if(pending!==prior||pending?.revision!==priorRevision||options.readScope()!==readScope||pending&&!draftBasis(pending))
          throw Error('AUTHOR_NATIVE_READ_BASIS_CHANGED')
        if(same(previous.stat_data,values))return pending?.tail??false
        if(options.messageDrafts===false)return save({action:'replace-values',values,expected:numerical.expected,target},readScope)
        if(pending&&same(pending.values,values))return pending.tail
        return queueMessageValues(target,{numerical,readScope},values)
      }
    },
    projectMessageVariables(message:Message|undefined,values:MvuJsonObject):MvuJsonObject {
      const pending=draftForTarget(message&&targetForMessage(message))
      return pending&&draftBasis(pending)?{...values,stat_data:pending.values}:values
    },
    async awaitMessageVariableWrites():Promise<void> {
      while(draft)await draft.tail
    }}
  return api
}
