import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import type {CharacterMaterial} from '../src/core/roleplay-character-private.ts'

const require=createRequire(new URL('../build-tools/package.json',import.meta.url))
const bundle=await require('esbuild').build({entryPoints:[fileURLToPath(new URL('../src/core/roleplay-character-material.ts',import.meta.url))],
  bundle:true,write:false,platform:'node',format:'esm',packages:'external',tsconfigRaw:{compilerOptions:{}}})
const {createRoleplayCharacterMaterial}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`) as
  typeof import('../src/core/roleplay-character-material.ts')

function fixture() {
  let text='Alice keeps a diary.\nBob believes the room is empty.'
  let snapshot:any,advanced:any
  const update=()=>{
    snapshot={schemaVersion:1,sourceSha256:'whole-author-source',units:[{id:'shared',pointer:'/data/cards/0/content',
      text,sha256:text,lineCount:2,kind:'author',atomic:false}]}
    advanced={state:'ready',view:{name:'Two people',cards:[
      {characterId:'alice',name:'Alice',content:text.split('\n')[0]},
      {characterId:'bob',name:'Bob',content:text.split('\n')[1]}],rules:{}},classification:{assignments:[
      {sourceId:'shared',target:'character',characterId:'alice',startLine:1,endLine:1},
      {sourceId:'shared',target:'character',characterId:'bob',startLine:2,endLine:2}]}}
    advanced.characters=advanced.view.cards.filter((row:any)=>!row.content.includes('<%'))
      .map((row:any)=>({id:row.characterId,name:row.name,content:row.content}))
  }
  update()
  const session={},body={validity:'original',sources:[] as {seq:number;key:string}[],materialKeys:[] as string[]}
  const deps={capture:()=>({snapshot,sourceIdentity:{importId:'import-one',transactionId:'transaction-one'}}),
    read:()=>advanced,session:()=>session,bodySources:()=>body}
  const source=createRoleplayCharacterMaterial(deps)
  return {source,deps,body,editAlice(){text='Alice now keeps a locked diary.\nBob believes the room is empty.';update()},
    dynamicAlice(){text='<%= getvar("alice_description") %>\nBob believes the room is empty.';update()},
    atomicAlice(){advanced.characters=advanced.characters.filter((row:any)=>row.id!=='alice')}}
}

test('character Source keeps unrelated assigned material while admitting real body and material identities',()=>{
  const f=fixture(),before=f.source('branch'),alice=before[0]!,bob=before[1]!
  f.source.accept('branch',{seq:12,key:'canonical:actual-message:version-one'},'native-material:actual-receipt')
  const appended=f.source('branch')
  assert.equal(appended[0]!.materialId,alice.materialId)
  assert.equal(appended[1]!.identity,bob.identity)
  assert.ok(appended[0]!.sourceKeys.includes('canonical:actual-message:version-one'))
  assert.ok(appended[1]!.sourceKeys.includes('native-material:actual-receipt'))
  f.editAlice()
  const edited=f.source('branch')
  assert.notEqual(edited[0]!.materialId,alice.materialId)
  assert.equal(edited[1]!.materialId,bob.materialId)
  assert.equal(edited[1]!.authorText,'Bob believes the room is empty.')
})

test('canonical replacement withdraws its old source and cold Source reconstructs the same admitted facts',()=>{
  const f=fixture()
  f.source('branch')
  f.source.accept('branch',{seq:12,key:'canonical:message:old-version'},'native-material:original-request')
  f.body.validity='actual-message-edit-event'
  f.body.sources=[{seq:12,key:'canonical:message:edited-version'}]
  f.body.materialKeys=['native-material:original-request']
  f.source.invalidate('branch')
  const live=f.source('branch'),cold=createRoleplayCharacterMaterial(f.deps)('branch')
  for(const row of live as CharacterMaterial[]) {
    assert.ok(row.sourceKeys.includes('canonical:message:edited-version'))
    assert.equal(row.sourceKeys.includes('canonical:message:old-version'),false)
  }
  assert.deepEqual(cold,live)
})

test('dynamic character Source remains eligible while raw template is withheld from private extraction',()=>{
  const f=fixture()
  f.dynamicAlice()
  const [alice,bob]=f.source('branch')
  assert.equal(alice!.available,true)
  assert.equal(alice!.requiresPublishedMaterial,true)
  assert.equal(alice!.authorText,'')
  assert.ok(alice!.authorSourceKeys!.length>0)
  assert.equal(bob!.requiresPublishedMaterial,undefined)
  assert.equal(bob!.authorText,'Bob believes the room is empty.')
})

test('character Source reuses the advanced owner classification for atomic author spans',()=>{
  const f=fixture()
  f.atomicAlice()
  const [alice]=f.source('branch')
  assert.equal(alice!.available,true)
  assert.equal(alice!.requiresPublishedMaterial,true)
  assert.equal(alice!.authorText,'')
})
