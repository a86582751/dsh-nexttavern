# dsh-nexttavern-native-storage-json

NextTavern ships this private fork of `@deepseek-ai/dsh-storage-json` from
DeepSeek Harness `0.1.7-rc.2`. It keeps the upstream `single` and `per-record`
JSON envelopes, version stamps and package export keys. The product selects
the scoped backend for roleplay. Other consumers can still use `loadAll()`,
which reads tables and files sequentially within each call.

Scoped reads load selected records from the address index. A committed
replacement publishes a new row version. Where the filesystem supports
hard links, immutable snapshots can retain the exact committed file under
another key. Each key is replaced atomically on its next write, so changing
one cannot change the other. A normal record write handles unsupported links.

New roleplay records use one space per indentation level. Other records and
the single-document layout retain two. Opening a staging file creates its
parent directory only when missing. Existing files need no migration.

A missing, malformed or foreign-version record reads as absent. An I/O
failure keeps its address available for a later read. If replacement succeeded
but directory sync failed, the backend reports `unknown-state`. Close and
reopen the affected storage before retrying so an older in-memory value
cannot overwrite the visible file. For create-only keys, a successful durable
rollback restores the absent key and allows a retry without reopening.

The package exports `.`, `./src/*` and `./package.json`. The `types` target
is `src/index.ts`, and relative ESM imports reference generated `.js` modules.
See [NOTICE](NOTICE) and [ORIGIN.json](ORIGIN.json) for provenance and
[LICENSE.upstream](LICENSE.upstream) for the original MIT license.
