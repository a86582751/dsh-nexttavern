import {withTavernLock} from './tavern-task-support.js'
import type {TavernSourceRenderCatalogV1} from './tavern-source-render-catalog.mjs'
import type {captureRoleplayTavernPromptSourceDataV1} from './roleplay-tavern-prompt-source.js'

export type MvuAnalysisMode='inline'|'extra'
export interface MvuAnalysisPlayerInputV1 {
  readonly id:string
  readonly messageSha256:string
  readonly text:string
}
export interface MvuAnalysisSourceBasisV1 {
  readonly sourceSha256:string
  readonly editsSha256:string
  readonly lorePlanSha256:string
  readonly originalAuthorSha256:string
  readonly communityFingerprint:string|null
}
export const mvuAnalysisStoryText=(text:string)=>text.replace(/<UpdateVariable>[\s\S]*?<\/UpdateVariable>/gi,'')
type CapturedSource=Extract<ReturnType<typeof captureRoleplayTavernPromptSourceDataV1>,{kind:'captured-data'}>
const updateLabel=/\[mvu_update\]/i,plotLabel=/\[mvu_plot\]/i
function primaryBook(captured:CapturedSource,catalog:TavernSourceRenderCatalogV1) {
  const plan=catalog.plan,primaryAddress=captured.bookContext?.primary?.address.bookId
  return plan.boundBooks
    ?plan.boundBooks.find(book=>book.plan.source.encoding==='author-worldbook-source-reference-v1'
      &&book.plan.source.bookId===primaryAddress)?.plan.bookId
    :captured.source.original.primary.binding==='proven-absence'?undefined:plan.bookId
}
const entryComment=({raw}:TavernSourceRenderCatalogV1['entries'][number])=>typeof raw?.comment==='string'?raw.comment:''

/** Only a tagged entry in the current primary book establishes capability.
 * Enabled and lookup state remain the lore evaluator's responsibility. */
export function hasMvuAnalysisLore(captured:CapturedSource,catalog:TavernSourceRenderCatalogV1):boolean {
  const primary=primaryBook(captured,catalog)
  return primary!==undefined&&catalog.entries.some(row=>{
    if(row.bookId!==primary)return false
    const comment=entryComment(row)
    return updateLabel.test(comment)||plotLabel.test(comment)
  })
}
export function mvuAnalysisLorePartition(captured:CapturedSource,catalog:TavernSourceRenderCatalogV1) {
  const primary=primaryBook(captured,catalog)
  if(primary===undefined)return
  const supported=new Set<string>(),byEntry=catalog.entries.map(row=>{
    const {entry,bookId}=row,comment=entryComment(row)
    const update=updateLabel.test(comment),plot=plotLabel.test(comment)
    if(update||plot)supported.add(bookId)
    return {id:entry.entryId,bookId,update,plot}
  })
  if(!supported.has(primary))return
  return {
    narrativeExcluded:byEntry.filter(entry=>entry.update&&!entry.plot).map(entry=>entry.id),
    analysisExcluded:byEntry.filter(entry=>!supported.has(entry.bookId)||entry.plot&&!entry.update).map(entry=>entry.id),
  }
}
interface AnalysisRecord {
  readonly schemaVersion:1
  readonly revision:number
  readonly mode:MvuAnalysisMode
}
const defaultRecord:AnalysisRecord=Object.freeze({schemaVersion:1,revision:0,mode:'inline'})

interface Dependencies {
  table:{get(key:string):unknown;put(key:string,value:AnalysisRecord):PromiseLike<unknown>}
  rootOf(sessionId:string):string
  availability(sessionId:string):Promise<{available:true}|{available:false;reason:string}>
}

function isMode(value:unknown):value is MvuAnalysisMode {
  return value==='inline'||value==='extra'
}

/** Conversation preferences apply when the next player work is admitted. */
export function createRoleplayMvuAnalysis({table,rootOf,availability}:Dependencies) {
  const key=(sessionId:string)=>`${rootOf(sessionId)}__mvu-analysis`
  function record(address:string):AnalysisRecord {
    const value=table.get(address) as Partial<AnalysisRecord>|undefined
    if(value===undefined)return defaultRecord
    if(value?.schemaVersion!==1||!Number.isSafeInteger(value.revision)||value.revision!<1||!isMode(value.mode))
      throw Error('MVU 解析设置损坏')
    return value as AnalysisRecord
  }
  return {
    mode(sessionId:string):MvuAnalysisMode {return record(key(sessionId)).mode},
    async read(sessionId:string) {
      const capability=await availability(sessionId).catch(()=>({
        available:false as const,reason:'当前卡片的 MVU 来源暂时不可用'}))
      const {mode,revision}=record(key(sessionId))
      return {ok:true as const,mode,revision,...capability}
    },
    async save(sessionId:string,mode:unknown,expectedRevision:unknown) {
      if(!isMode(mode)||!Number.isSafeInteger(expectedRevision))throw Error('请指定 MVU 解析方式和设置版本')
      const address=key(sessionId)
      await withTavernLock(table,address,async()=>{
        const prior=record(address)
        if(prior.revision!==expectedRevision)throw Error('MVU 解析设置已更新，请刷新后重试')
        if(prior.mode!==mode)await table.put(address,{schemaVersion:1,revision:prior.revision+1,mode})
      })
    },
  }
}
