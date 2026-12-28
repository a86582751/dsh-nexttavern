/** Canonical generated Core's pure Native-data imports for reducer tests.
 * Uses maintained hashes and strict parsers; no Agent, authority registration,
 * installed package tree or alternative runtime is created. */
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'
import {createRequire,registerHooks} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createTestDirectory,cleanupTestDirectory} from '../src/operations/test-temp.mts'

const nativeDataSpecifier=/^dsh-nexttavern-(?:native-(?:llm\/assistant-stream|agent-loop(?:\/published-input)?|session(?:\/(?:surface|types))?)|session-format(?:\/mvu-player-marker)?)$/

export async function installMvuNativeDataTestDependencies() {
  const directory=createTestDirectory('mvu-native-data-')
  try {
    const require=createRequire(new URL('../build-tools/package.json',import.meta.url)),
      {build}=require('esbuild') as typeof import('esbuild'),
      input=fileURLToPath(new URL('../development/agent-loop/src/input-admission.ts',import.meta.url)),
      publishedInput=fileURLToPath(new URL('../development/agent-loop/src/published-input.ts',import.meta.url)),
      opening=fileURLToPath(new URL('../development/agent-loop/src/opening-record-hashes.ts',import.meta.url)),
      material=fileURLToPath(new URL('../development/agent-loop/src/request-material.ts',import.meta.url)),
      stream=fileURLToPath(new URL('../development/llm/src/assistant-stream.ts',import.meta.url)),
      surface=fileURLToPath(new URL('../development/session/src/surface.ts',import.meta.url)),
      sessionTypes=fileURLToPath(new URL('../development/session/src/types.ts',import.meta.url)),
      generationEffects=fileURLToPath(new URL('../development/session-format/src/author-generation-effects.ts',import.meta.url)),
      playerMarker=fileURLToPath(new URL('../development/session-format/src/mvu-player-marker.ts',import.meta.url)),
      peer=path.join(directory,'native-pure-data.mjs'),
      generatedCore=new URL('../lib/core/',import.meta.url).href
    const result=await build({stdin:{contents:[
      `export {INPUT_ADMISSION_ABORT_REASON,nativeInputCanonical,nativeInputSha256,inspectNativeInboxHistory,inspectNativeClosedInputReceipts} from ${JSON.stringify(input)};`,
      `export {createNativePublishedInputHistory} from ${JSON.stringify(publishedInput)};`,
      `export {reconstructNativeRequestMaterialV1,verifyNativeRequestMaterialHistoryV1,verifyNativeSessionRequestMaterialHistoryV1,projectNativeMaterialTextOutputsV1} from ${JSON.stringify(material)};`,
      `export {createSurfaceCursor,deriveEventMessage,foldSurface} from ${JSON.stringify(surface)};`,
      `export {readNativeAuthorPublicationV1} from ${JSON.stringify(sessionTypes)};`,
      `export {lastAssistantStreamChunk} from ${JSON.stringify(stream)};`,
      `export {AUTHOR_GENERATION_EFFECTS_EVENT,assertAuthorGenerationEffects} from ${JSON.stringify(generationEffects)};`,
      `export {assertMvuPlayerEditEvent,assertMvuPlayerMarkerBoundary,MVU_PLAYER_EDIT_EVENT} from ${JSON.stringify(playerMarker)};`,
      `export {validateNativeOpeningInvocationV1,validateNativeGeneratedOpeningReceiptV1,validateNativeOpeningClosingAckV1,validateNativeOpeningRequestAttemptV1}`+
        ` from ${JSON.stringify(opening)};`,
    ].join('\n'),resolveDir:fileURLToPath(new URL('../',import.meta.url)),sourcefile:'mvu-native-pure-data-entry.ts'},
    bundle:true,platform:'node',format:'esm',write:false,
    nodePaths:[fileURLToPath(new URL('../build-tools/node_modules/',import.meta.url))],
    plugins:[{name:'locked-mvu-native-data',setup(builder) {
      builder.onResolve({filter:/^dsh-nexttavern-native-session\/surface$/},()=>({
        path:fileURLToPath(new URL('../development/session/src/surface.ts',import.meta.url))}))
      builder.onResolve({filter:/^dsh-nexttavern-native-session\/types$/},()=>({
        path:fileURLToPath(new URL('../development/session/src/types.ts',import.meta.url))}))
      builder.onResolve({filter:/^dsh-nexttavern-native-session\/request-material$/},()=>({
        path:fileURLToPath(new URL('../development/session/src/request-material-types.ts',import.meta.url))}))
      builder.onResolve({filter:/^@deepseek-ai\/dsh-brand$/},()=>({
        path:pathToFileURL(require.resolve('@deepseek-ai/dsh-brand')).href,external:true}))
    }}]})
    assert.equal(result.outputFiles.length,1)
    await writeFile(peer,result.outputFiles[0]!.contents,{flag:'wx'})
    const peerUrl=pathToFileURL(peer).href
    const hooks=registerHooks({resolve(specifier,context,next) {
      if(nativeDataSpecifier.test(specifier)&&context.parentURL?.startsWith(generatedCore)) {
        return {url:peerUrl,shortCircuit:true}
      }
      return next(specifier,context)
    }})
    return Object.assign(()=>{
      // Revoke the process-local hook before removing its owned module file.
      hooks.deregister()
      cleanupTestDirectory(directory)
    },{nativeDataModulePath:peer,esbuildPlugin:{name:'maintained-native-data-peer',setup(builder) {
      // Source bundles consume the same maintained DATA exports as generated
      // modules. Keep their actual module identity outside the caller bundle.
      builder.onResolve({filter:nativeDataSpecifier},()=>({path:peerUrl,external:true,sideEffects:false}))
    }} satisfies import('esbuild').Plugin})
  }catch(error) {
    cleanupTestDirectory(directory)
    throw error
  }
}
