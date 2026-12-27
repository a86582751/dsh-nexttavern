# MVU v0.201.0 computational core

Upstream repository https://github.com/MagicalAstrogy/MagVarUpdate

Exact source commit `008f155167284a2201dd68c700199eef195845cb`.

Copyright (c) 2025 MagicalAstrogy & StageDog. Distributed under the accompanying exact MIT LICENSE.

## Fixed source files

- `LICENSE` SHA-256 `47f7767a9980ac6664216671b531088a796df557a6bdffd23f4d8bac6af73c55`
- `src/function/schema.ts` SHA-256 `e4b17f6f3f682fdc0e6f996706fbe39eb75875471215dd1ea48e56f422d1ae84`
- `src/function/update_variables.ts` SHA-256 `ad955dfa315d5aa441f63bb4fd1014d4d235828035205dbaa73176eb7f1b2c07`
- `src/function/update/structured_update.ts` SHA-256 `7abb0729718e2311e25a225b9f46f55adae3c447e6170aba60b8ecb2eef81ede`
- `src/variable_def.ts` SHA-256 `fa8ebc8f85b126ac615659323a3a24a7e7bfddbd756ff92d73999305d8861ff6`
- `src/util.ts` SHA-256 `35689f41f401478455eff417fa62fe4439aa1c6a6326b4fa3533a3633d8ade4b`
- `src/util/regex.ts` SHA-256 `71d5b41c56c1987b74fc6f19ad58e6e8da5805e9142345b54d51ba7a9f548302`

## Adaptation boundary

`schema.ts` retains the complete schema algorithms inside an injected environment closure. `structured-update.ts` retains the complete scanner and structured parsing algorithms. `variable-def.ts` retains upstream types, guards and event definitions, excluding the unused global-lodash isMvuData helper. `update-core.ts` retains the parser, helpers and all update cases from update_variables.ts, ending before handleVariablesInMessage. The pure isJsonPatch guard comes from util.ts.

Host imports for store, i18n, macros, parsing, clone and mathematical libraries become explicit environment members. Notification policy is the optional warning callback. No message getter, setter, storage, provider, UI startup or model API is included.

The desktop DATA boundary cannot transport non-finite numbers or magnitudes above `Number.MAX_SAFE_INTEGER`. The adapted `set`, `insert`/`assign` and numeric `add` paths check the proposed value, including nested numbers after template application. Explicit YAML timestamps inside objects and arrays use the same ISO strings as top-level dates before a SINGLE callback. Untagged date strings keep their original spelling. Calendar `add` also checks the resulting date before ISO conversion. They report an unrepresentable result through the existing command-error channel before writing the field or emitting a single-variable callback. This preserves ordinary continuation and lets the managed schema controller refuse the batch. Numeric strings, described values and explicit nulls retain the d03 conversion rules.

The original updateVariables local state is exposed as MvuUpdateFrame. prepare stops at STARTED. parseCommands captures the original schema flags and aliases before exposing the three command callbacks. applyCommands retains the original operation cases and yields at the original SINGLE_VARIABLE_UPDATED awaits, before assigning the original display/delta collectors. afterEnded removes $internal and performs the original conditional schema reconciliation. finish applies the original optional warning policy after ENDED_for_zod.

Yield descriptors carry actual mutable argument references, full Command and command index. A live generator is an in-phase continuation. Its VM stack is not a durable checkpoint. The accepting host must journal callback outputs and rebuild computation from prepared input plus accepted responses during cold reconstruction. This module does not invoke or replay external listeners.

No dependency implementation is copied or replaced. The environment must inject the actual compatible lodash, JSON5, YAML, klona and mathjs APIs plus the original-compatible parseString, deterministic macro substitution, translations and diagnostics. The fixed package declared lodash ^4.17.21, JSON5 ^2.2.3, klona ^2.0.6, mathjs ^12.4.1 and YAML ^2.8.0. The source manifest and the schema runtime asset builder pin the bundled dependencies and licenses.

**Array targets.** Upstream translates JSON Patch `replace` to `set`, and `add` or `insert` to collection insertion. The adapter reads the old value along the write path and rejects array properties such as `length` and gaps before the next slot. The DATA transport cannot represent these as elements. Zod can still create missing fields. A keyed insertion into an array accepts the upstream `-` append token, and an object can contain a literal `-` key. The existing command error and batch refusal path keeps the previous state readable after reopening. The released `mvu-196` guest is unchanged.

## Published records

The active `mvu-201` guest uses the scanner from this revision, including the local `isEscaped` helper from `src/util/regex.ts`. The Reader applies the same two differences in reverse for `mvu-196-d03` display facts. It treats backticks as plain text in reasoning and only pops a matching top frame. Published numerical programs continue to run with their original archived component and recorded library digests.

The host supplies `message_id` and `swipe_id` to `BEFORE_MESSAGE_UPDATE` from its selected chat and opening. The callback can edit the variables and text. The original host binding determines which message receives the update. The upstream global extra-model interface, provider calls and retry policy are outside this computational extraction.

### Replay example

Both published `0.3.0-rc.1` and `0.3.0-rc.2` archives carry the same `mvu-196` guest, SHA-256 `317e0b8cf78a8c9d17294ccee57e5df2390070600e5ea537bba0e0374409db38`. After checking the archive and guest digests against the published catalog, we ran the extracted guests and the new guest in separate JavaScript realms. Each run started with `hp = 8` and used the guest's own prepare, command parsing, application and completion stages.

| Reasoning before a real HP decrement of 3 | Published 196 commands and final HP | Current 201 commands and final HP |
| --- | --- | --- |
| A literal opening tag in backticks inside a closed thinking block | 0 commands, 8 | 1 command, 5 |
| A nested analysis tag left open when the outer thinking block closes | 0 commands, 8 | 1 command, 5 |
| A literal closing tag in backticks, then an example adding 99 inside the thinking block | 2 commands, 104 | 1 command, 5 |
| The outer thinking block never closes | 0 commands, 8 | 0 commands, 8 |

These examples measure numerical behavior. They explain why a storage-format migration must retain the original executor identity for replay.
