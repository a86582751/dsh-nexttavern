/** Keep public and private source identities aligned across esbuild layouts. */
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {bundledLibraryLockFingerprint,type BundledLibraryLock} from './bundled-library-assembly.mjs'
import type {Plugin,Loader} from 'esbuild'

export interface RuntimeAssetSourceArtifactV1 {id:string;source:string;canonicalSource?:string}
/** esbuild records lazy-module file names in emitted JavaScript. Keep the
 * manifest's identity while public delivery relocates the physical toolchain. */
export function createCanonicalRuntimeSourceFiles(options:{repo:string;
  artifacts:readonly RuntimeAssetSourceArtifactV1[];libraryRoot:string;lockArtifact:string}) {
  const repo=path.resolve(options.repo),libraries=fs.realpathSync(options.libraryRoot)
  const registered=new Map(options.artifacts.map(item=>[path.resolve(repo,item.source),item]))
  const lock=options.artifacts.find(item=>item.id===options.lockArtifact)!
  const canonicalLibraries=path.resolve(repo,path.posix.dirname(lock.canonicalSource??lock.source)+'/node_modules')
  const physicalByLogical=new Map<string,string>()
  const logicalFile=(physical:string)=>{
    const item=registered.get(physical)
    const logical=physical.startsWith(libraries+path.sep)
      ?path.join(canonicalLibraries,path.relative(libraries,physical))
      :item?path.resolve(repo,item.canonicalSource??item.source):physical
    physicalByLogical.set(logical,physical)
    return logical
  }
  const mappedLayout=libraries!==canonicalLibraries||options.artifacts.some(item=>
    item.canonicalSource!==undefined&&item.canonicalSource!==item.source)
  const plugin:Plugin={name:'manifest-source-identity',setup(build){
    build.onResolve({filter:/.*/},async args=>{
      if(args.pluginData?.canonicalResolution)return
      const result=await build.resolve(args.path,{kind:args.kind,namespace:args.namespace,
        importer:physicalByLogical.get(args.importer)??args.importer,resolveDir:args.resolveDir,
        pluginData:{canonicalResolution:true}})
      if(result.external||result.errors.length)return result
      // Browser-field exclusions carry esbuild's internal disabled-module flag.
      // Let its normal resolver retain that flag instead of returning a path
      // such as "crypto" as though it named a physical source file.
      if(result.namespace!=='file')return
      return {...result,path:logicalFile(fs.realpathSync(result.path))}
    })
    build.onLoad({filter:/.*/,namespace:'file'},args=>{
      const physical=physicalByLogical.get(args.path)
      if(!physical)return
      const extension=path.extname(physical)
      const loader:Loader=extension==='.json'?'json'
        :extension==='.ts'||extension==='.mts'||extension==='.cts'?'ts':'js'
      return {contents:fs.readFileSync(physical),loader,resolveDir:path.dirname(physical)}
    })
  }}
  return {plugin,mappedLayout,physicalByLogical}
}

/** Evidence for the one current build, never a list of loadable generations. */
export interface RuntimeBuildOrigin {
  lockSha256:string
  fingerprint:string
}

interface RuntimeInputRecipe {
  lockArtifact:string
  sourceInputOutput:string
  dependencies:Record<string,string>
  builder:{esbuildVersion:string}
  originalBuild?:RuntimeBuildOrigin
}

/** A full development lock also covers unrelated DSH plugins. Preserve the
 * original package receipt only when rebuilding with today's lock reproduces
 * all its bytes, source graph and effective dependency closure. Runtime still
 * admits exactly one complete package by its ordinary inventory hash. */
export function finishRuntimeAssets(
  recipe:RuntimeInputRecipe,
  outputs:Map<string,Buffer>,
  lock:BundledLibraryLock,
  lockBytes:Buffer,
  receipt:(lock:{artifact:string;sha256:string})=>Buffer,
) {
  const digest=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex')
  const files=[...outputs].map(([path,bytes])=>({path,sha256:digest(bytes)}))
  const verifiedLock={artifact:recipe.lockArtifact,sha256:digest(lockBytes)}
  const dependencies=bundledLibraryLockFingerprint({lock,
    libraries:{esbuild:recipe.builder.esbuildVersion,...recipe.dependencies}})
  const describe=(lockSha256:string)=>{
    const bytes=receipt({artifact:recipe.lockArtifact,sha256:lockSha256})
    const input={path:recipe.sourceInputOutput,sha256:digest(bytes)}
    const fingerprint=digest(JSON.stringify({dependencies,files:[...files,input]}))
    return {bytes,input,origin:{lockSha256,fingerprint}}
  }
  const original=recipe.originalBuild
  let result=describe(original?.lockSha256??verifiedLock.sha256)
  if(original&&result.origin.fingerprint!==original.fingerprint&&original.lockSha256!==verifiedLock.sha256) {
    result=describe(verifiedLock.sha256)
  }
  outputs.set(result.input.path,result.bytes)
  files.push(result.input)
  return {files,verifiedLock,origin:result.origin}
}
