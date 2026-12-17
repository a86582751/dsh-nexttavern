import { StorageError } from '@deepseek-ai/dsh-storage'
import type { PerRecordJsonUnit } from './per-record-unit.js'

export type ScopedRecordSelection = { table: string; key: string } | { table: string; prefix: string }

export interface ScopedRecordLease {
  load(selections: readonly ScopedRecordSelection[]): Promise<void>
  release(): void
}

export interface ScopedDomainOptions {
  name: string
  version: number
  compatibleVersions?: readonly number[]
  tables: Readonly<Record<string, { valueSchema: { parse(value: unknown): unknown } }>>
  /** Existing table callers can address a foreign record without pinning its session. */
  readUnleased?: boolean
}

export type ScopedRecordChange = {
  domain: string
  table: string
  key: string
} & ({ operation: 'put'; value: unknown } | { operation: 'deleted'; value?: never })

export interface ScopedRecordTable {
  get(key: string): unknown
  /** Identity of the current committed row observed by get/entries. */
  versionOf(key: string, value: unknown): object | undefined
  /** Compare a previously observed publication without reloading evicted DATA. */
  hasVersion(key: string, version: object): boolean
  keys(): IterableIterator<string>
  keysPrefix(prefix: string): IterableIterator<string>
  entries(): IterableIterator<[string, unknown]>
  entriesPrefix(prefixes: string | readonly string[]): IterableIterator<[string, unknown]>
  put(key: string, value: unknown): Promise<void>
  putIfAbsent(key: string, value: unknown): Promise<boolean>
  /** Retain an immutable source record under a new key, using its published value for notifications. */
  retainExisting(sourceKey: string, targetKey: string, value: unknown): Promise<boolean>
  /** Retain a previously published immutable address without opening its document. */
  retainPublished(sourceKey: string, targetKey: string): Promise<boolean>
  update(key: string, update: (current: unknown) => unknown): Promise<unknown>
  delete(key: string): Promise<boolean>
  deleteMany(keys: readonly string[]): Promise<number>
  purgeMany(keys: readonly string[]): Promise<void>
}

const noop = () => {}

/** Owns the indexed addresses, lease lifetimes and one ordered durable write chain. */
export class ScopedPerRecordDomain {
  private readonly tables = new Map<string, ScopedTable>()
  private readonly leases = new Set<ScopedRecordLease>()
  private readonly loads = new Set<Promise<void>>()
  private chain = Promise.resolve()
  private disposal?: Promise<void>
  private closed = false
  private failure?: StorageError

  constructor(
    options: ScopedDomainOptions,
    private readonly unit: PerRecordJsonUnit,
    addresses: ReadonlyMap<string, readonly string[]>,
    onChanged: (change: ScopedRecordChange) => void,
  ) {
    this.name = options.name
    this.readUnleased = options.readUnleased === true
    const host: TableHost = {
      domain: options.name,
      unit,
      readUnleased: this.readUnleased,
      assertReadable: () => this.assertReadable(),
      enqueue: job => this.enqueue(job),
      emit: change => {
        try {
          onChanged(change)
        } catch {
          // Observers run after commit and cannot turn a durable change into a failed write.
        }
      },
    }
    for (const [name, spec] of Object.entries(options.tables)) {
      this.tables.set(name, new ScopedTable(host, name, spec.valueSchema, addresses.get(name) ?? []))
    }
  }

  readonly name: string
  readonly readUnleased: boolean

  table(name: string): ScopedRecordTable {
    return this.resolveTable(name)
  }

  acquire(): ScopedRecordLease {
    this.assertAccepting()
    const selectionsByTable = new Map<ScopedTable, TableSelection>()
    const lease: ScopedRecordLease = {
      load: async selections => {
        this.assertAccepting()
        if (!this.leases.has(lease)) throw new StorageError('closed', `domain '${this.name}' lease is released`)
        const selected = new Map<ScopedTable, Set<Candidate>>()
        for (const selection of selections) {
          const table = this.resolveTable(selection.table)
          let scope = selectionsByTable.get(table)
          if (!scope) {
            scope = table.createSelection()
            selectionsByTable.set(table, scope)
          }
          let rows = selected.get(table)
          if (!rows) {
            rows = new Set()
            selected.set(table, rows)
          }
          table.select(scope, selection, rows)
        }
        const load = this.hydrate(lease, selected)
        this.loads.add(load)
        try {
          await load
        } finally {
          this.loads.delete(load)
        }
      },
      release: () => {
        if (!this.leases.delete(lease)) return
        for (const [table, scope] of selectionsByTable) table.release(scope)
        selectionsByTable.clear()
      },
    }
    this.leases.add(lease)
    return lease
  }

  close(): Promise<void> {
    this.disposal ??= this.runClose()
    return this.disposal
  }

  private async runClose(): Promise<void> {
    // Allow in-flight loads and queued writes to finish while the unit is valid.
    await Promise.allSettled([this.chain, ...this.loads])
    this.closed = true
    for (const lease of this.leases) lease.release()
    await this.unit.close()
  }

  private resolveTable(name: string): ScopedTable {
    const table = this.tables.get(name)
    if (!table) throw new Error(`domain '${this.name}' declares no table '${name}'`)
    return table
  }

  private async hydrate(lease: ScopedRecordLease, selected: Map<ScopedTable, Set<Candidate>>): Promise<void> {
    // Limit each scope to one read buffer. Overlapping scopes share a row's in-flight read.
    for (const [table, rows] of selected) {
      for (const row of rows) {
        if (!this.leases.has(lease)) return
        const loading = table.hydrate(row)
        if (loading) await loading
      }
    }
  }

  private assertAccepting(): void {
    if (this.disposal) throw new StorageError('closed', `domain '${this.name}' is closed`)
    this.assertReadable()
  }

  private assertReadable(): void {
    if (this.closed) throw new StorageError('closed', `domain '${this.name}' is closed`)
    if (this.failure) throw this.failure
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    if (this.disposal) return Promise.reject(new StorageError('closed', `domain '${this.name}' is closed`))
    const result = this.chain.then(async () => {
      this.assertReadable()
      try {
        return await job()
      } catch (error) {
        if (error instanceof StorageError && error.code === 'unknown-state') this.failure = error
        throw error
      }
    })
    this.chain = result.then(noop, noop)
    return result
  }
}

interface TableHost {
  domain: string
  unit: PerRecordJsonUnit
  readUnleased: boolean
  assertReadable(): void
  enqueue<T>(job: () => Promise<T>): Promise<T>
  emit(change: ScopedRecordChange): void
}

interface TableSelection {
  exact: Set<string>
  prefixes: Set<string>
  rows: Set<Candidate>
}

interface Candidate {
  key: string
  order: number
  version?: object
  pins?: Set<TableSelection>
  resident?: { value: unknown }
  borrowed?: WeakRef<object>
  loading?: Promise<void>
  replacing?: boolean
  deleting?: Promise<void>
}

class ScopedTable implements ScopedRecordTable {
  private readonly rows = new Map<string, Candidate>()
  private readonly orderedKeys: string[]
  private readonly selections = new Set<TableSelection>()
  private nextOrder = 0

  constructor(
    private readonly host: TableHost,
    private readonly name: string,
    private readonly schema: { parse(value: unknown): unknown },
    keys: readonly string[],
  ) {
    for (const key of keys) this.rows.set(key, { key, order: this.nextOrder++ })
    // Prefix scopes use ranges on this address index; table iteration follows insertion order.
    this.orderedKeys = [...this.rows.keys()].sort()
  }

  get(key: string): unknown {
    this.host.assertReadable()
    const row = this.rows.get(key)
    return row && this.value(row)
  }

  versionOf(key: string, value: unknown): object | undefined {
    this.host.assertReadable()
    const row = this.rows.get(key)
    if (!row || value === undefined || (row.resident ? row.resident.value : row.borrowed?.deref()) !== value) return
    return row.version ??= {}
  }

  hasVersion(key: string, version: object): boolean {
    this.host.assertReadable()
    return this.rows.get(key)?.version === version
  }

  keys(): IterableIterator<string> {
    this.host.assertReadable()
    return [...this.rows.keys()][Symbol.iterator]()
  }

  *keysPrefix(prefix: string): IterableIterator<string> {
    this.host.assertReadable()
    for (const row of this.withPrefix(prefix)) yield row.key
  }

  entries(): IterableIterator<[string, unknown]> {
    this.host.assertReadable()
    return this.iterate([...this.rows.values()])
  }

  entriesPrefix(prefixes: string | readonly string[]): IterableIterator<[string, unknown]> {
    this.host.assertReadable()
    const rows = new Set<Candidate>()
    for (const prefix of typeof prefixes === 'string' ? [prefixes] : prefixes) {
      for (const row of this.withPrefix(prefix)) rows.add(row)
    }
    return this.iterate([...rows].sort((a, b) => a.order - b.order))
  }

  private iterate(rows: readonly Candidate[]): IterableIterator<[string, unknown]> {
    const entries = this.readEntries(rows)
    return this.host.readUnleased ? entries : [...entries][Symbol.iterator]()
  }

  private *readEntries(rows: readonly Candidate[]): IterableIterator<[string, unknown]> {
    for (const row of rows) {
      if (this.rows.get(row.key) !== row) continue
      const value = this.value(row)
      if (value !== undefined) yield [row.key, value]
    }
  }

  put(key: string, value: unknown): Promise<void> {
    return this.host.enqueue(async () => {
      const row = this.rows.get(key)
      const previous = row && this.value(row)
      await this.store(key, value, this.rows.get(key), previous)
    })
  }

  retainExisting(sourceKey: string, targetKey: string, value: unknown): Promise<boolean> {
    const version = this.versionOf(sourceKey, value)
    if (!version) return Promise.resolve(false)
    return this.host.enqueue(async () => {
      if (this.rows.has(targetKey) || this.versionOf(sourceKey, value) !== version) return false
      const result = await this.host.unit.retainRecord(this.name, sourceKey, targetKey)
      if (result === 'occupied') await this.discoverOccupied(targetKey)
      if (result !== 'linked') return false
      this.publishNew(targetKey, value)
      return true
    })
  }

  retainPublished(sourceKey: string, targetKey: string): Promise<boolean> {
    if (!this.host.readUnleased) return Promise.resolve(false)
    return this.host.enqueue(async () => {
      if (!this.rows.has(sourceKey)) return false
      const result = await this.host.unit.retainRecord(this.name, sourceKey, targetKey)
      if (result === 'unavailable') return false
      if (result === 'occupied' && !await this.host.unit.sameRetainedRecord(this.name, sourceKey, targetKey)) {
        if (!this.rows.has(targetKey)) await this.discoverOccupied(targetKey)
        return false
      }
      if (!this.rows.has(targetKey)) {
        const row = this.add(targetKey)
        // Observers that only track the immutable address need no body read.
        const table = this
        this.host.emit({domain: this.host.domain, table: this.name, key: targetKey, operation: 'put',
          get value() { return table.value(row) },
        })
      }
      return true
    })
  }

  putIfAbsent(key: string, value: unknown): Promise<boolean> {
    return this.host.enqueue(async () => {
      if (this.rows.has(key)) return false
      if (!await this.host.unit.putRecordIfAbsent(this.name, key, value)) {
        await this.discoverOccupied(key)
        return false
      }
      this.publishNew(key, value)
      return true
    })
  }

  private publishNew(key: string, value: unknown): void {
    this.remember(this.add(key), value)
    this.emit(key, 'put', value)
  }

  private async discoverOccupied(key: string): Promise<void> {
    const raw = await this.host.unit.readRecord(this.name, key)
    if (raw === undefined) return
    this.publishNew(key, this.parse(key, raw))
  }

  update(key: string, update: (current: unknown) => unknown): Promise<unknown> {
    return this.host.enqueue(async () => {
      const row = this.rows.get(key)
      const current = row && this.value(row)
      if (!row || current === undefined) {
        throw Object.assign(new Error(`domain '${this.host.domain}' table '${this.name}' has no record '${key}' to update`),
          { code: 'missing-key' })
      }
      const value = update(current)
      await this.store(key, value, row, current)
      return value
    })
  }

  delete(key: string): Promise<boolean> {
    return this.deleteMany([key]).then(count => count === 1)
  }

  deleteMany(keys: readonly string[]): Promise<number> {
    return this.host.enqueue(async () => {
      const rows: Candidate[] = []
      const reads: Promise<void>[] = []
      for (const key of new Set(keys)) {
        const row = this.rows.get(key)
        if (!row) continue
        rows.push(row)
        if (row.loading) reads.push(row.loading)
      }
      if (!rows.length) return 0

      // Finish reads already underway and hold later reads behind the delete. A staged
      // rename can temporarily make a document disappear even when the batch rolls back.
      const deletion = Promise.allSettled(reads).then(async () => {
        const present = rows.filter(row => this.rows.get(row.key) === row)
        if (!present.length) return 0
        await this.host.unit.deleteRecords(this.name, present.map(row => row.key))
        for (const row of present) this.remove(row)
        for (const row of present) this.emit(row.key, 'deleted')
        return present.length
      }).finally(() => {
        for (const row of rows) row.deleting = undefined
      })
      const settled = deletion.then(noop, noop)
      for (const row of rows) row.deleting = settled
      return deletion
    })
  }

  purgeMany(keys: readonly string[]): Promise<void> {
    return this.host.enqueue(async () => {
      if (!keys.length) return this.host.unit.syncPurgeDirectory(this.name)
      for (const key of new Set(keys)) {
        const row = this.rows.get(key)
        const purge = Promise.resolve(row?.loading).catch(noop).then(async () => {
          await this.host.unit.purgeRecord(this.name, key, () => {
            if (row && this.rows.get(key) === row) {
              this.remove(row)
              this.emit(key, 'deleted')
            }
          })
        })
        if (row) row.deleting = purge.then(noop, noop)
        try {
          await purge
        } finally {
          if (row) row.deleting = undefined
        }
      }
    })
  }

  createSelection(): TableSelection {
    const scope: TableSelection = { exact: new Set(), prefixes: new Set(), rows: new Set() }
    this.selections.add(scope)
    return scope
  }

  select(scope: TableSelection, selection: ScopedRecordSelection, selected: Set<Candidate>): void {
    if ('key' in selection) {
      scope.exact.add(selection.key)
      const row = this.rows.get(selection.key)
      if (row) {
        this.pin(scope, row)
        selected.add(row)
      }
    } else {
      scope.prefixes.add(selection.prefix)
      for (const row of this.withPrefix(selection.prefix)) {
        this.pin(scope, row)
        selected.add(row)
      }
    }
  }

  release(scope: TableSelection): void {
    this.selections.delete(scope)
    for (const row of scope.rows) {
      row.pins?.delete(scope)
      if (!row.pins?.size) {
        row.pins = undefined
        if (!row.replacing) row.resident = undefined
      }
    }
    scope.rows.clear()
  }

  hydrate(row: Candidate): Promise<void> | undefined {
    if (!row.pins || row.resident) return
    if (row.deleting) return row.deleting.then(() => this.hydrate(row))
    const borrowed = row.borrowed?.deref()
    if (borrowed) {
      row.resident = { value: borrowed }
      return
    }
    return row.loading ??= this.read(row).finally(() => { row.loading = undefined })
  }

  private async read(row: Candidate): Promise<void> {
    const raw = await this.host.unit.readRecord(this.name, row.key)
    if (!row.pins || row.resident) return
    if (raw === undefined) {
      this.remove(row)
      return
    }
    this.remember(row, this.parse(row.key, raw))
  }

  private parse(key: string, raw: unknown): unknown {
    try {
      return this.schema.parse(raw)
    } catch (cause) {
      throw Object.assign(new Error(`domain '${this.host.domain}' table '${this.name}' has an invalid record '${key}'`,
        { cause }), { code: 'invalid-record' })
    }
  }

  private value(row: Candidate): unknown {
    if (row.resident) return row.resident.value
    if (!this.host.readUnleased) {
      throw Object.assign(new Error(`domain '${this.host.domain}' table '${this.name}' record '${row.key}' is not resident`),
        { code: 'ROLEPLAY_RECORD_NOT_RESIDENT' })
    }
    const borrowed = row.borrowed?.deref()
    if (borrowed) return borrowed
    const raw = this.host.unit.readRecordSync(this.name, row.key, Boolean(row.deleting))
    if (raw === undefined) {
      if (!row.deleting) this.remove(row)
      return undefined
    }
    const value = this.parse(row.key, raw)
    this.remember(row, value)
    return value
  }

  private remember(row: Candidate, value: unknown): void {
    if (row.pins || row.replacing) row.resident = { value }
    if (this.host.readUnleased)
      row.borrowed = typeof value === 'object' && value !== null ? new WeakRef(value) : undefined
  }

  private pin(scope: TableSelection, row: Candidate): void {
    (row.pins ??= new Set()).add(scope)
    scope.rows.add(row)
  }

  private async store(key: string, value: unknown, current: Candidate | undefined, previous: unknown): Promise<void> {
    // Keep the last committed value available if another lease arrives during the write.
    if (current) {
      current.replacing = true
      current.resident ??= { value: previous }
    }
    try {
      await this.host.unit.putRecord(this.name, key, value)
      const row = current ?? this.add(key)
      row.version = undefined
      this.remember(row, value)
      this.emit(key, 'put', value)
    } finally {
      if (current) {
        current.replacing = undefined
        if (!current.pins) current.resident = undefined
      }
    }
  }

  private emit(key: string, operation: 'put' | 'deleted', value?: unknown): void {
    const address = { domain: this.host.domain, table: this.name, key }
    this.host.emit(operation === 'put' ? { ...address, operation, value } : { ...address, operation })
  }

  private add(key: string): Candidate {
    const row = { key, order: this.nextOrder++ }
    this.rows.set(key, row)
    this.orderedKeys.splice(this.lowerBound(key), 0, key)
    for (const scope of this.selections) {
      if (scope.exact.has(key)) {
        this.pin(scope, row)
        continue
      }
      for (const prefix of scope.prefixes) {
        if (!key.startsWith(prefix)) continue
        this.pin(scope, row)
        break
      }
    }
    return row
  }

  private remove(row: Candidate): void {
    if (this.rows.get(row.key) !== row) return
    this.rows.delete(row.key)
    this.orderedKeys.splice(this.lowerBound(row.key), 1)
    for (const scope of row.pins ?? []) scope.rows.delete(row)
    row.pins = undefined
    row.resident = undefined
    row.borrowed = undefined
  }

  private *withPrefix(prefix: string): IterableIterator<Candidate> {
    for (let i = this.lowerBound(prefix); i < this.orderedKeys.length; i++) {
      const key = this.orderedKeys[i]!
      if (!key.startsWith(prefix)) return
      yield this.rows.get(key)!
    }
  }

  private lowerBound(key: string): number {
    let lo = 0, hi = this.orderedKeys.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (this.orderedKeys[mid]! < key) lo = mid + 1
      else hi = mid
    }
    return lo
  }
}
