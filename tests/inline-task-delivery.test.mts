import {after as afterNativeDependencies} from 'node:test'
import {installOwnedNativeTestDependencies} from './plugin-owned-packages-fixture.mts'
import assert from 'node:assert/strict'

const removeOwnedNativeDependencies=await installOwnedNativeTestDependencies(['session'])
afterNativeDependencies(removeOwnedNativeDependencies)
const { inlineTaskInstruction, inlineTaskMessages, taskPhaseMessage, awaitTaskAdmissions, InlinePending, tavernTaskToolBoundary }=await import('../lib/core/tavern-tasks.js')
const {maintenancePrompt,maintenanceTaskInputs,unansweredInlineReminder,inlineTaskDelivery,inlineTaskEnvelope}=await import('../lib/core/tavern-task-context.js')
type DeliveredTask={id:string;completeSource?:boolean;input?:unknown;readWith?:string;totalChars?:number}
const delivered=(text:string)=>inlineTaskEnvelope(text) as DeliveredTask[]
{
 const admitted=[]
 const first=Promise.resolve().then(()=>{admitted.push('first');throw new InlinePending('first')})
 const second=new Promise((_,reject)=>setTimeout(()=>{admitted.push('second');reject(new InlinePending('second'))},10))
 await assert.rejects(awaitTaskAdmissions([first,second]),error=>error.code==='TAVERN_INLINE_PENDING')
 assert.deepEqual(admitted,['first','second'],'all same-phase task records exist before yielding to the main loop')
 assert.deepEqual(await awaitTaskAdmissions([Promise.resolve(1),Promise.resolve(2)]),[1,2])
}

const job=(id,input,extra={})=>({schemaVersion:1,id,generation:`g-${id}`,kind:'memory',branchId:'s',sessionId:'s',sourceHash:'sha',execution:'inline',status:'queued',input,...extra})
{
 const body='VISIBLE-STORY '.repeat(100),core='RESIDENT-CORE '.repeat(100),old='ARCHIVED-UNSEEN '.repeat(100)
 const make=(kind,context)=>{const {user,promptContext}=maintenancePrompt(context,kind+' instructions\n','\nreturn '+kind);return job(kind,{system:kind,user,format:'json'},{kind,promptContext})}
 const jobs=[make('status',{story:{text:body},core,old,template:'STATUS-ONLY'}),make('decision',{narrative:body,core,action:'DECISION-ONLY'})]
 const before=structuredClone(jobs)
 const resident=[{name:'本轮正文 seq=9',text:body},{name:'roleplay:rules',text:core}]
 const text=inlineTaskInstruction(jobs,{sessionId:'s',resident})
 assert.ok(!text.includes(body)&&!text.includes(core),'main loop reuses verified resident text')
 assert.ok(text.includes(old),'old evidence outside the current request remains complete')
 assert.ok(text.includes('STATUS-ONLY')&&text.includes('DECISION-ONLY'))
 assert.ok(text.includes('currentContextRef')&&text.includes('seq=9'))
 const fallback=inlineTaskInstruction(jobs,{sessionId:'s'})
 assert.equal(fallback.split(body).length-1,1,'without resident proof, include full common source once')
 assert.equal(fallback.split(core).length-1,1)
 assert.deepEqual(jobs,before,'transport must not mutate durable source')
 for(const invalid of [{...jobs[0].promptContext,schemaVersion:99},{...jobs[0].promptContext,context:{fake:'WRONG'}}]){
  const restored={...jobs[0],promptContext:invalid}
  assert.deepEqual(maintenanceTaskInputs([restored],resident).inputs[0],jobs[0].input,'invalid metadata falls back to the full input')
 }
 const bounded=inlineTaskInstruction(jobs,{sessionId:'s',resident,maxChars:1})
 assert.ok(!bounded.includes(body)&&!bounded.includes(old),'oversized inputs use paginated reads, never partial sources')
}
{
 const prior='VISIBLE-EARLIER '.repeat(96),evicted='COMPACTED-ONLY '.repeat(96),last='ACCEPTED-STORY '.repeat(88)
 const entries=[
  {seq:1,role:'assistant',text:evicted},{seq:8,role:'user',text:'Wait.'},{seq:9,role:'assistant',text:prior},
  {seq:12,role:'user',text:'Open the door.'},{seq:13,role:'assistant',text:last},
 ]
 const {user,promptContext}=maintenancePrompt({selectedStorySinceStatus:entries},'status\n','\nend')
 const task=job('status',{system:'status',user},{kind:'status',promptContext}),before=structuredClone(task)
 const resident=[{name:'本轮正文 seq=13',text:last}]
 const read=(text=prior)=>()=>[{seq:9,kind:'assistant',text},{seq:13,kind:'assistant',text:last}]
 const send=(statusStory?,maxChars?)=>inlineTaskDelivery([task],{resident,statusStory,maxChars}).instruction
 const compact=send(read()),plain=send()
 assert.ok(compact.includes(evicted)&&!compact.includes(prior)&&!compact.includes(last))
 assert.ok(compact.includes('Open the door.')&&compact.includes('Wait.'))
 const context=JSON.parse((delivered(compact)[0].input as {user:string}).user.split('\n').find(line=>line.startsWith('{'))!)
 assert.deepEqual(context.selectedStorySinceStatus.map(row=>[row.seq,row.role]),entries.map(row=>[row.seq,row.role]))
 assert.match(context.selectedStorySinceStatus[2].text.currentContextRef,/倒数第 1 条/)
 assert.deepEqual(send(read('A revised version.')),plain,'an edited body does not stand in for the original')
 const edited=read()()
 edited[1].text='The lamp was never lit.'
 assert.deepEqual(send(()=>edited),plain,'the visible reply must anchor the same frozen sequence')
 assert.ok(plain.includes(evicted)&&plain.includes(prior))
 assert.equal(delivered(send(read(),plain.length-prior.length/2))[0].completeSource,true)
 assert.equal(delivered(send(undefined,plain.length-prior.length/2))[0].readWith,'rp_task_read')
 assert.deepEqual(task,before,'independent reads and restarts still have the full task')
}
{
 const shared='🔥 空白也属于作者资料 '.repeat(40)
 const different=shared.trimEnd()+'!'
 const group='开场🔖\n'+shared+'\n结尾'
 const currentValues={inventory:['FROZEN-BASE-ONLY'],currency:34}
 const {user,promptContext}=maintenancePrompt({
  authorGroups:[{id:'roleplay:community-preset',text:group}],
  finalLore:[{entryId:'a',text:shared},{entryId:'b',text:different},{entryId:'c',text:'  '},{entryId:'d',text:'  '}],
  currentValues,completedStory:'accepted'
 },'before\n','\nafter','schema-maintenance')
 promptContext.stateSnapshotSha256='frozen'
 const task=job('numeric',{system:'update',user,taskStage:'schema-maintenance-v2'},{kind:'schema-maintenance',promptContext})
 const before=structuredClone(task)
 const request=(basis?:string)=>inlineTaskInstruction([task],{numericalSnapshot:()=>basis})
 const read=(wire:string)=>{
  const input=delivered(wire)[0].input as {user:string}
  return JSON.parse(input.user.split('\n').find(line=>line.startsWith('{'))!)
 }
 const sent=read(request('frozen'))
 assert.equal(sent.authorGroups[0].text,group)
 assert.equal(sent.finalLore.length,4)
 assert.deepEqual(sent.finalLore.slice(2),[{text:'  '},{text:'  '}],'retain duplicate whitespace in order')
 assert.ok(sent.finalLore.every(entry=>!('entryId' in entry)),'the inline proposal needs no private source IDs')
 const [,from,to]=sent.finalLore[0].text.currentContextRef.match(/authorGroups\[0\].*\[(\d+),(\d+)\)/)
 assert.equal(sent.authorGroups[0].text.slice(+from,+to),shared)
 assert.equal(sent.finalLore[1].text,different,'a similar rendering is its own source')
 assert.match(sent.currentValues.currentContextRef,/原生数值.*values/)
 assert.deepEqual(read(request('edited')).currentValues,currentValues)
 assert.deepEqual(read(request()).currentValues,currentValues)
 assert.deepEqual(task,before,'spawn, reads and retries still have the full original input')
 const legacy={...task,input:{...task.input,taskStage:'schema-maintenance-v1'}}
 assert.deepEqual(delivered(inlineTaskInstruction([legacy],{numericalSnapshot:()=>'frozen'}))[0].input,legacy.input)
 const [page]=delivered(inlineTaskInstruction([task],{numericalSnapshot:()=>'frozen',maxChars:1}))
 assert.equal(page.readWith,'rp_task_read')
 assert.equal(page.totalChars,JSON.stringify(task.input).length)
}
{
 // The long source fits as one task when the current Story is referenced,
 // but its raw input and the extra reference frame do not fit.
 const story='read clock exactly. '.repeat(200)
 const field='A'.repeat(123900),text='B'.repeat(3200)
 const {user,promptContext}=maintenancePrompt({authorGroups:[{id:'fixed',text:field}],
  finalLore:[{entryId:'ordinary',text}],currentValues:{hp:7},completedStory:story},
  'before','after','schema-maintenance')
 const work=job('near-budget',{user,taskStage:'schema-maintenance-v2'},{
  kind:'schema-maintenance',promptContext:{...promptContext,stateSnapshotSha256:'base',recurringLore:[0]}})
 const resident=[{name:'本轮正文 seq=9',text:story}]
 const options={sessionId:'s',resident}
 const plain=inlineTaskInstruction([work],options)
 assert.equal(delivered(plain)[0].completeSource,true)
 const offered=inlineTaskInstruction([work],{...options,numericalSnapshot:()=>'base'})
 assert.equal(delivered(offered)[0].completeSource,true,'the new frame cannot force a separate read')
 assert.ok(offered.includes(field)&&offered.includes(text)&&!offered.includes(story))
 assert.ok(!offered.includes('entryId'),'keep the ordered projection on the tight inline path')
 const marked={...work,promptContext:{...work.promptContext,literalPrompts:[0]}}
 const restored=inlineTaskInstruction([marked],{...options,numericalSnapshot:()=>'base'})
 assert.equal(delivered(restored)[0].completeSource,true,'the literal prompt also fits without its extra frame')
 assert.ok(restored.includes(field)&&restored.includes(text)&&!restored.includes('presetPrompts['))
 const large={hp:7,detail:'V'.repeat(3200)}
 const variant=maintenancePrompt({...(promptContext.context as Record<string,unknown>),currentValues:large},'before','after','schema-maintenance')
 const bulky=job('near-budget-values',{user:variant.user,taskStage:'schema-maintenance-v2'},{
  kind:'schema-maintenance',promptContext:{...variant.promptContext,stateSnapshotSha256:'base',recurringLore:[0]}})
 const same=inlineTaskInstruction([bulky],{...options,numericalSnapshot:()=>'base'})
 assert.equal(delivered(same)[0].completeSource,true,'keep a valid numeric reference if only the extra frame exceeded the budget')
 assert.ok(same.includes('本轮原生数值状态完整 JSON')&&same.includes(text)&&!same.includes(large.detail))
 assert.equal(delivered(inlineTaskInstruction([bulky],{...options,numericalSnapshot:()=>'edited'}))[0].readWith,
  'rp_task_read','an edited anchor cannot make the original input fit')
}
{
 const finalLore=Array.from({length:20},(_,i)=>({entryId:'entry-'+i,text:'段落'+i+'。'.repeat(150)}))
 const {user,promptContext}=maintenancePrompt({authorGroups:[],finalLore,currentValues:{hp:8}},
  'before','after','schema-maintenance')
 const work=job('short-entries',{user,taskStage:'schema-maintenance-v2'},
  {kind:'schema-maintenance',promptContext:{...promptContext,recurringLore:finalLore.map((_,index)=>index)}})
 const text=inlineTaskInstruction([work],{numericalSnapshot:()=>undefined})
 const library=JSON.parse(text.split('\n').find(line=>line.startsWith('{"worldbook":'))!)
 assert.deepEqual(library.worldbook,finalLore.map(entry=>entry.text))
 assert.ok(!JSON.stringify(delivered(text)[0].input).includes(finalLore[0].text))
}
{
 const keywordOnly=(size:number)=>{
  const text='南'.repeat(size)
  const {user,promptContext}=maintenancePrompt({authorGroups:[],finalLore:[{entryId:'source',text}]},
    'before','after','schema-maintenance')
  const work=job('keyword-only',{user,taskStage:'schema-maintenance-v2'},
    {kind:'schema-maintenance',promptContext:{...promptContext,recurringLore:[0],recurringKeywordStart:0}})
  return inlineTaskDelivery([work],{numericalSnapshot:()=>undefined})
 }
 const single=keywordOnly(2400)
 assert.ok(single.worldbook?.includes('南'.repeat(2400)))
 assert.ok(!single.worldbook.includes('"worldbook":[]'),'a standalone supplement needs no empty base')
 assert.ok(single.instruction.includes('keywordLore[0]'))
 const small=keywordOnly(2048)
 assert.equal(small.worldbook,undefined,'the reference must still save enough characters')
 assert.ok(small.instruction.includes('南'.repeat(2048)))
}
{
 const tiny='窗下有一封信。'.repeat(7)
 const piece='冬夜 🌾 '.repeat(460),short='晚钟与雪松。'.repeat(22),section='「本轮」'+piece+'\n'+short+'\n'+tiny
 const {user,promptContext}=maintenancePrompt({authorGroups:[{id:'roleplay:community-preset',text:section}],
  finalLore:[{entryId:'a',text:piece},{entryId:'b',text:short},{entryId:'c',text:tiny}],currentValues:{hp:4}},'before','after','schema-maintenance')
 const work=job('section',{user,taskStage:'schema-maintenance-v2'},
  {kind:'schema-maintenance',promptContext:{...promptContext,recurringLore:[0,1,2],recurringCommunity:true}})
 const plain=inlineTaskInstruction([work])
 const shared=inlineTaskInstruction([work],{numericalSnapshot:()=>undefined})
 const library=JSON.parse(shared.split('\n').find(line=>line.startsWith('{"worldbook":'))!)
 assert.equal(library.communityPreset,section)
 const wire=JSON.parse((delivered(shared)[0].input as {user:string}).user.split('\n').find(l=>l.startsWith('{'))!)
 assert.equal(wire.authorGroups[0].text.currentContextRef,'本轮维护资料 communityPreset')
 assert.match(wire.finalLore[0].text.currentContextRef,/本轮维护资料 communityPreset /)
 assert.match(wire.finalLore[1].text.currentContextRef,/本轮维护资料 communityPreset /)
 assert.equal(wire.finalLore[2].text,tiny)
 assert.deepEqual(library.worldbook,[])
 assert.equal(shared.split('晚钟与雪松').length-1,22)
 assert.equal(shared.split('冬夜').length-1,460)
 assert.ok(plain.includes('冬夜'))
 assert.equal(work.input.user,user)
 const low=inlineTaskInstruction([work],{numericalSnapshot:()=>undefined,maxChars:1})
 assert.equal(delivered(low)[0].readWith,'rp_task_read')
 assert.doesNotMatch(low,/冬夜|本轮维护资料 communityPreset/)
}
{
 const left='最初的参考段。🏮'.repeat(340),right='后续的常驻段。'.repeat(43)
 const extra='COLD_NOTICE '+ '本次巡查多一条记录。'.repeat(15)
 const current=(notice:string,head='最初',tail=right,separator='\n',outside='')=>{
  const section=head+'\n'+[left,notice,tail].filter(Boolean).join(separator)
  const raw=[left,tail,outside,notice].filter(Boolean).map((text,index)=>({entryId:'k'+index,text}))
  const {user,promptContext}=maintenancePrompt({authorGroups:[{id:'roleplay:community-preset',text:section}],
    finalLore:raw,currentValues:{hp:4}},'before','after','schema-maintenance')
  const make=(stable:boolean)=>job('shift',{user,taskStage:'schema-maintenance-v2'},
   {kind:'schema-maintenance',promptContext:{...promptContext,recurringLore:outside?[0,1,2]:[0,1],...stable?{recurringCommunity:true}:{}}})
  return {make,section,raw,user}
 }
 const send=(record:ReturnType<typeof current>,stable=false,previous?:string,maxChars?:number)=>{
  const work=record.make(stable)
  const result=inlineTaskDelivery([work],{numericalSnapshot:()=>undefined,previousWorldbook:()=>previous,maxChars})
  assert.equal(work.input.user,record.user,'standalone reads keep the original input')
  assert.deepEqual(work.promptContext.context.finalLore,record.raw)
  return result
 }
 const initial=current('')
 const base=send(initial,true).worldbook
 assert.ok(base)
 const data=(text:string)=>JSON.parse((delivered(text)[0].input as {user:string}).user.split('\n').find(l=>l.startsWith('{'))!)
 const book=JSON.parse(base.split('\n').find(x=>x.startsWith('{"worldbook":'))!)
 assert.equal(book.communityPreset,initial.section)
 // A preset can have no constant lore of its own. Two consecutive
 // supplements can also differ across a paged or skipped dispatch.
 let previous=base
 for(const outside of ['NORTH','SOUTH']){
  const passage=outside+' 由当日值班员保管的档案。'.repeat(225)
  const stable=current('','最初',right,'\n',passage).make(true)
  const work={...stable,promptContext:{...stable.promptContext,recurringLore:[2],recurringKeywordStart:0}}
  const sent=inlineTaskDelivery([work],{numericalSnapshot:()=>undefined,previousWorldbook:()=>previous})
  assert.ok(sent.worldbook?.startsWith(base),'do not fold a keyword-only addition into the preset')
  const appended=JSON.parse(sent.worldbook.split('\n').find(line=>line.startsWith('{"keywordLore":'))!)
  assert.deepEqual(appended.keywordLore,[passage])
  assert.equal(data(sent.instruction).finalLore[2].text.currentContextRef,'本轮维护资料 keywordLore[0]')
  previous=sent.worldbook
 }
 assert.equal(send(initial,false,previous).worldbook,base,'the current preset survives retirement of the added block')
 const extraPrompt='SELF_LITERAL '+' a station reference.'.repeat(130)
 const {user:staticUser,promptContext:staticContext}=maintenancePrompt({
   authorGroups:[{id:'roleplay:community-preset',text:initial.section},{id:'community-guide',text:extraPrompt}],
   finalLore:initial.raw,currentValues:{hp:4}},'before','after','schema-maintenance')
 const prefixed=job('prefixed',{user:staticUser,taskStage:'schema-maintenance-v2'},
   {kind:'schema-maintenance',promptContext:{...staticContext,recurringLore:[0,1],recurringCommunity:true,literalPrompts:[1]}})
 const combined=inlineTaskDelivery([prefixed],{numericalSnapshot:()=>undefined}).worldbook
 assert.ok(combined?.includes(extraPrompt)&&combined.endsWith(base))
 const changed=current(extra)
 assert.equal(send(changed,false,combined).worldbook,base,'retiring a direct prompt still permits a current preset insertion')
 const work=changed.make(false)
 const transient={...work,promptContext:{...work.promptContext,recurringKeywordStart:0}}
 const restored=inlineTaskDelivery([transient],{numericalSnapshot:()=>undefined,previousWorldbook:()=>combined})
 assert.equal(restored.worldbook,base,'recurring keyword ranges in the preset stay fixed around a short notice')
 assert.ok(!restored.instruction.includes(extraPrompt)&&restored.instruction.includes('COLD_NOTICE'))
 for(const value of [extra,'BELL '+extra,'']){
  const changed=current(value),next=send(changed,false,base)
  assert.equal(next.worldbook,base,'a single insertion or removal need not discard the prior book')
  const wire=data(next.instruction),insert=wire.authorGroups[0].text.insert
  const section=insert?initial.section.slice(0,insert.offsetUTF16)+insert.text+initial.section.slice(insert.offsetUTF16):initial.section
  assert.equal(section,changed.section)
  if(value){
   assert.equal(next.instruction.split('COLD_NOTICE').length,2)
   assert.ok(insert.text.includes(value))
   assert.equal(insert.beforeFinalLore,1)
  }
  for(const [i,entry] of wire.finalLore.entries()){
   const ref=entry.text.currentContextRef
   const [,start,end]=ref.match(/区间 \[(\d+),(\d+)\)/)
   const source=ref.startsWith('本轮维护资料 communityPreset ')?initial.section:insert.text
   assert.equal(source.slice(+start,+end),changed.raw[i].text)
  }
 }
 const outside='AN_EXTRA_DOCUMENT '+ '独立资料。'.repeat(640)
 for(const [separator,temporary,inserted,description] of [
   ['\n',extra,outside,'independent long lore and an embedded entry'],
   ['\n\n',extra,'','an additional system message'],
   ['\n','短暂通知。','','a short entry'],
 ]){
  const original=current('','最初',right,separator,inserted)
  const book=send(original,true).worldbook
  const update=current(temporary,'最初',right,separator,inserted)
  const result=send(update,false,book)
  assert.ok(result.worldbook&&result.worldbook===book,description)
  const stillActive=send(update,true,book)
  assert.equal(stillActive.worldbook===book,true,'consecutive activation must not replace the established book')
  assert.equal(data(stillActive.instruction).authorGroups[0].text.insert.text.includes(temporary),true)
  const wire=data(result.instruction)
  const {offsetUTF16,text}=wire.authorGroups[0].text.insert
  assert.equal(original.section.slice(0,offsetUTF16)+text+original.section.slice(offsetUTF16),update.section)
  assert.equal(result.instruction.split(temporary).length,2)
  assert.equal(send(original,false,book).worldbook,book,'removing the entry restores the same section')
  if(inserted){
   const other=current(temporary,'更改前导段',right,separator,inserted)
   const fallback=send(other,false,book)
   assert.ok(fallback.worldbook?.includes(outside))
   assert.ok(!fallback.worldbook.includes(left))
   assert.equal(data(fallback.instruction).authorGroups[0].text,other.section)
  }
 }
 for(const item of [current(extra,'不同的预设'),current(extra,'最初',right+'new')]){
  const inline=send(item,false,base)
  assert.equal(inline.worldbook,undefined)
  assert.equal(data(inline.instruction).authorGroups[0].text,item.section)
 }
 const local=send(changed),budget=JSON.stringify({inputs:[delivered(local.instruction)[0].input],sharedContext:[]}).length
 const tight=send(changed,false,base,budget)
 assert.equal(tight.worldbook,undefined)
 const plain=data(tight.instruction)
 assert.equal(plain.authorGroups[0].text,changed.section)
 const ref=plain.finalLore[1].text.currentContextRef
 const [,start,end]=ref.match(/区间 \[(\d+),(\d+)\)/)
 assert.equal(changed.section.slice(+start,+end),right)
 assert.equal(delivered(send(changed,false,base,1).instruction)[0].readWith,'rp_task_read')
}
const small=job('a',{system:'check source evidence',user:'whole source\nwith conditions',format:'json'})
const other=job('b',{system:'second independent contract',user:'another source',format:'json'})
const result=inlineTaskInstruction([small,other])
assert.ok(result.includes('rp_task_submit'))
assert.ok(!result.includes('HIDDEN_SERVER_HASH'))
assert.deepEqual(delivered(result).map(({id,input,completeSource,readWith})=>({id,input,completeSource,readWith})),
  [small,other].map(({id,input})=>({id,input,completeSource:true,readWith:undefined})),
  'both complete inputs are present once and neither needs another model step to read it')
const prepared=inlineTaskInstruction([job('recall',{user:'r'.repeat(15000)}),job('scene',{user:'s'.repeat(58000)})])
assert.equal((prepared.match(/"completeSource":true/g)||[]).length,2,'representative recall and scene inputs arrive together instead of an extra read-only model step')
const huge=job('huge',{system:'contract',user:'large'.repeat(30_000),format:'text'})
const limited=inlineTaskInstruction([huge,other],{maxChars:4000})
const [paged,embedded]=delivered(limited)
assert.equal(paged.id,huge.id)
assert.equal(paged.input,undefined,'large source is not partially injected')
assert.equal(paged.readWith,'rp_task_read')
assert.equal(paged.totalChars,JSON.stringify(huge.input).length)
assert.deepEqual(embedded.input,other.input,'large job does not block a small independent obligation')
for(const kind of ['card-import','card-export','novel-export']) {
 assert.ok(!inlineTaskInstruction([job(kind,{system:'full workflow',user:'KEEP_EXPLICIT_REVIEW'}, {kind})]).includes('KEEP_EXPLICIT_REVIEW'),'card/novel review workflow remains explicit')
}
assert.ok(!inlineTaskInstruction([job('foreign',{user:'FOREIGN'},{sessionId:'other',branchId:'other'})],{sessionId:'s'}).includes('FOREIGN'))
assert.ok(!inlineTaskInstruction([job('done',{user:'DONE'},{status:'completed'})]).includes('DONE'))
assert.ok(!inlineTaskInstruction([job('spawn',{user:'SPAWN'},{execution:'spawn'})]).includes('SPAWN'))
const session={id:'s',events:[{seq:0,type:'turn/start',data:{turn:1}}]}
const first=inlineTaskMessages(session,'prepare',[small])
assert.equal(first.length,1)
assert.equal(first[0].source.schemaVersion,1)
session.events.push({seq:1,type:'user/message',data:first[0]},{seq:2,type:'tool/result',data:{}})
assert.deepEqual(inlineTaskMessages(session,'prepare',[small]),[],'unchanged task payload is not injected again after a read/tool step')
assert.equal(inlineTaskMessages(session,'prepare',[{...small,generation:'retry'}]).length,1,'retry generation must be delivered')
assert.equal(inlineTaskMessages(session,'after-story',[small]).length,1,'phase transitions retain their own provenance')
session.events.push({seq:3,type:'turn/end',data:{turn:1}},{seq:4,type:'turn/start',data:{turn:2}})
assert.equal(inlineTaskMessages(session,'prepare',[small]).length,1,'a new turn gets its own instruction')
assert.equal(inlineTaskMessages(session,'prepare',[small],{force:true}).length,1,'turn-stopping can steer unfinished work')
{
 const phase=taskPhaseMessage('after-story',inlineTaskInstruction([small]),{turn:1,dispatchFingerprint:'first'})
 function retry(name:string,action:string,failed:boolean|'block'=false,key='first'){
  const call={type:'tool-call',name,id:'read-or-write',arguments:JSON.stringify({action})}
  const turn=1
  const events=[
   {seq:0,type:'user/message',data:phase},
   {seq:1,type:'assistant/message',data:{turn,message:{content:[call]}}},
   {seq:2,type:'tool/result',data:{turn,message:{source:{callId:call.id},isError:failed===true,
    content:failed==='block'?[{type:'tool-result',isError:true}]:[]}}},
   {seq:3,type:'assistant/message',data:{turn,message:{content:[{type:'text',text:'One moment.'}]}}},
  ]
  return unansweredInlineReminder({id:'s',events,surface:{nodes:[0,1,2,3]}},turn,key)
 }
 assert.match(retry('rp_setting','read'),/rp_task_submit/)
 assert.equal(retry('rp_task_read','read',true),undefined,'a failed lookup does not replace a full dispatch')
 assert.equal(retry('rp_task_read','read','block'),undefined,'a failed result block also needs the full input')
 assert.equal(retry('rp_setting','repair'),undefined,'a submitted repair can change the task context')
 assert.equal(retry('rp_setting','read',false,'new'),undefined,'changed jobs receive their current inputs')
}
assert.equal(taskPhaseMessage('story','story').source.stage,'story')
{
 const id='a'.repeat(64),agent={session:{id:'child',events:[]},options:{subagentDepth:1,tavernTaskId:id}}
 for(const allowedTools of [null,'rp_history',false,42,{rp_history:true}]) {
   assert.deepEqual([...tavernTaskToolBoundary({get:()=>({allowedTools})},agent)],[],'malformed allowlist must grant no tools')
 }
 assert.deepEqual([...tavernTaskToolBoundary({get:()=>({allowedTools:['rp_history','spawn','fork','send_message',42]})},agent)],['rp_history'])
}
{
 const log=Array.from({length:100_000},(_,seq)=>({seq,type:'request/stream',data:{}}))
 log.push({seq:log.length,type:'user/message',data:first[0]})
 let iterations=0,indexReads=0
 const tracked=new Proxy(log,{get(target,key,receiver){
   if(key===Symbol.iterator)iterations++
   if(typeof key==='string'&&/^\d+$/.test(key))indexReads++
   return Reflect.get(target,key,receiver)
 }})
 assert.deepEqual(inlineTaskMessages({id:'s',events:tracked},'prepare',[small]),[])
 assert.equal(iterations,0,'a known current tail must not iterate or copy the entire stream log')
 assert.equal(indexReads,1,'duplicate phase detection only needs the last event')
 console.log(`task-phase-tail: events=${log.length}, indexedReads=${indexReads}, fullIterations=${iterations}`)
}
console.log('inline task delivery: PASS')
