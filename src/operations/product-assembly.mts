/** Materialize the product's registered private packages, never installed files. */
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {assembleOwnedDependency,planOwnedDependencyOverlays,regularPackageFiles,
  type OwnedDependencyAssembly} from './owned-dependency.mjs'
import {contained as inside} from './public-transaction.mjs'
import {bundledLibraryFilePolicy,materializeBundledLibraries,createBundledLibraryAssemblyContext,
  bundledLibraryLockFingerprint,topLevelBundledLibraryVersions,normalizeBundledLibraryMetadata,
  type BundledLibraryAssemblyContext,type BundledLibraryLock,type BundledLibraryRuntimeFiles,type BundledLibraryTarget} from './bundled-library-assembly.mjs'
import {templateEjsRuntimeRecipeV1,materializeTavernTemplateEjsRuntimeDependenciesV1,
  type TavernTemplateEjsRuntimeAssetRecipeV1} from './tavern-template-ejs-runtime-assets.mjs'
import type {AuthorHostRuntimeAssetRecipeV5} from './author-host-runtime-assets.mjs'
import {makeHostForkProfile,type HostForkProfileDescriptorV1} from './native-fork-host-profile.mjs'
import {describeCurrentRuntimeComponents,materializeReleasedComponents} from './released-component-assembly.mjs'
import {readPublishedReleaseCatalog} from './released-component-catalog.mjs'
import type {ReleasedComponentFactory} from './released-component-types.mjs'

interface ProductPackageRecipe {
  packageArtifact:string
  assembly?:string
  vendorRuntimeFiles?:BundledLibraryRuntimeFiles
  /** Developer trees omitted from the private installation, relative to this package. */
  installExcludedRoots?:readonly string[]
  immutableGeneration?:string
  resources?:{artifact:string;path:string}[]
}
interface ProductRecipe {
  publishedReleases?:{catalogArtifact:string}
  mvuSchemaRuntimes?:readonly {packageArtifact:string;executorVersion?:number;immutableGeneration?:string}[]
  templateEjsRuntime?:TavernTemplateEjsRuntimeAssetRecipeV1
  authorHostRuntime?:AuthorHostRuntimeAssetRecipeV5
  hostForkProfile?:HostForkProfileDescriptorV1
  packageArtifact: string
  patchArtifact: string
  packages:ProductPackageRecipe[]
  /** Exact old components live inside the pinned product, outside npm's
   * single-name dependency roster. Their original metadata and bytes survive. */
  historicalComponents?:(ProductPackageRecipe&{path:string;immutableGeneration:string;
    resources:{artifact:string;path:string}[];
    runtime?:{factory:ReleasedComponentFactory;typescriptPackageArtifact?:string}})[]
  /**
   * Optional activation layers that ship beside the owned packages. Each one
   * names a registered delivery layout, so the payload path stays a single
   * entry in the shared manifest instead of a second list here.
   */
  bundles?: {layout: string}[]
  /** Exact library versions every owned package's ordinary dependencies resolve to. */
  bundleLibraries?: Record<string, string>
  /** Lock-backed SDK closures for the root and protected packages that declare them. */
  rootBundledLibraries?: {
    libraries: Record<string, string>
    /** Locked leaf libraries that can live once at the product root.
     * Independent profile pins still carry their private copies. */
    shared?: string[]
    vendorRuntimeFiles?: BundledLibraryRuntimeFiles
    lockArtifact: string
  }
  /** Native companion targets per library. The session lock only loads Koffi on Windows. */
  bundlePlatforms?: Record<string, readonly string[]>
  bundleTarget?: BundledLibraryTarget
  /** Unapplied, exact host replacement payloads; never profile dependencies. */
  hostForks?: {name: string; version: string; source: string; target: string}[]
}
export interface ProductAssemblyPlan {
  artifacts: {id: string; source: string; public?: {path?: string;execution?:string}}[]
  builds:{artifact:string;entry:string;kind:string}[]
  deliveries?:readonly {artifact:string;layout:string;path:string}[]
  product: ProductRecipe
  dependencyAssemblies?:Record<string,OwnedDependencyAssembly>
  publicRelease: {packageName: string; candidateVersion: string; layoutPaths?: Record<string, string>}
}

export interface DevelopmentAssemblyFile {source:string;target:string}
export interface DevelopmentAssemblyUnit {
  id:string
  kind:'root-libraries'|'owned-package'|'historical-component'|'host-fork'|'bundle'|'released-runtime'
  name:string
  version:string
  target:string
  dependencyKey:string
  files:DevelopmentAssemblyFile[]
  packageArtifact?:string
  immutableGeneration?:string
  removed?:string[]
  normalizeBundleMetadata?:true
  installExcludedRoots?:readonly string[]
}
export type DevelopmentAssemblyKeys=Record<string,{dependencyKey:string;files:DevelopmentAssemblyFile[]}>
export type DevelopmentAssemblyInventory=Omit<ReturnType<typeof assembleProduct>,'excludedVendoredFiles'>

/** npm and pnpm walk package.files for file: directories. Include only the
 * admitted release owners and their private module resolution namespaces. */
export function componentInstallPaths(inventory: {
  historicalComponents: readonly {path:string}[]
  releasedRuntime?: {dependencyNamespaces?: readonly {path:string}[]}
}) {
  return [
    ...inventory.historicalComponents.map(row=>row.path),
    ...(inventory.releasedRuntime?.dependencyNamespaces??[]).map(row=>row.path),
  ]
}
export interface DevelopmentAssemblyWrite {path:string;sha256:string;bytes:number}
export type DevelopmentProjectedFiles=Readonly<Record<string,{sha256:string;bytes?:number}>>

function bundledLibrariesOf(metadata: Metadata, product: ProductRecipe): Record<string,string> {
  return Object.fromEntries(Object.entries(product.rootBundledLibraries?.libraries??{})
    .filter(([name])=>metadata.bundleDependencies?.includes(name)))
}

/** Plan only canonical inputs. Installed/vendor entities are deliberately absent. */
export function planDevelopmentAssembly(options:{repo:string;plan:ProductAssemblyPlan;
  archives:Record<string,string>;sourceHash(file:string):string}):DevelopmentAssemblyUnit[] {
  const {repo,plan,sourceHash}=options
  const artifact=(id:string)=>{
    const found=plan.artifacts.find(row=>row.id===id)
    if(!found)throw Error('Unregistered product artifact: '+id)
    return found.source
  }
  const key=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
  const ordered=(value:Record<string,string>)=>Object.entries(value).sort(([a],[b])=>a.localeCompare(b))
  const implementation=(...names:string[])=>names.map(name=>[name,sourceHash(plan.artifacts.find(row=>
    row.source.endsWith('/operations/'+name+'.mts'))?.source??'runtime/alpha3/src/operations/'+name+'.mts')])
  const locks=new Map<string,BundledLibraryLock>()
  const readLock=(source:string)=>{
    let value=locks.get(source)
    if(!value){value=json<BundledLibraryLock>(inside(repo,source));locks.set(source,value)}
    return value
  }
  const lock=(id:string,libraries:Record<string,string>)=>bundledLibraryLockFingerprint({lock:readLock(artifact(id)),libraries})
  const units:DevelopmentAssemblyUnit[]=[]
  const sdkRecipe=plan.product.rootBundledLibraries
  const rootMetadata=json<Metadata>(inside(repo,artifact(plan.product.packageArtifact)))
  const rootLibraries=bundledLibrariesOf(rootMetadata,plan.product)
  if(sdkRecipe&&Object.keys(rootLibraries).length)units.push({id:'root-libraries',kind:'root-libraries',
    name:'root-libraries',version:'',target:'node_modules',files:[],dependencyKey:key({
      target:plan.product.bundleTarget,libraries:ordered(rootLibraries),lock:lock(sdkRecipe.lockArtifact,rootLibraries),
      vendorRuntimeFiles:sdkRecipe.vendorRuntimeFiles,
      implementation:implementation('bundled-library-assembly')})})
  for(const row of plan.product.packages) {
    const metadata=json<Metadata>(inside(repo,artifact(row.packageArtifact))),target='node_modules/'+metadata.name
    if(row.immutableGeneration) {
      units.push({id:'package:'+metadata.name,kind:'owned-package',name:metadata.name,version:metadata.version,target,
        packageArtifact:row.packageArtifact,immutableGeneration:row.immutableGeneration,
        dependencyKey:row.immutableGeneration,files:[]})
      continue
    }
    const files=new Map(packageSourceFiles(plan,row).map(file=>[file.target,file.source]))
    const overlay=row.assembly?planOwnedDependencyOverlays({repo,id:row.assembly,plan}):undefined
    if(overlay)for(const file of overlay.files) {
      if(row.installExcludedRoots&&excludedInstallPath(file.target,row.installExcludedRoots))continue
      if(!files.has(file.target))files.set(file.target,file.source)
    }
    const rootOwned=bundledLibrariesOf(metadata,plan.product)
    const special=[
      {recipe:plan.product.templateEjsRuntime,module:'tavern-template-ejs-runtime-assets'},
    ].find(item=>item.recipe?.packageArtifact===row.packageArtifact)
    const dependencies=ordered(metadata.dependencies??{}).filter(([name])=>!name.startsWith('dsh-nexttavern-'))
    const hasLibraries=dependencies.length>0||Object.keys(rootOwned).length>0
    const dependencyKey=key({dependencies,target:hasLibraries?plan.product.bundleTarget:undefined,rootOwned:ordered(rootOwned),vendorRuntimeFiles:row.vendorRuntimeFiles,
      installExcludedRoots:row.installExcludedRoots,
      platforms:hasLibraries?dependencies.map(([name])=>plan.product.bundlePlatforms?.[name]):undefined,
      shared:hasLibraries?sdkRecipe?.shared?.map(name=>[name,rootLibraries[name]]):undefined,
      pins:hasLibraries?dependencies.map(([name])=>[name,plan.product.bundleLibraries?.[name]]):undefined,
      lock:hasLibraries&&sdkRecipe?lock(sdkRecipe.lockArtifact,Object.fromEntries(dependencies)):undefined,
      special:special?{dependencies:ordered(special.recipe!.dependencies),lock:lock(special.recipe!.lockArtifact,special.recipe!.dependencies),
        implementation:implementation(special.module,'bundled-library-assembly')}:undefined,
      assembly:overlay?{recipe:overlay.assembly,lock:readLock(overlay.lockSource).packages?.['node_modules/'+overlay.assembly.upstreamPackage],
        archive:sourceHash(options.archives[row.assembly!]??(()=>{throw Error('Missing pinned archive: '+row.assembly)})()),
        implementation:implementation('owned-dependency')}:undefined,
      implementation:hasLibraries?implementation('product-assembly','bundled-library-assembly')
        :row.installExcludedRoots?implementation('product-assembly'):undefined})
    units.push({id:'package:'+metadata.name,kind:'owned-package',name:metadata.name,version:metadata.version,target,
      packageArtifact:row.packageArtifact,dependencyKey,
      ...(row.installExcludedRoots?{installExcludedRoots:row.installExcludedRoots}:{}),
      files:[...files].map(([relative,source])=>({source,target:target+'/'+relative})).sort((a,b)=>a.target.localeCompare(b.target)),
      ...(Object.keys(rootOwned).length?{normalizeBundleMetadata:true as const}:{}),
      ...(overlay?{removed:overlay.removed.map(file=>target+'/'+file)}:{})})
  }
  for(const row of plan.product.historicalComponents??[]) {
    const metadata=json<Metadata>(inside(repo,artifact(row.packageArtifact)))
    units.push({id:'historical:'+row.path,kind:'historical-component',name:metadata.name,version:metadata.version,
      target:row.path,packageArtifact:row.packageArtifact,immutableGeneration:row.immutableGeneration,
      dependencyKey:row.immutableGeneration,files:[]})
  }
  if(plan.product.publishedReleases||plan.product.historicalComponents?.some(row=>row.runtime)) {
    const catalog=readPublishedReleaseCatalog(repo,plan)
    const archiveIdentity=(sha256:string)=>{
      const file=options.archives['published:'+sha256]
      if(!file)return {sha256}
      try {
        const actual=fs.realpathSync(file),stat=fs.statSync(actual)
        return {sha256,file:actual,dev:stat.dev,ino:stat.ino,bytes:stat.size,mtime:stat.mtimeMs,ctime:stat.ctimeMs}
      }catch(error) {
        if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error
        return {sha256,file:path.resolve(file),missing:true}
      }
    }
    units.push({id:'released-runtime',kind:'released-runtime',name:'released-runtime',version:'',target:'components',files:[],
      dependencyKey:key({catalog:plan.product.publishedReleases
        ?sourceHash(artifact(plan.product.publishedReleases.catalogArtifact)):undefined,
        explicit:(plan.product.historicalComponents??[]).filter(row=>row.runtime).map(row=>({
          packageArtifact:row.packageArtifact,path:row.path,generation:row.immutableGeneration,runtime:row.runtime})),
        archives:[...new Set(catalog.releases.map(row=>row.archive.sha256))].sort().map(archiveIdentity),
        implementation:implementation('released-component-assembly','released-component-archive','released-component-catalog'),
        archiveHelper:catalog.releases.length?sourceHash(artifact('inventory-runtime-alpha3-operations-release-archive-py')):undefined})})
  }
  for(const row of plan.product.hostForks??[])units.push({id:'host-fork:'+row.name,kind:'host-fork',
    name:row.name,version:row.version,target:row.target,dependencyKey:key({name:row.name,version:row.version}),
    files:plan.artifacts.filter(file=>file.source.startsWith(row.source+'/')).map(file=>({source:file.source,
      target:row.target+'/'+file.source.slice(row.source.length+1)})).sort((a,b)=>a.target.localeCompare(b.target))})
  for(const row of plan.product.bundles??[]) {
    const target=plan.publicRelease.layoutPaths?.[row.layout]
    if(!target)throw Error('Bundle recipe names an unregistered delivery layout: '+row.layout)
    const files=(plan.deliveries??[]).filter(file=>file.layout===row.layout)
      .map(file=>({source:artifact(file.artifact),target:path.posix.join(target,file.path)}))
    const metadataFile=files.find(file=>file.target===target+'/package.json')
    if(!metadataFile)throw Error('Bundle metadata has no registered delivery: '+row.layout)
    const metadata=json<Metadata>(inside(repo,metadataFile.source))
    units.push({id:'bundle:'+row.layout,kind:'bundle',name:metadata.name,version:metadata.version,target,
      dependencyKey:key({layout:row.layout}),files})
  }
  return units
}
type Plan=ProductAssemblyPlan
interface Metadata {
  name: string
  version: string
  files?:string[]
  types?:string
  devDependencies?:Record<string,string>
  exports?:Record<string,string|Record<string,string>>
  scripts?:Record<string,string>
  license?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  bundleDependencies?: string[]
  dsh?: {bundle?: {patch?: unknown}}
}
const json = <T,>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T
const save = (file: string, value: unknown) => {
  fs.mkdirSync(path.dirname(file), {recursive: true})
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
}

const safeRelative = (value: string) => typeof value === 'string' && value !== ''
  && !value.includes('\\') && !value.includes(':') && !value.startsWith('/')
  && value.split('/').every(part => part !== '' && part !== '.' && part !== '..')

function excludedInstallPath(file:string,roots:readonly string[]) {
  const target=file.replace(/^\.\//,'')
  // A source-free private package also leaves its generated declarations
  // in the developer tree. Its nested dependencies have their own policy.
  if(roots.includes('src')&&/^lib\/.*\.d\.[cm]?ts$/.test(target))return true
  return roots.some(root=>target===root||target.startsWith(root+'/'))
}

/** Only edit a freshly parsed installation copy. Preserve JS exports such as
 * ./types and ./client, whose runtime targets are still part of the package. */
function projectInstalledMetadata(pkg:Metadata,roots:readonly string[]) {
  const omitted=(file:string)=>excludedInstallPath(file,roots)
  if(pkg.files)pkg.files=pkg.files.filter(file=>!omitted(file))
  if(pkg.types&&omitted(pkg.types))delete pkg.types
  for(const [key,value] of Object.entries(pkg.exports??{})) {
    if(typeof value==='string') {
      if(omitted(value))delete pkg.exports![key]
    }else if(value.default&&omitted(value.default))delete pkg.exports![key]
    else if(value.types&&omitted(value.types))delete value.types
  }
  if(roots.includes('src'))delete pkg.devDependencies
  if(pkg.scripts&&roots.includes('src')) {
    delete pkg.scripts.bundle
    delete pkg.scripts.watch
    if(!Object.keys(pkg.scripts).length)delete pkg.scripts
  }
}

function packageSourceFiles(plan:Plan,row:ProductPackageRecipe,maintained=true):{source:string;target:string}[] {
  const artifact=(id:string)=>{
    const found=plan.artifacts.find(item=>item.id===id)
    if(!found)throw Error('Unregistered product artifact: '+id)
    return found
  }
  const files=new Map<string,string>()
  if(!row.assembly&&maintained) {
    const prefix=path.posix.dirname(artifact(row.packageArtifact).source)+'/'
    for(const file of plan.artifacts)if(file.source.startsWith(prefix)&&file.public?.execution!=='build-scaffold') {
      files.set(file.source.slice(prefix.length),file.source)
    }
  }
  for(const resource of row.resources??[])files.set(resource.path,artifact(resource.artifact).source)
  // Apply this to destinations, including CSS copied beside loose client modules
  // for developer checkouts. lib/client.js is a sibling of lib/client/.
  if(row.installExcludedRoots)for(const target of files.keys()) {
    if(excludedInstallPath(target,row.installExcludedRoots))files.delete(target)
  }
  return [...files].map(([target,source])=>({source,target})).sort((a,b)=>a.target.localeCompare(b.target))
}

/** Stage a complete, manifest-registered fork tree without activating it. */
export function stageHostForks(repo: string, packageRoot: string, plan: Plan) {
  const recipes = plan.product.hostForks ?? []
  const registered = new Set(plan.artifacts.map(row => row.source))
  const producers=new Map(plan.builds.map(build=>[
    plan.artifacts.find(artifact=>artifact.id===build.artifact)!.source,build,
  ]))
  const rows = recipes.map(row => {
    const allowedVersion = plan.product.bundleTarget?.platform === 'android'
      ? row.name === '@deepseek-ai/dsh-attachment-local' ? '0.4.0-rc.2'
        : row.name === '@deepseek-ai/node-addon-system' ? '0.1.2' : undefined
      : '0.1.7-rc.2'
    if (row.version !== allowedVersion || !safeRelative(row.source)
      || !safeRelative(row.target) || row.target !== `host-overrides/${row.name}`) {
      throw Error('Invalid host fork identity or delivery target: ' + row.name)
    }
    const source = inside(repo, row.source)
    if (!fs.statSync(source).isDirectory() || fs.lstatSync(source).isSymbolicLink()) {
      throw Error('Host fork source is not a regular directory: ' + row.source)
    }
    const metadata = json<Metadata>(inside(repo, `${row.source}/package.json`))
    const allowedLicense = plan.product.bundleTarget?.platform === 'android' &&
      row.name === '@deepseek-ai/node-addon-system' ? 'BSD-3-Clause' : 'MIT'
    if (metadata.name !== row.name || metadata.version !== row.version || metadata.license !== allowedLicense) {
      throw Error('Host fork package identity mismatch: ' + row.name)
    }
    const files = regularPackageFiles(source).filter(file => {
      // Browser producers leave a local input receipt beside their bundle.
      // The same mapped producer owns that receipt; it is not a Host payload member.
      const producer=file.endsWith('.meta.json')
        ?producers.get(`${row.source}/${file.slice(0,-'.meta.json'.length)}`):undefined
      return producer===undefined||producer.kind!==undefined
    }).sort()
    if (!files.length || !files.includes('LICENSE')
      || !files.includes('package.json') || !files.some(file => file === 'ORIGIN.json' || file === 'ORIGIN.md')) {
      throw Error('Host fork provenance or license is missing: ' + row.name)
    }
    // The manifest owns the exact provenance bytes and the package metadata
    // above owns identity. Preserve the original notices without requiring a
    // second copy of the same license or a second metadata format in ORIGIN.
    for (const file of files) {
      if (!safeRelative(file) || !registered.has(`${row.source}/${file}`)
        || file.startsWith('node_modules/') || file.startsWith('.git/')) {
        throw Error('Unregistered host fork member: ' + row.name + '/' + file)
      }
      if (fs.lstatSync(path.join(source, file)).isSymbolicLink()) {
        throw Error('Symbolic link in host fork: ' + row.name + '/' + file)
      }
      if (file.startsWith('lib/') && /\.[cm]?js$/.test(file)) {
        // Canonical compilation owns generation consistency. Staging consumes
        // that mapping, including Typert outputs with no same-named TS file.
        const producer=producers.get(`${row.source}/${file}`)
        if(!producer||!registered.has(producer.entry)) {
          throw Error('Host fork generated JavaScript has no registered producer: '+file)
        }
        const body = fs.readFileSync(path.join(source, file), 'utf8')
        const imports = body.matchAll(/(?:\bfrom\s*|\bimport\s*\(|\brequire\s*\()\s*['"](\.[^'"]+)['"]/g)
        for (const match of imports) {
          const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]!))
          if (!safeRelative(target) || !files.includes(target)) {
            throw Error(`Host fork relative import is missing or escapes its tree: ${file} -> ${match[1]}`)
          }
        }
      }
    }
    return {row, source, files}
  })
  return rows.map(({row, source, files}) => {
    const destination = inside(packageRoot, row.target)
    if (fs.existsSync(destination)) throw Error('Host fork destination already exists: ' + row.target)
    const inventory = files.map(file => {
      const from = path.join(source, file)
      const to = inside(destination, file)
      fs.mkdirSync(path.dirname(to), {recursive: true})
      fs.copyFileSync(from, to)
      return {path: file, sha256: createHash('sha256').update(fs.readFileSync(to)).digest('hex')}
    })
    return {name: row.name, version: row.version, path: row.target,
      status: 'unapplied-host-override' as const, files: inventory}
  })
}

/**
 * The npm command that will report a library's published file set. The
 * JavaScript entry is preferred everywhere: a `.cmd` shim cannot be spawned
 * without a shell on Windows, and running the CLI through this same Node keeps
 * the answer independent of a caller's PATH order.
 */
function resolveNpmCommand(): string {
  const node = path.dirname(process.execPath)
  const candidates = [
    path.join(node, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(node, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    '/usr/bin/npm',
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  throw Error('Cannot find npm next to this Node installation: ' + process.execPath)
}

/**
 * The file set the library's own maintainer publishes, asked of the package
 * manager that will later install it. A whole-directory copy would ship the
 * maintainer's development sources and test fixtures, whose paths and literal
 * credentials belong to their authors and must not travel in our package.
 */
function publishedFiles(source: string): string[] {
  const npm = resolveNpmCommand()
  const args = ['pack', '--dry-run', '--json', '--ignore-scripts', '--no-audit', '--no-fund']
  const result = npm.endsWith('.js')
    ? execFileSync(process.execPath, [npm, ...args], {cwd: source, encoding: 'utf8', timeout: 120_000})
    : execFileSync(npm, args, {cwd: source, encoding: 'utf8', timeout: 120_000})
  const parsed = JSON.parse(result) as {files?: {path: string}[]}[]
  const files = parsed[0]?.files?.map(entry => entry.path).filter(Boolean) ?? []
  if (!files.length) throw Error('Library publishes no files: ' + source)
  return files.map(file => file.replaceAll('\\', '/'))
}


/** Reject bytes that may not travel in this package; asked once per vendored file. */
export type VendorAdmission = (file: string, bytes: Buffer) => boolean

export interface ProductPackageAssemblyOptions {
  repo: string
  output: string
  packageArtifact: string
  archives?: Record<string, string>
  libraryRoot?: string
  admitVendoredFile?: VendorAdmission
  libraryContext?: BundledLibraryAssemblyContext
  developmentRoot?:string
  /** Public compiler plans carry the same registered package/source identities. */
  plan?:ProductAssemblyPlan
}

/** A mapped library must declare exactly one companion for every requested target. */
export function requiredPlatformCompanions(manifest: Pick<Metadata,'name'|'optionalDependencies'>, targets: Record<string, readonly string[]>
): {name: string; version: string}[] {
  const platforms = targets[manifest.name] ?? []
  const optional = manifest.optionalDependencies ?? {}
  const names = Object.keys(optional)
  const matches = (platform: string) => names.filter(name => name.endsWith('-' + platform))
  return platforms.map(platform => {
    const found = matches(platform)
    if (found.length !== 1) {
      throw Error(`${manifest.name} declares ${found.length} platform companions for ${platform}; `
        + 'every declared platform target needs exactly one')
    }
    return {name: found[0]!, version: optional[found[0]!]!}
  })
}

/** Keep private third-party dependencies beside their owner, independent of host peers. */
function vendorLibraries(output: string, owner: string, dependencies: Record<string, string>,
  libraryRoot: string | undefined, pinned: Record<string, string>, admit: VendorAdmission | undefined,
  platforms: Record<string, readonly string[]>, runtimeFiles?: BundledLibraryRuntimeFiles) {
  const libraries = Object.keys(dependencies).filter(name => !name.startsWith('@deepseek-ai/')
    && !name.startsWith('dsh-nexttavern-'))
  const excluded: {library: string; files: number}[] = []
  if (!libraries.length) return excluded
  if (!libraryRoot) throw Error('Product assembly needs a library root for third-party dependencies')
  if (!admit) throw Error('Product assembly needs a vendor admission check for third-party libraries')
  for (const name of libraries) {
    const version = dependencies[name]!
    if (pinned[name] !== version) {
      throw Error(`Third-party dependency is not pinned by the product recipe: ${owner} -> ${name}@${version}`)
    }
    const source = path.join(libraryRoot, name)
    const manifest = json<Metadata>(path.join(source, 'package.json'))
    if (manifest.name !== name || manifest.version !== version) {
      throw Error(`Vendored library differs from its pin: ${name} ${manifest.version} != ${version}`)
    }
    const copies = [
      {library: name, source, expected: version},
      ...requiredPlatformCompanions(manifest, platforms).map(companion => ({
        library: companion.name, source: path.join(libraryRoot, companion.name), expected: companion.version,
      })),
    ]
    for (const copy of copies) {
      // A native companion travels beside its library: koffi resolves the
      // binary from its own `node_modules` sibling, not from the profile.
      const target = inside(output, 'node_modules/' + copy.library)
      const vendored = json<Metadata>(path.join(copy.source, 'package.json'))
      if (vendored.name !== copy.library) {
        throw Error(`Vendored library differs from its declared name: ${copy.library}`)
      }
      if (vendored.version !== copy.expected) {
        throw Error(`Vendored library differs from its pin: ${copy.library} `
          + `${vendored.version} != ${copy.expected}`)
      }
      const files = regularPackageFiles(copy.source)
      const policy = bundledLibraryFilePolicy(vendored, runtimeFiles, files)
      let dropped = 0
      for (const file of files) {
        const from = path.join(copy.source, file)
        if (policy.omit(file) || !admit(file, fs.readFileSync(from))) {
          dropped += 1
          continue
        }
        const to = inside(target, file)
        fs.mkdirSync(path.dirname(to), {recursive: true})
        fs.copyFileSync(from, to)
      }
      if (dropped) excluded.push({library: copy.library, files: dropped})
    }
  }
  return excluded
}

/** The same registered package collector used by the complete product. A
 * component check uses this owner, rather than a junction into build-tools or
 * a second hand-written dependency graph. It never prepares a profile. */
export function assembleProductPackage(options: ProductPackageAssemblyOptions) {
  const repo = fs.realpathSync(options.repo)
  const plan = options.plan??json<Plan>(path.join(repo, 'release/source-manifest.json'))
  const artifact = (id: string) => {
    const row = plan.artifacts.find(item => item.id === id)
    if (!row) throw Error('Unregistered product artifact: ' + id)
    return row
  }
  const historical = plan.product.historicalComponents?.find(row=>row.packageArtifact===options.packageArtifact)
  const rows = [...plan.product.packages,...plan.product.historicalComponents??[]]
    .filter(row => row.packageArtifact === options.packageArtifact)
  if (rows.length !== 1) throw Error('Product package must have exactly one registered recipe')
  const row = rows[0]!
  const ejsRecipe=templateEjsRuntimeRecipeV1(plan),ejsComponent=ejsRecipe?.packageArtifact===row.packageArtifact
  const source = artifact(row.packageArtifact).source
  const pkg = json<Metadata>(inside(repo, source))
  if(row.installExcludedRoots)projectInstalledMetadata(pkg,row.installExcludedRoots)
  const product = json<Metadata>(inside(repo, artifact(plan.product.packageArtifact).source))
  if (!/^dsh-nexttavern-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pkg.name) || pkg.dsh?.bundle !== undefined
    || !historical&&(product.dependencies?.[pkg.name] !== pkg.version
    || product.bundleDependencies?.filter(name => name === pkg.name).length !== 1)) {
    throw Error('Product package identity differs from its root declaration')
  }
  if (Object.keys(pkg.dependencies ?? {}).some(name => name.startsWith('@deepseek-ai/'))) {
    throw Error('Host module must remain a shared peer: ' + pkg.name)
  }
  const output = path.resolve(options.output)
  if (fs.existsSync(output)) throw Error('Product package output must be absent before assembly')
  if (row.assembly) {
    const archive = options.archives?.[row.assembly]
    if (!archive) throw Error('Missing pinned archive: ' + row.assembly)
    const roots=row.installExcludedRoots,development=options.developmentRoot
    // Preserve projected overlay bytes and complete the developer SDK
    // before filtering the installation or adding private dependencies.
    const copyDevelopment=(file:string,source:string)=>{
      if(!development||file.endsWith('.map')||file.startsWith('node_modules/'))return
      const target=inside(development,file)
      if(fs.existsSync(target))return
      fs.mkdirSync(path.dirname(target),{recursive:true})
      fs.copyFileSync(source,target)
    }
    const result = assembleOwnedDependency({repo, id: row.assembly, archive, output, plan,
      ...(roots?{excludeInstalled:(file:string)=>excludedInstallPath(file,roots)}:{}),
      ...(development?{copyDevelopment}:{})})
    if (result.name !== pkg.name || result.version !== pkg.version) throw Error('Assembly identity differs from recipe')
  }
  // Historical resources are a complete output map. In particular, maintained
  // vendor/ storage maps to node_modules/ and must not create a second copy.
  for (const file of packageSourceFiles(plan,row,!historical)) {
    const target = inside(output,file.target)
    if(row.installExcludedRoots&&file.target==='package.json')continue
    fs.mkdirSync(path.dirname(target), {recursive: true})
    fs.copyFileSync(inside(repo,file.source),target)
  }
  const rootRecipe = plan.product.rootBundledLibraries
  const ownedRootLibraries = bundledLibrariesOf(pkg,plan.product)
  for (const [name, version] of Object.entries(ownedRootLibraries)) {
    if (pkg.dependencies?.[name] !== version || plan.product.bundleLibraries?.[name] !== version) {
      throw Error('Unpinned owned bundled SDK: ' + pkg.name + ' -> ' + name)
    }
  }
  const sharedLibraries = new Map<string, string>()
  const shared = (name: string, version: string) => {
    if (!rootRecipe?.shared?.includes(name) || historical || row.immutableGeneration || ejsComponent) return false
    if (!product.bundleDependencies?.includes(name) || rootRecipe.libraries[name] !== version) {
      throw Error('Shared library differs from its product pin: ' + pkg.name + ' -> ' + name)
    }
    sharedLibraries.set(name, version)
    return true
  }
  const ordinaryDependencies = Object.fromEntries(Object.entries(pkg.dependencies ?? {})
    .filter(([name, version]) => !Object.hasOwn(ownedRootLibraries, name) && !ejsComponent
      && !row.immutableGeneration && !shared(name, version)))
  const excludedVendoredFiles = vendorLibraries(output, pkg.name, ordinaryDependencies, options.libraryRoot,
    plan.product.bundleLibraries ?? {}, options.admitVendoredFile, plan.product.bundlePlatforms ?? {}, row.vendorRuntimeFiles)
  if(ejsComponent) {
    materializeTavernTemplateEjsRuntimeDependenciesV1({repo,plan,packageRoot:output,
      context:options.libraryContext,libraryRoot:options.libraryRoot??'',
      admit:options.admitVendoredFile??(()=>{
        throw Error('Template EJS component requires complete locked vendor admission')
      })})
  }
  if (Object.keys(ownedRootLibraries).length) {
    // File pins need the exact closure even outside the installed product.
    // Keep all resolved versions in package.json, including optional peers
    // provided by the product and projected into the private pin on bootstrap.
    const closure=materializeBundledLibraries({target:plan.product.bundleTarget,libraryRoot: options.libraryRoot ?? '', moduleRoot: inside(output, 'node_modules'),
      context: options.libraryContext,
      runtimeFiles: row.vendorRuntimeFiles, shared,
      lockFile: inside(repo, artifact(rootRecipe!.lockArtifact).source), libraries: ownedRootLibraries,
      admit: options.admitVendoredFile ?? (() => {throw Error('Owned SDKs require public vendor admission')})})
    const delivered = topLevelBundledLibraryVersions(closure.packages)
    // Pin identities include package.json. Match the complete lock graph's
    // original ordering even if part of it lives at the product root.
    const versions = sharedLibraries.size
      ? Object.fromEntries([...Object.entries(delivered), ...sharedLibraries].sort(([a], [b]) => a.localeCompare(b)))
      : delivered
    save(path.join(output, 'package.json'), normalizeBundledLibraryMetadata(pkg, versions))
  }else if(row.installExcludedRoots)save(path.join(output,'package.json'),pkg)
  const files = regularPackageFiles(output).sort().map(file => ({path: file,
    sha256: createHash('sha256').update(fs.readFileSync(inside(output, file))).digest('hex')}))
  if(row.immutableGeneration&&createHash('sha256')
    .update(JSON.stringify({name:pkg.name,version:pkg.version,files})).digest('hex')!==row.immutableGeneration) {
    throw Error('Historical product package generation changed: '+pkg.name)
  }
  return {name: pkg.name, version: pkg.version, files, excludedVendoredFiles,
    ...(sharedLibraries.size ? {sharedLibraries: [...sharedLibraries.keys()].sort()} : {})}
}

/** One immutable payload per exact component path. No profile dependency or
 * activation row is created; the containing product already owns its lifetime. */
export function assembleHistoricalProductComponents(options:Omit<ProductPackageAssemblyOptions,'output'|'packageArtifact'>
  &{packageRoot:string}) {
  const plan=options.plan??json<Plan>(path.join(options.repo,'release/source-manifest.json'))
  return (plan.product.historicalComponents??[]).map(row=>{
    const result=assembleProductPackage({...options,packageArtifact:row.packageArtifact,
      output:inside(options.packageRoot,row.path)})
    return {name:result.name,version:result.version,files:result.files,path:row.path}
  })
}

/**
 * Caller owns a fresh candidate directory. Archives are explicit pinned inputs;
 * this operation has no network, pnpm, profile, or installed-package writes.
 * A failed candidate is never returned as usable and is the caller's cleanup.
 */
export function assembleProduct(options: {
  repo: string; packageRoot: string; archives: Record<string, string>; libraryRoot?: string
  admitVendoredFile?: VendorAdmission; includeDevelopmentCopies?: boolean
  projectedFiles?:DevelopmentProjectedFiles
  plan?:ProductAssemblyPlan
}) {
  const libraryContext = createBundledLibraryAssemblyContext()
  const repo = fs.realpathSync(options.repo)
  const plan = options.plan??json<Plan>(path.join(repo, 'release/source-manifest.json'))
  if (!plan.product?.packages.length) throw Error('Missing root product recipe')
  const artifact = (id: string) => {
    const row = plan.artifacts.find(item => item.id === id)
    if (!row) throw Error('Unregistered product artifact: ' + id)
    return row
  }
  const metadata = json<Metadata>(inside(repo, artifact(plan.product.packageArtifact).source))
  if (metadata.name !== plan.publicRelease.packageName || metadata.version !== plan.publicRelease.candidateVersion) {
    throw Error('Product metadata differs from candidate identity')
  }
  const packageRoot = fs.realpathSync(options.packageRoot)
  const owned = plan.product.packages.map(row => {
    const source = artifact(row.packageArtifact).source
    const pkg = json<Metadata>(inside(repo, source))
    if (!/^dsh-nexttavern-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pkg.name) || pkg.dsh?.bundle !== undefined) {
      throw Error('Invalid private product package: ' + pkg.name)
    }
    if (row.assembly && !options.archives[row.assembly]) throw Error('Missing pinned archive: ' + row.assembly)
    const publicMetadata = artifact(row.packageArtifact).public?.path
    return {...row, source, pkg, publicMetadata}
  })
  const names = owned.map(row => row.pkg.name).sort()
  if (new Set(names).size !== names.length) throw Error('Duplicate product package')
  const declared = Object.keys(metadata.dependencies ?? {}).filter(name => name.startsWith('dsh-nexttavern-')).sort()
  const rootLibraries = bundledLibrariesOf(metadata,plan.product)
  const bundledNames = [...names, ...Object.keys(rootLibraries)].sort()
  if (JSON.stringify(names) !== JSON.stringify(declared)
    || JSON.stringify(bundledNames) !== JSON.stringify([...(metadata.bundleDependencies ?? [])].sort())) {
    throw Error('Root dependencies and registered private packages differ')
  }
  for (const [name, version] of Object.entries(rootLibraries)) {
    if (name.startsWith('@deepseek-ai/') || name.startsWith('dsh-nexttavern-')
      || metadata.dependencies?.[name] !== version) throw Error('Unpinned root bundled SDK: ' + name)
  }
  for (const {pkg} of owned) if (metadata.dependencies?.[pkg.name] !== pkg.version) {
    throw Error('Unpinned product dependency: ' + pkg.name)
  }
  // Host packages are supplied by native runtime resolution. Installing a
  // second copy in the profile can shadow that owner even at the same version.
  for (const pkg of [metadata, ...owned.map(row => row.pkg)]) {
    for (const dependency of Object.keys(pkg.dependencies ?? {})) {
      if (dependency.startsWith('@deepseek-ai/')) {
        throw Error('Host module must be a shared peer: ' + pkg.name + ' -> ' + dependency)
      }
    }
  }
  const moduleRoot = inside(packageRoot, 'node_modules')
  if (fs.existsSync(moduleRoot)) throw Error('Candidate dependencies must be absent before assembly')
  fs.mkdirSync(moduleRoot)
  const bundledLibraries = plan.product.rootBundledLibraries
    ? materializeBundledLibraries({target:plan.product.bundleTarget,
      context: libraryContext,
      libraryRoot: options.libraryRoot ?? '', moduleRoot,
      lockFile: inside(repo, artifact(plan.product.rootBundledLibraries.lockArtifact).source),
      libraries: rootLibraries, runtimeFiles: plan.product.rootBundledLibraries.vendorRuntimeFiles,
      admit: options.admitVendoredFile ?? (() => {throw Error('Root SDKs require public vendor admission')}),
    }).packages : []
  const packages = owned.map(({pkg, packageArtifact, assembly, publicMetadata}) => {
    const output = inside(moduleRoot, pkg.name)
    let developmentRoot:string|undefined
    if (assembly && options.includeDevelopmentCopies !== false) {
      if (!publicMetadata) throw Error('Assembled dependency has no public metadata mapping')
      developmentRoot = inside(packageRoot, path.posix.dirname(publicMetadata))
    }
    return assembleProductPackage({repo, plan, output, packageArtifact, archives: options.archives,
      libraryContext,...(developmentRoot?{developmentRoot}:{}),
      ...(options.libraryRoot === undefined ? {} : {libraryRoot: options.libraryRoot}),
      ...(options.admitVendoredFile === undefined ? {} : {admitVendoredFile: options.admitVendoredFile})})
  })
  // The activation layers travel in the same inventory as the compatibility
  // packages: the profile later pins these exact bytes and lists the name in
  // its own bundle roster, so a bundle that is absent, renamed or edited
  // between assembly and installation is rejected rather than installed.
  const bundles = (plan.product.bundles ?? []).map(row => {
    const base = plan.publicRelease.layoutPaths?.[row.layout]
    if (typeof base !== 'string' || base === '') {
      throw Error('Bundle recipe names an unregistered delivery layout: ' + row.layout)
    }
    const directory = inside(packageRoot, base)
    if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
      throw Error('Bundled activation layer is missing from the candidate: ' + base)
    }
    const bundle = json<Metadata>(path.join(directory, 'package.json'))
    const patch = bundle.dsh?.bundle?.patch
    if (typeof patch !== 'string' || patch === '') throw Error('Bundle declares no activation layer: ' + base)
    // DSH reads the declaration as `./cordis.patch.yml`; the containment gate
    // wants the path without that prefix.
    if (!fs.existsSync(inside(directory, patch.replace(/^\.\//, '')))) {
      throw Error('Bundle patch file is missing: ' + base)
    }
    const projected=options.projectedFiles
    const files=projected?Object.keys(projected).filter(file=>file.startsWith(base+'/')).sort()
      .map(file=>({path:file.slice(base.length+1),sha256:projected[file]!.sha256}))
      :regularPackageFiles(directory).map(file=>({path:file,
        sha256:createHash('sha256').update(fs.readFileSync(path.join(directory,file))).digest('hex')}))
    return {name:bundle.name,version:bundle.version,path:base,files}
  })
  const hostForks = stageHostForks(repo, packageRoot, plan)
  const hostForkProfile=plan.product.hostForkProfile
    ?makeHostForkProfile(plan.product.hostForkProfile,plan.product.hostForks??[]):undefined
  const currentRuntime=describeCurrentRuntimeComponents({plan,packageRoot,
    packages:packages.map((row,index)=>({...row,packageArtifact:owned[index]!.packageArtifact}))})
  const explicit=assembleHistoricalProductComponents({...options,plan,libraryContext})
  const released=plan.product.publishedReleases||plan.product.historicalComponents?.some(row=>row.runtime)
    ?materializeReleasedComponents({repo,packageRoot,plan,currentRuntime,
      currentPackages:packages,historicalComponents:explicit,archives:options.archives}):undefined
  // SDK bytes remain distinct from owned plugins and host singleton ownership.
  const inventory = {schemaVersion: 1, productVersion: metadata.version,
    packages: packages.map(({excludedVendoredFiles, ...row}) => row), bundles, hostForks,
    currentRuntime,
    ...(released?{releasedRuntime:released.releasedRuntime}:{}),
    historicalComponents:[...new Map([...explicit,...released?.historicalComponents??[]].map(row=>[row.path,row])).values()],
    ...(hostForkProfile?{hostForkProfile}:{}),
    rootBundledLibraries: rootLibraries, bundledLibraries}
  const excludedVendoredFiles = packages.flatMap(row => row.excludedVendoredFiles
    .map(item => ({package: row.name, ...item})))
  if(inventory.historicalComponents.length) {
    metadata.files=[...new Set([...metadata.files??[],...componentInstallPaths(inventory)])]
  }
  save(path.join(packageRoot,'package.json'),normalizeBundledLibraryMetadata(metadata,
    topLevelBundledLibraryVersions(bundledLibraries)))
  fs.writeFileSync(path.join(packageRoot, 'nexttavern.dependencies.json'), JSON.stringify(inventory) + '\n')
  fs.copyFileSync(inside(repo, artifact(plan.product.patchArtifact).source), path.join(packageRoot, 'cordis.patch.json'))
  return {...inventory, excludedVendoredFiles}
}

/** The caller owns one building/ready transaction and atomic filesystem sinks.
 * Hot application consumes prior inventories; it never enumerates SDK trees. */
export function applyDevelopmentAssembly(options:{
  repo:string;plan:ProductAssemblyPlan;packageRoot:string;archives:Record<string,string>
  units:readonly DevelopmentAssemblyUnit[];stageRoot:string
  previousInventory?:DevelopmentAssemblyInventory;previousKeys?:DevelopmentAssemblyKeys
  projectedFiles?:DevelopmentProjectedFiles
  changedSources:ReadonlySet<string>;libraryRoot?:string;admitVendoredFile?:VendorAdmission
  write(target:string,bytes:Buffer):void
  remove(target:string):void
  replaceOwner(target:string,stagedRoot:string):void
}) {
  const {repo,plan,units}=options
  const keys:DevelopmentAssemblyKeys=Object.fromEntries(units.map(unit=>[unit.id,
    {dependencyKey:unit.dependencyKey,files:unit.files}]))
  const written:DevelopmentAssemblyWrite[]=[],removed:string[]=[],reusedOwners:string[]=[]
  const fact=(root:string,prefix:string,files:readonly {path:string;sha256:string}[],projected=false,missingOnly=false)=>{
    for(const file of files) {
      const target=path.posix.join(prefix,file.path)
      if(missingOnly&&options.projectedFiles?.[target]?.bytes!==undefined)continue
      written.push({path:target,sha256:file.sha256,bytes:(projected?options.projectedFiles?.[target]?.bytes:undefined)
        ??fs.statSync(inside(root,file.path)).size})
    }
  }
  if(!options.previousInventory) {
    const {excludedVendoredFiles:_diagnostics,...inventory}=assembleProduct({repo,packageRoot:options.packageRoot,archives:options.archives,
      libraryRoot:options.libraryRoot,admitVendoredFile:options.admitVendoredFile,includeDevelopmentCopies:false,
      projectedFiles:options.projectedFiles})
    for(const row of inventory.packages)fact(inside(options.packageRoot,'node_modules/'+row.name),'node_modules/'+row.name,row.files)
    for(const row of inventory.bundledLibraries)fact(inside(options.packageRoot,'node_modules/'+row.path),'node_modules/'+row.path,row.files)
    for(const row of inventory.bundles)fact(inside(options.packageRoot,row.path),row.path,row.files,true)
    for(const row of inventory.hostForks)fact(inside(options.packageRoot,row.path),row.path,row.files)
    for(const row of inventory.historicalComponents)fact(inside(options.packageRoot,row.path),row.path,row.files)
    for(const row of inventory.releasedRuntime?.dependencyNamespaces??[])fact(inside(options.packageRoot,row.path),row.path,row.files)
    return {inventory,keys,written,removed,reusedOwners}
  }
  const {excludedVendoredFiles:_diagnostics,...previous}=options.previousInventory as DevelopmentAssemblyInventory
    &{excludedVendoredFiles?:unknown}
  const metadata=json<Metadata>(inside(repo,plan.artifacts.find(row=>row.id===plan.product.packageArtifact)!.source))
  const inventory:DevelopmentAssemblyInventory={...previous,packages:[...previous.packages],
    bundles:[...previous.bundles],hostForks:[...previous.hostForks],historicalComponents:[...previous.historicalComponents??[]],
    productVersion:metadata.version,
    rootBundledLibraries:bundledLibrariesOf(metadata,plan.product),
    ...(plan.product.hostForkProfile?{hostForkProfile:makeHostForkProfile(plan.product.hostForkProfile,plan.product.hostForks??[])}:{})}
  const priorKeys=options.previousKeys??{}
  const remove=(target:string)=>{options.remove(target);removed.push(target)}
  const changed=(source:string)=>options.changedSources.has(source)||options.changedSources.has(path.resolve(repo,source))
  const patch=(unit:DevelopmentAssemblyUnit,files:readonly {path:string;sha256:string}[],previousTarget=unit.target)=>{
    const previousFiles=new Map((priorKeys[unit.id]?.files??[]).map(file=>[file.target,file.source]))
    const targets=new Set(unit.files.map(file=>file.target))
    const updates=new Map<string,{path:string;sha256:string}>(),deleted=new Set<string>()
    for(const target of previousFiles.keys())if(!targets.has(target)) {
      remove(target);deleted.add(target.slice(previousTarget.length+1))
    }
    for(const file of unit.files)if(unit.kind==='bundle'||changed(file.source)||previousFiles.get(file.target)!==file.source) {
      const relative=file.target.slice(unit.target.length+1)
      if(unit.kind==='bundle') {
        // Projection alone owns normalization and publication. Reuse its byte
        // facts instead of copying canonical raw sources over its output.
        const projected=options.projectedFiles?.[file.target]
        const bytes=projected?undefined:fs.readFileSync(inside(options.packageRoot,file.target))
        const sha256=projected?.sha256??createHash('sha256').update(bytes!).digest('hex')
        if(files.find(row=>row.path===relative)?.sha256===sha256)continue
        written.push({path:file.target,sha256,
          bytes:projected?.bytes??bytes?.length??fs.statSync(inside(options.packageRoot,file.target)).size})
        updates.set(relative,{path:relative,sha256})
        continue
      }
      let bytes=fs.readFileSync(inside(repo,file.source))
      if((unit.installExcludedRoots||unit.normalizeBundleMetadata)&&relative==='package.json') {
        let pkg=JSON.parse(bytes.toString('utf8')) as Metadata
        if(unit.installExcludedRoots)projectInstalledMetadata(pkg,unit.installExcludedRoots)
        if(unit.normalizeBundleMetadata) {
          // Reuse the prior SDK closure on a stable dependency key.
          const delivered=json<Metadata>(inside(options.packageRoot,file.target))
          pkg=normalizeBundledLibraryMetadata(pkg,delivered.dependencies??{})
        }
        bytes=Buffer.from(JSON.stringify(pkg,null,2)+'\n')
      }
      const sha256=createHash('sha256').update(bytes).digest('hex')
      options.write(file.target,bytes)
      written.push({path:file.target,sha256,bytes:bytes.length})
      updates.set(relative,{path:relative,sha256})
    }
    // Archive collection already removed maps for this exact overlay layout.
    // A layout change rebuilds its owner; leaf updates cannot reintroduce maps.
    if(!updates.size&&!deleted.size)return files as {path:string;sha256:string}[]
    const result=files.filter(file=>!deleted.has(file.path)&&!updates.has(file.path))
    result.push(...updates.values())
    return result.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
  }
  const topRoots=(rows:readonly {path:string}[])=>[...new Set(rows.map(row=>row.path.split('/node_modules/')[0]!))]
  const activeIds=new Set(units.map(unit=>unit.id))
  const previousOwners=new Map(Object.entries(priorKeys))
  const previousReleasedPaths=new Set((previous.releasedRuntime?.components??[]).flatMap(row=>row.path?[row.path]:[]))
  // Older schema-1 inventories already admitted these paths, before history
  // owners had keys. Their removal still belongs to the whole directory.
  for(const row of previous.historicalComponents??[])if(!previousReleasedPaths.has(row.path)&&!previousOwners.has('historical:'+row.path))
    previousOwners.set('historical:'+row.path,{dependencyKey:'',files:[]})
  for(const [id,key] of previousOwners)if(!activeIds.has(id)) {
    if(id==='released-runtime')continue
    if(id==='root-libraries') {
      for(const root of topRoots(previous.bundledLibraries))remove('node_modules/'+root)
      inventory.bundledLibraries=[]
    }else if(id.startsWith('package:')) {
      const name=id.slice('package:'.length)
      remove('node_modules/'+name);inventory.packages=inventory.packages.filter(row=>row.name!==name)
    }else if(id.startsWith('historical:')) {
      const target=id.slice('historical:'.length)
      remove(target);inventory.historicalComponents=inventory.historicalComponents.filter(row=>row.path!==target)
    }else {
      for(const file of key.files)remove(file.target)
      if(id.startsWith('host-fork:'))inventory.hostForks=inventory.hostForks.filter(row=>row.name!==id.slice('host-fork:'.length))
      else inventory.bundles=inventory.bundles.filter(row=>key.files.every(file=>!file.target.startsWith(row.path+'/')))
    }
  }
  for(const [index,unit] of units.entries()) {
    if(unit.kind==='released-runtime')continue
    const oldKey=priorKeys[unit.id],sameDependencies=oldKey?.dependencyKey===unit.dependencyKey
    if(unit.kind==='root-libraries') {
      if(sameDependencies){reusedOwners.push(unit.id);continue}
      const stage=path.join(options.stageRoot,'root-libraries-'+index)
      fs.mkdirSync(stage,{recursive:true})
      const recipe=plan.product.rootBundledLibraries!
      const lock=plan.artifacts.find(row=>row.id===recipe.lockArtifact)!
      const result=materializeBundledLibraries({target:plan.product.bundleTarget,libraryRoot:options.libraryRoot??'',moduleRoot:stage,
        lockFile:inside(repo,lock.source),libraries:inventory.rootBundledLibraries,
        runtimeFiles:recipe.vendorRuntimeFiles,
        admit:options.admitVendoredFile??(()=>{throw Error('Root SDKs require public vendor admission')})})
      for(const row of result.packages)fact(inside(stage,row.path),'node_modules/'+row.path,row.files)
      const roots=topRoots(result.packages)
      for(const root of roots)options.replaceOwner('node_modules/'+root,inside(stage,root))
      for(const root of topRoots(previous.bundledLibraries))if(!roots.includes(root))remove('node_modules/'+root)
      inventory.bundledLibraries=result.packages
      continue
    }
    if(unit.kind==='owned-package'||unit.kind==='historical-component') {
      const historical=unit.kind==='historical-component'
      const old=historical?inventory.historicalComponents.find(row=>row.path===unit.target)
        :inventory.packages.find(row=>row.name===unit.name)
      if(unit.immutableGeneration&&sameDependencies&&old) {
        reusedOwners.push(unit.id)
      }else if(historical&&!oldKey&&old&&createHash('sha256')
        .update(JSON.stringify({name:old.name,version:old.version,files:old.files})).digest('hex')===unit.immutableGeneration) {
        // One metadata-only adoption of an old ready inventory establishes its
        // new key. Existing byte receipts win; absent lengths need only stat.
        fact(inside(options.packageRoot,unit.target),unit.target,old.files,false,true)
        reusedOwners.push(unit.id)
      }else if(!historical&&sameDependencies&&old) {
        const files=patch(unit,old.files)
        inventory.packages=inventory.packages.map(row=>row===old?{...old,version:unit.version,files}:row)
        reusedOwners.push(unit.id)
      }else {
        const stage=path.join(options.stageRoot,'owned-'+index)
        fs.mkdirSync(path.dirname(stage),{recursive:true})
        const row=assembleProductPackage({repo,plan,output:stage,packageArtifact:unit.packageArtifact!,
          archives:options.archives,libraryRoot:options.libraryRoot,admitVendoredFile:options.admitVendoredFile})
        fact(stage,unit.target,row.files)
        options.replaceOwner(unit.target,stage)
        const {excludedVendoredFiles:_excluded,...entry}=row
        if(historical) {
          const component={...entry,path:unit.target}
          inventory.historicalComponents=old?inventory.historicalComponents.map(item=>item===old?component:item)
            :[...inventory.historicalComponents,component]
        }else inventory.packages=old?inventory.packages.map(item=>item===old?entry:item):[...inventory.packages,entry]
      }
      continue
    }
    const old=unit.kind==='host-fork'?inventory.hostForks.find(row=>row.name===unit.name)
      :inventory.bundles.find(row=>oldKey
        ?oldKey.files.some(file=>file.target===row.path+'/package.json'):row.path===unit.target)
    // A layout keeps its owner ID when its directory or package name changes.
    // Old keys identify its prior row; only the new projection owns new facts.
    const files=patch(unit,unit.kind==='bundle'&&old?.path!==unit.target?[]:old?.files??[],old?.path)
    if(unit.kind==='host-fork') {
      const row={name:unit.name,version:unit.version,path:unit.target,status:'unapplied-host-override' as const,files}
      inventory.hostForks=old?inventory.hostForks.map(item=>item===old?row:item):[...inventory.hostForks,row]
    }else {
      const row={name:unit.name,version:unit.version,path:unit.target,files}
      inventory.bundles=old?inventory.bundles.map(item=>item===old?row:item):[...inventory.bundles,row]
    }
    if(sameDependencies)reusedOwners.push(unit.id)
  }
  inventory.currentRuntime=describeCurrentRuntimeComponents({plan,packageRoot:options.packageRoot,
    packages:plan.product.packages.map(recipe=>{
      const source=plan.artifacts.find(row=>row.id===recipe.packageArtifact)!.source
      const metadata=json<Metadata>(inside(repo,source)),row=inventory.packages.find(item=>item.name===metadata.name)!
      return {...row,packageArtifact:recipe.packageArtifact}
    })})
  if(plan.product.publishedReleases||plan.product.historicalComponents?.some(row=>row.runtime)||previous.releasedRuntime) {
    const unit=units.find(row=>row.kind==='released-runtime'),old=priorKeys['released-runtime']
    const sameRuntime=JSON.stringify(previous.currentRuntime)===JSON.stringify(inventory.currentRuntime)
    if(unit&&old?.dependencyKey===unit.dependencyKey&&sameRuntime&&previous.releasedRuntime) {
      reusedOwners.push('released-runtime')
    }else {
      const committed=new Set<string>()
      const released=materializeReleasedComponents({repo,plan,packageRoot:options.packageRoot,
        currentRuntime:inventory.currentRuntime,currentPackages:inventory.packages,
        historicalComponents:inventory.historicalComponents,archives:options.archives,
        ...(!old?.dependencyKey.startsWith('interrupted:')?{previous:{historicalComponents:previous.historicalComponents,
          ...(previous.releasedRuntime?{releasedRuntime:previous.releasedRuntime}:{})}}:{}),
        stageRoot:path.join(options.stageRoot,'released-runtime'),commit:(target,staged)=>{
          options.replaceOwner(target,staged);committed.add(target)
        }})
      const explicitPaths=new Set((plan.product.historicalComponents??[]).map(row=>row.path))
      const retained=new Set([...explicitPaths,...released.historicalComponents.map(row=>row.path)])
      for(const target of previousReleasedPaths)if(!retained.has(target))remove(target)
      const namespaces=new Set((released.releasedRuntime.dependencyNamespaces??[]).map(row=>row.path))
      for(const row of previous.releasedRuntime?.dependencyNamespaces??[])if(!namespaces.has(row.path))remove(row.path)
      for(const row of released.historicalComponents)if(committed.has(row.path))fact(inside(options.packageRoot,row.path),row.path,row.files)
      for(const row of released.releasedRuntime.dependencyNamespaces??[])if(committed.has(row.path))
        fact(inside(options.packageRoot,row.path),row.path,row.files)
      inventory.historicalComponents=[...new Map([
        ...inventory.historicalComponents.filter(row=>explicitPaths.has(row.path)||!previousReleasedPaths.has(row.path)),
        ...released.historicalComponents].map(row=>[row.path,row])).values()]
      inventory.releasedRuntime=released.releasedRuntime
    }
  }
  return {inventory,keys,written,removed,reusedOwners}
}
