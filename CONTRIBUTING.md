# Contributing

The published NextTavern release remains `0.3.0-rc.2` and requires Harness
`0.2.2-rc.5` or newer. The maintained source is aligned with Harness
`0.3.0-rc.5`, but this work is unreleased and does not change RC2's requirements.
Use the complete public source archive or tag `v0.3.0-rc.2` for an RC2 release
rebuild. The `main` branch continues to change. See the [CHANGELOG](CHANGELOG.md)
for dated release and development scope.

Development checks covered an in-place upgrade, readback and seven original
cards in an isolated Windows x64 Web profile. The [development log](DEVELOPMENT-0.3.md)
records the tested interactions and remaining limits. We tested the plugin upgrade,
activation and startup separately on an existing Windows x64 Desktop installation.
New installers and other platforms remain untested. Match the host to the source
revision when reviewing unreleased changes. The release checks for NextTavern RC2 cover the host documented for that release.

Issue [#27](https://github.com/a86582751/dsh-nexttavern/issues/27) concerns the
alignment of ordinary Tavern narration and forced new-line dialogue. The fix
preserves author-owned pages and editor styling. Thanks to [SachaHu](https://github.com/SachaHu)
for [PR #29](https://github.com/a86582751/dsh-nexttavern/pull/29). We
adapted its author notifications and the change that opens the current decision
card on the first click. We addressed the other issues independently and did
not merge the full branch.

This package carries TypeScript/MTS sources and their generated JavaScript/MJS so contributors can verify the files it ships. Its local mapping is `tools/build-map.json`; the quality registry and projection map are `tools/check-registry.json` and `tools/check-map.json`.

## Source and generated files

| Path | Meaning |
| --- | --- |
| `src/core`, `src/memory`, `src/ui`, `src/operations` | Maintained TypeScript/MTS. Edit these. |
| `lib/core`, `lib/memory`, `lib/ui`, `lib/operations` | Generated JavaScript/MJS mirrors. Do not hand-edit them. |
| `integrations/auth-webserver/src/index.ts` → `integrations/auth-webserver/lib/index.js` | Auth source and generated entry. |
| `skins/dsh-nexttavern-amber/src` → `skins/dsh-nexttavern-amber/lib` | Skin source and generated mirror. |
| `lib/client.js` | Stable browser bundle, rebuilt by `npm run build`. |
| `tools/COMPATIBILITY.md` | Generated list of legacy CLI forwarding entries. |

Generated modules carry a source banner. Legacy CLI forwarding entries load the mapped `lib/` implementation, so they do not create another stateful implementation.

## Checks in this package

```sh
npm ci --prefix build-tools --ignore-scripts --no-audit --no-fund
npm ci --prefix integrations/auth-webserver --ignore-scripts --no-audit --no-fund

# Default: inspect only current Git changes.
npm run check
npm run check -- file src/ui/client.ts
npm run check -- module reader
npm run check -- syntax src/ui/client.ts
npm run check -- types
npm run check -- tests
npm run check -- release
npm run check -- --plan
```

`syntax` proves parsing only. `types` uses the locked strict configuration without writing files. Generated checks reject stale or missing JS/MJS before success. `tests` selects registered lightweight suites. `release` explicitly runs the public tree's shippable lightweight tests, generated checks and bundle comparison; it does not perform a maintainer archive/install/Harness flow. Use `npm run check -- list` to see the public module IDs and aliases, and `--plan` before a costly command.

`npm run build` rebuilds `lib/client.js`. Use `npm run build:modules` to regenerate mapped modules and legacy forwarding entries after editing TS/MTS. A change that reaches the browser client requires both steps and both affected outputs in the commit; rebuilding the TS modules alone does not update the `./client` export. The locked build-tools dependency set includes jsdom; `NEXTTAVERN_JSDOM` remains an override when a runner must point at another installed copy. Do not modify generated modules to make a check pass.

The public task list includes only shipped inputs and executable prerequisite chains. Tasks requiring private maintenance facilities are omitted; explicitly requesting an unknown task ends nonzero. Candidate creation, maintainer release verification, fixed local Harness runs, deployment, tags and publication happen outside this package. GitHub CI runs affected checks and has no private packaging or release option.

Check records live under `artifacts/checks/`. `--force` ignores a matching cached success; `resume` uses the previous or named record. Failed, interrupted, uncovered and unsupported records are not successful checks.

## What package checks cannot cover

This public tree cannot prove a live DeepSeek Harness load, production deployment, target backup, service health, browser behaviour in every host, or publication. Describe the relevant validation and limits in a pull request. Automated review comments are advice and do not replace a passing command.

## Reporting

For bugs and installation problems, include the NextTavern and Harness versions,
host profile, operating system, and installation method (Release archive,
portable installer or npm).
