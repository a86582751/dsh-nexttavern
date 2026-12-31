/** One fresh public-input Harness/profile for this CI job; never a user installation. */
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'

if(process.argv[2]==='--idle-probe') {
  const harness=fs.realpathSync(process.argv[3]!)
  // Inspect actual processes, not a fabricated idle flag. Only this job's
  // Harness web command can reject activation; never print process arguments.
  for(const pid of fs.readdirSync('/proc').filter(name=>/^\d+$/.test(name))) {
    let args:string[]
    try {args=fs.readFileSync('/proc/'+pid+'/cmdline','utf8').split('\0')}
    catch(error) {
      if(['ENOENT','EACCES','ESRCH'].includes((error as NodeJS.ErrnoException).code??''))continue
      throw error
    }
    if(args.some(arg=>arg==='web'||arg.endsWith('/host-launch.mjs'))) {
      let cwd=''
      try {cwd=fs.readlinkSync('/proc/'+pid+'/cwd')}
      catch(error) {if(!['ENOENT','EACCES','ESRCH'].includes((error as NodeJS.ErrnoException).code??''))throw error}
      if(args.some(arg=>arg.includes(harness))||cwd===harness||cwd.startsWith(harness+'/'))process.exit(1)
    }
  }
  process.exit(0)
}

const repo=fs.realpathSync(process.argv[2]!), work=path.resolve(process.argv[3]!)
const abi=process.argv[4]??'x64'
if(abi!=='x64'&&abi!=='arm64')throw new Error('Use ABI x64 or arm64')
const harness=path.join(work,'harness'), product=path.join(work,'product-'+abi)
const inputs=path.join(work,'inputs')
fs.mkdirSync(inputs,{recursive:true})
const read=(file:string)=>JSON.parse(fs.readFileSync(file,'utf8'))
const logFile=path.join(work,'prepare-host.log')
const run=(executable:string,args:string[],cwd=repo)=>{
  const fd=fs.openSync(logFile,'a')
  try {execFileSync(executable,args,{cwd,stdio:['ignore',fd,fd],env:process.env})}
  finally {fs.closeSync(fd)}
}
const mark=(name:string)=>console.log(name)

async function lockedArchive(anchor:string,name:string) {
  const row=read(path.join(anchor,'package-lock.json')).packages['node_modules/'+name]
  if(!row?.resolved||!row.integrity)throw Error('Missing public lock row: '+name)
  const file=path.join(inputs,name.replaceAll('/','_')+'-'+row.version+'.tgz')
  const response=await fetch(row.resolved)
  if(!response.ok)throw Error('Locked package download failed: '+name)
  const bytes=Buffer.from(await response.arrayBuffer())
  const [algorithm,expected]=row.integrity.split('-',2)
  if(createHash(algorithm).update(bytes).digest('base64')!==expected)throw Error('Public lock integrity mismatch: '+name)
  fs.writeFileSync(file,bytes)
  return file
}
async function materialize(anchor:string,name:string) {
  const target=path.join(anchor,'node_modules',name)
  if(fs.existsSync(path.join(target,'package.json')))return
  const archive=await lockedArchive(anchor,name)
  fs.mkdirSync(target,{recursive:true})
  execFileSync('tar',['-xzf',archive,'--strip-components=1','-C',target])
}

// Exact compatible inputs omitted by a Linux npm install; no broad optional
// package installation and no scripts or lockfile/version changes.
await materialize(path.join(repo,'build-tools'),'@koromix/koffi-android-'+abi)
await materialize(path.join(repo,'build-tools'),'@firecrawl/anydoc-linux-'+abi+'-musl')
const piArchive=await lockedArchive(path.join(repo,'build-tools'),'@earendil-works/pi-ai')
const archives:Record<string,string>={'pi-ai':piArchive}
// RC2 can reopen stories authored under earlier component generations. Supply
// those archives from the public release registry, not a fresh desktop build
// or today's npm tag. The assembler also verifies their inventory and provenance.
const {readPublishedReleaseCatalog}=await import(pathToFileURL(path.join(repo,'lib/operations/released-component-catalog.mjs')).href)
const {compilerPlan}=read(path.join(repo,'tools/build-map.json'))
for(const release of readPublishedReleaseCatalog(repo,compilerPlan).releases) {
  const {url,sha256,bytes}=release.archive
  const allowed='https://github.com/a86582751/dsh-nexttavern/releases/download/v'+release.version+'/dsh-nexttavern.tgz'
  if(release.packageName!=='dsh-nexttavern'||!/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/.test(release.version)
    ||url!==allowed||!/^[a-f0-9]{64}$/.test(sha256)||!Number.isSafeInteger(bytes)||bytes<=0) {
    throw Error('Invalid pinned public component archive')
  }
  const file=path.join(inputs,'published-'+sha256+'.tgz')
  run('curl',['-fsSL','--retry','2','--retry-all-errors','--connect-timeout','30','--max-time','300',url,'-o',file])
  const data=fs.readFileSync(file)
  if(data.length!==bytes||createHash('sha256').update(data).digest('hex')!==sha256) {
    throw Error('Public component archive integrity mismatch: '+release.version)
  }
  archives['published:'+sha256]=file
}
const {prepareProduct}=await import(pathToFileURL(path.join(repo,'android/tools/prepare-product.mjs')).href)
prepareProduct({repo,output:product,abi,archives})
mark('PUBLIC_'+abi.toUpperCase()+'_PRODUCT_PREPARED')

fs.mkdirSync(harness)
for(const file of ['package.json','package-lock.json'])fs.copyFileSync(path.join(repo,'harness',file),path.join(harness,file))
const home=path.join(harness,'home')
process.env.HOME=home;process.env.DSH_HOME=home;process.env.PNPM_HOME=path.join(home,'pnpm')
for(const [key,relative]of Object.entries({XDG_CACHE_HOME:'.cache',XDG_DATA_HOME:'.local/share',XDG_CONFIG_HOME:'.config'})) {
  process.env[key]=path.join(home,relative)
  fs.mkdirSync(process.env[key]!,{recursive:true})
}
fs.mkdirSync(process.env.PNPM_HOME,{recursive:true})
process.env.PATH=path.join(harness,'node_modules/.bin')+':'+process.env.PNPM_HOME+':'+process.env.PATH
run('npm',['ci','--prefix',harness,'--no-audit','--no-fund'])
for(const name of ['@koromix/koffi-android-'+abi,'@img/sharp-wasm32','@emnapi/runtime'])await materialize(harness,name)
const dsh=path.join(harness,'node_modules/.bin/dsh')
run(dsh,['plugin','--profile','web','add',product],harness)
const hostAnchor=path.join(harness,'node_modules/@deepseek-ai/dsh/package.json')
const require=createRequire(hostAnchor)
const {prepareProfile}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh/profile-boot')).href)
await prepareProfile('web')
const profileRoot=path.join(home,'profiles/web')
const installed=fs.realpathSync(path.join(profileRoot,'node_modules/dsh-nexttavern'))
const {Context}=await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href)
const {loadProfileDirectory,createRuntimeResolution,PluginPackages}=await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href)
const profile=loadProfileDirectory('android-prepare',profileRoot,hostAnchor)
const resolution=await createRuntimeResolution({installAnchor:hostAnchor,profile,home})
const ctx=new Context()
try {
  await ctx.plugin(PluginPackages,{resolution})
  const {bootstrapBundledPackages}=await import(pathToFileURL(path.join(installed,'lib/operations/bundled-package-bootstrap.mjs')).href)
  const bootstrap=await bootstrapBundledPackages({productRoot:installed,hostAnchor,home,profile:'web',
    backup:path.join(work,'bootstrap-backup'),resolvePeerManifest:(name:string,parentURL:string)=>
      ctx.get('pluginPackages').packageOf(name,parentURL)?.manifestPath})
  if(bootstrap.clientClaims.state==='refused')throw new Error('Official client claims were refused; refusing to pack an incomplete profile')
}finally{await ctx.fiber.dispose()}
const profilePackage=read(path.join(profileRoot,'package.json'))
if(!profilePackage.dependencies?.dshmarket)run(dsh,['plugin','--profile','web','add','--save-exact','dshmarket@1.89.3'],harness)
run(dsh,['plugin','--profile','web','install'],harness)
mark('OFFICIAL_PROFILE_BOOTSTRAP_AND_RELINK_COMPLETE')

const requestFile=path.join(work,'host-activation-request.json'),audit=path.join(work,'host-activation-audit.json')
fs.writeFileSync(requestFile,JSON.stringify({schemaVersion:1,input:{packageRoot:product,hostRoot:harness,
  anchors:[path.join(harness,'package.json'),path.join(profileRoot,'package.json')]},control:{
  lockPath:path.join(work,'host-activation.lock'),receiptPath:path.join(work,'host-activation.json'),
  probe:{executable:process.execPath,args:[fileURLToPath(import.meta.url),'--idle-probe',harness],timeoutMs:10000}}}))
const cli=path.join(repo,'tools/native-fork-host-cli.mjs')
run(process.execPath,[cli,'audit','--request',requestFile,'--audit-out',audit])
mark('STOPPED_HOST_EXACT_FORK_AUDIT_COMPLETE')
run(process.execPath,[cli,'activate','--request',requestFile,'--audit',audit])
mark('STOPPED_HOST_EXACT_FORK_ACTIVATION_COMPLETE')
const ca=path.join(repo,'android/artifacts/runtime-inputs'+(abi==='x64'?'-x64':'')+'/extracted/ca-certificates/data/data/com.termux/files/usr/etc/tls/cert.pem')
const {packHost,prepareHostTree,archiveHostTree}=await import(pathToFileURL(path.join(repo,'android/tools/pack-host.mjs')).href)
const output=path.join(work,'packed-host')
const packOptions={harnessRoot:harness,productRoot:product,out:output,abi,caBundle:ca} as const
const fixturePhase=process.env.NEXTTAVERN_UI_PHASE
const fixtureSeed=abi==='x64'&&(fixturePhase==='create'||fixturePhase==='standard')
  &&!process.env.NEXTTAVERN_UPGRADE_FROM_VERSION_CODE
const standardServiceFixture=fixturePhase==='standard'
if(fixtureSeed) {
  const stage=fs.mkdtempSync(path.join(work,'create-qa-host-'))
  try {
    const receipt=await prepareHostTree(packOptions,stage)
    const entry=path.join(stage,'android-host.mjs')
    const original=fs.readFileSync(entry,'utf8')
    const inject='export const inject =', apply='export function apply(ctx) {'
    if(original.split(inject).length!==2||original.split(apply).length!==2)
      throw Error('Unexpected pinned Android Host entry for synthetic QA')
    const wrapper=`
const standardServiceFixture = ${JSON.stringify(standardServiceFixture)};
export const inject = [...productionInject, 'settings', 'credentials', 'llm', 'sessionController', 'workspaceRegistry'];
export function apply(ctx) {
  productionApply(ctx);
  const id = 'nexttavern-fixture', ref = 'NEXTTAVERN_FIXTURE_API_KEY';
  const phase = standardServiceFixture ? 'standard' : 'create';
  const route = 'http://127.0.0.1:18766';
  let stage = 'launch';
  const note = async (ok) => {
    await fetch('http://127.0.0.1:18766/qa-stage/' + phase + '/' + stage + '/' + (ok ? 'ok' : 'failed'),
      { signal: AbortSignal.timeout(1200) }).catch(() => {});
  };
  const settled = ctx.get('loader')?.await() ?? Promise.resolve();
  void settled.then(async () => {
    await note(true);
    stage = 'product';
    const product = ctx.get('tavernConversations');
    if (!product) throw Error('Synthetic fixture requires an active product');
    await product.ready;
    await note(true);
    stage = 'network';
    const reachable = await fetch(route + '/v1/models',{ signal: AbortSignal.timeout(1200) })
      .then(reply => reply.ok, () => false);
    await note(reachable);
    const llm = ctx.llm;
    if (!llm.listProviders().some(row => row.id === id)) {
      stage = 'settings';
      const section = ctx.settings.describe().find(row => row.ns === 'llm-pi-ai');
      if (!section || !Number.isSafeInteger(section.revision)) throw Error('Synthetic fixture settings unavailable');
      await note(true);
      stage = 'profile';
      await ctx.settings.mutate('llm-pi-ai', [{ op: 'set', path: ['providers', id], value: {
        displayName: 'Fixture synthetic provider', apiKeyEnv: ref, api: 'openai-completions',
        baseURL: route + '/v1', models: [{ id, contextWindow: 65536, maxTokens: 2048 }]
      } }], section.revision);
      await note(true);
      stage = 'credential';
      await ctx.credentials.set(ref, 'local-test-only');
      await note(true);
    }
    stage = 'registered';
    if (!llm.listProviders().some(row => row.id === id) ||
        !(await llm.listModels(id)).some(row => row.id === id)) throw Error('Synthetic fixture model not registered');
    await note(true);
    process.stderr.write('NEXTTAVERN_X86_QA_SYNTHETIC_PROVIDER_REGISTERED\\n');
    stage = 'workspace';
    const host = ctx.sessionController;
    const workspace = await ctx.workspaceRegistry.initializeDefault(async () => process.cwd());
    if (!workspace) throw Error('Synthetic fixture requires the real default Workspace');
    await note(true);
    const preset = standardServiceFixture ? 'standard' : 'roleplay';
    const fixtureSession = standardServiceFixture ? 'nexttavern-qa-standard-tools' : 'nexttavern-qa-roleplay-card';
    // On ordinary Stop/Start, reopen the existing real session; never seed
    // a second title, send a second prompt, or overwrite story data.
    if (workspace.sessionIds.includes(fixtureSession)) return;
    stage = 'session';
    const { sessionId, agentPreset } = await host.create({ cwd: process.cwd(), sessionId: fixtureSession, agentPreset: preset });
    if (agentPreset !== preset || sessionId !== fixtureSession) throw Error('Synthetic fixture session or preset not active');
    await workspace.attachSession(sessionId);
    await note(true);
    stage = 'selected';
    const { selected } = await host.selectModelForSession({ sessionId, provider: id, model: id });
    if (selected.provider !== id || selected.model !== id) throw Error('Synthetic fixture model not selected');
    await note(true);
    stage = 'named';
    await host.rename({ sessionId, title: standardServiceFixture
      ? 'Android synthetic standard tool session' : 'Android synthetic roleplay card session' });
    await note(true);
    if (standardServiceFixture) {
      stage = 'prompt';
      const ack = await host.prompt({ sessionId, requestId: 'qa-' + globalThis.crypto.randomUUID(),
        mode: 'queue', content: [{ type: 'text', text: 'NEXTTAVERN_QA_STANDARD_WORKSPACE_TOOLS' }] },
        new AbortController().signal);
      if (!ack.accepted) throw Error('Synthetic Standard prompt was not accepted');
      await note(true);
      process.stderr.write('NEXTTAVERN_X86_QA_STANDARD_REAL_SESSION_ACCEPTED\\n');
    } else {
      process.stderr.write('NEXTTAVERN_X86_QA_ROLEPLAY_REAL_SESSION_READY\\n');
      stage = 'opening-auth';
      const origin = ctx.webServer.getOrigin();
      if (!/^http:\\/\\/127[.]0[.]0[.]1:[1-9][0-9]*$/.test(origin)) throw Error('Unexpected QA origin');
      const entries = [];
      ctx.emit(ctx.webServer, 'webserver/entry-url', origin, entries);
      const browser = entries.filter(entry=>entry.open && entry.label==='dsh web');
      if(browser.length!==1) throw Error('Synthetic QA browser entry missing');
      const login = new URL(browser[0].url), token = login.searchParams.get('token');
      if(login.origin!==origin || login.pathname!=='/' || !token) throw Error('Unexpected QA browser entry');
      const connect = new URL('/connect', origin);
      connect.searchParams.set('token',token);
      const cookie = (await fetch(connect,{redirect:'manual',signal:AbortSignal.timeout(4000)}))
        .headers.get('set-cookie')?.split(';')[0];
      if(!cookie) throw Error('Synthetic browser authentication unavailable');
      await note(true);
      stage = 'opening-catalog';
      const openings = new URL('/api/roleplay/openings', origin);
      openings.searchParams.set('sessionId',sessionId);
      // This starts before native onboarding and SAF. Those independently
      // bounded operations may take several minutes on a cold emulator.
      const deadline=Date.now()+600000;
      let exact, catalog;
      while(Date.now()<deadline) {
        const get=await fetch(openings,{headers:{cookie},signal:AbortSignal.timeout(4000)}).catch(()=>null);
        if(get?.ok) {
          catalog=await get.json();
          const candidates=catalog.candidates?.filter(item=>item.index===0 &&
            item.text?.includes('旅人把蓝色书签放在桌上'));
          if(catalog.available && candidates?.length===1) {exact=candidates[0];break;}
        }
        await new Promise(resolve=>setTimeout(resolve,1250));
      }
      if(!exact || !catalog?.source) throw Error('Imported synthetic original unavailable');
      await note(true);
      stage = 'opening-commit';
      const changed=await fetch(openings,{method:'POST',signal:AbortSignal.timeout(20000),
        headers:{cookie,'content-type':'application/json'},body:JSON.stringify({sessionId,action:'select',
          index:exact.index,expectedRenderedSha256:exact.renderedSha256,expectedSource:catalog.source,
          operationId:globalThis.crypto.randomUUID()})});
      if(!changed.ok || (await changed.json()).selection?.status!=='completed')
        throw Error('Synthetic Android opening was not committed');
      await note(true);
      stage = 'prompt';
      const ack=await host.prompt({sessionId,requestId:'qa-'+globalThis.crypto.randomUUID(),mode:'queue',
        content:[{type:'text',text:'Traveler keep the blue bookmark local protocol test.'}]},
        new AbortController().signal);
      if(!ack.accepted) throw Error('Synthetic roleplay prompt was not accepted');
      await note(true);
      stage = 'roleplay-receipts';
      const doneBy=Date.now()+90000;
      let proved=false;
      while(Date.now()<doneBy) {
        const page=await host.events({address:{kind:'session',sessionId},turnWindow:4},AbortSignal.timeout(5000));
        const events=page.records.map(record=>record.event);
        const msgText=event=>(event.data?.message?.content??[]).filter(block=>block.type==='text')
          .map(block=>block.text).join('');
        const prompt=events.find(event=>event.type==='user/message'
          && msgText(event)==='Traveler keep the blue bookmark local protocol test.');
        const turn=prompt&&(prompt.data.turn??events.findLast(event=>event.type==='turn/start'&&event.seq<prompt.seq)?.data.turn);
        const story=events.find(event=>event.type==='assistant/message'&&event.data.turn===turn
          &&msgText(event)==='【本地协议测试，不是真实模型】酒馆的灯亮着。欢迎回来，我们的对话已经继续。');
        const end=events.find(event=>event.type==='turn/end'&&event.data.turn===turn);
        if(end){
          const calls=events.filter(event=>event.type==='tool/call'&&event.data.turn===turn
            &&event.data.name==='rp_task_submit'&&/^call_local_maintenance_[0-9]+_[0-9]+$/.test(event.data.callId));
          const receipts=calls.filter(call=>events.some(event=>event.type==='tool/result'
            &&event.data.turn===turn&&event.seq>call.seq&&event.seq<end.seq
            &&event.data.message?.toolCallId===call.data.callId&&!event.data.message?.isError
            &&(()=>{try {const receipt=JSON.parse(msgText(event));return receipt.ok===true
              &&receipt.status==='completed'&&receipt.resultStored===true}catch{return false}})()));
          if(!story||end.data.reason.kind!=='completed'||calls.length<1||receipts.length!==calls.length)
            throw Error('Synthetic Android story and paired completed maintenance receipts missing');
          proved=true;break;
        }
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
      if(!proved)throw Error('Synthetic Android roleplay did not complete');
      await note(true);
    }
  }).catch(async () => {
    await note(false);
    process.stderr.write('NEXTTAVERN_X86_QA_SYNTHETIC_PROVIDER_FAILED\\n');
  });
}
`
    fs.writeFileSync(entry,original.replace(inject,'const productionInject =')
      .replace(apply,'function productionApply(ctx) {')+wrapper)
    await archiveHostTree(stage,output,receipt)
    mark('KVM_FRESH_QA_SYNTHETIC_PROVIDER_COMPANION_PRESENT_NOT_FOR_RELEASE')
  } finally {fs.rmSync(stage,{recursive:true,force:true})}
} else {
  await packHost(packOptions)
  const launch=execFileSync('unzip',['-p',path.join(output,'host.zip'),'android-host.mjs'],{encoding:'utf8'})
  if(/NEXTTAVERN_X86(?:_CREATE)?_QA_/.test(launch))
    throw Error('Unexpected synthetic QA provider companion in a standard Android build')
  mark('SYNTHETIC_PROVIDER_COMPANION_ABSENT')
}
const assets=path.join(repo,'android/mobile/src/main/assets')
fs.mkdirSync(assets,{recursive:true})
// Serialize asset publication with packaging. Missing version blocks Gradle if
// copying fails or the job stops; never leave new bytes with an old identity.
const assetVersion=path.join(assets,'host-version.txt'),stagedVersion=path.join(assets,'.host-version.txt')
fs.rmSync(assetVersion,{force:true})
try {
  fs.copyFileSync(path.join(output,'host.zip'),path.join(assets,'host.zip'))
  fs.copyFileSync(path.join(output,'host-version.txt'),stagedVersion)
  fs.renameSync(stagedVersion,assetVersion)
} finally {fs.rmSync(stagedVersion,{force:true})}
mark('PUBLIC_HOST_ASSETS_PACKED_RECEIPT_NOT_BUNDLED')
