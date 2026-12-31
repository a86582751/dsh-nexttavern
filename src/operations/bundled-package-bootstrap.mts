/** Verify the installed product's private dependencies before preparing durable pins. */
import fs from 'node:fs'
import path from 'node:path'
import {createRequire, findPackageJSON} from 'node:module'
import {pathToFileURL} from 'node:url'
import type {CurrentRuntimeComponents,ReleasedComponentRef,ReleasedRuntimeComponent,ReleasedRuntimeInventory}
  from './released-component-types.mjs'
import {withFileLock} from '@deepseek-ai/dsh-atomic-write'
import {contained, isHomeTransactionBusy} from './public-transaction.mjs'
import {prepareProtectedPackages, protectedGeneration, recoverProtectedPackages, verifyProtectedPackage, verifyProtectedActivation,
  type ProtectedFile, type VerifiedProtectedSource} from './protected-packages.mjs'

export interface BundledPackageSpec {
  name: string
  version: string
  files: ProtectedFile[]
}
/**
 * One optional activation layer the product ships, as release assembly
 * inventoried it. A bundle is not a compatibility package: it carries its own
 * `dsh.bundle.patch`, so it belongs in the profile's bundle roster and its
 * bytes travel under the same inventory gate as every other member.
 */
export interface BundledBundleSpec extends BundledPackageSpec {
  /** Package-root relative directory the shipped tree lives in. */
  path: string
}
/** Same-name historical generations are addressed inside the pinned product,
 * never added to npm resolution or the profile's activation roster. */
export interface BundledHistoricalComponentSpec extends BundledPackageSpec {
  path:string
}
interface BundleInventory {
  schemaVersion: 1
  productVersion: string
  packages: (BundledPackageSpec & {sharedLibraries?: string[]})[]
  bundledLibraries?: (BundledPackageSpec & {path: string})[]
  bundles?: BundledBundleSpec[]
  historicalComponents?:BundledHistoricalComponentSpec[]
  currentRuntime?:CurrentRuntimeComponents
  releasedRuntime?:ReleasedRuntimeInventory
}
interface PackageMetadata {
  name: string
  version: string
  dependencies?: Record<string, string>
  bundleDependencies?: string[]
  peerDependencies?: Record<string, string>
  peerDependenciesMeta?: Record<string, {optional?: boolean}>
  dsh?: {bundle?: {patch?: unknown}; client?: unknown}
}
const readJson = <T,>(file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as T
export type PeerManifestResolver = (name: string, parentURL: string) => string | undefined

/**
 * Whether a bootstrap failure was the host's own profile writer lock still
 * being held. `withFileLock` names exactly this condition, and the caller that
 * can retry later distinguishes it from a real verification or write failure
 * instead of reporting a busy profile as a broken install.
 */
export function isWriterLockBusy(error: unknown): boolean {
  return isHomeTransactionBusy(error)
    || error instanceof Error && error.message.includes('timed out waiting for the writer lock')
}

function peerPackage(anchor: string, name: string, optional: boolean, resolveManifest?: PeerManifestResolver): string | null {
  try {
    // Some host peers expose only subpaths (node-addon-system/flock), or only
    // ESM conditions. Their package owner is the identity boundary; requiring
    // a nonexistent CJS root export would reject an otherwise valid graph.
    // Node's findPackageJSON ignores module hooks. A running profile must use
    // the host's package owner service, just like its actual module imports.
    // Plain on-disk graphs (offline admission) retain the physical lookup.
    const metadata = resolveManifest ? resolveManifest(name, pathToFileURL(anchor).href)
      : findPackageJSON(name, pathToFileURL(anchor))
    if (!metadata && optional) return null
    if (!metadata) throw Error('No package metadata for peer: ' + name)
    return fs.realpathSync(metadata)
  } catch (error) {
    if (optional && ['MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND'].includes((error as NodeJS.ErrnoException).code ?? '')) return null
    throw error
  }
}

function verifyPeers(metadataPath: string, metadata: PackageMetadata, hostAnchor: string,
  productAnchor: string, ownedNames: ReadonlySet<string>, resolveManifest?: PeerManifestResolver,
  ownedPeerManifests?:ReadonlyMap<string,string>) {
  for (const peer of Object.keys(metadata.peerDependencies ?? {})) {
    const optional = metadata.peerDependenciesMeta?.[peer]?.optional === true
    // Compatibility peers share the product's private owner even before profile
    // relink; host services must still resolve to the host's exact singleton.
    const owned = peer.startsWith('dsh-nexttavern-')
    if (owned && !ownedNames.has(peer)) throw Error('Uninventoried owned peer: ' + peer)
    // Non-owned peers come from the Harness namespace. A third-party library
    // declared as a host peer resolves only
    // when the harness happens to depend on it, which ships a product that
    // cannot start on a profile the harness does not sit above.
    if (!owned && !peer.startsWith('@deepseek-ai/')) {
      throw Error('Third-party peer is not a host service; declare it as a bundle dependency: '
        + metadata.name + ' -> ' + peer)
    }
    const namespace=owned?ownedPeerManifests?.get(peer):undefined
    const reference = owned ? productAnchor : hostAnchor
    // Frozen Workers use physical Node lookup inside their dependency
    // namespace. Its admitted manifest is already the exact expected owner.
    const actual=peerPackage(metadataPath,peer,optional,namespace?undefined:resolveManifest)
    const expected=namespace??peerPackage(reference,peer,optional,resolveManifest)
    // Cordis recognises Schemastery by the registered symbol and schema shape.
    // pnpm may materialise the same published version separately for another
    // profile plugin. Keep exact instance identity for actual host services.
    const compatibleSchema = actual !== expected && peer === '@deepseek-ai/schemastery'
      && actual !== null && expected !== null
      && readJson<PackageMetadata>(actual).version === readJson<PackageMetadata>(expected).version
    if (actual !== expected && !compatibleSchema) {
      throw Error('Compatibility dependency uses a different host peer: ' + metadata.name + ' -> ' + peer)
    }
  }
}

/**
 * Structural identity of an installed product bundle: its manifest, the
 * inventory release assembly emitted, and the exact owned names.
 *
 * Nothing here hashes a member or resolves a peer, so a caller can decide from
 * identity alone whether durable references are already current. Byte
 * admission stays where it is charged, once per locked preparation round.
 */
export function readBundleIdentity(productRoot: string) {
  productRoot = fs.realpathSync(productRoot)
  const rootManifest = contained(productRoot, 'package.json')
  const product = readJson<PackageMetadata>(rootManifest)
  const inventory = readJson<BundleInventory>(contained(productRoot, 'nexttavern.dependencies.json'))
  if (product.name !== 'dsh-nexttavern' || typeof product.version !== 'string' || !product.version.trim()
    || inventory.schemaVersion !== 1 || typeof inventory.productVersion !== 'string'
    || inventory.productVersion !== product.version || !Array.isArray(inventory.packages)) {
    throw Error('Bundled dependency inventory does not match this NextTavern version')
  }
  const bundledNames = (product.bundleDependencies ?? []).filter(name => name.startsWith('dsh-nexttavern-')).sort()
  const declaredNames = Object.keys(product.dependencies ?? {}).filter(name => name.startsWith('dsh-nexttavern-')).sort()
  const inventoriedNames = inventory.packages.map(spec => spec.name).sort()
  if (JSON.stringify(bundledNames) !== JSON.stringify(inventoriedNames)
    || JSON.stringify(declaredNames) !== JSON.stringify(inventoriedNames)) {
    throw Error('Bundled compatibility inventory is incomplete')
  }
  const seen = new Set<string>()
  const sharedLibraries = new Map<string, BundledPackageSpec & {pinFiles: BundledPackageSpec['files']}>()
  const packages = inventory.packages.map(spec => {
    if (typeof spec.name !== 'string' || !/^dsh-nexttavern-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spec.name)
      || seen.has(spec.name) || typeof spec.version !== 'string' || !spec.version.trim() || !Array.isArray(spec.files)) {
      throw Error('Invalid or duplicate bundled compatibility identity')
    }
    seen.add(spec.name)
    if (!Array.isArray(product.bundleDependencies) || !product.bundleDependencies.includes(spec.name)
      || product.dependencies?.[spec.name] !== spec.version) {
      throw Error('Compatibility dependency is not exactly pinned and bundled: ' + spec.name)
    }
    // The installed product shares locked leaves. The independently resolvable
    // file: generation still names every byte of its private node_modules tree.
    const sharedFiles = spec.sharedLibraries?.flatMap(name => {
      const known = sharedLibraries.get(name)
      if (known) return known.pinFiles
      const library = inventory.bundledLibraries?.find(row => row.path === name)
      if (!library || library.name !== name || library.version !== product.dependencies?.[name]
        || !product.bundleDependencies?.includes(name)) throw Error('Unpinned shared library: ' + name)
      const pinFiles = library.files.map(file => ({path: 'node_modules/' + name + '/' + file.path, sha256: file.sha256}))
      sharedLibraries.set(name, {...library, pinFiles})
      return pinFiles
    })
    const pinFiles = sharedFiles ? spec.files.concat(sharedFiles) : spec.files
    return {name: spec.name, version: spec.version, files: spec.files, pinFiles,
      generation: protectedGeneration({name: spec.name, version: spec.version, files: pinFiles})}
  })
  // Bundles ship beside their consumers instead of inside `node_modules`, so
  // they carry their own package-root relative directory and reuse the same
  // inventory gate: the profile later pins these exact bytes and lists the
  // name in its own bundle roster.
  const bundles = (inventory.bundles ?? []).map(spec => {
    if (typeof spec.name !== 'string' || !/^dsh-nexttavern-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spec.name)
      || seen.has(spec.name) || typeof spec.version !== 'string' || !spec.version.trim()
      || typeof spec.path !== 'string' || spec.path === '' || path.isAbsolute(spec.path)
      || spec.path.includes('\\') || !Array.isArray(spec.files)) {
      throw Error('Invalid or duplicate bundled activation layer')
    }
    seen.add(spec.name)
    const source = contained(productRoot, spec.path)
    if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) {
      throw Error('Bundled activation layer is missing: ' + spec.name)
    }
    return {name: spec.name, version: spec.version, files: spec.files, path: spec.path, source,
      generation: protectedGeneration({name: spec.name, version: spec.version, files: spec.files}),
      bundle: true as const}
  })
  const historicalPaths=new Set<string>()
  const historicalComponents=(inventory.historicalComponents??[]).map(spec=>{
    if(historicalPaths.has(spec.path))throw Error('Duplicate historical component path: '+spec.path)
    historicalPaths.add(spec.path)
    const source=contained(productRoot,spec.path)
    return {...spec,source,generation:protectedGeneration(spec)}
  })
  // Only declared execution closures can select historical bytes. A directory
  // or legacy history row alone does not make an unreleased component runnable.
  const currentByGeneration=new Map(packages.map(spec=>[spec.name+'\0'+spec.generation,spec])),
    historicalByPath=new Map(historicalComponents.map(spec=>[spec.path,spec]))
  const runtimeComponents=new Map<string,ReleasedRuntimeComponent&{source:string;files:ProtectedFile[]}>()
  for(const closure of [inventory.currentRuntime,inventory.releasedRuntime]) {
    if(!closure)continue
    if(closure.schemaVersion!==1)throw Error('Unsupported runtime component inventory')
    for(const binding of closure.components) {
      const relative=binding.path??'node_modules/'+binding.name
      const spec=relative==='node_modules/'+binding.name
        ?currentByGeneration.get(binding.name+'\0'+binding.generation):historicalByPath.get(relative)
      if(!spec||spec.name!==binding.name||spec.generation!==binding.generation||spec.version!==binding.version)
        throw Error('Runtime component is not inventoried: '+binding.name)
      const key=runtimeComponentKey(binding),existing=runtimeComponents.get(key)
      if(closure===inventory.releasedRuntime&&!binding.path&&!existing)
        throw Error('Released runtime component has no matching current instance: '+binding.name)
      if(existing&&(existing.factory!==binding.factory||existing.path!==binding.path
        ||JSON.stringify(existing.dependencies)!==JSON.stringify(binding.dependencies))) {
        throw Error('Conflicting runtime component binding: '+binding.name)
      }
      runtimeComponents.set(key,{...binding,source:contained(productRoot,relative),files:spec.files})
    }
  }
  const dependencyNamespaces=new Map<string,NonNullable<ReleasedRuntimeInventory['dependencyNamespaces']>[number]&{
    source:string;version:string}>()
  for(const namespace of inventory.releasedRuntime?.dependencyNamespaces??[]) {
    const key=runtimeComponentKey(namespace.component),component=runtimeComponents.get(key),
      dependency=runtimeComponents.get(runtimeComponentKey(namespace.dependency))
    if(!component?.path||!dependency||!component.dependencies.typescript
      ||runtimeComponentKey(component.dependencies.typescript)!==runtimeComponentKey(namespace.dependency)
      ||namespace.path!==path.posix.join(path.posix.dirname(component.path),'node_modules',dependency.name)
      ||dependencyNamespaces.has(key))throw Error('Invalid runtime dependency namespace')
    dependencyNamespaces.set(key,{...namespace,source:contained(productRoot,namespace.path),version:dependency.version})
  }
  for(const component of runtimeComponents.values()) {
    if(component.path&&component.dependencies.typescript&&!dependencyNamespaces.has(runtimeComponentKey(component)))
      throw Error('Historical runtime dependency namespace is missing: '+component.name)
  }
  return {productRoot, rootManifest, metadata: product, version: product.version, packages, bundles,historicalComponents,sharedLibraries,
    currentRuntime:inventory.currentRuntime,releasedRuntime:inventory.releasedRuntime,runtimeComponents,dependencyNamespaces,
    }
}

const runtimeComponentKey=(ref:ReleasedComponentRef)=>ref.name+'\0'+ref.generation+'\0'+(ref.context??'')

/**
 * The inventory is emitted by release assembly, never computed by trusting an
 * arbitrary installed package. Returned modules remain inside the root bundle:
 * pinning a future profile resolution must not switch a running process's graph.
 */
function inspectBundle(productRoot: string, hostAnchor: string, resolveManifest?: PeerManifestResolver,
  sharedBytes?: Map<string, Buffer>, verify = verifyProtectedPackage) {
  const identity = readBundleIdentity(productRoot)
  const hostManifest = fs.realpathSync(hostAnchor)
  const ownedNames = new Set(identity.packages.map(spec => spec.name))
  verifyPeers(identity.rootManifest, identity.metadata, hostManifest, identity.rootManifest, ownedNames, resolveManifest)
  const productResolver = createRequire(identity.rootManifest)
  for (const library of identity.sharedLibraries.values()) {
    verify(contained(identity.productRoot, 'node_modules/' + library.name), library, sharedBytes)
  }
  const packages = identity.packages.map(spec => {
    const source = fs.realpathSync(contained(identity.productRoot, 'node_modules/' + spec.name))
    const metadataPath = fs.realpathSync(productResolver.resolve(spec.name + '/package.json'))
    if (metadataPath !== path.join(source, 'package.json')) throw Error('Compatibility package escaped its product bundle')
    // Read the verified manifest before following its entry and peer declarations.
    const metadata: PackageMetadata = verify(source, spec)
    if (metadata.dsh?.bundle !== undefined) {
      throw Error('Bundled compatibility identity or activation layer differs: ' + spec.name)
    }
    const entry = fs.realpathSync(productResolver.resolve(spec.name))
    const relativeEntry = path.relative(source, entry).replaceAll('\\', '/')
    if (contained(source, relativeEntry) !== entry) throw Error('Compatibility entry escaped its bundle')
    verifyPeers(metadataPath, metadata, hostManifest, identity.rootManifest, ownedNames, resolveManifest)
    // The generation names exactly these bytes, so the transaction that may
    // write them can reuse this verification instead of reading the tree again.
    // A package without an activation layer that declares `dsh.client` is a
    // browser half: this product's own Loader row mounts it, and no manager may
    // mount a second one. Admission is where that is knowable, because the
    // identity-only read that decides whether a round is needed must not read
    // these bytes at all - the profile receipt carries the claim instead.
    return {...spec, source, entry, ...(metadata.dsh?.client === undefined ? {} : {client: true as const})}
  })
  // The activation layers take the opposite side of the compatibility gate:
  // a compatibility package that declared `dsh.bundle` was already rejected,
  // and a shipped bundle without one could never compose a loader entry.
  const bundles = identity.bundles.map(spec => {
    const source = fs.realpathSync(spec.source)
    const metadata: PackageMetadata = verify(source, spec)
    if (typeof metadata.dsh?.bundle?.patch !== 'string' || metadata.dsh.bundle.patch === '') {
      throw Error('Bundled activation layer identity differs: ' + spec.name)
    }
    return {...spec, source}
  })
  for(const namespace of identity.dependencyNamespaces.values()) {
    verify(namespace.source,{name:namespace.dependency.name,version:namespace.version,files:namespace.files})
  }
  const bindingsByPath=new Map([...identity.runtimeComponents.values()].map(row=>[row.path,row]))
  const historicalComponents=identity.historicalComponents.map(spec=>{
    const source=fs.realpathSync(spec.source),metadataPath=path.join(source,'package.json')
    const metadata: PackageMetadata = verify(source,spec)
    if(metadata.dsh?.bundle!==undefined)throw Error('Historical component identity differs: '+spec.name)
    const binding=bindingsByPath.get(spec.path),
      namespace=binding?identity.dependencyNamespaces.get(runtimeComponentKey(binding)):undefined,
      peerManifests=namespace?new Map([[namespace.dependency.name,path.join(namespace.source,'package.json')]]):undefined
    verifyPeers(metadataPath,metadata,hostManifest,identity.rootManifest,ownedNames,resolveManifest,peerManifests)
    return {...spec,source}
  })
  return {identity,bundle:{productRoot: identity.productRoot, version: identity.version, packages, bundles,historicalComponents}}
}

export function inspectBundledPackages(productRoot: string, hostAnchor: string, resolveManifest?: PeerManifestResolver) {
  return inspectBundle(productRoot,hostAnchor,resolveManifest).bundle
}

type RuntimeBinding = ReleasedRuntimeComponent & {source:string;files:ProtectedFile[]}

// Keep only the execution catalog. Profile pins, their shared library trees
// and the rest of the installation inventory can be released after admission.
function runtimeCatalog({productRoot,currentRuntime,releasedRuntime,runtimeComponents}:ReturnType<typeof readBundleIdentity>) {
  return {productRoot,currentRuntime,releasedRuntime,
    component(ref?:ReleasedComponentRef) {return ref && runtimeComponents.get(runtimeComponentKey(ref))}
  }
}

export interface BundledRuntimeActivation {
  readonly catalog: ReturnType<typeof runtimeCatalog>
  owns(binding:ReleasedRuntimeComponent,source:string):boolean
}
const activeRuntimeBundles=new WeakMap<object,BundledRuntimeActivation>()

/** Remember the Loader's verified private tree only for this live activation.
 * Installation receipts and inventory-only reads cannot create this proof. */
export async function admitBundledRuntimeActivation(profile:object,productRoot:string,hostAnchor:string,
  signal:AbortSignal,resolveManifest?:PeerManifestResolver):Promise<void> {
  const {identity,bundle}=await verifyProtectedActivation(signal,
    verify=>inspectBundle(productRoot,hostAnchor,resolveManifest,undefined,verify))
  signal.throwIfAborted()
  const current=new Map(bundle.packages.map(row=>[row.name,row.source])),
    historical=new Map(bundle.historicalComponents.map(row=>[row.path,row.source]))
  const components=new Map([...identity.runtimeComponents].map(([key,component])=>[key,{
    version:component.version,factory:component.factory,path:component.path,dependencies:JSON.stringify(component.dependencies),
    source:component.path?historical.get(component.path):current.get(component.name),
  }]))
  const active:BundledRuntimeActivation=Object.freeze({
    catalog:runtimeCatalog(identity),
    owns(binding:ReleasedRuntimeComponent,source:string) {
      if(activeRuntimeBundles.get(profile)!==active)return false
      const verified=components.get(runtimeComponentKey(binding))
      return verified?.source===source&&verified.version===binding.version
        &&verified.factory===binding.factory&&verified.path===binding.path
        &&verified.dependencies===JSON.stringify(binding.dependencies)
    }
  })
  activeRuntimeBundles.set(profile,active)
  signal.addEventListener('abort',()=>{
    if(activeRuntimeBundles.get(profile)===active)activeRuntimeBundles.delete(profile)
  },{once:true})
}

export function bundledRuntimeActivation(profile:object|undefined,productRoot:string):BundledRuntimeActivation|undefined {
  const active=profile?activeRuntimeBundles.get(profile):undefined
  return active?.catalog.productRoot===productRoot?active:undefined
}

/** Core owners share one installed catalog for this Loader lifetime only.
 * Standalone loads and retired activations still need the exact package bytes. */
export function bundledRuntimeAssets(profile:object|undefined,productRoot:string) {
  const admission=bundledRuntimeActivation(profile,productRoot)
  const identity=admission?.catalog??runtimeCatalog(readBundleIdentity(productRoot))
  return {
    identity,require:createRequire(path.join(productRoot,'package.json')),
    verify(binding:RuntimeBinding,source:string) {
      if(!admission?.owns(binding,source))verifyProtectedPackage(source,binding)
    },
  }
}
export type BundledRuntimeAssets=ReturnType<typeof bundledRuntimeAssets>

/**
 * Reclaim one writer lock whose recorded owner is gone.
 *
 * `withFileLock` never removes a lock, because file age cannot prove that its
 * owner stopped. A host killed mid-transaction leaves exactly such a lock, and
 * without this the profile stays permanently busy for every later product
 * start. Only a lock naming a process that no longer exists is reclaimed, and
 * only after a normal acquisition already failed, so a live writer is never
 * interrupted. `recoverProtectedPackages` then rolls back that owner's
 * interrupted transaction under the writer lock this reclaim just took.
 */
function reclaimOrphanedLock(lockPath: string): boolean {
  let owner: number
  try {
    owner = Number.parseInt(fs.readFileSync(lockPath, 'utf8').trim(), 10)
  } catch {
    return false
  }
  if (!Number.isSafeInteger(owner) || owner <= 0 || owner === process.pid) return false
  try {
    // Signal 0 asks whether the process exists without touching it.
    process.kill(owner, 0)
    return false
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') return false
  }
  fs.rmSync(lockPath, {force: true})
  return true
}

/**
 * Bootstrap never runs pnpm inside the loading host. Private bundled modules
 * are usable now; profile file: references take effect on a later package-manager
 * operation. That distinction is preserved in the result, not hidden as success.
 *
 * `lockWaitMs` must exceed the host lock hold this caller can overlap. The
 * default suits an uncontended hand-off; a scheduler that runs beside the
 * official manager's own pnpm transaction states its own bound instead of
 * failing on the manager's lock window.
 */
export async function bootstrapBundledPackages(options: {
  productRoot: string; hostAnchor: string; home: string; profile: string; backup: string
  resolvePeerManifest?: PeerManifestResolver
  lockWaitMs?: number
}) {
  if (!/^[a-zA-Z0-9_-]+$/.test(options.profile)) throw Error('Invalid profile name')
  const manifest = contained(fs.realpathSync(options.home), `profiles/${options.profile}/package.json`)
  const run = () => withFileLock(manifest, async () => {
    const recovered = recoverProtectedPackages(options.home)
    const sharedBytes = new Map<string, Buffer>()
    const {bundle} = inspectBundle(options.productRoot, options.hostAnchor, options.resolvePeerManifest, sharedBytes)
    // This round's own admission is the verification the write plan reuses:
    // both run inside the same writer lock, so the plan never re-reads a tree
    // this call just hashed.
    const verifiedSources: VerifiedProtectedSource[] = []
    const packages = bundle.packages.map(({pinFiles, ...pkg}) => {
      verifiedSources.push({source: pkg.source, generation: pkg.generation,
        ...(pinFiles === pkg.files ? {} : {sharedBytes})})
      return {...pkg, files: pinFiles}
    })
    for (const {source, generation} of bundle.bundles) verifiedSources.push({source, generation})
    const prepared = prepareProtectedPackages({...options, packages: [...packages, ...bundle.bundles], verifiedSources})
    return {
      schemaVersion: 1 as const,
      state: 'bundled-runtime-prepared' as const,
      version: bundle.version,
      runtimeSource: 'product-bundle' as const,
      modules: bundle.packages.map(({name, version, entry}) => ({name, version, entry})),
      bundles: bundle.bundles.map(({name, version, source}) => ({name, version, source})),
      profileGraph: 'relink-pending' as const,
      recovered,
      prepared,
      clientClaims: prepared.clientClaims,
    }
  }, options.lockWaitMs === undefined ? undefined : {waitMs: options.lockWaitMs})
  // Coordinate with supported host writers, not merely our home transaction.
  // A lock left by a process that no longer exists is reclaimed before the
  // wait, so a crashed host does not keep the profile busy for the whole bound.
  reclaimOrphanedLock(manifest + '.lock')
  try {
    return await run()
  } catch (error) {
    // A live writer that released the lock during this very wait is retried
    // once; a live writer that still holds it keeps its lock and its failure.
    if (!isWriterLockBusy(error) || !reclaimOrphanedLock(manifest + '.lock')) throw error
    return await run()
  }
}
