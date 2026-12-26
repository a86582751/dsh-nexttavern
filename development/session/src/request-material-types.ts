/** Built-in durable request/material vocabulary. Browser-safe validation runs
 * after Session's JSON snapshot. Hash/fold verification is Native-owned; these
 * data references grant neither a current input owner nor replay permission. */
import type {RequestMessage,RequestLocalSamplingV1,RequestSamplingFieldV1,RequestModelPolicyResultV1} from 'dsh-nexttavern-native-llm'
export type NativeLoreRoleV1='system'|'user'|'assistant'
export interface NativeMaterialDataRefV1 {readonly key:string;readonly sha256:string}
export interface NativeMaterialMessageRefV1 {
  readonly seq:number;readonly id:string;readonly role:'system'|'developer'|'user'|'assistant'|'tool';readonly messageSha256:string
}
export interface NativeMaterialInsertionV1 {
  readonly contributionRef:string;readonly sourceSha256:string;readonly renderedText:string;readonly renderedSha256:string
  readonly requestedRole:NativeLoreRoleV1;readonly requestedDepth:number;readonly stableOrder:number
}
export interface NativeMaterialPlacementV1 {
  readonly contributionRef:string;readonly baseIndex:number;readonly protectedPrefixLength:number
  readonly effectiveDepth:number;readonly messageId:string
}
/** Request-only replacement of contiguous plain text. Original Session rows
 * and exact target hashes remain the historical reconstruction base. */
export interface NativeMessageProjectionV1 {
  readonly schemaVersion:1
  readonly encoding:'native-request-message-projection-v1'
  readonly groups:readonly {
    readonly targets:readonly {readonly id:string;readonly messageSha256:string}[]
    readonly role:NativeLoreRoleV1
    readonly renderedText:string
  }[]
  readonly textEdits?:readonly {
    readonly target:{readonly id:string;readonly messageSha256:string}
    readonly blocks:readonly {readonly index:number;readonly text:string}[]
  }[]
}
export interface NativeRequestLocalSamplingV1 extends RequestModelPolicyResultV1 {
  readonly schemaVersion:1
  readonly base:RequestLocalSamplingV1
  readonly omitted?:readonly {readonly field:RequestSamplingFieldV1;readonly reason:'unsupported'|'ignored'}[]
}
/** Last request-text substitutions at Native's resolved transport coordinates.
 * The structure and original sources remain in this same material record. */
export interface NativeMaterialTextOutputV1 {
  readonly messageOrdinal:number
  readonly blockOrdinal:number|null
  readonly text:string
}
export interface NativeMaterialFinalTextProjectionV1 {
  readonly schemaVersion:1
  readonly encoding:'native-request-final-text-projection-v1'
  readonly textOutputs:readonly NativeMaterialTextOutputV1[]
}
export interface NativeRequestMaterialRecordV1 {
  readonly schemaVersion:1
  readonly encoding:'native-request-material-v1'
  readonly turn:number
  readonly step:number
  readonly header:{readonly seq:number;readonly sha256:string}
  readonly snapshot:NativeMaterialDataRefV1
  readonly plan:NativeMaterialDataRefV1
  readonly base:{readonly boundarySeq:number;readonly contentGeneration:number;readonly surfaceNodes:readonly number[];
    readonly messages:readonly NativeMaterialMessageRefV1[];readonly sha256:string}
  readonly delta:{readonly insertions:readonly NativeMaterialInsertionV1[];readonly protectedPrefixLength:number;
    readonly messageProjection?:NativeMessageProjectionV1;readonly requestLocalSampling?:NativeRequestLocalSamplingV1;
    readonly finalTextProjection?:NativeMaterialFinalTextProjectionV1}
  readonly placements:readonly NativeMaterialPlacementV1[]
  readonly outputSha256:string
}
export interface NativeMaterialMessageTextEditV2 {
  readonly blockIndex:number
  readonly replacementText:string
}
export interface NativeMaterialMessageTextProjectionV2 {
  readonly target:{readonly id:string;readonly role:'user'|'assistant';readonly messageSha256:string}
  readonly textEdits:readonly NativeMaterialMessageTextEditV2[]
  readonly projectionSha256:string
}
export interface NativeRequestMaterialRecordV2 extends Omit<NativeRequestMaterialRecordV1,'schemaVersion'|'encoding'|'delta'> {
  readonly schemaVersion:2
  readonly encoding:'native-request-material-v2'
  readonly delta:NativeRequestMaterialRecordV1['delta'] & {
    readonly messageTextProjections:readonly NativeMaterialMessageTextProjectionV2[]
  }
}
export interface NativeRequestMaterialRecordV3 extends Omit<NativeRequestMaterialRecordV1,'schemaVersion'|'encoding'> {
  readonly schemaVersion:3
  readonly encoding:'native-request-material-v3'
  readonly orderedMessages:readonly RequestMessage[]
  readonly owner:{readonly kind:'author-generation';readonly taskId:string;readonly generation:string;
    readonly operationId:string;readonly generationId:string;readonly rootSessionId:string;
    readonly childSessionId:string;readonly messageId:string;readonly planSha256:string}
}
export type NativeRequestMaterialRecord=NativeRequestMaterialRecordV1|NativeRequestMaterialRecordV2|NativeRequestMaterialRecordV3
function fail(subject:string):never {throw Error(`${subject} has invalid required request material`)}
const record=(value:unknown,fields:readonly string[],subject:string):Record<string,unknown>=>{
  if(value===null||typeof value!=='object'||Array.isArray(value)
    ||Object.keys(value).length!==fields.length||Object.keys(value).some(key=>!fields.includes(key)))return fail(subject)
  return value as Record<string,unknown>
}
const integer=(value:unknown,max=Number.MAX_SAFE_INTEGER):value is number=>typeof value==='number'
  &&Number.isSafeInteger(value)&&value>=0&&value<=max&&!Object.is(value,-0)
const identity=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=256
  &&value===value.trim()&&!/[\u0000-\u001f\u007f-\u009f]/.test(value)
const sha=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
// The host can measure a large slot without allocating its entire UTF-8 copy.
// This record reader also runs in browser builds without Node globals.
const utf8Bytes: (text:string)=>number = typeof Buffer==='undefined'
  ? text=>new TextEncoder().encode(text).byteLength : Buffer.byteLength
const list=(value:unknown,max:number,subject:string):unknown[]=>Array.isArray(value)&&value.length<=max?value:fail(subject)
function dataRef(value:unknown,subject:string):void {
  const row=record(value,['key','sha256'],subject)
  if(!identity(row['key'])||!sha(row['sha256']))fail(subject)
}
/** Unknown schema/encoding is a required semantic read failure. It must not
 * be treated as an ignorable event or as an unchanged base request. */
export function validateNativeRequestMaterialDataV1(value:unknown,subject:string):void {
  const version=(value as {schemaVersion?:unknown}|null)?.schemaVersion
  const row=record(value,['schemaVersion','encoding','turn','step','header','snapshot','plan','base','delta','placements','outputSha256',
    ...version===3?['owner','orderedMessages']:[]],subject)
  if(!(version===1&&row['encoding']==='native-request-material-v1'
    ||version===2&&row['encoding']==='native-request-material-v2'
    ||version===3&&row['encoding']==='native-request-material-v3')||!integer(row['turn'])||row['turn']<1
    ||!integer(row['step'])||row['step']<1||!sha(row['outputSha256']))fail(subject)
  dataRef(row['snapshot'],subject);dataRef(row['plan'],subject)
  if(version===3){
    const owner=record(row['owner'],['kind','taskId','generation','operationId','generationId','rootSessionId',
      'childSessionId','messageId','planSha256'],subject)
    if(owner['kind']!=='author-generation'||!sha(owner['planSha256'])
      ||['taskId','generation','operationId','generationId','rootSessionId','childSessionId','messageId'].some(key=>!identity(owner[key])))fail(subject)
    for(const message of list(row['orderedMessages'],4096,subject)){
      if(!message||typeof message!=='object'||!['system','user','assistant'].includes(String((message as {role?:unknown}).role))
        ||!Array.isArray((message as {content?:unknown}).content))fail(subject)
    }
  }
  const header=record(row['header'],['seq','sha256'],subject)
  const base=record(row['base'],['boundarySeq','contentGeneration','surfaceNodes','messages','sha256'],subject)
  if(!integer(base['boundarySeq'],65535)||!integer(base['contentGeneration'])||!sha(base['sha256'])
    ||!integer(header['seq'])||header['seq']>base['boundarySeq']||!sha(header['sha256']))fail(subject)
  const boundarySeq=base['boundarySeq']
  const nodes=list(base['surfaceNodes'],65536,subject)
  if(nodes.some(seq=>!integer(seq)||seq>boundarySeq)||new Set(nodes).size!==nodes.length)fail(subject)
  const messages=list(base['messages'],4096,subject)
  let priorPosition=-1
  const ids=new Set<string>()
  for(const item of messages){const ref=record(item,['seq','id','role','messageSha256'],subject)
    const position=nodes.indexOf(ref['seq'])
    if(!integer(ref['seq'])||position<=priorPosition||!identity(ref['id'])||ids.has(ref['id'])
      ||!['system','developer','user','assistant','tool'].includes(String(ref['role']))||!sha(ref['messageSha256']))fail(subject)
    priorPosition=position;ids.add(ref['id'])}
  const rawDelta=row['delta'] as Record<string,unknown>
  const delta=record(rawDelta,['insertions','protectedPrefixLength',
    ...version===2?['messageTextProjections']:[],
    ...Object.hasOwn(rawDelta,'messageProjection')?['messageProjection']:[],
    ...Object.hasOwn(rawDelta,'requestLocalSampling')?['requestLocalSampling']:[],
    ...Object.hasOwn(rawDelta,'finalTextProjection')?['finalTextProjection']:[]],subject)
  if(delta['finalTextProjection']!==undefined)validateNativeMaterialFinalTextProjectionV1(delta['finalTextProjection'],subject)
  if(delta['messageProjection']!==undefined)validateNativeMessageProjectionV1(delta['messageProjection'],subject)
  if(delta['requestLocalSampling']!==undefined) {
    const value=delta['requestLocalSampling']
    const optional=['omitted','contextLimit','reasoning'].filter(key=>value&&Object.hasOwn(value as object,key))
    const local=record(value,['schemaVersion','base',...optional],subject)
    if(local['schemaVersion']!==1)fail(subject)
    if(local['contextLimit']!==undefined&&(!integer(local['contextLimit'])||local['contextLimit']<1))fail(subject)
    if(local['reasoning']!==undefined&&!['preset','explicit','unsupported'].includes(String(local['reasoning'])))fail(subject)
    if(local['omitted']!==undefined)for(const item of list(local['omitted'],4,subject)){
      const entry=record(item,['field','reason'],subject)
      if(!['topP','topK','frequencyPenalty','presencePenalty'].includes(String(entry['field']))
        ||entry['reason']!=='unsupported'&&entry['reason']!=='ignored')fail(subject)
    }
    const raw=local['base'] as Record<string,unknown>
    const base=record(raw,['temperature','maxTokens','stop','topP','topK','frequencyPenalty','presencePenalty',
      'toolChoice','responseFormat'].filter(key=>Object.hasOwn(raw,key)),subject)
    if(base['temperature']!==undefined&&(typeof base['temperature']!=='number'||!Number.isFinite(base['temperature'])))fail(subject)
    if(base['maxTokens']!==undefined&&(!integer(base['maxTokens'])||base['maxTokens']<1))fail(subject)
    if(base['stop']!==undefined&&list(base['stop'],128,subject).some(value=>typeof value!=='string'))fail(subject)
  }
  if(!integer(delta['protectedPrefixLength'],messages.length))fail(subject)
  if(version===2) {
    const projected=new Set<string>()
    for(const value of list(delta['messageTextProjections'],4096,subject)) {
      const projection=record(value,['target','textEdits','projectionSha256'],subject)
      const target=record(projection['target'],['id','role','messageSha256'],subject)
      if(!identity(target['id'])||projected.has(target['id'])||!['user','assistant'].includes(String(target['role']))
        ||!sha(target['messageSha256'])||!sha(projection['projectionSha256']))fail(subject)
      projected.add(target['id'])
      const edits=list(projection['textEdits'],4096,subject),indices=new Set<number>()
      if(!edits.length)fail(subject)
      for(const value of edits) {
        const edit=record(value,['blockIndex','replacementText'],subject)
        if(!integer(edit['blockIndex'],4095)||indices.has(edit['blockIndex'])||typeof edit['replacementText']!=='string'
          ||!edit['replacementText'].isWellFormed())fail(subject)
        indices.add(edit['blockIndex'])
      }
    }
  }
  const insertions=list(delta['insertions'],128,subject),contributions=new Set<string>(),orders=new Set<number>()
  let bytes=0
  for(const item of insertions){const insertion=record(item,['contributionRef','sourceSha256','renderedText','renderedSha256',
    'requestedRole','requestedDepth','stableOrder'],subject)
    if(!identity(insertion['contributionRef'])||contributions.has(insertion['contributionRef'])
      ||!sha(insertion['sourceSha256'])||!sha(insertion['renderedSha256'])
      ||typeof insertion['renderedText']!=='string'||!insertion['renderedText'].trim()
      ||!insertion['renderedText'].isWellFormed()
      ||!['system','user','assistant'].includes(String(insertion['requestedRole']))
      ||!integer(insertion['requestedDepth'],4096)||!integer(insertion['stableOrder'])||orders.has(insertion['stableOrder']))fail(subject)
    contributions.add(insertion['contributionRef']);orders.add(insertion['stableOrder'])
    bytes+=utf8Bytes(insertion['renderedText'])
    if(bytes>1048576)fail(subject)}
  const placements=list(row['placements'],128,subject)
  if(placements.length!==insertions.length)fail(subject)
  const placed=new Set<string>(),placementIds=new Set<string>()
  for(const item of placements){const placement=record(item,['contributionRef','baseIndex','protectedPrefixLength','effectiveDepth','messageId'],subject)
    if(!identity(placement['contributionRef'])||!contributions.has(placement['contributionRef'])||placed.has(placement['contributionRef'])
      ||!integer(placement['baseIndex'],messages.length)||placement['baseIndex']<delta['protectedPrefixLength']
      ||placement['protectedPrefixLength']!==delta['protectedPrefixLength']
      ||placement['effectiveDepth']!==messages.length-placement['baseIndex']||!identity(placement['messageId'])
      ||ids.has(placement['messageId'])||placementIds.has(placement['messageId']))fail(subject)
    placed.add(placement['contributionRef']);placementIds.add(placement['messageId'])}
}

export function validateNativeMessageProjectionV1(value:unknown,subject:string):void {
  const projection=record(value,['schemaVersion','encoding','groups',
    ...value!==null&&typeof value==='object'&&Object.hasOwn(value,'textEdits')?['textEdits']:[]],subject)
  if(projection['schemaVersion']!==1||projection['encoding']!=='native-request-message-projection-v1')fail(subject)
  const ids=new Set<string>()
  let bytes=0
  for(const item of list(projection['groups'],4096,subject)) {
    const group=record(item,['targets','role','renderedText'],subject)
    const targets=list(group['targets'],4096,subject)
    if(!targets.length||!['system','user','assistant'].includes(String(group['role']))
      ||typeof group['renderedText']!=='string'||!group['renderedText'].isWellFormed())fail(subject)
    bytes+=utf8Bytes(group['renderedText'])
    if(bytes>4194304)fail(subject)
    for(const value of targets) {
      const target=record(value,['id','messageSha256'],subject)
      if(!identity(target['id'])||!sha(target['messageSha256'])||ids.has(target['id']))fail(subject)
      ids.add(target['id'])
    }
  }
  if(projection['textEdits']!==undefined)for(const value of list(projection['textEdits'],4096,subject)) {
    const edit=record(value,['target','blocks'],subject),target=record(edit['target'],['id','messageSha256'],subject)
    if(!identity(target['id'])||!sha(target['messageSha256'])||ids.has(target['id']))fail(subject)
    ids.add(target['id'])
    const indexes=new Set<number>()
    for(const value of list(edit['blocks'],4096,subject)) {
      const block=record(value,['index','text'],subject)
      if(!integer(block['index'])||indexes.has(block['index'])||typeof block['text']!=='string'||!block['text'].isWellFormed())fail(subject)
      indexes.add(block['index'])
      bytes+=utf8Bytes(block['text'])
      if(bytes>4194304)fail(subject)
    }
  }
}

export function validateNativeMaterialFinalTextProjectionV1(value:unknown,subject:string):void {
  const projection=record(value,['schemaVersion','encoding','textOutputs'],subject)
  if(projection['schemaVersion']!==1||projection['encoding']!=='native-request-final-text-projection-v1')fail(subject)
  let priorMessage=-1,priorBlock=-1,bytes=0
  for(const value of list(projection['textOutputs'],131072,subject)) {
    const output=record(value,['messageOrdinal','blockOrdinal','text'],subject)
    const message=output['messageOrdinal'],block=output['blockOrdinal']
    if(!integer(message,4351)||block!==null&&!integer(block,4095)||typeof output['text']!=='string'
      ||!output['text'].isWellFormed()||message<priorMessage
      ||message===priorMessage&&(block===null||priorBlock<0||block<=priorBlock))fail(subject)
    priorMessage=message;priorBlock=block===null?-1:block as number
    bytes+=utf8Bytes(output['text'])
    if(bytes>16777216)fail(subject)
  }
}
