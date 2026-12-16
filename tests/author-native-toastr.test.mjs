import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {MessageChannel} from 'node:worker_threads'
import test from 'node:test'

// node tests/author-native-toastr.test.mjs [unpacked candidate package root]
const [candidate] = process.argv.slice(2)
const helper = candidate
  ? pathToFileURL(resolve(candidate,'lib/ui/author-native-helper-frame.js'))
  : new URL('../lib/ui/author-native-helper-frame.js',import.meta.url)
const {createAuthorNativeHelperFrame}=await import(helper)

const require=createRequire(new URL('../build-tools/package.json',import.meta.url))
const {JSDOM}=require('jsdom')
const snapshot={scopeFrame:{scopes:{}},ordinaryChat:{values:{}},numerical:{kind:'blocked'},messages:[],
  context:{eventTypes:{MESSAGE_RECEIVED:'message_received'}}}

function mount(outer,script,{library}={}){
  const iframe=outer.ownerDocument.createElement('iframe')
  iframe.hidden=true
  outer.appendChild(iframe)
  const child=iframe.contentWindow
  child.structuredClone=structuredClone
  child.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}}
  child.URL.createObjectURL=()=> 'blob:synthetic'
  child.URL.revokeObjectURL=()=>{}
  child.evaluateSyntheticModule=async()=>child.eval(script)
  const failures=[]
  const controller=createAuthorNativeHelperFrame(outer,
    {scripts:[{javascript:script,enabled:true,realmId:'helper'}]},
    {realmId:'helper'},{snapshot,readScope:'scope'},{async request(){return {}}},
    {parentOrigin:'https://author.invalid/',resource:{pageId:'test'},current:()=>true,
      reportExtensionFailure:failure=>failures.push(failure),
      scene:{mount({port,channel}){
        port.onmessage=({data})=>{
          assert.equal(data.op,'mount')
          child.document.open()
          child.document.write(data.html)
          child.document.close()
          if(library)child.eval(library)
          child.eval(child.document.querySelector('script').textContent.replace('url=>import(url)','evaluateSyntheticModule'))
          child.dispatchEvent(new child.MessageEvent('message',{data:{op:'connect',channel},ports:[port]}))
        }
        port.postMessage({op:'parent-ready'})
        return {dispose(){child.dispatchEvent(new child.Event('pagehide'));iframe.remove()}}
      }}})
  return {controller,child,failures}
}

async function eventually(predicate){
  for(let attempt=0;attempt<100;attempt++){
    if(predicate())return
    await new Promise(resolve=>setTimeout(resolve,10))
  }
  assert.fail('Timed out waiting for helper callback output')
}

test('author event callbacks show bounded plain-text toasts and clear only their own notices',{timeout:8000},async()=>{
  if(candidate)assert.match(readFileSync(resolve(candidate,'lib/client.js'),'utf8'),/nexttavern-author-toasts/,
    'the bundled browser entry must include the author toast renderer')
  const dom=new JSDOM('<main></main>',{runScripts:'outside-only',url:'https://author.invalid/',pretendToBeVisual:true})
  dom.window.MessageChannel=MessageChannel
  const outer=dom.window.document.querySelector('main')
  const first=mount(outer,`eventOn(tavern_events.MESSAGE_RECEIVED, action=>{
    if(action==='show'){
      window.first=toastr.success('<img src=x>','<b>title</b>')
      toastr.info('info')
      toastr.warning('warning')
      toastr.error('error')
    }
    if(action==='remove')toastr.remove(window.first)
    if(action==='flood')for(let i=0;i<8;i++)toastr.info('flood '+i)
    if(action==='clear')toastr.clear()
  })`)
  const second=mount(outer,`eventOn(tavern_events.MESSAGE_RECEIVED,()=>toastr.info('other binding'))`)
  const existing=mount(outer,`eventOn(tavern_events.MESSAGE_RECEIVED,()=>toastr.success('custom'))`,
    {library:`window.toastr={success(message){window.recorded=message}}`})
  const rows=()=>[...outer.querySelectorAll('.nexttavern-author-toasts > div')]
  const dispatch=({controller},action)=>controller.dispatchEvent('message_received',[action])
  try {
    await Promise.all([first,second,existing].map(({controller})=>controller.started))
    dispatch(first,'show')
    await eventually(()=>rows().length===4)
    assert.deepEqual(rows().map(row=>row.textContent),['<b>title</b>\n<img src=x>','info','warning','error'])
    assert.equal(outer.querySelector('.nexttavern-author-toasts img, .nexttavern-author-toasts b'),null)
    assert.equal(rows().at(-1).getAttribute('role'),'alert')
    dispatch(first,'remove')
    await eventually(()=>rows().length===3)
    dispatch(first,'flood')
    await eventually(()=>rows().at(-1)?.textContent==='flood 7')
    assert.deepEqual(rows().map(row=>row.textContent),['flood 4','flood 5','flood 6','flood 7'])
    dispatch(second)
    await eventually(()=>rows().length===5)
    dispatch(first,'clear')
    await eventually(()=>rows().length===1)
    assert.equal(rows()[0].textContent,'other binding')
    dispatch(existing)
    await eventually(()=>existing.child.recorded==='custom')
    assert.equal(rows().length,1)
    second.controller.dispose()
    assert.equal(rows().length,0)
    assert.deepEqual([...first.failures,...second.failures,...existing.failures],[])
  }finally{
    for(const {controller} of [first,second,existing])controller.dispose()
    dom.window.close()
  }
})
