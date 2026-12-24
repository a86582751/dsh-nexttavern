import assert from 'node:assert/strict'
import {test} from 'node:test'
import {apply} from '../lib/core/ask-user-decision-pr.js'
import {loadChatCardSource} from './chat-card-controller-fixture.mts'
import {ownedPackages} from './plugin-owned-packages-fixture.mts'

test('only the first durable decision concludes a turn, including free-input questions',async()=>{
  const packages=await ownedPackages(['llm'],[],{localSession:true})
  try{
    const {createRoleplayService}=await loadChatCardSource('src/core/roleplay-service.ts',packages.directory,packages.require)
    const {createRoleplayDecision}=await loadChatCardSource('src/core/roleplay-decision.ts',packages.directory,packages.require)
    let turn=1,concluded=0,fail=false,tool:any
    const rows=new Map()
    const decision={
      get:(key:string)=>rows.get(key),
      async put(key:string,value:unknown){
        if(fail)throw Error('simulated decision write failure')
        rows.set(key,value)
      },
    }
    let tail=Promise.resolve()
    function withDecisionMutationLock(_id:string,write:()=>Promise<any>){
      const result=tail.then(write)
      tail=result.then(()=>{},()=>{})
      return result
    }
    const deps={T:{decision},withDecisionMutationLock,normalizeDecisionRecord:(row:any)=>row,
      normalizeStatusOption:(option:any)=>option}
    const service=createRoleplayService(deps)
    apply({
      get(name:string){assert.equal(name,'roleplay');return service},
      tools:{register(definition:any){tool=definition}},
      agents:{turnBoundaryOf(){return {lastTurn:turn,openTurnStartSeq:18}}},
    })
    const exec={agent:{session:{id:'session-a',seq:41}},signal:new AbortController().signal,
      concludeTurn(){concluded++}}
    const ask=(question:string)=>tool.execute({questions:[{question}]},exec)
    const choices={question:'选择？',header:'抉择',options:[{label:'留下',description:'继续',heart:true}],multi_select:true}
    assert.equal(tool.name,'ask_user_decision_pr')
    assert.deepEqual(tool.parameters.required,['questions'])
    await assert.rejects(tool.execute({questions:[]},{}),/需要在会话内使用/)
    await assert.rejects(tool.execute({questions:[]},undefined),/需要在会话内使用/)
    fail=true
    await assert.rejects(ask('写入失败'),/write failure/)
    assert.equal(concluded,0)
    assert.equal(rows.size,0)
    fail=false
    const stale=ask('旧回合的问题')
    turn++
    await assert.rejects(stale,/回合已结束/)
    const first=tool.execute({questions:[choices,{question:'第二题'}]},exec)
    const duplicate=ask('第二次提问')
    assert.equal((await first).presented,true)
    await assert.rejects(duplicate,/本轮已有决策卡/)
    const card=service.decision('session-a')
    assert.equal(card.question,choices.question)
    assert.deepEqual(card.options,choices.options)
    assert.equal(card.multiSelect,true)
    assert.equal(card.turnId,turn)
    assert.equal(card.seq,41)
    assert.equal(card.answered,false)
    assert.equal(concluded,1)
    turn++
    await ask('自由回答')
    const auto=createRoleplayDecision(deps)
    await auto.generateTurnDecision({id:'session-a'},{seq:42},{turnId:turn},'正文',()=>{})
    assert.equal(service.decision('session-a').question,'自由回答')
    assert.deepEqual(service.decision('session-a').options,[])
    assert.equal(concluded,2)
  }finally{packages.close()}
})
