# Maintained source origin

Upstream: https://github.com/deepseek-ai/deepseek-harness
Commit: 477b4f420553e8a52c2fbccc464d7561b239c443 (dsh-v0.1.7-rc.2)
Original package path: packages/subagent/subagent-spawn-in-process
License: upstream MIT; copied source retains its original notices.

This maintained TypeScript fork adds versioned owned-author-dialog-v1 activation to the existing Native spawn path. It preserves ordinary start behavior and delegates provider routing, cancellation and durable task association to their existing owners. No JavaScript under node_modules is a maintenance source. Root's canonical release manifest owns build, package, license and host-override mappings.

## DSH 0.4.0-rc.2

[Host contract](https://github.com/deepseek-ai/deepseek-harness/blob/29eacede0b60be1d4943f53ab40854d55a207ffd/packages/subagent/subagent-spawn-in-process/src/index.ts) at `29eacede0b60be1d4943f53ab40854d55a207ffd`. Keep the private one-shot path for isolated tasks and author callbacks. Use current host inheritance, policy and model helpers. Retire the unconsumed structured-output registration, request flag and result protocol.
