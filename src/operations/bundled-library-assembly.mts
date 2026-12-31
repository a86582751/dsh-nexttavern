/** Carry a locked SDK dependency closure without installing or executing it. */
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

type Versions = Record<string, string>
interface Metadata {
  name: string; version: string
  imports?: unknown; browser?: unknown
  main?: string; module?: string; types?: string; typings?: string; exports?: unknown; bin?: unknown
  dependencies?: Versions; optionalDependencies?: Versions; peerDependencies?: Versions
  peerDependenciesMeta?: Record<string, {optional?: boolean}>
  os?: string[]; cpu?: string[]; libc?: string[]
}
interface LockEntry extends Partial<Metadata> {
  link?: boolean; optional?: boolean; resolved?: string; integrity?: string
}
export interface BundledLibraryLock {
  lockfileVersion?:number
  packages?:Record<string,LockEntry>
}
export interface BundledLibraryRuntimeFiles {
  omitSourceMaps: true
  omitSourceTrees: readonly string[]
  /** Ordinary SDKs only. Historical components and the compiler carry their own exact file sets. */
  omitDevelopmentSources?: true
  /** Package glob → audited build-only or alternate distribution paths, relative to each package. */
  omitNonNodeFiles?: Readonly<Record<string, readonly string[]>>
  /** Retire non-runtime subpaths and select the Node root condition when available. */
  nodeOnlyExports?: Readonly<Record<string, readonly string[]>>
  omitOptionalPeers?: readonly {package: string; peer: string}[]
}
interface PackageReceipt {
  name: string; version: string
  /** POSIX directory relative to moduleRoot, retaining nested npm placement. */
  path: string
  files: {path: string; sha256: string}[]
}

/** Actual materialized roots, including installed optional peers. Nested
 * placements remain owned by their root package and are not promoted. */
export function topLevelBundledLibraryVersions(packages:readonly {name:string;version:string;path:string}[]):Versions {
  return Object.fromEntries(packages.filter(row=>!row.path.includes('/node_modules/')).map(row=>[
    row.path,row.path===row.name?row.version:`npm:${row.name}@${row.version}`]))
}

/** Directory installers follow dependency metadata when collecting nested
 * bundles. The owned carrier must explicitly retain every delivered root. */
export function normalizeBundledLibraryMetadata<T extends {dependencies?:Versions;bundleDependencies?:string[]}>(
  metadata:T,modules:Versions):T&{dependencies:Versions;bundleDependencies:string[]} {
  return {...metadata,dependencies:{...metadata.dependencies,...modules},
    bundleDependencies:[...new Set([...(metadata.bundleDependencies??[]),...Object.keys(modules)])]}
}
interface PlannedPackage {
  source: string; relative: string; name:string; metadata: Metadata
  files: readonly AdmittedFile[]
}
type Admission = (file: string, bytes: Buffer) => boolean
interface AdmittedFile {path: string; bytes: Buffer; sha256: string}
interface LibraryInput {
  metadata: Metadata
  metadataBytes: Buffer
  published?: PublishedPackageFiles
  files: Map<string, {bytes: Buffer; sha256?: string}>
  admitted: Map<Admission, Map<string, AdmittedFile | null>>
}
interface LibraryInputScope {
  lock: BundledLibraryLock
  packages: Map<string, LibraryInput>
}
/** One assembly owns these immutable source/lock inputs and admission policies.
 * Destinations remain independent ordinary files. Do not reuse across jobs. */
export interface BundledLibraryAssemblyContext {
  inputs: Map<string, LibraryInputScope>
}
export function createBundledLibraryAssemblyContext(): BundledLibraryAssemblyContext {
  return {inputs: new Map()}
}
const NAME = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/
const LICENSE = /^(?:licen[sc]e|copying|notice)(?:[._-].*)?$/i
interface Semver {
  valid(value: string): string | null
  validRange(value: string): string | null
  satisfies(version: string, range: string): boolean
}
const slash = (value: string) => value.replaceAll('\\', '/')
const read = <T,>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return JSON.stringify(value.map(item => JSON.parse(stable(item))))
  if (value !== null && typeof value === 'object') {
    return JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, JSON.parse(stable(item))])))
  }
  return JSON.stringify(value ?? null)
}

function relativeFile(value: string): string {
  if (!value || value.includes('\\') || path.isAbsolute(value) || /^[A-Za-z]:/.test(value)
    || value.split('/').some(part => part === '..' || part === '.' || !part)) {
    throw Error('Unsafe bundled library path: ' + value)
  }
  return value
}

/** Reject child links as well as lexical traversal: npm must not resolve off-tree. */
function contained(root: string, relative: string): string {
  relativeFile(relative)
  const target = path.resolve(root, relative)
  if (!target.startsWith(root + path.sep)) throw Error('Bundled library source escape: ' + relative)
  let cursor = root
  if (fs.lstatSync(cursor, {throwIfNoEntry: false})?.isSymbolicLink()) throw Error('Linked bundled library root')
  for (const part of relative.split('/')) {
    cursor = path.join(cursor, part)
    if (fs.lstatSync(cursor, {throwIfNoEntry: false})?.isSymbolicLink()) {
      throw Error('Linked bundled library path: ' + relative)
    }
  }
  return target
}

function outputRoot(value: string): string {
  let cursor = path.resolve(value)
  const missing: string[] = []
  while (!fs.existsSync(cursor)) {
    if (fs.lstatSync(cursor, {throwIfNoEntry: false})?.isSymbolicLink()) throw Error('Linked bundled output root')
    missing.unshift(path.basename(cursor))
    cursor = path.dirname(cursor)
  }
  // An existing output or ancestor must not redirect writes into another tree.
  for (let ancestor = cursor; ; ancestor = path.dirname(ancestor)) {
    if (fs.lstatSync(ancestor).isSymbolicLink()) throw Error('Linked bundled output root')
    if (path.dirname(ancestor) === ancestor) break
  }
  return path.join(fs.realpathSync(cursor), ...missing)
}

function dependencyName(name: string) {
  if (!NAME.test(name) || name.startsWith('@deepseek-ai/')) {
    throw Error('Host or invalid bundled library dependency: ' + name)
  }
}

/** Node placement, shared by lock planning and actual source admission. */
function dependencyLocations(owner:string,name:string):string[] {
  const found:string[]=[]
  let directory=owner
  while(directory&&directory!=='.') {
    if(path.posix.basename(directory)!=='node_modules')found.push(path.posix.join(directory,'node_modules',name))
    directory=path.posix.dirname(directory)
  }
  found.push(name)
  return [...new Set(found)]
}

/** Only rows reachable from these pins affect this closure's development key.
 * This consumes the lock, never package directories or SDK file contents. */
export function bundledLibraryLockFingerprint(options:{lock:BundledLibraryLock;libraries:Versions}):string {
  const locked=options.lock.packages
  if(options.lock.lockfileVersion!==3||!locked)throw Error('Bundled libraries require an npm v3 package lock')
  const rows=new Map<string,LockEntry|null>()
  const visit=(relative:string)=>{
    const key='node_modules/'+relative
    if(rows.has(key))return
    const row=locked[key]
    rows.set(key,row??null)
    if(!row)return
    const dependencies={...row.dependencies,...row.optionalDependencies,...row.peerDependencies}
    for(const name of Object.keys(dependencies).sort()) {
      dependencyName(name)
      const candidates=dependencyLocations(relative,name)
      visit(candidates.find(candidate=>Object.hasOwn(locked,'node_modules/'+candidate))??candidates[0]!)
    }
  }
  for(const name of Object.keys(options.libraries).sort()){dependencyName(name);visit(name)}
  return createHash('sha256').update(stable({libraries:options.libraries,
    rows:[...rows].sort(([a],[b])=>a.localeCompare(b))})).digest('hex')
}

function npmCli(): string {
  const configured = process.env.NEXTTAVERN_NPM_CLI
  const adjacent = path.dirname(process.execPath)
  const candidates = configured ? [configured] : [
    path.join(adjacent, 'node_modules/npm/bin/npm-cli.js'),
    path.join(adjacent, '../lib/node_modules/npm/bin/npm-cli.js'),
  ]
  const selected = candidates.find(file => path.isAbsolute(file) && fs.existsSync(file))
  if (!selected) throw Error('Set NEXTTAVERN_NPM_CLI to an existing npm JavaScript CLI')
  return selected
}

interface PublishedPackageFiles {files:string[];normalizedBin?:unknown}
function publishedFiles(sources: string[]): PublishedPackageFiles[] {
  if (!sources.length) return []
  // npm pack --dry-run still creates, compresses and inspects every tarball.
  // One worker runs its official file-list step while this API stays synchronous.
  const output = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--npm-published-files', npmCli()], {
    input: JSON.stringify(sources), encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  // packlist can retain a root ./ on explicit files, while npm's tar receipt
  // removes it. Normalize that prefix before applying the contained-path gate.
  return (JSON.parse(output) as PublishedPackageFiles[]).map(row=>({...row,
    files:[...new Set(row.files.map(file=>relativeFile(slash(file).replace(/^\.\//,''))))].sort()}))
}

function installedMetadata(metadata: Metadata, runtimeFiles?: BundledLibraryRuntimeFiles): Metadata {
  const omitted = runtimeFiles?.nodeOnlyExports?.[metadata.name]
  if (!omitted) return metadata
  const { browser, module, ...installed } = metadata
  const entries = { ...metadata.exports as Record<string, unknown> }
  entries['.'] = (entries['.'] as { node?: unknown }).node ?? entries['.']
  for (const subpath of omitted) delete entries[subpath]
  return { ...installed, exports: entries }
}

function declaredEntries(metadata: Metadata, runtimeOnly: boolean, nodeOnly: boolean) {
  const exact = new Set<string>()
  const patterns: RegExp[] = []
  const collect = (value: unknown, nodeConditions = false): void => {
    if (typeof value === 'string') {
      const target = value.replace(/^\.\//, '')
      if (target.includes('*')) {
        const parts = target.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        patterns.push(new RegExp('^' + parts.join('.*') + '$'))
      } else exact.add(target)
    } else if (value !== null && typeof value === 'object') {
      for (const [condition, child] of Object.entries(value)) {
        // SDKs publish type-only and source-loader alternatives beside their
        // normal Node/browser exports. Keep their executable alternatives.
        if (runtimeOnly && /^(?:types(?:@.*)?|(?:@[^/]+\/)?source)$/.test(condition)) continue
        if (nodeConditions && /^(?:module|browser|react-native)$/.test(condition)) continue
        collect(child, nodeConditions)
        // Conditional exports use declaration order. Only ignore later alternatives
        // when this branch has a concrete target for both require() and import().
        if (nodeConditions && condition === 'node' && (typeof child === 'string'
          || typeof child?.default === 'string'
          || (typeof child?.import === 'string' && typeof child?.require === 'string'))) break
      }
    }
  }
  collect(metadata.main)
  collect(metadata.bin)
  collect(metadata.exports, nodeOnly)
  if (!nodeOnly) collect(metadata.module)
  if (runtimeOnly) {
    collect(metadata.imports, nodeOnly)
    if (!nodeOnly) collect(metadata.browser)
  } else {
    collect(metadata.types)
    collect(metadata.typings)
  }
  return (file: string) => exact.has(file) || patterns.some(pattern => pattern.test(file))
}

// Test suites and editor snapshots can appear alongside compiled outputs.
// Limit release notes to the package root. Declared entries and notices win.
const DEVELOPMENT_DIRECTORY = /(?:^|\/)(?:tests?|browser-test|system-test|__tests__|__mocks__|benchmarks|examples?|\.history)\//
const DEVELOPMENT_FILE = /^(?:CHANGELOG|HISTORY)\.md$|\.(?:test|spec|bench)\.(?:d\.)?[cm]?[jt]sx?$|\.tsbuildinfo$/
const SDK_PROJECT_FILE = /^(?:\.github\/|\.(?:eslint|prettier)|\.(?:editorconfig|nvmrc|travis\.yml|jscs\.json)$|CODEOWNERS$|tsconfig(?:\.[^/]+)?\.json$)/
const THIRD_PARTY_NOTICE = /(?:^|\/)(?:third[-_]party[-_](?:licen[sc]es?|notices?)|[^/]+[-_]licen[sc]e)(?:[./_-]|$)/i

export function bundledLibraryFilePolicy(metadata: Metadata, runtimeFiles?: BundledLibraryRuntimeFiles,
  publishedFiles: readonly string[] = []) {
  let isEntry: ReturnType<typeof declaredEntries> | undefined
  const runtimeOnly = runtimeFiles?.omitDevelopmentSources === true
  // Some npm packages ship their only attribution inside the README.
  const omitDocs = runtimeOnly && publishedFiles.some(file => /^(?:licen[sc]e|copying)(?:[._-].*)?$/i.test(file))
  const omitSource = runtimeFiles?.omitSourceTrees.includes(metadata.name)
  const nonNode = Object.entries(runtimeFiles?.omitNonNodeFiles ?? {})
    .flatMap(([name, patterns]) => path.posix.matchesGlob(metadata.name, name) ? patterns : [])
  function mandatory(file: string) {
    if (file === 'package.json' || LICENSE.test(path.posix.basename(file))) return true
    if (runtimeOnly && THIRD_PARTY_NOTICE.test(file)) return true
    return (isEntry ??= declaredEntries(metadata, runtimeOnly, nonNode.length > 0))(file)
  }
  function omit(file: string) {
    // Broad wildcard exports can also match declarations. They are never
    // executable entries. Keep runtime JS under src/ (protobufjs, node-fetch).
    if (runtimeOnly && /\.d\.[cm]?ts$/i.test(file)) return true
    const drop = DEVELOPMENT_DIRECTORY.test(file) || DEVELOPMENT_FILE.test(file)
      || (omitDocs && /^(?:(?:.*\/)?README[^/]*\.md|docs?\/.*\.(?:md|html))$/i.test(file))
      || (runtimeOnly && (/\.[cm]?tsx?$/i.test(file) || SDK_PROJECT_FILE.test(file)))
      || (runtimeFiles?.omitSourceMaps && /\.[cm]?[jt]s\.map$/.test(file))
      || (omitSource && file.startsWith('src/'))
      || nonNode.some(pattern => path.posix.matchesGlob(file, pattern))
    return drop && !mandatory(file)
  }
  return {mandatory, omit}
}

/**
 * All graph/file/target checks finish before copying. The caller owns candidate
 * cleanup if a filesystem write fails; source and lock are never modified.
 * No LLM calls, network requests, dependency installs or lifecycle scripts.
 */
export interface BundledLibraryTarget { platform: string; arch: string; libc?: string }

export function materializeBundledLibraries(options: {
  target?: BundledLibraryTarget
  libraryRoot: string; moduleRoot: string; lockFile: string; libraries: Versions
  admit: Admission
  context?: BundledLibraryAssemblyContext
  runtimeFiles?: BundledLibraryRuntimeFiles
  /** A verified top-level leaf may belong to the product instead of this child. */
  shared?: (name: string, version: string) => boolean
}): {packages: PackageReceipt[]} {
  const libraryRoot = fs.realpathSync(options.libraryRoot)
  const moduleRoot = outputRoot(options.moduleRoot)
  if (moduleRoot === libraryRoot || moduleRoot.startsWith(libraryRoot + path.sep)
    || libraryRoot.startsWith(moduleRoot + path.sep)) throw Error('Bundled source and output must not overlap')
  const lockFile = fs.realpathSync(options.lockFile)
  const inputKey = JSON.stringify([libraryRoot, lockFile])
  const previousInputs = options.context?.inputs.get(inputKey)
  const inputs = previousInputs ?? {lock: read<BundledLibraryLock>(lockFile), packages: new Map<string, LibraryInput>()}
  if (!previousInputs) options.context?.inputs.set(inputKey, inputs)
  const lock = inputs.lock
  if (lock.lockfileVersion !== 3 || !lock.packages) throw Error('Bundled libraries require an npm v3 package lock')
  const locked = lock.packages
  // Match npm's own install decisions. On Linux, native companions sharing os
  // and cpu can target different libc families, of which npm installs only one.
  const npmRequire = createRequire(npmCli())
  const semver = npmRequire('semver') as Semver
  const {checkPlatform} = npmRequire('npm-install-checks') as {checkPlatform(entry: LockEntry, force?: boolean, environment?: {os:string;cpu:string;libc?:string}): void}
  const excludesPlatform = (entry: LockEntry) => {
    try {
      checkPlatform(entry, false, options.target ? {os:options.target.platform,cpu:options.target.arch,libc:options.target.libc} : undefined)
      return false
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EBADPLATFORM') return true
      throw error
    }
  }
  const planned = new Map<string, PlannedPackage>()
  const lockKey = (source: string) => 'node_modules/' + slash(path.relative(libraryRoot, source))

  const validateLock = (key: string, name: string, range: string): LockEntry => {
    const row = locked[key]
    if (!row || row.link || !row.version || !row.resolved || !row.integrity) {
      throw Error('Missing or non-registry bundled library lock row: ' + key)
    }
    let resolved: URL
    try { resolved = new URL(row.resolved) } catch { throw Error('Invalid bundled library lock source: ' + name) }
    if (resolved.protocol !== 'https:' || resolved.username || resolved.password
      || !/^sha(?:256|384|512)-[A-Za-z0-9+/=]+$/.test(row.integrity)) {
      throw Error('Invalid bundled library lock source: ' + name)
    }
    if (!semver.valid(row.version) || !semver.validRange(range) || !semver.satisfies(row.version, range)) {
      throw Error('Bundled library version differs from lock or requirement: ' + name)
    }
    return row
  }
  const validate = (source: string, name: string, range: string): Metadata => {
    const row = validateLock(lockKey(source), name, range)
    const previous = inputs.packages.get(source)
    const metadataBytes = previous?.metadataBytes ?? fs.readFileSync(contained(source, 'package.json'))
    const metadata = previous?.metadata ?? JSON.parse(metadataBytes.toString('utf8')) as Metadata
    if (metadata.name !== (row.name??name) || metadata.version !== row.version) {
      throw Error('Bundled library version differs from manifest, lock or requirement: ' + name)
    }
    if (!previous) {
      for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies', 'peerDependenciesMeta', 'os', 'cpu', 'libc'] as const) {
        const empty = key === 'os' || key === 'cpu' || key === 'libc' ? [] : {}
        if (stable(metadata[key] ?? empty) !== stable(row[key] ?? empty)) {
          throw Error('Bundled library source metadata differs from lock: ' + name + '.' + key)
        }
      }
      inputs.packages.set(source, {metadata, metadataBytes, files: new Map(), admitted: new Map()})
    }
    return metadata
  }

  const locations=(owner:string,name:string)=>dependencyLocations(slash(path.relative(libraryRoot,owner)),name)
  const visit = (source: string, name: string, range: string): void => {
    dependencyName(name)
    // Validate every incoming constraint even for an already-seen cycle node.
    // Its metadata/lock identity was admitted on the first incoming edge.
    const previous = planned.get(source)
    if (previous) {
      if (previous.name !== name || !semver.validRange(range)
        || !semver.satisfies(previous.metadata.version, range)) {
        throw Error('Bundled library version differs from lock or requirement: ' + name)
      }
      return
    }
    const metadata = validate(source, name, range)
    const relative = slash(path.relative(libraryRoot, source))
    planned.set(source, {source, relative, name, metadata, files: []})
    const follow = (dependency: string, requirement: string, kind: 'required' | 'optional' | 'optional-peer') => {
      dependencyName(dependency)
      if (typeof requirement !== 'string' || !semver.validRange(requirement)) {
        throw Error('Unsupported bundled library requirement: ' + name + ' -> ' + dependency)
      }
      if (kind === 'optional-peer' && options.runtimeFiles?.omitOptionalPeers?.some(
        edge => edge.package === metadata.name && edge.peer === dependency,
      )) return
      const candidates = locations(source, dependency)
      for (const candidate of candidates) {
        const directory = contained(libraryRoot, candidate)
        if (fs.existsSync(directory)) {
          const key=lockKey(directory),row=locked[key]
          if(options.target && kind==='optional' && row?.optional===true && excludesPlatform(row)) {
            validateLock(key,dependency,requirement); return
          }
          visit(directory, dependency, requirement); return
        }
      }
      if (kind === 'optional-peer') return
      const missingKey = candidates.map(candidate => 'node_modules/' + candidate).find(key => locked[key])
      const missing = missingKey ? locked[missingKey] : undefined
      if (kind === 'optional' && missing?.optional === true && excludesPlatform(missing)) {
        validateLock(missingKey!, dependency, requirement)
        return
      }
      throw Error('Missing bundled library dependency: ' + name + ' -> ' + dependency)
    }
    const optional = metadata.optionalDependencies ?? {}
    for (const [dependency, requirement] of Object.entries(metadata.dependencies ?? {})) {
      if (!Object.hasOwn(optional, dependency)) follow(dependency, requirement, 'required')
    }
    for (const [dependency, requirement] of Object.entries(optional)) follow(dependency, requirement, 'optional')
    for (const [dependency, requirement] of Object.entries(metadata.peerDependencies ?? {})) {
      follow(dependency, requirement, metadata.peerDependenciesMeta?.[dependency]?.optional === true ? 'optional-peer' : 'required')
    }
  }
  for (const [name, version] of Object.entries(options.libraries).sort(([a], [b]) => a.localeCompare(b))) {
    dependencyName(name)
    if (semver.valid(version) !== version) throw Error('Bundled root library must have an exact version: ' + name)
    visit(contained(libraryRoot, name), name, version)
  }

  const bundledChild = (owner: PlannedPackage, file: string) => {
    const parts = file.split('/')
    let cursor = owner.source
    let offset = 0
    while (parts[offset] === 'node_modules') {
      offset += 1
      const first = parts[offset++]
      if (!first) throw Error('Invalid npm bundled child path: ' + file)
      const name = first.startsWith('@') ? first + '/' + parts[offset++] : first
      dependencyName(name)
      const found = locations(cursor, name).map(candidate => contained(libraryRoot, candidate))
        .find(candidate => fs.existsSync(candidate))
      if (!found || !planned.has(found)) {
        throw Error('npm bundled child is outside the locked runtime closure: ' + owner.relative + '/' + file)
      }
      cursor = found
    }
    const childFile = relativeFile(parts.slice(offset).join('/'))
    if (!fs.lstatSync(contained(cursor, childFile), {throwIfNoEntry: false})?.isFile()) {
      throw Error('npm bundled child file differs from source placement: ' + file)
    }
    // This child's own npm file list and admission gate generate its separate
    // receipt. Never count the same nested bytes in the parent's file list.
  }

  // Nested placements always stay private to their owner. Receipts describe
  // physical output only, even when an optional peer resolves at the root.
  const packages = [...planned.values()].filter(item =>
    item.relative !== item.name || !options.shared?.(item.name, item.metadata.version))
  const unpublished = packages.filter(item => !inputs.packages.get(item.source)!.published)
  const fileLists = publishedFiles(unpublished.map(item => item.source))
  for (const [index, item] of unpublished.entries()) inputs.packages.get(item.source)!.published = fileLists[index]!
  for (const item of packages) {
    const input = inputs.packages.get(item.source)!, published = input.published!
    const runtimeFiles = options.runtimeFiles
    const metadata = installedMetadata(item.metadata, runtimeFiles)
    const policy = bundledLibraryFilePolicy(metadata, runtimeFiles, published.files)
    let admissions = input.admitted.get(options.admit)
    if (!admissions) input.admitted.set(options.admit, admissions = new Map())
    const files: AdmittedFile[] = []
    for (const file of published.files) {
      // Child placement belongs to this graph even when bytes are shared.
      if (file.startsWith('node_modules/')) {
        bundledChild(item, file)
        continue
      }
      // Project before reading bytes. A later full closure can still request
      // a skipped file, so only actual admission decisions are shared.
      if (runtimeFiles && policy.omit(file)) continue
      // Only the install projection owns this metadata. The input cache can
      // also serve a complete SDK in the same assembly.
      if (file === 'package.json' && metadata !== item.metadata) {
        const bytes = Buffer.from(JSON.stringify(metadata, null, 2) + '\n')
        if (!options.admit(file, bytes)) throw Error('Bundled metadata rejected: ' + item.relative)
        files.push({path: file, bytes, sha256: digest(bytes)})
        continue
      }
      const previous = admissions.get(file)
      if (previous !== undefined) {
        if (previous) files.push(previous)
        continue
      }
      let original = input.files.get(file)
      if (!original) {
        const from = contained(item.source, file)
        if (!fs.lstatSync(from).isFile()) throw Error('Bundled published file is not regular: ' + item.relative + '/' + file)
        let bytes = file === 'package.json' ? input.metadataBytes : fs.readFileSync(from)
        if (file === 'package.json' && typeof item.metadata.bin === 'string') {
          // Normalize before caching, hashing or admission: pnpm needs npm's
          // bin map, while lock identity still uses the original metadata.
          bytes = Buffer.from(JSON.stringify({...input.metadata, bin: published.normalizedBin}, null, 2) + '\n')
        }
        original = {bytes}
        input.files.set(file, original)
      }
      if (!options.admit(file, original.bytes)) {
        if (policy.mandatory(file)) throw Error('Bundled mandatory file rejected: ' + item.relative + '/' + file)
        admissions.set(file, null)
        continue
      }
      const admitted = {path: file, bytes: original.bytes, sha256: original.sha256 ??= digest(original.bytes)}
      admissions.set(file, admitted)
      files.push(admitted)
    }
    item.files = files
    if (!item.files.some(file => file.path === 'package.json')) throw Error('Bundled package metadata was not published: ' + item.relative)
    const target = contained(moduleRoot, item.relative)
    for (const file of item.files) {
      const destination = contained(target, file.path)
      if (fs.existsSync(destination) && (!fs.lstatSync(destination).isFile()
        || !fs.readFileSync(destination).equals(file.bytes))) throw Error('Bundled library output conflict: ' + item.relative + '/' + file.path)
    }
  }
  for (const item of packages) {
    const target = contained(moduleRoot, item.relative)
    for (const file of item.files) {
      const destination = contained(target, file.path)
      fs.mkdirSync(path.dirname(destination), {recursive: true})
      fs.writeFileSync(destination, file.bytes)
    }
  }
  return {packages: packages.sort((a, b) => a.relative.localeCompare(b.relative)).map(item => ({
    name: item.metadata.name, version: item.metadata.version, path: item.relative,
    files: item.files.map(({path: file, sha256}) => ({path: file, sha256})),
  }))}
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  && process.argv[2] === '--npm-published-files') {
  const requireNpm = createRequire(process.argv[3]!)
  const Arborist = requireNpm('@npmcli/arborist')
  const packlist = requireNpm('npm-packlist')
  const sources = JSON.parse(fs.readFileSync(0, 'utf8')) as string[]
  const files:PublishedPackageFiles[]=[]
  for (const source of sources) {
    // Match pacote's directory fetcher before tar creation. A direct package
    // pack has no workspace selection, so prefix has no ignore-rule effect.
    const tree = await new Arborist({path: source}).loadActual()
    files.push({files:await packlist(tree,{path:source}),
      ...(tree.package.bin===undefined?{}:{normalizedBin:tree.package.bin})})
  }
  process.stdout.write(JSON.stringify(files))
}
