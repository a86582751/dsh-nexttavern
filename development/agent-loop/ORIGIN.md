Source: deepseek-ai/deepseek-harness
Commit: 477b4f420553e8a52c2fbccc464d7561b239c443
Upstream path: packages/core/agent-loop
Version: 0.1.7-rc.2
License: MIT (see LICENSE.upstream)

Local delta: src/agent.ts adds an idle-only, durable programmatic assistant turn commit API and reserved lookup. The first turn record owns a versioned operation identity and text hash, so a cold failure before the assistant remains attributable and cannot be replayed. src/programmatic-commit.ts owns exact identity inspection, conflict detection and conservative legacy-failure handling; a complete inspection still requires a flush. Known no-write refusals and unassigned failed-turn ambiguity carry bounded diagnostic codes. The first programmatic surface reserves the native empty system head before the assistant so a later model turn remains cold-readable; existing system heads are retained, and a new commit behind a non-system head is refused before appending. src/runtime-context.ts owns the same admission guard before a real request claims input and before system projection; rejected player input remains durably pending, and the loop retains a closed error turn instead of corrupting that older transcript. Relative TypeScript imports were normalized to the repository's `.js` source convention. Current package peers require Cordis `^4.3.0` and DSH components `>=0.4.0-rc.2`; the earlier `4.0.4` pin does not describe this package. Package identity and override metadata are reserved for integration.

## DSH 0.4.0-rc.2

[Host contract](https://github.com/deepseek-ai/deepseek-harness/blob/29eacede0b60be1d4943f53ab40854d55a207ffd/packages/core/agent-loop/src/index.ts) at `29eacede0b60be1d4943f53ab40854d55a207ffd`. Adopt the unified Agent factory and the request-finish waterfall, including wake and pre-resend ordering. Resolve interrupted Native input after owners register. Do not charge a historical surface replacement as new player input. Only the host may schedule a retry of a normal generation. The original request reserve drives checkpoint selection.
