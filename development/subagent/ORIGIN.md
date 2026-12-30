# Maintained source origin

Upstream: https://github.com/deepseek-ai/deepseek-harness
Commit: 477b4f420553e8a52c2fbccc464d7561b239c443 (dsh-v0.1.7-rc.2)
Original package path: packages/subagent/subagent
License: upstream MIT; copied source retains its original notices.

The current package peer set targets Harness `>=0.4.0-rc.2` with Cordis `^4.3.0`, including the host-installed `@deepseek-ai/dsh-subagent` service. It registers the host's Typert contribution for the file-URL plugin. Harness owns provider registration, named activations, browser access and continuation. The maintained TypeScript adds the Native one-shot spawn operation. One-shot children use the host descriptor, with author and Ruby activation provenance stored in separate Native events. The root release manifest owns the build, package and license mappings.

For one-shot tasks, the optional third argument to `SubagentRuntime.start` reports an active publication on the parent session. The runtime consults it after the provider creates the child and immediately before appending `subagent/catalog`. This keeps the parent's numerical markers adjacent while the child runs independently. The provider still owns cancellation of the published run.

## DSH 0.4.0-rc.2

[Host contract](https://github.com/deepseek-ai/deepseek-harness/blob/29eacede0b60be1d4943f53ab40854d55a207ffd/packages/subagent/subagent/src/index.ts) at `29eacede0b60be1d4943f53ab40854d55a207ffd`. Keep the private one-shot path for isolated tasks and author callbacks. Use current host inheritance, policy and model helpers. Retire the unconsumed structured-output registration, request flag and result protocol.
