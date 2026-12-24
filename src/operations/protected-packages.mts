/** Prepare immutable owned package generations and profile references, without running pnpm. */
import fs from 'node:fs'
import path from 'node:path'
import {applyTransaction, contained, digest, readTransactionTarget, HomeTransactionBusyError, isHomeTransactionBusy,
  recoverInterruptedTransaction, type TransactionFile} from './public-transaction.mjs'

const transactionPurpose = 'prepare-protected-package-references'
const receiptName = '.nexttavern-protected-packages.json'
/** The profile's own patch layer, the file a client-only claim has to reach. */
const patchLayerName = 'cordis.patch.yml'

export interface ProtectedFile {path: string; sha256: string}
export interface ProtectedPackageInput {
  name: string
  version: string
  source: string
  files: ProtectedFile[]
  /**
   * An owned bundle is the product's optional activation layer: its own
   * `dsh.bundle.patch` contributes a loader entry, so the profile must also
   * list it in `dsh.profile.bundles` or that patch layer never composes.
   * Compatibility packages have no activation layer and never appear there.
   */
  bundle?: true
  /**
   * A compatibility package that is only a client half (`dsh.client`, no
   * `dsh.bundle`). Its Loader row belongs to this product's own subtree: the
   * host half mounts it together with the browser half, so another manager
   * that mounts installed client-only packages on its own would compose a
   * second Loader source for the same browser bundle. The claim in the
   * profile's patch layer is what tells such a manager to leave the name
   * alone; see {@link clientClaimBlock}.
   */
  client?: true
}
/**
 * One source tree a caller already admitted with this module's own gate.
 *
 * `generation` is the identity of the exact record a transaction would write,
 * so a stale or different inventory cannot be paired with a verified tree: any
 * other record falls back to verifying here, inside the same writer lock.
 */
export interface VerifiedProtectedSource {
  source: string
  generation: string
  /** Root leaf bytes admitted by this round, keyed by their verified digest. */
  sharedBytes?: ReadonlyMap<string, Buffer>
}
export interface ProtectedPackageRecord {
  name: string
  version: string
  files: ProtectedFile[]
  directory: string
  reference: string
  bundle?: true
}
/**
 * One durable reference as a receipt records it, with the generation its bytes
 * name. The receipt is the only place that records an owned package's own
 * version, because the shipped product versions its children independently.
 */
export type PreparedReference = ProtectedPackageRecord & {generation: string}
interface ProtectedReceipt {
  schemaVersion: 1
  state: 'references-prepared'
  profile: string
  packages: ProtectedPackageRecord[]
  /**
   * Owned client-only packages whose Loader row this profile's patch layer
   * claims. Recorded so the read-only decision can see that the claim is part
   * of the durable state; a package-manager upgrade changes the bundle's
   * members, which invalidates that decision anyway, so this list never has to
   * be recomputed from the installed tree.
   */
  clientClaims: string[]
}

// The released installer used this exact header. It identifies the rows the
// product owns among the user's patch entries, including older id-only rows.
const clientClaimHeader = [
  '# NextTavern owns the Loader rows of its client-only packages: its own bundle',
  '# layer mounts each browser half together with its host half, so a manager that',
  '# mounts installed client-only packages by itself (dshmarket\'s client-only',
  '# shim) has to skip a name claimed here. These rows are inert labels for that',
  '# claim: `disabled` keeps them out of every composition, and the ids are what',
  '# such a manager scans for. Removing them brings the second Loader source back',
  '# and breaks this profile the next time the product itself is switched off.',
  '- insert:',
]

function clientClaimBlock(names: readonly string[]): string {
  return clientClaimHeader.join('\n') + '\n'
    + names.map(name => `    - id: ${name}\n      name: ${name}\n      disabled: true\n`).join('')
}

/**
 * Match the IDs and names the market sees. The released installer appended
 * only missing rows, sometimes in separate blocks. Add the required name
 * only to its own unchanged rows. A hand-written id override stays intact.
 */
function clientClaimEdits(text: string, names: readonly string[]) {
  const ids = new Set<string>()
  const modules = new Set<string>()
  const lines = text.split('\n')
  let inClaimBlock = false
  let upgraded = false
  for (const [i, line] of lines.entries()) {
    // Only a top-level insert with the installer's marker owns these rows.
    // A user edit to one row does not change who owns the remaining rows.
    if (line.startsWith('-')) {
      const start = i + 1 - clientClaimHeader.length
      inClaimBlock = line.trimEnd() === '- insert:'
        && clientClaimHeader.every((part, j) => lines[start + j]?.trimEnd() === part)
    }
    const id = /^\s*-?\s*id:\s*['"]?([A-Za-z0-9._/@-]+)/.exec(line)?.[1]
    if (!id) {
      const name = /^\s*name:\s*['"]?([^'"\s]+)/.exec(line)?.[1]
      if (name) modules.add(name)
      continue
    }
    ids.add(id)
    if (!inClaimBlock || !names.includes(id)) continue
    const cr = line.endsWith('\r') ? '\r' : ''
    if (line !== `    - id: ${id}${cr}` || lines[i + 1] !== '      disabled: true' + cr) continue
    if (lines[i + 2]?.startsWith('      ')) continue
    lines[i] = line + `\n      name: ${id}${cr}`
    upgraded = true
  }
  const missing = names.filter(name => !modules.has(name) && !ids.has(name)
    && !ids.has(name.replace(/^@/, '').replace(/[^a-z0-9-]/gi, '-').toLowerCase()))
  const refusal = missing.length ? clientClaimRefusal(text) : null
  return {missing, text: upgraded ? lines.join('\n') : text, refusal}
}

/**
 * Why this patch layer cannot take an appended block, or null when it can.
 *
 * The profile template ships a bare `[]` placeholder, and appending after it
 * would put two top-level nodes in one document — the exact YAML error a hand
 * edit runs into. Comments only, that placeholder, and a block sequence are
 * appendable; a flow-style row list or a document that is not a list at all is
 * refused, and the caller keeps its read-only verdict instead of writing a
 * file it would have to guess about.
 */
function clientClaimRefusal(text: string): string | null {
  const core = text.replace(/^[ \t]*#.*$/gmu, '').trim()
  if (core === '' || core === '[]' || core === '[ ]') return null
  const last = text.split(/\r?\n/).map(line => line.trim())
    .filter(line => line !== '' && !line.startsWith('#')).pop() ?? ''
  if (/^[[{]/u.test(last)) return 'the patch layer ends in a top-level flow structure'
  if (!core.startsWith('-')) return 'the patch layer is not a top-level entry list'
  return null
}

/** The claim block appended to a layer this module already admitted. */
function clientClaimBytes(text: string, names: readonly string[]): Buffer {
  const core = text.replace(/^[ \t]*#.*$/gmu, '').trim()
  const body = core === '[]' || core === '[ ]'
    ? text.replace(/^[ \t]*\[[ \t]*\][ \t]*(?:#.*)?(?:\r?\n|$)/mu, '# []\n')
    : text
  return Buffer.from((body === '' || body.endsWith('\n') ? body : `${body}\n`) + clientClaimBlock(names))
}

/** Append missing claims or upgrade the released block in the same profile transaction. */
function planClientClaim(home: string, profile: string, names: readonly string[]) {
  const relative = `profiles/${profile}/${patchLayerName}`
  const file = contained(home, relative)
  const current = fs.existsSync(file) ? fs.readFileSync(file) : null
  const text = current?.toString('utf8') ?? ''
  const edits = clientClaimEdits(text, names)
  const append = edits.missing.length && !edits.refusal
  const detail = edits.refusal ?? undefined
  if (!append && edits.text === text) return {update: null, detail}
  const bytes = append ? clientClaimBytes(edits.text, edits.missing) : Buffer.from(edits.text)
  return {update: {path: relative, before: current === null ? null : digest(current), bytes}, detail}
}

interface ProfileManifest {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  [key: string]: unknown
}

function inventory(root: string): string[] {
  const paths: string[] = []
  function visit(directory: string, prefix: string) {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
      const relative = prefix + entry.name
      // Android shared storage can label a regular pnpm hard link DT_LNK.
      // Only that ambiguous result needs a separate, non-following stat.
      const kind = entry.isSymbolicLink() ? fs.lstatSync(path.join(directory, entry.name)) : entry
      if (kind.isFile()) paths.push(relative)
      else if (kind.isDirectory()) visit(path.join(directory, entry.name), relative + '/')
      else if (kind.isSymbolicLink()) throw Error('Protected package contains a link: ' + relative)
      else throw Error('Protected package contains a special file: ' + relative)
    }
  }
  visit(root, '')
  return paths.sort()
}

function normalizedFiles(files: ProtectedFile[]): ProtectedFile[] {
  if (!Array.isArray(files) || !files.length) throw Error('Protected package inventory is empty')
  const seen = new Set<string>()
  return files.map(file => {
    if (!file || typeof file.path !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw Error('Invalid protected package inventory member')
    }
    if (file.path.split('/').some(part => /[<>:"\\|?*\u0000-\u001f]|[. ]$/.test(part)
      || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
      throw Error('Protected path is not portable: ' + file.path)
    }
    // Windows treats these names as aliases even when the source was built on Linux.
    const identity = file.path.toLowerCase()
    if (seen.has(identity)) throw Error('Duplicate protected package path: ' + file.path)
    seen.add(identity)
    return {path: file.path, sha256: file.sha256}
  }).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

/**
 * Identity of one protected generation. Every byte that reaches a durable
 * directory is named by this digest, so equal generations are interchangeable
 * and a verification of one cannot stand in for another.
 */
export function protectedGeneration(input: Pick<ProtectedPackageInput, 'name' | 'version' | 'files'>): string {
  return generationOf(input, normalizedFiles(input.files))
}

const generationOf = (input: Pick<ProtectedPackageInput, 'name' | 'version'>, files: ProtectedFile[]) =>
  digest(JSON.stringify({name: input.name, version: input.version, files}))

function recordFor(home: string, profile: string,
  input: Pick<ProtectedPackageInput, 'name' | 'version' | 'files' | 'bundle'>, source?: string) {
  if (!/^dsh-nexttavern-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.name)) throw Error('Only independently named NextTavern child packages may be protected')
  if (typeof input.version !== 'string' || !input.version) throw Error('Protected package version is required')
  const files = normalizedFiles(input.files)
  if (!files.some(file => file.path === 'package.json')) throw Error('Protected inventory must include package.json')
  if (input.bundle === true && source !== undefined) assertBundleActivationLayer(source, input.name)
  const generation = generationOf(input, files)
  const directory = `maintenance/fixed-packages/${input.name}/${generation}`
  const reference = 'file:' + path.relative(path.join(home, 'profiles', profile), path.join(home, directory)).replaceAll('\\', '/')
  const record: ProtectedPackageRecord = input.bundle === true
    ? {name: input.name, version: input.version, files, directory, reference, bundle: true}
    : {name: input.name, version: input.version, files, directory, reference}
  return {record, generation}
}

/**
 * An owned bundle is only useful with its activation layer, so a record that
 * claims to be one must carry a patch file this tree actually contains. The
 * compatibility packages take the opposite gate in the bundle admission, which
 * rejects any `dsh.bundle` declaration.
 */
function assertBundleActivationLayer(source: string, name: string): void {
  const metadata = JSON.parse(fs.readFileSync(contained(source, 'package.json'), 'utf8')) as
    {dsh?: {bundle?: {patch?: unknown}}}
  const patch = metadata.dsh?.bundle?.patch
  if (typeof patch !== 'string' || patch === '') throw Error('Owned bundle has no activation layer: ' + name)
  // The manifest names the patch the way DSH reads it (`./cordis.patch.yml`),
  // and the containment gate rejects a leading `./`, so normalise first.
  const relative = patch.replace(/^\.\//, '')
  if (!fs.existsSync(contained(source, relative))) throw Error('Owned bundle patch file is missing: ' + name)
}

/**
 * The profile's own bundle roster, in its existing order. Only entries this
 * installer owns are edited: the product's compatibility packages have no
 * activation layer, and a third-party bundle a person installed is never
 * reordered or removed.
 */
function profileBundles(manifest: ProfileManifest): string[] {
  const dsh = manifest.dsh
  if (dsh === undefined) return []
  if (!dsh || typeof dsh !== 'object' || Array.isArray(dsh)) throw Error('Invalid profile dsh section')
  const profile = (dsh as Record<string, unknown>).profile
  if (profile === undefined) return []
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw Error('Invalid profile dsh.profile section')
  const bundles = (profile as Record<string, unknown>).bundles
  if (bundles === undefined) return []
  if (!Array.isArray(bundles) || bundles.some(name => typeof name !== 'string' || name === '')) {
    throw Error('Invalid profile dsh.profile.bundles')
  }
  return [...bundles as string[]]
}

function setProfileBundles(manifest: ProfileManifest, bundles: string[]): void {
  const dsh = manifest.dsh === undefined || manifest.dsh === null || typeof manifest.dsh !== 'object'
    || Array.isArray(manifest.dsh) ? {} : {...manifest.dsh as Record<string, unknown>}
  const profile = dsh.profile === undefined || dsh.profile === null || typeof dsh.profile !== 'object'
    || Array.isArray(dsh.profile) ? {} : {...dsh.profile as Record<string, unknown>}
  profile.bundles = bundles
  dsh.profile = profile
  manifest.dsh = dsh
}

type PackageIdentity = Pick<ProtectedPackageRecord, 'name' | 'version' | 'files'>
interface MemberRead {file: ProtectedFile; root: string; name: string}
function checkMember(member: MemberRead, bytes: Buffer) {
  if (digest(bytes) !== member.file.sha256) throw Error('Protected package hash differs: ' + member.name + '/' + member.file.path)
}

/** Both readers admit exactly the same paths. Use the actual verified manifest
 * for peer and activation checks, without opening it again by name. */
function readPackageManifest(root: string, record: PackageIdentity, visit: (member: MemberRead) => void,
  capture?: Map<string, Buffer>) {
  const expected = normalizedFiles(record.files)
  const actual = inventory(root)
  if (actual.length !== expected.length || expected.some((file, i) => file.path !== actual[i])) {
    throw Error('Protected package file inventory differs: ' + record.name)
  }
  let metadataBytes: Buffer | undefined
  for (const file of expected) {
    const member = {root, file, name: record.name}
    if (file.path !== 'package.json') {
      visit(member)
      continue
    }
    metadataBytes = fs.readFileSync(path.join(root, file.path))
    checkMember(member, metadataBytes)
    capture?.set(file.sha256, metadataBytes)
  }
  if (!metadataBytes) throw Error('Protected inventory must include package.json')
  const metadata = JSON.parse(metadataBytes.toString('utf8')) as {name: string; version: string}
  if (metadata.name !== record.name || metadata.version !== record.version) throw Error('Protected package identity differs from receipt')
  return metadata
}

/** Transactions verify and capture the bytes synchronously under their writer lock. */
export function verifyProtectedPackage(root: string, record: PackageIdentity, capture?: Map<string, Buffer>) {
  return readPackageManifest(root, record, member => {
    const bytes = fs.readFileSync(path.join(root, member.file.path))
    checkMember(member, bytes)
    capture?.set(member.file.sha256, bytes)
  }, capture)
}

/** Loader inspection resolves metadata only. Do not return the bundle to its
 * caller until all member reads have settled and every digest has matched. */
export async function verifyProtectedActivation<T>(signal: AbortSignal,
  inspect: (verify: (root: string, record: PackageIdentity) => {name: string; version: string}) => T): Promise<T> {
  const members: MemberRead[] = []
  const result = inspect((root, record) => readPackageManifest(root, record, member => members.push(member)))
  let next = 0
  async function readMembers() {
    // No work survives a failed or cancelled activation. Drain the small
    // window of already submitted reads without scheduling the remaining tree.
    try {
      while (next < members.length && !signal.aborted) {
        const member = members[next++]!
        const bytes = await fs.promises.readFile(path.join(member.root, member.file.path))
        checkMember(member, bytes)
      }
    } catch (error) {
      next = members.length
      throw error
    }
  }
  const reads = await Promise.allSettled(Array.from({length: Math.min(12, members.length)}, readMembers))
  signal.throwIfAborted()
  for (const read of reads) if (read.status === 'rejected') throw read.reason
  return result
}

/**
 * The durable references one profile's own receipt records, canonicalised, or
 * null when no usable receipt exists.
 *
 * This is the cheap read a caller uses to decide whether the locked
 * transaction is needed at all, so it never reads a member's bytes: the name,
 * the version, the generation those bytes must name and the reference that
 * follows from them are all pure functions of the receipt. A receipt that is
 * missing, foreign or not canonical returns null, which leaves the decision to
 * the locked transaction instead of to this read.
 *
 * A receipt that predates the client claim returns null on purpose: its
 * references may be current, but a profile that never declared the claim keeps
 * working only until the next market startup mounts a second Loader source for
 * one of these packages. That profile takes the locked round once, which adds
 * both the field and the rows it names.
 */
export interface PreparedProfile {
  references: Map<string, PreparedReference>
  /** Owned client-only packages that receipt declares as patch-layer rows. */
  clientClaims: string[]
}

/** What one round could do about the profile patch layer's client claim. */
export interface ClientClaimState {
  /** Owned client-only names this round claims in the profile's patch layer. */
  names: string[]
  /**
   * `declared` wrote the block, `current` found every name already named
   * there, `refused` left a layer alone that cannot take an appended block,
   * and `none` means this product ships no client-only package at all.
   */
  state: 'none' | 'declared' | 'current' | 'refused'
  /** Why the layer refused the block; present with `refused` only. */
  detail?: string
}

export function readPreparedProfile(home: string, profile: string): PreparedProfile | null {
  try {
    const root = fs.realpathSync(home)
    const receipt = JSON.parse(fs.readFileSync(
      contained(root, `profiles/${profile}/${receiptName}`), 'utf8')) as ProtectedReceipt
    if (receipt?.schemaVersion !== 1 || receipt.profile !== profile
      || receipt.state !== 'references-prepared' || !Array.isArray(receipt.packages)
      || !Array.isArray(receipt.clientClaims)
      || receipt.clientClaims.some(name => typeof name !== 'string')) return null
    const recorded = new Map<string, PreparedReference>()
    for (const item of receipt.packages) {
      const {record, generation} = recordFor(root, profile, item)
      if (recorded.has(record.name)) return null
      recorded.set(record.name, {...record, generation})
    }
    return {references: recorded, clientClaims: [...receipt.clientClaims]}
  } catch {
    return null
  }
}

/**
 * Whether one profile still carries these references, or its home owner must finish first.
 *
 * The structural half of the locked transaction's own admission, for a caller
 * that must decide whether that transaction is needed: the profile's own
 * `dependencies` name every recorded reference and no other dependency map
 * claims one of those names, no pnpm override shadows them, each generation
 * directory still holds its package identity, and the patch layer still claims
 * every client-only package the receipt recorded.
 * Committed generations retain their receipt admission; only a new or unowned
 * generation needs byte verification. A mismatch means "run the round", never
 * "repair".
 */
export type DurableReferenceState = 'current' | 'changed' | 'pending-home-transaction'

export function readDurableReferenceState(home: string, profile: string,
  references: Iterable<PreparedReference>, clientClaims: readonly string[]): DurableReferenceState {
  try {
    const root = fs.realpathSync(home)
    const current = readTransactionTarget(root, transactionPurpose, () => {
      const manifest = JSON.parse(fs.readFileSync(
        contained(root, `profiles/${profile}/package.json`), 'utf8')) as ProfileManifest
      if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return false
      const dependencies = dependencyMap(manifest.dependencies, 'dependencies')
      const others = ['devDependencies', 'optionalDependencies', 'peerDependencies']
        .map(field => dependencyMap(manifest[field], field))
      const roster = new Set(profileBundles(manifest))
      const names = new Set<string>()
      for (const reference of references) {
        if (dependencies[reference.name] !== reference.reference) return false
        if (others.some(map => Object.hasOwn(map, reference.name))) return false
        names.add(reference.name)
        // An owned bundle is only composed when the roster still lists it, so a
        // profile that dropped the name needs the locked transaction, not a
        // fast path that would leave its activation layer silently missing.
        if (reference.bundle === true && !roster.has(reference.name)) return false
        const directory = contained(root, reference.directory)
        const metadata = JSON.parse(fs.readFileSync(
          contained(directory, 'package.json'), 'utf8')) as
          {name?: unknown; version?: unknown; dsh?: {bundle?: {patch?: unknown}}}
        if (metadata?.name !== reference.name || metadata.version !== reference.version) return false
        if (reference.bundle === true
          && (typeof metadata.dsh?.bundle?.patch !== 'string' || metadata.dsh.bundle.patch === '')) return false
      }
      assertNoResolutionOverride(manifest, names)
      if (clientClaims.length) {
        const layer = contained(root, `profiles/${profile}/${patchLayerName}`)
        const text = fs.existsSync(layer) ? fs.readFileSync(layer, 'utf8') : ''
        const edits = clientClaimEdits(text, clientClaims)
        if (edits.text !== text || (edits.missing.length && !edits.refusal)) return false
      }
      return true
    })
    return current ? 'current' : 'changed'
  } catch (error) {
    return isHomeTransactionBusy(error) ? 'pending-home-transaction' : 'changed'
  }
}

export function durableReferencesIntact(home: string, profile: string,
  references: Iterable<PreparedReference>, clientClaims: readonly string[]): boolean {
  return readDurableReferenceState(home, profile, references, clientClaims) === 'current'
}

function dependencyMap(value: unknown, field: string): Record<string, string> {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.values(value).some(item => typeof item !== 'string')) throw Error('Invalid profile ' + field)
  return {...value as Record<string, string>}
}

function assertNoResolutionOverride(manifest: ProfileManifest, names: Set<string>) {
  if (manifest.pnpm === undefined) return
  const pnpm = manifest.pnpm as Record<string, unknown>
  if (!pnpm || typeof pnpm !== 'object' || Array.isArray(pnpm)) throw Error('Invalid profile pnpm configuration')
  for (const field of ['overrides', 'patchedDependencies']) {
    const entries = pnpm[field]
    if (entries === undefined) continue
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw Error('Invalid profile pnpm.' + field)
    for (const selector of Object.keys(entries)) {
      for (const name of names) {
        if (new RegExp('(^|>)\\s*' + name + '(?:@|\\s*$)').test(selector)) {
          throw Error('Protected package conflicts with pnpm.' + field + ': ' + selector)
        }
      }
    }
  }
}

/**
 * Plan one metadata transaction. Source inventories come from release assembly,
 * not from a fresh trust-on-first-use hash of an installed upstream package.
 * No existing generation is edited or deleted, including on downgrade/remove.
 */
export function planProtectedPackages(options: {home: string; profile: string; packages: ProtectedPackageInput[]
  verifiedSources?: readonly VerifiedProtectedSource[]}) {
  const home = fs.realpathSync(options.home)
  const {profile} = options
  if (!/^[a-zA-Z0-9_-]+$/.test(profile)) throw Error('Invalid profile name')
  // A caller that admitted these exact generations against these exact trees
  // while holding the same writer lock has already paid for the read; asking
  // for it twice per preparation is what a product-sized bundle cannot afford.
  const admitted = new Map((options.verifiedSources ?? []).map(entry => [entry.generation, entry]))
  const manifestPath = `profiles/${profile}/package.json`
  const receiptPath = `profiles/${profile}/${receiptName}`
  const manifestBytes = fs.readFileSync(contained(home, manifestPath))
  const manifest = JSON.parse(manifestBytes.toString()) as ProfileManifest
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw Error('Invalid profile manifest')
  const dependencies = dependencyMap(manifest.dependencies, 'dependencies')
  const otherDependencies = ['devDependencies', 'optionalDependencies', 'peerDependencies'].map(field =>
    dependencyMap(manifest[field], field))
  const receiptFile = contained(home, receiptPath)
  const receiptBytes = fs.existsSync(receiptFile) ? fs.readFileSync(receiptFile) : null
  let previous: ProtectedPackageRecord[] = []
  if (receiptBytes) {
    const prior = JSON.parse(receiptBytes.toString()) as ProtectedReceipt
    if (prior.schemaVersion !== 1 || prior.profile !== profile || prior.state !== 'references-prepared' || !Array.isArray(prior.packages)) {
      throw Error('Unsupported protected package receipt')
    }
    const seen = new Set<string>()
    previous = prior.packages.map(item => {
      const {record: canonical} = recordFor(home, profile, item)
      if (seen.has(item.name) || canonical.directory !== item.directory || canonical.reference !== item.reference) {
        throw Error('Invalid protected package ownership receipt')
      }
      seen.add(item.name)
      if (dependencies[item.name] !== item.reference || otherDependencies.some(map => Object.hasOwn(map, item.name))) {
        throw Error('Protected profile reference changed: ' + item.name)
      }
      // The receipt establishes ownership, not the next payload's admission.
      // A retired generation is retained untouched and cannot block its replacement.
      return canonical
    })
  }
  const previousNames = new Set(previous.map(item => item.name))
  const committedDirectories = new Set(previous.map(item => item.directory))
  assertNoResolutionOverride(manifest, new Set([...previousNames, ...options.packages.map(item => item.name)]))
  const nextNames = new Set<string>()
  const changes: TransactionFile[] = []
  const committedGenerations: ProtectedPackageRecord[] = []
  const unownedGenerations: ProtectedPackageRecord[] = []
  const emptyGenerations: string[] = []
  const next = options.packages.map(input => {
    const {record, generation} = recordFor(home, profile, input, input.source)
    if (nextNames.has(record.name)) throw Error('Duplicate protected package: ' + record.name)
    nextNames.add(record.name)
    if (otherDependencies.some(map => Object.hasOwn(map, record.name))
      || (Object.hasOwn(dependencies, record.name) && !previousNames.has(record.name))) {
      throw Error('Existing profile dependency is not owned by this installer: ' + record.name)
    }
    const source = fs.realpathSync(input.source)
    const verified = admitted.get(generation)
    const sharedBytes = verified?.source === source ? verified.sharedBytes : undefined
    if (verified?.source !== source) verifyProtectedPackage(source, record)
    // The matching profile reference and canonical receipt admit these bytes.
    // An earlier creating transaction can still roll back this shared directory;
    // its package metadata is the existence anchor, without reopening members.
    if (committedDirectories.has(record.directory)) {
      committedGenerations.push(record)
    } else {
      const target = contained(home, record.directory)
      if (fs.existsSync(target) && inventory(target).length) {
        // Another profile may have prepared this generation. Admission belongs
        // inside the home lock, after any shared writer or rollback completed.
        unownedGenerations.push(record)
      } else {
        emptyGenerations.push(record.directory)
        // File-level rollback deliberately retains directories. An empty failed
        // generation can be retried; any nonempty unknown generation must verify.
        for (const file of record.files) {
          let bytes = sharedBytes?.get(file.sha256)
          if (!bytes) {
            // Reads from disk can race the audit. Captured shared bytes already
            // belong to this locked transaction and need no second disk read.
            bytes = fs.readFileSync(contained(source, file.path))
            if (digest(bytes) !== file.sha256) throw Error('Protected source changed during planning')
          }
          changes.push({path: record.directory + '/' + file.path, before: null, bytes})
        }
      }
    }
    dependencies[record.name] = record.reference
    return record
  }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  for (const record of previous) if (!nextNames.has(record.name)) delete dependencies[record.name]
  manifest.dependencies = dependencies
  // The installer owns the activation layer of the bundles it ships: a name
  // the profile lost is restored, and a name it no longer ships is dropped.
  // Every entry a person or another installer added keeps its own position.
  const ownedBundles = next.filter(record => record.bundle === true).map(record => record.name)
  const previouslyOwned = new Set(previous.filter(record => record.bundle === true).map(record => record.name))
  const roster = profileBundles(manifest)
  const merged = roster.filter(name => !previouslyOwned.has(name) || ownedBundles.includes(name))
  for (const name of ownedBundles) if (!merged.includes(name)) merged.push(name)
  if (JSON.stringify(merged) !== JSON.stringify(roster)) setProfileBundles(manifest, merged)
  // The product's own Loader rows for its client-only packages are part of the
  // profile's durable state, so the same round that pins the bytes also claims
  // them in the profile's patch layer. Keep user overrides byte-for-byte and
  // report a layer that cannot take an owned block.
  const clientClaims = options.packages.filter(input => input.client === true)
    .map(input => input.name).sort()
  const claim = clientClaims.length ? planClientClaim(home, profile, clientClaims) : null
  const receipt: ProtectedReceipt = {schemaVersion: 1, state: 'references-prepared', profile, packages: next, clientClaims}
  const updates: {path: string; before: string | null; bytes: Buffer}[] = [
    {path: manifestPath, before: digest(manifestBytes), bytes: Buffer.from(JSON.stringify(manifest, null, 2) + '\n')},
    {path: receiptPath, before: receiptBytes ? digest(receiptBytes) : null, bytes: Buffer.from(JSON.stringify(receipt, null, 2) + '\n')},
  ]
  if (claim?.update) updates.push(claim.update)
  const unchangedMetadata = updates.filter(file => digest(file.bytes) === file.before)
  changes.push(...updates.filter(file => !unchangedMetadata.includes(file)))
  const assertCommittedGenerationsExist = () => {
    for (const record of committedGenerations) {
      if (!fs.existsSync(path.join(contained(home, record.directory), 'package.json'))) {
        throw Error('Committed protected generation is missing: ' + record.name)
      }
    }
  }
  const assertUnchanged = () => {
    // The home lock owns shared generations that this profile did not commit.
    // The transaction owner checks every write-set before-state itself; only
    // unchanged metadata used to make this plan needs an assertion here.
    assertCommittedGenerationsExist()
    for (const record of unownedGenerations) verifyProtectedPackage(contained(home, record.directory), record)
    for (const directory of emptyGenerations) {
      const target = contained(home, directory)
      if (fs.existsSync(target) && inventory(target).length) throw Error('Protected generation changed since planning: ' + directory)
    }
    for (const update of unchangedMetadata) {
      const target = contained(home, update.path)
      const current = fs.existsSync(target) ? digest(fs.readFileSync(target)) : null
      if (current !== update.before) throw Error('Protected metadata changed since planning: ' + update.path)
    }
  }
  const claimState: ClientClaimState = {names: clientClaims, state: 'none'}
  if (claim?.detail !== undefined) {
    claimState.state = 'refused'
    claimState.detail = claim.detail
  } else if (claim) claimState.state = claim.update ? 'declared' : 'current'
  return {home, profile, changes, receipt, assertUnchanged, requiresRelink: true as const, clientClaims: claimState}
}

/** Explicit crash recovery before replanning; a live home owner is never stopped. */
export function recoverProtectedPackages(home: string) {
  return recoverInterruptedTransaction(home, transactionPurpose)
}

/**
 * This is the preparation boundary, not an installation-success signal.
 * The caller must relink and verify the package-manager graph before activation;
 * graph rollback after pnpm mutations is a separate caller-owned transaction.
 */
export function prepareProtectedPackages(options: {
  home: string; profile: string; packages: ProtectedPackageInput[]; backup: string
  verifiedSources?: readonly VerifiedProtectedSource[]
}) {
  if (fs.existsSync(contained(options.home, '.nexttavern-transaction.lock'))) {
    throw new HomeTransactionBusyError('Pending home transaction; run recoverProtectedPackages before preparing references')
  }
  const plan = planProtectedPackages(options)
  let transaction = null
  if (plan.changes.length) transaction = applyTransaction({root: plan.home, backup: options.backup,
    files: plan.changes, purpose: transactionPurpose, assertUnchanged: plan.assertUnchanged})
  else readTransactionTarget(plan.home, transactionPurpose, plan.assertUnchanged)
  return {state: 'references-prepared' as const, requiresRelink: true as const, receipt: plan.receipt,
    clientClaims: plan.clientClaims, transaction}
}
