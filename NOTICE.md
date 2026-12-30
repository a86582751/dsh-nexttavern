# Sources and Licenses

NextTavern-owned code is licensed under the **GNU General Public License, version 3**
(`LICENSE`, SPDX `GPL-3.0-only`).

Copyright (c) 2026 dsh-NextTavern contributors.

This program is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License as published by the Free Software
Foundation, version 3. This program is distributed in the hope that it will be
useful, but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public
License for more details, and <https://www.gnu.org/licenses/> for the full text.

Bundled third-party material keeps its own license and is not relicensed by the
project license:

- The dragon card was handwritten by the project author. On 2026-09-11 the author confirmed full intellectual property ownership and authorized MIT distribution of the original and converted/split derivatives. The complete Steam Tide reference is project-authored material.
- preset/lib/ask-user-decision-pr.js derives its question contract from @deepseek-ai/dsh-tool-ask-user@0.1.2-alpha.3. Copyright (c) 2026 DeepSeek. Full terms: licenses/DeepSeek-MIT.txt.
- Historical Harness deltas target original DeepSeek packages at 0.1.2-alpha.3, copyright (c) 2026 DeepSeek, MIT. This provenance entry is not the current host requirement; consult the installation guides and the selected release. Original packages are fetched from the author's npm scope. Versioned deltas and fingerprints preserve integration.
- The current compatibility packages retain the origins and license texts of the DeepSeek code they adapt, including packages based on Harness 0.1.7-rc.2. Their package-level origin records identify the upstream revision and maintained changes. The independently installed NextTavern Amber skin carries the project GPL-3.0-only license text.
- NextTavern's published RC2 bundle uses `@earendil-works/pi-ai@0.85.1` (Mario Zechner, MIT) with [its original license](licenses/pi-MIT.txt). The archive carries its RC2 source record in `node_modules/dsh-nexttavern-pi-ai/ORIGIN.json`. The current public-source [Pi AI record](https://github.com/a86582751/dsh-nexttavern/blob/main/development/pi-ai/ORIGIN.json) describes the later development input; the dedicated [historical fork snapshot](https://github.com/a86582751/pi/tree/24b38138940509de66e26a511d35db2c2e4d2277/nexttavern-compat) records the earlier 0.85.1 history.
- **Historical development provenance, not part of the published v0.3.0-rc.2 archive:** an earlier candidate for Harness `0.3.0-rc.5` used `@earendil-works/pi-ai@1.9.0` from the exact npm tar (SHA-256 `dc9c4beb852d9b97cc99a53c9950d6f7d353e30cb2bc55de8690180af66b0b5c`) with the Harness `dsh-v0.3.0-rc.5` patch (SHA-256 `ea28b0076c337ea67a1d01770a0b0721856143f595eb6ce3db9ea5699bb899da`, tag commit `42235f1263a2e7bd2e07617d27f498dcbb77a261`). Five original TypeScript sources were recovered from archive source maps. This record describes that earlier candidate; the published RC2 archive remains on pi-ai 0.85.1.
- **Current development provenance only, not part of the published v0.3.0-rc.2 archive:** the unreleased line targets the official Harness [0.4.0-rc.2 release](https://github.com/DeepSeek-ai/DeepSeek-Harness/releases/tag/dsh-v0.4.0-rc.2). Its current input uses `@earendil-works/pi-ai@1.11.0` (Mario Zechner, MIT) from the exact npm tar with SHA-256 `b1ccd2f7bdb787ed8d7ee7255e7354a691f9a0a6108addbc6637ef751453ee01`. The development source record is in the [Pi AI origin file](https://github.com/a86582751/dsh-nexttavern/blob/main/development/pi-ai/ORIGIN.json). Related aligned inputs include Koffi 3.6.0 and eventsource-parser 4.1.4. The RC2 archive above remains on pi-ai 0.85.1.
- The bundled `dsh-nexttavern-llm-pi-ai` adapter derives from `@deepseek-ai/dsh-llm-pi-ai@0.1.7-rc.2` (DeepSeek, MIT). Its `LICENSE.upstream` and `ORIGIN.json` accompany the installed adapter. Published RC2 used pi-ai 0.85.1; the current unpublished adapter candidate uses pi-ai 1.11.0 and declares Harness peers `>=0.4.0-rc.2`. Its [public source](https://github.com/a86582751/dsh-nexttavern/tree/main/development/llm-pi-ai) carries the separate synchronization record.
- The bundled `dsh-nexttavern-anydoc` document tool derives from [beancookie/dsh-plugin-anydoc](https://github.com/beancookie/dsh-plugin-anydoc/tree/3af159ed06f62f3d2c61ab21c6a2475c71efbfa4). The upstream plugin declares MIT in its README and provides no separate copyright statement. The installed plugin's `LICENSE` preserves its MIT terms.
- The separate Firecrawl AnyDoc engine and its platform-native bindings are copyright (c) 2026 Sideguide Technologies Inc. under MIT. Published RC2 carries `@firecrawl/anydoc@0.2.4`; the current development candidate declares `@firecrawl/anydoc@0.2.5` as an optional platform dependency. Both versions carry the same [MIT terms](licenses/Firecrawl-AnyDoc-MIT.txt).
- The historical upload fork `a86582751/dsh-file-upload` is based on HongMing-Huang/dsh-file-upload 0.4.3, commit `79759cb31c9971706cb9a5fc71d30053f1b498c3`. Copyright (c) 2026 HongMing-Huang, MIT. Its package preserves its original license and modification notice. NextTavern 0.3 uses the official host's upload and attachment UI.
- The published RC2 profile records optional `@huiliyi37/dsh-office@0.2.2` from its author's npm publication under Apache-2.0. Its dependencies retain their own licenses. The current development line does not force-install `@huiliyi37/dsh-office@0.2.8`, which declares `engines.dsh` as `<0.3.0-0` and excludes Harness 0.4.0-rc.2.
- The published RC2 Source music parser used TypeScript 5.9.3 (Apache-2.0; copyright (c) Microsoft Corporation, all rights reserved), parse5 8.0.1 (MIT), and entities 8.1.0 (BSD-2-Clause). The current maintained inputs use parse5 8.1.1 and entities 9.0.0. Their respective terms remain preserved in licenses/TypeScript-Apache-2.0.txt, licenses/TypeScript-ThirdPartyNoticeText.txt, licenses/parse5-LICENSE, and licenses/entities-LICENSE.
- The development preset worker uses [@eslint-community/regexpp 4.12.4](https://github.com/eslint-community/regexpp) to parse regular expressions. Copyright (c) 2018 Toru Nagashima, MIT. The development package includes the license at `node_modules/@eslint-community/regexpp/LICENSE`.

Formal forks preserve upstream histories, fixed inputs, deltas and rebuild instructions. They are not upstream-authored releases or endorsements. Fork distribution does not guarantee DSH directory acceptance; submission must disclose the full installation requirements.

The UI consumes host React and official client modules. Build dependencies are locked under build-tools. integrations/dependencies.json records the compatibility asset hashes.
