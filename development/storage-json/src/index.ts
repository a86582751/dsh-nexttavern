/**
 * JSON storage backend: one human-readable document per unit under a
 * configured root — a whole-unit file (`single` layout) or one document per
 * record (`per-record` layout), published by atomic rewrite. Registers as
 * backend `json` on the storage hub.
 * @module @deepseek-ai/dsh-storage-json
 */

import { mkdir } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { StorageError, UNIT_NAME_RE, storageBackendServiceKey } from '@deepseek-ai/dsh-storage'
import type { KvFacet, KvUnit, KvUnitDescriptor, StorageBackend } from '@deepseek-ai/dsh-storage'
import { openSingleUnit } from './single-unit.js'
import { openPerRecordUnit } from './per-record-unit.js'
import type { PerRecordJsonUnit } from './per-record-unit.js'
import { ScopedPerRecordDomain } from './scoped-domain.js'
import type { ScopedDomainOptions, ScopedRecordChange } from './scoped-domain.js'

export { ScopedPerRecordDomain } from './scoped-domain.js'
export type { ScopedDomainOptions, ScopedRecordChange, ScopedRecordLease, ScopedRecordSelection, ScopedRecordTable } from './scoped-domain.js'

interface OpenHandle {
  close(): Promise<void>
}

/** Cordis plugin name. */
export const name = 'storage-json'
/** The hub must exist before the backend can register. */
export const inject = ['storage']

/**
 * Plugin configuration.
 * `root` has NO default on purpose: a `process.cwd()` fallback would scatter
 * unit files wherever the process happens to start; assemblies state the
 * location explicitly.
 */
export interface Config {
  /** Directory holding one `<unit>.json` file (or `<unit>/` tree) per unit. */
  root: string
}

/** Config schema. */
export const Config: z<Config> = z.object({
  root: z.string().required(),
})

/** JSON backend: owns the file-tree root and serves the `kv` facet. */
export class JsonStorageBackend implements StorageBackend {
  private readonly open = new Map<string, OpenHandle>()
  // Reserved synchronously at open() entry so a concurrent open of the same
  // unit fails, and close() can await opens still in flight.
  private readonly opening = new Map<string, Promise<OpenHandle>>()
  private closed = false

  constructor(private readonly root: string) {}

  readonly kv: KvFacet = {
    open: (descriptor: KvUnitDescriptor): Promise<KvUnit> => this.openHandle(descriptor, onClose => {
      return descriptor.layout === 'per-record'
        ? openPerRecordUnit(descriptor, this.root, onClose)
        : openSingleUnit(descriptor, this.root, onClose)
    }),
  }

  openScopedDomain(
    options: ScopedDomainOptions,
    onChanged: (change: ScopedRecordChange) => void,
  ): Promise<ScopedPerRecordDomain> {
    const descriptor: KvUnitDescriptor = {
      name: options.name,
      version: options.version,
      compatibleVersions: options.compatibleVersions,
      tables: Object.keys(options.tables),
      layout: 'per-record',
      hasGlobal: false,
    }
    return this.openHandle(descriptor, async onClose => {
      const unit = await openPerRecordUnit(descriptor, this.root, onClose) as PerRecordJsonUnit
      try {
        const { tables } = await unit.indexRecords()
        return new ScopedPerRecordDomain(options, unit, tables, onChanged)
      } catch (error) {
        await unit.close()
        throw error
      }
    })
  }

  async getScopedDomain(name: string): Promise<ScopedPerRecordDomain | undefined> {
    const handle = this.open.get(name) ?? await this.opening.get(name)
    return handle instanceof ScopedPerRecordDomain ? handle : undefined
  }

  private async openHandle<T extends OpenHandle>(
    descriptor: KvUnitDescriptor,
    initialize: (onClose: () => void) => Promise<T>,
  ): Promise<T> {
    if (this.closed) throw new StorageError('closed', 'json backend is closed')
    validateDescriptor(descriptor)
    if (this.open.has(descriptor.name) || this.opening.has(descriptor.name)) {
      throw new Error(`unit '${descriptor.name}' is already open; a unit has exactly one live handle`)
    }
    const opening = this.initializeHandle(descriptor.name, initialize)
    this.opening.set(descriptor.name, opening)
    return opening.finally(() => this.opening.delete(descriptor.name))
  }

  private async initializeHandle<T extends OpenHandle>(
    name: string,
    initialize: (onClose: () => void) => Promise<T>,
  ): Promise<T> {
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const handle = await initialize(() => this.open.delete(name))
    if (this.closed) {
      await handle.close()
      throw new StorageError('closed', 'json backend is closed')
    }
    this.open.set(name, handle)
    return handle
  }

  async close(): Promise<void> {
    if (!this.closed) {
      this.closed = true
    }
    await Promise.allSettled([...this.opening.values()])
    for (const unit of [...this.open.values()]) {
      await unit.close()
    }
  }
}

function validateDescriptor(descriptor: KvUnitDescriptor): void {
  if (!UNIT_NAME_RE.test(descriptor.name)) {
    throw new StorageError('malformed-medium', `invalid unit name '${descriptor.name}'`)
  }
  for (const table of descriptor.tables) {
    if (!UNIT_NAME_RE.test(table)) {
      throw new StorageError('malformed-medium', `invalid table name '${table}' in unit '${descriptor.name}'`)
    }
  }
}

/**
 * Register the `json` backend on the storage hub.
 * @param ctx - Plugin context.
 * @param config - Validated configuration.
 */
export function apply(ctx: Context, config: Config) {
  const backend = new JsonStorageBackend(config.root)
  ctx.effect(() => {
    const unregister = ctx.storage.backend.register('json', backend)
    return async () => {
      unregister()
      await backend.close()
    }
  })
  ctx.provide(storageBackendServiceKey('json'), backend)
}
