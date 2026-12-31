import assert from 'node:assert/strict'
import { createArchivedConversationPurge, createConversationCatalog } from '../lib/core/tavern-conversations.js'
let disk=null,fail=false
const store=()=>createConversationCatalog({read:()=>disk,write:async value=>{if(fail)throw new Error('disk failure');disk=structuredClone(value)}})
let catalog=store()
const reservation={sourceSessionId:'root',childSessionId:'line-a',operationId:'op-a',kind:'regenerate'}
await catalog.reserve(reservation)
assert.equal(catalog.snapshot().worldlines['line-a'].conversationId,'root','reservation is durable before child publication')
assert.deepEqual(catalog.forkOperationsForSubjects(['root']),['op-a'],'a reserved group can be located before registration')
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'root','reservation never selects an unready child')
await assert.rejects(catalog.activate('line-a'),/尚未就绪/)
await catalog.markReady('line-a')
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'root','registration never changes selection')
await catalog.activate('line-a')
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'line-a')
await catalog.reserve({...reservation,sourceSessionId:'line-a',childSessionId:'line-b',operationId:'op-b',kind:'player-edit'})
await catalog.markReady('line-b')
await catalog.activate('line-b')
assert.equal(catalog.rootOf('line-b'),'root')
assert.equal(catalog.rootOf('explicit-clone'),'explicit-clone','native parentSession alone is never a worldline')
catalog=store()
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'line-b','restart retains the selected worldline')
assert.deepEqual(new Set(catalog.forkOperationsForSubjects(['line-b'])),new Set(['op-a','op-b']))
await catalog.activate('root')
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'root')
await assert.rejects(catalog.reserve({...reservation,sourceSessionId:'unrelated'}),/归属|绑定/)
fail=true
await assert.rejects(catalog.activate('line-a'),/disk failure/)
await assert.rejects(catalog.reserve({...reservation,operationId:'failed-commit',childSessionId:'unwritten'}),/disk failure/)
assert.deepEqual(catalog.forkOperationsForSubjects(['unwritten']),[])
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'root','a failed commit is never published')
fail=false
const legacy=[
 {schemaVersion:1,operationId:'old2',kind:'regenerate',consumed:true,childSessionId:'old-b',groupId:'g',anchor:{sourceSessionId:'old-a'}},
 {schemaVersion:1,operationId:'old1',kind:'player-edit',state:'registered',childSessionId:'old-a',groupId:'g',anchor:{sourceSessionId:'old-root'}},
 {schemaVersion:1,operationId:'bad',kind:'regenerate',state:'failed',consumed:true,childSessionId:'bad-child',groupId:'g',anchor:{sourceSessionId:'root'}},
 {schemaVersion:1,operationId:'incomplete',kind:'regenerate',childSessionId:'incomplete-child',groupId:'g',anchor:{sourceSessionId:'root'}},
 {schemaVersion:1,operationId:'unregistered',kind:'regenerate',childSessionId:'unowned',anchor:{sourceSessionId:'root'}},
]
await catalog.migrate(legacy)
assert.equal(catalog.rootOf('old-b'),'old-root','legacy registered operation evidence is resolved topologically')
assert.equal(catalog.rootOf('unowned'),'unowned','unregistered legacy guesses remain independent')
assert.equal(catalog.rootOf('bad-child'),'bad-child')
assert.equal(catalog.rootOf('incomplete-child'),'incomplete-child')
assert.deepEqual(catalog.forkOperationsForSubjects(['incomplete-child']),['incomplete'])
assert.deepEqual(catalog.forkOperationsForSubjects(['bad-child']),['bad'],'failure remains a readable address without catalog ownership')
const revision=catalog.snapshot().revision
await catalog.migrate(legacy)
assert.equal(catalog.snapshot().revision,revision,'migration is idempotent')
assert.ok(!JSON.stringify(catalog.snapshot()).includes('promptText'),'catalog never stores story content')
await catalog.activate('line-b')
await catalog.fail('line-a')
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'line-b','late abort cannot overwrite another selection')
await catalog.fail('line-b')
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'root','failed parent is skipped on rollback')
assert.equal(catalog.rootOf('line-b'),'root','failed ownership remains durable')
await assert.rejects(catalog.activate('line-b'),/尚未就绪/)
await assert.rejects(catalog.markReady('line-b'),/失效/)
await catalog.reserve({...reservation,childSessionId:'restart-child',operationId:'restart-op'})
await catalog.markReady('restart-child');await catalog.activate('restart-child')
catalog=store()
await catalog.migrate([{operationId:'foreign',childSessionId:'restart-child',state:'failed'}])
assert.equal(catalog.snapshot().worldlines['restart-child'].status,'ready','foreign failure cannot poison ownership')
await catalog.migrate([{operationId:'restart-op',reservedChildSessionId:'restart-child',state:'failed'}])
assert.equal(catalog.snapshot().worldlines['restart-child'].status,'failed','startup reconciles a failure committed only in operation table')
assert.equal(catalog.snapshot().conversations.root.activeSessionId,'root')
await catalog.reserve({...reservation,childSessionId:'text-only',operationId:'text-only-op',kind:'text-only-continuation'})
assert.equal(catalog.settingsScopeOf('text-only'),'text-only','the reserved text-only child owns its local settings before import')
assert.equal(catalog.operationOf('text-only'),'text-only-op')
await catalog.markReady('text-only')
await catalog.reserve({...reservation,sourceSessionId:'text-only',childSessionId:'text-only-retry',operationId:'text-only-retry-op'})
await catalog.markReady('text-only-retry')
assert.equal(catalog.rootOf('text-only-retry'),'root','text-only descendants retain their conversation membership')
assert.equal(catalog.settingsScopeOf('text-only-retry'),'text-only','retry keeps the text-only settings owner')
await catalog.reserve({...reservation,sourceSessionId:'text-only-retry',childSessionId:'text-only-nested',
  operationId:'text-only-nested-op',kind:'text-only-continuation'})
await catalog.markReady('text-only-nested')
await catalog.reserve({...reservation,sourceSessionId:'text-only-nested',childSessionId:'text-only-edited',
  operationId:'text-only-edited-op',kind:'player-edit'})
await catalog.markReady('text-only-edited')
assert.equal(catalog.settingsScopeOf('text-only-edited'),'text-only-nested','a later text-only continuation owns its descendant settings')
assert.equal(catalog.settingsScopeOf('old-b'),'old-root','ordinary worldlines keep their existing settings owner')
assert.equal(catalog.settingsScopeOf('explicit-clone'),'explicit-clone')
catalog=store()
assert.equal(catalog.settingsScopeOf('text-only-retry'),'text-only','cold restore derives the same settings scope from saved membership')
assert.equal(catalog.settingsScopeOf('text-only-edited'),'text-only-nested')
assert.equal(catalog.operationOf(catalog.settingsScopeOf('text-only-edited')),'text-only-nested-op')

const archive=new Set(['root']),erased=new Set(),closed=new Set(),cleanup=[]
let interrupt=true
let finishFork,priorForkSettled=false
const mountPurge=()=>createArchivedConversationPurge({catalog,
  async admit(root,members) {
    assert.ok(archive.has(root))
    assert.ok(priorForkSettled,'preflight sees the children of earlier admitted forks')
    assert.ok(members.includes('line-a')&&members.includes('text-only-edited'))
    return {sessionIds:['derived-side-chat'],storyCwd:'/fixtures/archived-workspace'}
  },
  async closeSession(id){closed.add(id)},
  async purgeNative(id){
    assert.ok(closed.has(id));erased.add(id)
    if(interrupt){interrupt=false;throw Error('test storage interruption')}
  },
  async purgeRoleplay(intent){
    assert.equal(intent.storyCwd,'/fixtures/archived-workspace','cold retry retains the vector workspace recorded before Native purge')
    cleanup.push(intent.sessionIds)
  },
  async releaseArchive(id){purge.checkUnarchive(id);archive.delete(id)},
})
let purge=mountPurge()
const priorFork=purge.withForkSource('line-a',async()=>{
  await new Promise(resolve=>{finishFork=resolve})
  priorForkSettled=true
})
const firstPurge=purge.purge('root')
assert.equal(purge.purge('line-a'),firstPurge,'duplicate confirmation joins the same logical conversation')
assert.throws(()=>purge.withForkSource('line-b',async()=>{}),/永久删除/)
await Promise.resolve()
assert.equal(catalog.pendingPurges().length,0)
finishFork()
await priorFork
await assert.rejects(firstPurge,/test storage interruption/)
assert.throws(()=>purge.checkUnarchive('root'),/永久删除/)
assert.throws(()=>catalog.assertAvailable('line-b'),/永久删除/)
assert.throws(()=>catalog.assertAvailable('line-b__colliding'),/共享记录地址/)
await assert.rejects(catalog.reserve({...reservation,operationId:'during-purge',childSessionId:'during-purge'}),/永久删除/)
assert.equal(catalog.rootOf('line-b'),'root','failed deletion still remembers the durable retry scope')
catalog=store();purge=mountPurge()
await purge.purge('root')
assert.ok(erased.has('root')&&erased.has('line-a')&&erased.has('derived-side-chat'))
assert.deepEqual(new Set(cleanup[0]),erased,'Native and Roleplay clean up the same complete family')
assert.equal(catalog.snapshot().worldlines['line-b'],undefined)
assert.equal(catalog.snapshot().conversations.root,undefined)
assert.equal(catalog.rootOf('old-b'),'old-root','unrelated conversation remains usable')
assert.equal(catalog.pendingPurges().length,0)
assert.equal(archive.size,0)
await purge.purge('root')
assert.equal(cleanup.length,1,'completed retry does not rerun the data operation')
console.log('tavern conversations: PASS')
