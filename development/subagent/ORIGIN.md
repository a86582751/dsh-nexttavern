# Maintained source origin

Upstream: https://github.com/deepseek-ai/deepseek-harness
Commit: 477b4f420553e8a52c2fbccc464d7561b239c443 (dsh-v0.1.7-rc.2)
Original package path: packages/subagent/subagent
License: upstream MIT; copied source retains its original notices.

The current package peer set targets Harness `>=0.3.0-rc.5` with Cordis `^4.2.1`, including the host-installed `@deepseek-ai/dsh-subagent` service. It registers the host's Typert contribution for the file-URL plugin. Harness owns provider registration, named activations, browser access and continuation. The maintained TypeScript adds the Native one-shot spawn operation. One-shot children use the host descriptor, with author and Ruby activation provenance stored in separate Native events. The root release manifest owns the build, package and license mappings.

For one-shot tasks, the optional third argument to `SubagentRuntime.start` reports an active publication on the parent session. The runtime consults it after the provider creates the child and immediately before appending `subagent/catalog`. This keeps the parent's numerical markers adjacent while the child runs independently. The provider still owns cancellation of the published run.
