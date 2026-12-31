# Changelog

按日期倒序，同日按主题合并。**开发源码、文档发布与产品发行分别标明**。旧条目中的版本、计划和验证范围均指当日状态。当前版本为 0.3.0-rc.3，要求 DeepSeek Harness 0.4.0-rc.2 或更高兼容版本，Node.js 为 `^24.22.3 || >=26.13.1`。便携安装器内置 Node.js 24.24.0。

本页合并重复流水，保留用户可见变化、迁移要求和验证限制。完整清理前记录见 [2026-10-24 历史快照](https://github.com/a86582751/dsh-nexttavern/blob/d84a35c41189846faaca5643a88a1949fcff776d/CHANGELOG.md)，可追溯原始测试数字、失败记录和候选演变。

## 2026-12-31

### v0.3.0-rc.3 发布说明

- [GitHub](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3) 和 [npm](https://www.npmjs.com/package/dsh-nexttavern/v/0.3.0-rc.3) 已同步发布 RC3，主包从 RC2 的 47.15 MB 减到 20.90 MB。运行入口、内置参考卡和正式旧档依赖的执行器仍随包提供。
- 升级到 RC3 前请先退出应用，备份整个 DSH 数据目录和工作区，再把宿主升级到 DeepSeek Harness `0.4.0-rc.2` 或更高兼容版本。便携安装器请另选新目录。
- 打开支持迁移的 V3 会话时，可以先取消并保留原文件。确认后，系统另存 V4，仍保留 V3 原件。
- 导入角色卡时，失效的上传回执不再锁住文件选择框。已确认失败的导入可以点击「结束这次导入」后重选文件。[#26](https://github.com/a86582751/dsh-nexttavern/issues/26)
- 酒馆普通正文中的对话另起一行时，上一行旁白按自然宽度左对齐。作者页面和编辑器继续使用各自样式。[#27](https://github.com/a86582751/dsh-nexttavern/issues/27)
- 全屏作者页按应用窗口高度展开。页面内的聊天区能滚到最新回复，嵌入的交互控件随正文移动。关闭后回到原阅读位置。重开分支时，同一段继承历史的输入队列只需回放一次。
- 开着作者页面时，酒馆会检查内容是否变化。页面、剧情和状态都没变，就复用已收到的内容，避免反复下载同一份脚本和数据。
- 社区预设可按会话选择，切换故事时复用未变的预设内容。可在请求详情中查看上下文和缓存用量。世界线恢复后，可直接在界面切换到已准备好的分支。
- 交互式写卡可以在游玩中另存新卡，原故事仍能继续。修复了长对话保存新回复后阅读器打不开的问题，实测原会话从第 56 轮恢复并续写到第 69 轮。
- 稳定的预设、世界书和作者脚本可重复使用。在开发版上做十卡 30 次切换，主要压缩响应合计从 64.51 MB 降到 9.83 MB。长档重开复用已核对的历史材料，分支按各自的继承位置恢复。
- 修复了锁定事实、导演笔记和人物记忆跨分支恢复的问题。暂停向量索引后可按需补齐。维护中断时能先查结果，再决定是否重试。
- 侧聊和自诊断可以查看请求、失败原因和用量。感谢 SachaHu 在 [#29](https://github.com/a86582751/dsh-nexttavern/pull/29) 中贡献的作者通知和首次点击决策交互方案。
- 更新内置参考卡、作者面板和数值结算。Web 抽测覆盖六张社区卡、五份预设、30 次续写、12 次重生成和分支切换。[测试详情](DEVELOPMENT-0.3.md)
- 在 Windows x64 官方桌面验证了插件激活、旧档交互和重启后状态栏恢复，在便携版验证了全新安装和启动。
- Android 继续使用单独发布的 [RC2 预览版](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.2#android)。

### v0.3.0-rc.3 release notes

- [GitHub](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3) and [npm](https://www.npmjs.com/package/dsh-nexttavern/v/0.3.0-rc.3) now serve the same RC3 plugin. The download shrank from 47.15 MB to 20.90 MB while retaining the prebuilt entry points, both reference cards and the executors required by released saves.
- Quit DSH and back up its data directory and workspace. Upgrade to DeepSeek Harness `0.4.0-rc.2` or a newer compatible version before installing RC3. Choose a new directory for a portable installation.
- Opening a supported V3 session prompts for confirmation. Cancelling leaves the file untouched. Confirming creates a separate V4 file and keeps the original.
- An expired upload receipt no longer locks the card picker. After a confirmed failure, end the import and choose another file. [#26](https://github.com/a86582751/dsh-nexttavern/issues/26)
- Starting dialogue on a new line no longer stretches the preceding narration in the Tavern Reader. Author pages and the editor keep their own styles. [#27](https://github.com/a86582751/dsh-nexttavern/issues/27)
- Full-screen author pages use the app window height. Scroll to the latest reply inside a chat panel and use its embedded controls without losing your place when you close it. Reopening a branch replays each inherited input queue once for the same history.
- While an author page is open, the Reader checks for changes and reuses unchanged scripts and data. Preset and character library updates continue to arrive independently.
- Select community presets per conversation, inspect context and cache usage, and switch to a prepared worldline from the recovery panel. The Reader reuses unchanged preset content across conversations.
- Save a new card during play without replacing your story. A fix for long sessions restored access to a saved reply at turn 56 and let us continue to turn 69.
- Stable presets, Worldbook content and author scripts can be reused. In development tests covering 30 switches between ten cards, the main compressed responses fell from 64.51 MB to 9.83 MB. Long histories reuse verified material while retaining each branch’s actual fork point.
- Fixed recovery of pinned facts, director notes and character memories across branches. Resume paused indexing and check the result of interrupted maintenance before retrying.
- Side chat and diagnostics can inspect requests, failures and usage. Thanks to SachaHu for the scoped notification and first-click decision work in [#29](https://github.com/a86582751/dsh-nexttavern/pull/29).
- Updated the two reference cards, author panels and state handling. We tested six community cards and five presets on Web with 30 story turns, 12 regenerations and branch switching. [Test coverage](DEVELOPMENT-0.3.md)
- Verified activation, prior saves and status recovery after restart on Windows x64 Desktop, plus a clean install and launch of the portable build.
- Android remains a separate [RC2 preview](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.2#android).

## 2026-12-30

### 开发候选与宿主目标（未发行）

- 未发行开发线现以 DeepSeek Harness `0.4.0-rc.2` 为目标，见[官方发布页](https://github.com/DeepSeek-ai/DeepSeek-Harness/releases/tag/dsh-v0.4.0-rc.2)。NextTavern 公开发行仍为 `0.3.0-rc.2`，最低宿主与安装资产保持原样。
- 旧格式会话仍需用户确认后迁移。新版保存于原文件旁，原档保留。升级同时调整了工作区搜索、世界线恢复和直接重发的用量统计。验证范围见[开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。

### Development candidate and host target (unreleased)

- The unreleased development line now targets DeepSeek Harness `0.4.0-rc.2`, listed on the [official release page](https://github.com/DeepSeek-ai/DeepSeek-Harness/releases/tag/dsh-v0.4.0-rc.2). The published NextTavern release remains `0.3.0-rc.2`, with its minimum host and installation assets unchanged.
- Session migration still requires confirmation and writes the new file beside the original. This port updates workspace search, worldline recovery and usage accounting for direct resends. See the [development log](https://a86582751.github.io/dsh-nexttavern/development-0.3.html) for coverage.

## 2026-12-24

### 开发源码更新（未发布）

- 截至 2026-12-24，维护源码已对齐 DeepSeek Harness `0.3.0-rc.5`，但尚未发布。NextTavern 当时仍只发行到 `0.3.0-rc.2`，最低宿主为 `0.2.2-rc.5`；没有新的插件包、安装器或宿主升级发布。在 Windows x64 隔离 Web 环境中完成原位升级和读回，七张原卡各实测三轮对话、重生成、分支切换和刷新。既有官方 Windows x64 Desktop 已验证插件原位升级和启动。修复了同版本依赖仍指向旧目录的问题，并为早期安装器生成的客户端占位项补齐名称。测试范围和已知限制见[开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。
- 修正 issue [#27](https://github.com/a86582751/dsh-nexttavern/issues/27) 涉及的普通酒馆旁白与强制另起一行对话的对齐，作者自有页面和编辑器保留原有样式行为。
- 感谢 [SachaHu 的 PR #29](https://github.com/a86582751/dsh-nexttavern/pull/29)。我们适配了其中两项改动，让作者脚本能显示通知，并让收起的决策卡在首次点击时显示当前选项。其余相近问题在维护线独立处理，PR 未整体合并。
- 当时维护源码中的 Session 迁移路径要求显式确认并核对来源 revision。取消不创建新代，确认时来源若已变化则拒绝发布并要求重新确认。发布后保留迁移前档案作为原件，新进度写入同目录的 v4 新代。旧档不含新代后续进度，也不是自动回滚机制。未知或不受支持的档案保持只读或被拒绝。具体兼容范围和未完成验收见[开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。

### Source update (unreleased)

- As of December 24, maintained source was aligned with DeepSeek Harness `0.3.0-rc.5` and remained unreleased. NextTavern was published only at `0.3.0-rc.2`, which requires Harness `0.2.2-rc.5` or newer. In an isolated Windows x64 Web profile we tested an in-place upgrade, three live turns per card on seven original cards, regeneration, branch switching and reload. We tested plugin upgrades and startup on an existing Windows x64 Desktop installation. The upgrade repaired stale local package references and added missing names to entries created by earlier installers. See the [development log](https://a86582751.github.io/dsh-nexttavern/development-0.3.html) for scope and limitations. No new plugin archive, installer, or host upgrade had been published.
- Fixed the alignment reported in [issue #27](https://github.com/a86582751/dsh-nexttavern/issues/27) for ordinary Tavern narration and forced new-line dialogue. Author-owned pages and the editor retain their existing styling behavior.
- Thanks to [SachaHu](https://github.com/SachaHu) for [PR #29](https://github.com/a86582751/dsh-nexttavern/pull/29). We adapted its author notifications and the change that opens the current decision card on the first click. We addressed the other issues independently and did not merge the full branch.
- The Session migration path in the maintained source at the time required explicit confirmation against the source revision. Cancellation created no new generation. If the source changed before confirmation, publication was rejected and the player had to review and confirm again. After publication, the pre-migration file remained as the original, while new progress went to a same-directory v4 generation. The old file did not include later progress and was not an automatic rollback. Unknown or unsupported archives remained read-only or were rejected. See the [development log](https://a86582751.github.io/dsh-nexttavern/development-0.3.html) for compatibility scope and unfinished validation.

## 2026-12-10

### 桌面稳定性开发（未发布）

- 保存共享玩家消息时，先结算正在阅读的世界线。编辑器随后可关闭，并显示其他世界线的同步进度。若最终响应中断，提示会区分当前世界线已保存和其他世界线的结果待确认。
- 改进作者开场、重新生成和长历史冷打开。Reader 读取当前世界线所需的正文、作者界面和数值状态，并按原卡声明的深度显示状态栏。
- 按供应商支持的角色和位置组装请求材料，保持工具调用与结果相邻。整段对话永久删除按所属世界线清理历史，同时保留仍可复用的卡片和社区预设。

### Desktop stability development (unreleased)

- Shared player-message saves settle the current worldline first. The editor can close while other worldlines continue syncing. If the final response is lost, the UI distinguishes the confirmed local save from the unconfirmed group result.
- Improved authored openings, regeneration, and cold reopen for long histories. Reader loads the selected worldline's story, author UI, and numerical state, and applies each card's declared display depth.
- Preserve tool-call and result ordering when placing request material in each supported provider format. Permanently deleting an archived conversation clears its worldlines and retains reusable cards and community presets.

[Candidate verification and scope](https://a86582751.github.io/dsh-nexttavern/development-0.3.html#桌面稳定性开发2026-12-10)

## 2026-11-25

### v0.3.0-rc.2

- 修复与 `dsh-connect-workbuddy@5.31.2`、`ds-harness-remote@0.6.7` 共装时的启动失败。允许宿主与 profile 中的同版本 Schemastery，并由官方 Typert loader 注册会话接口。两种组合在隔离 Harness rc.5 Web 环境均已启动。
- 补齐 rc.5 的工作区选择入口。插件市场可识别已加载的会话控制器、聊天和工作区组件；Windows x64 首装与系统选择窗已验证。
- 模型以 `HTTP 400 INVALID_REQUEST` 拒绝后台维护任务时，插件在 Native idle 前持久化该代际的 `failed` 终态；无关 job 保留，手动取消可用。实际 Native 失败代际、预设逐条与 Ruby 回归通过；更广的 provider／retry recovery 仍待核实。
- 修复修改后发送的旧回复锚点错误，并更新保存、重新生成和删除的接线。Native 回归覆盖旧回复 ID 和剧情消息锚点。
- 每条提示词新增默认关闭的“应用到后台任务”选择，与剧情启用开关独立。普通任务首次准入时冻结 system，Ruby 任务首次准入时冻结计划；之后调整选择不改写旧任务，也不新增模型入口。Chrome Playwright 在隔离 WorkBuddy profile 中确认导入并应用预设后默认未勾选，勾选和取消均持久化，剧情启用框保持关闭。

- Fixed startup alongside `dsh-connect-workbuddy@5.31.2` and `ds-harness-remote@0.6.7`. The profile can resolve an identical Schemastery version, and the official Typert loader registers the session API. Both combinations booted in isolated Harness rc.5 Web profiles.
- Restored the rc.5 workspace picker. The marketplace recognizes the active session controller, chat, and workspace components. The Windows x64 installer and native picker opening were verified.
- When a model rejects a background maintenance task with `HTTP 400 INVALID_REQUEST`, the plugin persists a generation-specific `failed` terminal state before Native becomes idle. Unrelated jobs remain intact and manual cancellation works. The real Native failure-generation, per-preset-item, and Ruby regressions passed; broader provider/retry recovery remains unverified.
- Fixed stale reply anchors for edit-and-send and updated save, regenerate, and delete. Native regressions cover stale reply IDs and canonical story-message anchors.
- Added a per-prompt, off-by-default “Apply to background tasks” choice, independent of the story-generation toggle. Ordinary tasks freeze their system prompt on first admission, and Ruby tasks freeze their plan; later setting changes do not rewrite existing tasks or add a model entry point. Chrome Playwright in an isolated WorkBuddy profile confirmed preset import and application, the default unchecked state, persisted on/off changes, and the story toggle remaining off.

## 2026-11-20

### v0.3.0-rc.1

- 公开发布首个 0.3 候选版。最低支持 DeepSeek Harness 0.2.2-rc.5，覆盖 Web 与官方 Windows Desktop。0.2.x 玩家先导出资料，再使用独立目录。
- 社区原卡可选择作者开场，打开卡内建角、状态栏或终端。MVU 数值随剧情结算并随世界线恢复，Ruby 分析可按开局、轮次或关键词触发并供后续剧情引用。独立世界书支持绑定和触发，社区 JSON 预设可按全局或会话应用。EJS 与 Native 1.2 的入口也已补充。[0.3 能力与使用入口](README.md#核心能力)
- 侧边聊天、导演笔记、混合检索和世界线导出服务于长篇。修复保存模型供应商时的白屏、Vertex 传输冲突及正文嵌套滚动。
- The first public 0.3 candidate brings authored openings, interactive author pages, persistent MVU state, scheduled Ruby analysis, standalone Worldbooks, EJS, community presets, and Native 1.2 to Harness 0.2.2-rc.5 and newer. [What’s new](https://github.com/a86582751/dsh-nexttavern/blob/main/README.en.md#whats-new-in-03) · [Installation and migration](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.1)

- 开发版修复共享阅读区把主题内边距加到可用宽度之外的问题。官方主题和酒馆主题下均可用外层滚动阅读长正文。
- The development build fits themed Reader padding within the available width. Long prose scrolls in the main reading area with either the official or Tavern theme.

## 2026-11-19

- 酒馆正文只用外层滚动，独立作者页面仍可自行滚动。修复部分正则正文显示 HTML 段落标签和画面外启动时阅读布局超时。响应式全屏作者页面在短窗口里保留可滚到的操作空间。
- The Tavern scrolls prose in the main reading area while independent author pages can retain their own scrolling. Fixed escaped prose paragraphs and a layout startup timeout when the Reader is offscreen. Responsive full-screen author pages keep their controls reachable in short windows.
- 随视口伸缩的全屏作者前端在短开场可用完整阅读区，关闭后恢复正文布局。引用酒馆顶层窗口的兼容作者模块可在隔离场景中启动。世界书初始变量的空集合可以恢复缺失的分隔空格。桌面侧停靠状态栏的折叠按钮避开系统标题栏。
- Responsive full-viewport author interfaces can use the available reading area during short openings. Closing them restores the story layout. Legacy Helper modules can mount in the isolated author scene. Worldbook initializers recover missing separators before empty YAML collections. The docked status panel clears the desktop title bar.
- 聊天附件导入后随会话完成刷新开场选择。开场里的 `{{user}}` 使用已选玩家名称，兼容旧桌面 profile 的用户信息。世界书标题的首尾空白可以正常随卡导入和选择开场。默认 Reader 允许作者脚本绑定开场里的表单挂载点，正则匹配位置可以作为作者文档的字符串数据。导出角色卡时保留在分支里编辑过的继承开场。
- Opening choices refresh when a chat-attachment import turn finishes. The `{{user}}` macro uses the selected player name, including profiles saved by older desktop builds. Worldbook titles with surrounding whitespace no longer block opening selection. The default Reader lets author scripts mount forms in an opening and accepts regex match offsets as document string data. Card exports retain inherited openings edited in a worldline branch.
- 酒馆发送后立即显示准备进度。追更时跟随正文，向上回看时保留阅读位置。后台导演笔记默认超时五分钟，输出遵循模型限制；笔记、压缩与检索排除数值更新和状态栏占位符。剧情语义查询每条正文取最佳分块，空索引直接使用关键词。
- Tavern shows feedback immediately after sending, follows new prose at the tail, and keeps the reading position when you scroll back. Director notes default to a five-minute timeout and use the selected model’s output limit. Notes, compaction, and retrieval omit numerical updates and status placeholders. Semantic story search ranks each message by its best chunk and falls back to keyword search when the index has no candidates.
- 如果剧情准备时酒馆的作者脚本视图尚未打开，对话页会保留输入并提供「打开酒馆」操作。等作者界面就绪后，玩家可以手动发送保留的文字。
- When story preparation needs the Tavern reader for author scripts, Chat keeps the input and offers Open Tavern. Players can resend the retained text after the author interface loads.
- 修复开发版通过 Google Vertex AI 发送对话和剧情时报自定义传输错误。请求由 Vertex SDK 发出，主动取消和流空闲超时继续生效。
- Google Vertex AI chat and story requests in the development build use the Vertex SDK transport and retain cancellation and stream idle timeouts.
- 统一酒馆管理的世界书、预设和角色集群页面。世界书可滚动到末尾，导入与绑定有独立入口。预设的选中标签和文件按钮保持清晰对比，角色集群的运行开关、人物名单与私有资料更容易查找。
- Tavern Management now uses consistent controls across Worldbook, Presets, and Character Cluster. Worldbook scrolls through its full content and has a dedicated import and binding view. Preset tabs and file controls use readable contrast, and Character Cluster separates runtime settings from the roster and private character details.
- 开发版按每次剧情实际需要组装消息。渠道明确拒绝角色或位置时，恢复卡显示原因，并提供切换渠道和直接打开干净世界线的操作。玩家确认后发送保留的输入。
- Story requests are assembled with the message roles and positions each turn uses. An explicit provider rejection shows the reason and offers a channel change and direct access to the prepared worldline. The player chooses when to send the retained input.
- 修复桌面模型供应商保存时误重启酒馆的问题。已挂载的供应商直接接收设置更新，会话界面保持可用。
- Saving a model provider in Desktop applies the settings to the mounted provider and keeps the conversation UI active.
- 核对 0.2.9 三个 RC 的修复。0.3 恢复 Windows／Linux 便携候选的原生插件安装路径，宿主清单和锁由便携配方携带，插件归档继续使用瘦身布局。便携安装中断后可切换下载源并重试。剧情首响应以模型首次输出为准，规范正文可以随后显示。
- The 0.3 portable setup restores native plugin installation on Windows and Linux. Setup recipes carry the locked host inputs and install the same slim plugin archive. An interrupted setup can retry with a different download source. The story deadline observes the provider’s first output while formatted story text may appear later.

## 2026-11-18

### 0.3 可玩开发线

- 五张追加原卡走通作者开场和第一轮剧情，并验证各自适用的终端、状态栏、数值或续玩操作。
- 「前端设置」可直接打开已识别的作者终端。变量更新已结算时，酒馆和小说原稿使用清洁正文。
- Native 1.2 创作、当前编辑、卡片导出和回导已实测。DOCX 开场保留作者原文，编辑后导出与重新导入均保留修改。debug CLI 可导出当前世界线原稿及执行隔离侧聊。

**English**

Five additional community cards reached a first Story from their authored openings, with checks for each card's applicable interactions. Frontend Settings can open supported author terminals directly. Reader and original-manuscript export omit settled variable updates. Native 1.2 authoring, editing, export and reimport were tested. A DOCX opening retained the authored text and its later edit through the Native round trip. The debug CLI supports current-worldline manuscript export and isolated side chat.

详细覆盖见 [0.3 开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。正式发行版本为 0.2.9-rc.4。

## 2026-11-16

### 开发源码与文档的 Reader 与剧情恢复修正（未发布）

- 正确处理原作者 HTML 围栏，正文与后续插入的作者面板同时保留；完整当前人物资料按需读取。
- 修正普通数据刷新中预留事件失效、拒绝输入后的数值结算，以及未完成剧情阻断状态页的问题；记忆投影复用已取得的历史与笔记结果。
- 一个实卡路径覆盖建角、连续剧情、页面重生成与新进程数值／记忆恢复。更多作品、完整玩法和 Native 创作／导出往返继续验证。

**English**

Reader handles authored HTML fences and preserves prose when author panels are inserted later. Current character data is read on demand. Fixes cover reserved hooks during data refresh, numerical settlement after refused input, and state access while a Story is unsettled. Memory projection reuses its history and notes. One real-card workflow covers character setup, continued Stories, UI regeneration and new-process numerical/memory recovery. Broader gameplay and Native authoring/export validation continues.

### 开发源码与文档的世界书管理、预设与恢复修正（未发布）

- 世界书管理增加独立 JSON 导入和 profile、角色、聊天绑定，操作恢复沿用原凭据，重复 UID 原始条目的整书替换保留各自来源身份。
- 社区预设控件读取所选范围的工作值，声明式 profile 模块、参数和响应设置接入实际请求链。
- 修正数值提交后的权限误撤销、pending 消息的 EJS 变量缓存，以及世界书提交后的旧过滤器读取依据。
- Source 回归和受控 Core 消费者有分项通过结果。当前候选安装、真实卡玩法、自然创作与新进程恢复仍在验证，完整进展见[开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。

## 2026-11-15

### 开发源码与文档 — Ruby 请求设置与 Reader 消息操作（未发布）

- Ruby 增加状态、面板和 reload 的基础操作。卡片中的温度与 token 限额进入独立 Ruby 请求，显式重试复用冻结参数。
- Reader 增加事件清理与当前只读 parent 数据入口，Helper generation callback 可读取完整当前开场资料。完整消息资料可按原读取范围写回，保存非当前开场候选后会拒绝按旧读取依据发起的写入。
- 对应 Source、受控 Core 定点检查与开发构建有通过结果。真实社区卡交互、自然创作和新进程恢复仍待验证。0.3 未发布，正式版本仍为 0.2.9-rc.4。

**English**

Ruby adds basic status, panel and reload controls. Per-card temperature and token limits go through an independent Ruby request, and an explicit retry reuses frozen parameters. Reader adds event cleanup and read-only parent data access, and Helper generation callbacks can read the complete current opening data. Full message data can be written back against its read scope. After a non-current opening candidate is saved, writes based on the old read scope are rejected. Scoped Source checks, controlled Core cases and a development build have passing results. Real community-card interaction, natural authoring and new-process recovery remain unverified. 0.3 is unreleased, and the formal release is still 0.2.9-rc.4.

## 2026-11-14

### 开发源码与文档 — Native 1.2 与 Ruby 流程更新（未发布）

- Native 作者源码、两张完整参考卡和作者文档统一为 1.2 单正文结构；完整导入、创作和导出流程仍待验证。
- Ruby 支持辅助关键词、缺少外部摘要时回退原文、开局及无输出键任务按序运行，并补齐资料读取、分析、预设、元数据保存与导出路径。
- 修正克隆后工作流选择、就绪状态、常驻角色文本生成及原创资料下载按最新分类生成和清理过期结果；更新侧聊工具说明，并拆开继续步骤与 Native 候选及可选 Phase A 的依赖。
- 分项源码与受控 Core 检查有了限定结果，一个先前失败的动态用例修复后同例复验通过（1/1）。独立审查报告已返回；维护者核实并修正其中已确认的可行动问题，再对相应修复作定点复核。这只说明已核实项的结果，不构成完整双审或整阶段通过。自然模型创作、真实原卡 HTML 交互、首批十张及第二批随机十张真实卡的完整玩法、新 Native 输入与导出流程和新进程恢复尚待验证，也未证明整体性能提升。**0.3 未发布**，正式版本仍为 **0.2.9-rc.4**。

English: Align the Native 1.2 author source, two complete reference cards and guides around a single body. Ruby adds auxiliary keywords, original-story fallback when an external summary is missing, ordered startup and tasks without output keys, and read/run/preset/metadata save and export paths. Fix cloned workflow selection, readiness, resident-specific text generation, original-material downloads based on current classification, expired outputs and side-chat tool descriptions; decouple continuation from the Native candidate and optional Phase A. Scoped source and controlled Core checks include one previously failing dynamic case passing a same-case follow-up (1/1). Review reports have been received; maintainers verified and fixed confirmed actionable findings, with follow-up checks limited to those fixes. This does not claim a complete dual-review or overall acceptance pass. Natural-model authoring, real-card HTML interactions, full gameplay across the first ten and second random ten cards, the new Native input/export flows and new-process recovery remain unverified; no overall performance gain is claimed. 0.3 remains unreleased; the formal release is still 0.2.9-rc.4.

## 2026-11-06

### 开发源码与文档 — 浏览器原生作者页与通用交互（未发布）

- 作者页面改用浏览器原生执行，支持外部样式、图片、字体和脚本；接入作者容器访问及连续写入回执。旧前端执行路径及专用组件、测试、依赖和构建映射随替换清理。
- 常用 Helper 指令、事件、消息变量和编辑接入现有 Native 流程；完善 MVU 数值更新与 EJS／世界书提示准备，修正最终请求文本和普通消息暂存状态的衔接。
- 维护 CLI 补齐 Markdown／DOCX 上传格式处理；更新原生卡、状态、社区卡及预设指南与中英文首页。详见 [0.3 开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。
- Ruby 补齐 `/ruby read/run/preset`：读取材料不新增模型请求，手动分析等待真实发布，方案选择先保存当前作者配置再生效。开局任务与普通任务顺序执行，采用 `selectiveKeysEnabled`；外部总结插件不可用时标明配置状态并使用原始剧情文本。
- Native 作者源码、两张参考卡与教程统一为 1.2：只保存一份人物／规则正文，顶层可选分类记录真实原文位置，高级视图只读消费。纠正参考卡的异步世界书读取与新增／删除回执；相关整合和新输入验证尚待完成，不代表新格式已经发行。
- Ruby 的限定 Source 检查和分别取得结果的两个受控 Core 流程已有结果；独立双审仍未完成，完整原卡与新 Native 流程继续验证。
- 本批是开发源码和文档交付。限定检查与独立审查不代表完整原卡玩法通过；新候选实卡、自然创作、文档导入和新编辑导出往返继续验证。**0.3 尚未发布**，正式版本仍为 **0.2.9-rc.4**，未更新产品包、安装器或生产服务。

English: Move development author pages to native browser execution, retire the superseded frontend stack, and connect common Helper interactions, message edits, MVU updates and EJS/worldbook preparation to Native workflows. Fix Markdown/DOCX upload handling and update the author guides and both homepages. Scoped checks and reviews do not establish complete original-card gameplay; fresh-candidate, natural authoring and import/export validation continue. This is a source and documentation update, not a 0.3 release or production deployment. The formal release remains 0.2.9-rc.4.

Ruby now supports material reads, manual task execution and saved preset selection through `/ruby read/run/preset`, with ordered startup/tasks, the secondary-key toggle and raw-story fallback when an external summary plugin is unavailable. Native author source, both reference cards and the guides now use 1.2: one author body, optional source coordinates and a read-only advanced view. Fix asynchronous worldbook reads and create/delete result handling in the reference card; integration and new-input validation remain to be completed. The earlier Ruby Source and separate controlled Core results remain scoped; the independent pair of reviews is not complete.

## 2026-10-28

### 开发方向 — 调整社区卡兼容路线，0.3 继续延期（未发布）

- 复杂卡验证与架构复查表明，现有兼容层对少量样本和特定脚本写法依赖过重；导入或几轮剧情通过，仍不足以保证原作者交互、动态规则及编辑后的恢复可靠。因此继续调整实现，暂不确定新的发布日期。
- 保留已有导入、原生卡、世界线、状态、预设与记忆成果，按通用能力分别推进，减少逐卡特例。完成判断覆盖原作者玩法、编辑／分支／重新打开和长期使用成本；34 张既有测试卡继续用于回归，固定卡数与旧串行阶段不再作为版本完成标准。
- 本次公布开发方向，没有发布 0.3 安装包或升级运行服务；正式版本仍为 **0.2.9-rc.4**。已知问题与既有验证范围继续保留，详见 [0.3 开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。

English: 0.3 needs more development time. Complex-card checks and architecture review exposed excessive dependence on particular samples and script shapes. Work will focus on reusable compatibility capabilities, original author interactions, editing, branching, recovery and realistic history costs while retaining existing foundations and scoped results. The 34 cards remain regression material rather than a release-count gate. No new release date is set; this documentation update does not release a package or upgrade the runtime. The stable release remains 0.2.9-rc.4.

## 2026-10-26

### 开发源码与文档 — 原卡交互、Reader 样式与开场读取（未发布）

- 同步原卡输入框交互、原始样式和辅助类名支持，修正 Reader 正文与样式顺序，并补齐样式解析器及对应生成物。
- 跳过不适用于当前输出位置的正则批次，开场列表读取复用已经完成的状态。一个同会话只读复验中，可比开场读取从约 3.33 秒降至 0.39 秒，冷态界面未再出现遮挡面板的恢复弹窗；未新增模型请求。该样本不代表所有卡片或机器的性能。
- 更新 [0.3 开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html) 的 10 月 25–26 日进展与未覆盖范围，并同步文档站。早先失败保留，0.3 仍未正式发行；本次没有更新 npm、安装器或运行服务。

English: Synchronize original-card composer interactions, Reader styles and ordering, eligible-regex filtering, and completed-opening reads. One same-session read-only follow-up improved the comparable opening read from about 3.33 s to 0.39 s without new model calls. Update the development journal and documentation site; 0.3 remains unreleased, with no package or runtime deployment.

## 2026-10-24

### 开发记录 — Native 参考卡与创作流程对齐

- 新增两张完整 Native 1.0 参考卡：龙女皇保留原 Markdown 全文归档；《雾港第十三声钟》组合四个作者脚本与 22 条世界书，展示值班简报 Prompt hook、互斥闲谈、持续／冷却告示及累计日志。作者教程新增完整卡片下载入口与字段导览。
- 默认 Native JSON 写卡与完成研究后的小说改编共用定稿入口；对齐 DOCX 原生导入、原始来源与当前设定导出的说明。修复新卡归档路径，以及启用作者脚本的 Native 卡未进入相应开场执行链的问题。
- 本批通过限定卡片与 Core 测试，未完成正式宿主的整卡玩法验收；0.3 尚未发布，也未部署运行服务。参见 [Native 卡格式手册](NATIVE-CARD-FORMAT.md)和[完整参考卡索引](preset/reference/README.md)。

English: Add complete Dragon Empress and Steam Tide Native reference cards, including four author scripts, 22 worldbook entries, briefing hooks, timed notices, and cumulative logs. Align authoring and novel adaptation, fix archived draft paths and Native script opening dispatch, and publish the card index. Scoped checks do not constitute full host acceptance; 0.3 remains unreleased with no runtime deployment.

### 开发记录 — 角色扮演请求、Reader 与导出路径优化（未发布）

- 性能工作已整合进 0.3 开发源码，旨在减少 Native 回合准备、Reader 展示及卡片导出／下载中的重复工作。合成 profile 只描述固定开发源码和输入；完整 Native 故事链与整体玩家体验仍待验收。0.3 尚未发布，运行服务未升级；本条不构成生产 SLA。进展见 [0.3 开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)。

English: Performance work is integrated into the 0.3 development source to reduce repeated preparation across Native turns, Reader presentation, and card export/download. Synthetic profiling describes only its fixed development source and inputs; the complete Native story flow and overall player experience still need validation. 0.3 remains unreleased and the runtime service has not been upgraded; this is not a production SLA. See the [0.3 development log](https://a86582751.github.io/dsh-nexttavern/development-0.3.html).

### 文档 — 0.3 作者手册与官网同步

- 将[社区卡与世界书](COMMUNITY-CARDS.md)、[原生卡创作](NATIVE-CARD-FORMAT.md)、[原生状态与分析](NATIVE-STATE.md)、[社区预设与正则](COMMUNITY-PRESETS.md)扩展为技术手册，加入完整卡片示例、字段参考、执行顺序、排错与源码入口。
- 说明 NextTavern 原生状态和分析任务如何兼容 MVU／RUBY；补充 EJS 模板、变量与世界书 API，以及世界书的条件、递归、定时、预算和插入位置。官网同步更新四篇正文、阅读路线与导航。
- 内容仍对应尚未正式发布的 0.3 开发线；文档示例的定点检查不替代完整卡玩法验收。本次更新仅发布文档站。

English: Expand the four 0.3 author guides with complete card examples, EJS APIs, worldbook controls, native state and analysis behavior, preset/regex references, troubleshooting and source links. Update the website's content and navigation. 0.3 remains in development; targeted example checks do not establish full gameplay compatibility.

### 开发记录 — 琥珀酒馆暖纸与 NT 徽记改版

- 开发中的琥珀酒馆视觉恢复暖木与纸页、NT 徽记和日夜场景图；本地 TypeScript 构建与限定 Harness 检查已通过。Reader 作者样式和真实剧情生成未重验。
- 当前公开发行版仍不含这次改版；本文仅记录开发状态，没有发布产品包或部署生产服务。

English: The in-development Amber Tavern refresh restores warm wood and paper, an NT emblem and day/night scene art. The selected TypeScript build and scoped Harness checks passed; Reader author styles and real story generation were not rerun. This development note does not update the current release or deploy a service.

## 2026-10-21

### 开发源码与文档 — 三线整合及 Native 功能边界

- 合并社区预设／正则、上下文优化与 Issue #17 请求恢复三条开发线：预设和显示变换进入统一流程，请求材料与预算由对应模块集中管理，摘要和 checkpoint 共享失败／重试恢复合同。保留社区线 31 个提交、上下文线 5 个提交及 Issue #17 两组适配，公开源码交付见 [6353d4c](https://github.com/a86582751/dsh-nexttavern/commit/6353d4c8)。
- 原定三线合并已完成；Source verify 的失败记录保留，后续定点成功和文档检查不代表整体通过。后续主线开发及 P1–P6 完成门仍未结束，本批没有安装、运行部署或产品发布。
- 更新 [0.3 开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)，说明显式转换、原生作者卡、原件／当前设定两种导出、DOCX 来源和高级人物资料的开发进展。
- 明确部分动态规则的角色协作限制及受控验证范围；普通剧情继续读取原卡。完整玩法与分类质量仍在验证，不发布 0.3、npm 包或更新运行服务。

English: Document development progress for explicit Native conversion, authoring, original-file exports, DOCX provenance and advanced character material. Disclose partial dynamic-rule limitations and scoped validation; this documentation update does not release 0.3 or deploy a service.

## 2026-10-20

### 公开文档站视觉更新

- GitHub Pages 文档站更新日夜主题、独立轮播插画、皮肤问候语和主题章节配图，并调整首页功能卡片。减少动态效果与按需加载继续生效；本次仅更新文档站，不发布 0.3 产品版本或 npm 包。

English: Refresh the GitHub Pages documentation site with day/night themes, separate illustration carousels, skin-sourced greetings, theme-specific chapter art and an updated home-page feature grid. Reduced motion and on-demand loading remain supported. This is a site update, not a 0.3 product or npm release.

## 2026-10-19

### 0.2.9-rc.4 — Issue #17 上下文容量与恢复修复

rc.4 是 GitHub 与 npm latest，延续 rc.3 安装／就绪修复和慢模型首响应配置。

- 恢复角色扮演正常准备流程中的完整请求压力判断。首响应看门狗改为观察原生 `assistant-stream` 推理帧，推理持续输出时不再被误判为超时。
- 需要压缩时，使用独立的同模型纯文本摘要请求，并沿用已有的 16,384 token 输出预算；不再要求超限的故事请求同时承担摘要。保留失败任务、显式重试和旧 pending 恢复；普通回合不增加模型请求。
- provider 全局 256k 输出上限不变。有界摘要不保证任意大的非剧情前缀都能压缩到可用范围。

English: rc.4 restores full-request pressure handling, watches native reasoning frames, and moves compaction summaries to a separate bounded request. It preserves task failure/retry recovery, adds no model request to ordinary turns, and does not change the provider-wide output limit. Arbitrarily large non-story prefixes are not guaranteed to fit.

## 2026-10-17

### 文档 — 0.3 开发日志更新

- 补入10月8～17日复杂脚本、人物/世界书操作、原卡剧情、分支和重启恢复的限定进展，更新真实模型校准的当前阻断与下一步。
- 受控回复、离线检查与自然模型质量分别说明；完整34卡玩法、操作矩阵和性能仍未完成。0.3尚未发布，GitHub latest为0.2.9-rc.3，npm latest仍为0.2.9。

English: Update the 0.3 development log through October 17 with scoped script, UI, story and recovery results and the ongoing natural-model calibration. Full gameplay, operation coverage and performance remain incomplete; 0.3 is not released.

## 2026-10-13

### 0.2.9-rc.3 — 安装与就绪修复

GitHub latest 与当前便携安装器／归档下载路径使用 rc.3，npm latest 仍为 0.2.9。

- #12：启动和缓存判断允许 npm 生成的 `.bin/pnpm` 符号链接，继续检查其 `.bin` 目录位于本安装目录内。#13：由 `lstat` 判断文件类型，使 Android 共享文件系统上的普通硬链接仍按普通文件处理；不要求 pnpm 改为复制安装。
- #14：就绪等待默认延长至 **600 秒**，可用正整数毫秒环境变量 `NEXTTAVERN_READY_TIMEOUT_MS` 覆盖。期限到达时若进程仍存活，保留进程和回执，下一次启动可继续等待；停止操作不依赖这个环境变量。进程真实退出或初始化错误仍走现有清理流程。
- #15：启动探测使用日志中最新的登录 token，完成官方登录跳转和 cookie 鉴权后才初始化工作区；不再因旧 token 或正常的 303 响应误报未就绪。清理旧日志后也能继续等待。
- 感谢 [FuRongJun-1999](https://github.com/FuRongJun-1999) 的 PR #10：为本地慢响应模型提供可选 `firstResponseTimeoutMs`，默认仍是 **90 秒**。设置位置与完整配置保留要求见 README 的[首响应等待说明](README.md#慢速本地聊天模型的首响应等待)。覆盖值只延长现有付费请求等待，不增加请求、重试或缓存工作；成本影响限于更长的供应商执行时间。
- 本地 Linux suite 与 Windows 定点 runner 已通过；Windows 另有真实 HTTP 303-cookie-200 探测。Linux 的 tiny native metadata fixture 不是发行安装包或完整 Harness；未据此宣称真实 Linux／ARM64 设备或完整 Harness 安装通过。该批次确定性改动及 PR #10 新增运行时模型请求正常／重试／回退为 **0 / 0 / 0**。

English: 0.2.9-rc.3 addresses four installation/readiness reports (#12–#15) and adds PR #10's optional first-response wait for slow local chat models (90 seconds by default). Targeted Linux and Windows checks passed; real Linux/ARM64 device coverage remains unverified. GitHub latest and portable download links use rc.3. npm latest remains 0.2.9.

## 2026-10-07

### 文档 — 0.3 开发日志更新

- 补入 10 月 6 日 Ruby 辅助分析、原卡剧情、脚本读取与恢复流程的限定进展；完整人物／世界书交互、原卡界面、全部样本和阶段验收仍未完成，0.3 尚未发布。

English: Update the 0.3 development log with limited 2026-10-06 results for Ruby tasks, original-card story flows, script reading and recovery. Full character/worldbook interaction, original-card UI, sample coverage and phase acceptance remain incomplete; 0.3 is not released.

## 2026-10-06

### 文档 — 0.3 开发日志更新

- 补入 10 月 5 日已限定验证的原生 JSON 与小说 Markdown 导出、受控分支恢复及卡片页面联动进展；34 张真实卡完整玩法、NativeApp 资格、作者脚本、应用联动与恢复矩阵仍在开发，0.3 尚未发布。

English: Update the 0.3 development log with limited 2026-10-05 results for native JSON and novel Markdown exports, controlled branch recovery and authoring-page integration. Full gameplay across 34 real cards, NativeApp qualification, author scripts, app integration and the recovery matrix remain in development; 0.3 is not released.

## 2026-10-04

### 文档 — 0.3 开发日志

- 新增独立的 [0.3 开发日志](https://a86582751.github.io/dsh-nexttavern/development-0.3.html)，用玩家能读懂的说法整理目标、近期进展和下一步；首页入口放在「反馈问题」后面，详细进度移入日志。
- 这次只更新文档。0.3 尚未发布，GitHub 最新发行版仍为 0.2.9-rc.2，npm 正式版仍为 0.2.9。

English: Add a separate [0.3 development log (Chinese)](https://a86582751.github.io/dsh-nexttavern/development-0.3.html) with player-facing goals, recent progress and remaining work. This documentation update does not release 0.3 or change the current downloads.

## 2026-10-03

### 0.2.9-rc.2 — 便携包管理器修复与下载切换

- 修复 Windows 全新便携安装找不到 pnpm：随包锁定私有 pnpm，为官方安装及后续进程传递 PATH；缓存回执存在但命令丢失时，重试补齐依赖。Linux 沿用相同包管理器，核对中文／空格路径的真实参数。
- 将已核验的 rc.2 设为 GitHub latest，统一官网与安装器／归档下载链接，#5 按修复关闭；npm latest 当时仍为 0.2.9。切换下载链接不重制原 tag、资产或哈希。
- 保持 0.2.9 业务功能及 Harness 0.1.7-rc.2/web 支持范围。新安装器使用新的可写目录，不扩大跨版本原地升级承诺；第三方市场皮肤持久化问题沿用 [#7](https://github.com/a86582751/dsh-nexttavern/issues/7) 的说明和绕法。

English: Bundle private pnpm, repair missing-command retries and switch GitHub downloads to rc.2. npm latest remained 0.2.9; the host support and fresh-directory installation boundaries are unchanged.

## 2026-10-02

### 0.2.9 — Distribution & Installation Fix

基于 0.2.8 的安装分发补丁，角色扮演业务功能和兼容范围保持不变：Harness **0.1.7-rc.2**／**web**／Session V4，pi-ai **0.85.1**。0.3 的 MVU、EJS、RUBY 与更完整社区卡前端兼容继续开发。

- 明确正式 npm 包名 **`dsh-nexttavern`**，使用 `dsh plugin --profile web add dsh-nexttavern` 或 [v0.2.9 Release](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.2.9) 的已校验归档安装。部分 Hub／市场找不到 npm 来源会回退 Git，第三方 catalog 仍待同步；本版未承诺 Git 源码直装或 DSH 0.2／desktop 兼容。
- 预置 `@google/genai` **1.52.0**、`protobufjs` **7.6.6** 的完整锁定运行依赖闭包，保留嵌套路径、许可证与逐文件校验。补齐私有 pi-ai SDK 的 bundle／依赖声明，使首次安装及固定目录重新链接无需这些依赖的安装脚本；持久化组件声明并携带 `koffi` 预构建 bundle。
- 改善 npm 发现元数据：9 个相关关键词、官网、问题反馈及标准 Git 仓库地址；通过官方 `locale/*` 导出机制提供英文／简体中文的 `NextTavern` 标题和说明。元数据改善不代表第三方市场登记已经完成。
- 更新官网、中英文说明与四平台安装入口。0.2.8 → 0.2.9 使用现有官方插件更新流程；从 0.2.5 旧宿主线迁移仍需先导出并使用新目录，便携安装器沿用现有恢复边界。

本轮验证覆盖空脚本许可下的真实首次安装、固定目录重新链接、冻结锁重装、Google SDK 导入和 protobuf 编解码；严格 TypeScript 与生成一致性检查通过。不扩大纯净 VM、Linux 或 ARM64 真机覆盖，新增运行时模型请求为 0。

English: Installation/distribution fixes bundle pinned SDK dependencies and improve package discovery. First installation, relinking and SDK checks passed within the existing host/device scope; no runtime model request was added.

## 2026-10-01

### 0.2.8

**迁移边界：** 宿主升级为 Harness **0.1.7-rc.2 / Session V4**，pi-ai **0.85.1**。旧会话不能直接续用；请先导出卡片或小说，再使用新的 home/workspace，并保留旧安装和备份。小说导出不包含完整会话状态。MVU、EJS、RUBY 和更广泛社区卡兼容继续留在 0.3 开发线。

- 统一插件安装入口 `dsh plugin --profile web add dsh-nexttavern`，安装器共用官方插件管理器；整合兼容组件、anydoc 和默认关闭的琥珀皮肤。启停、失败恢复、升级与卸载保留用户资料和配置。复用已有上游市场，仅在缺失时安装，不再要求自定义市场或 1.39.0 固定版本。
- 迁移原生 Session V4 消息、预设、快捷键、附件与侧栏；官方上传替代旧 file-upload/read_document，官方侧栏替代 better-sidebar。anydoc 支持 TXT/CSV/DOCX 的窗口读取和完整 Markdown 转换，不再要求 Office，也不承诺通用 PDF/OCR 支持。
- 修复世界线创建归属、持久消息编辑与冷恢复；记忆、状态、召回及小说快照跟随编辑，旧导出在来源变化后需重建。删除玩家消息及后续内容时，恢复保留边界的未回答决策卡与状态，重载后仍有效，不增加模型请求。
- 记忆使用硬窗口、衔接尾部、导演笔记、完整 checkpoint 和按需历史召回；修复切模型／重建队列清空旧向量的问题。退休自动归档压缩，保留 archiveTokens 高级兼容参数。保留原始请求用量，编辑只重算当前上下文；缺失用量或价格仍显示未知。
- 修复聊天进程区溢出与设置命名空间桥接，恢复多供应商配置读写和失败时的原生供应商。保留冻结卡片／小说来源、导出完整性约束及原件下载；会话日志上传默认关闭，沿用宿主鉴权与四协议终止清理。
- 发布 dsh-debug **1.6.0**，支持本地目标及显式远程连接配置，拒绝远程上传。完成 TypeScript src/lib 分离、构建映射与模块职责整理；公开导出及三个既有 CLI 入口保留，内部深路径发生迁移。
- 更新官网、安装、迁移与卸载指南；继续沿用 9 月 26 日公开预设措辞调整。这些安装和恢复改动不新增运行时模型审查请求，剧情及后台任务保留自身计费行为。

**验证与已知限制：** 完整付费业务验收使用 alpha.1 候选；后续 rc.2 仅完成源码／最小检查及实际本地、服务器安装，未重跑完整付费套件。安装器未证明纯净 Win11 VM、Linux 或 ARM64 真机覆盖，Windows 未签名。完整小说导出会直接新建子会话，缺失冻结内容时保留 checkpoint 并拒绝不完整成品；打开会话可能恢复付费后台维护。导演笔记覆盖不完整时阻止窗口推进，已记录的零模型维护回合反复排队问题在本版未声称修复。

English: Unified installation and Session V4 migration, durable edits and branch recovery, memory/usage fixes, native uploads and sidebar, and dsh-debug 1.6.0. Use a fresh workspace after exporting old content. Full paid acceptance was on alpha.1, not rerun on rc.2; device coverage and the recorded maintenance retry issue remain limited.

## 2026-09-26

### Documentation site

- 上线由仓库 Markdown 构建的[文档站](https://a86582751.github.io/dsh-nexttavern/)，提供分组导航、页内目录、日夜主题、离线搜索、图片查看与代码复制；首页使用琥珀皮肤问候语、品牌画和轮播插图。
- 同日重新切制 v0.2.5：公开包预设第一节正文留空，默认美学调整为亲密文学措辞。这是交付时转换，维护源与原部署保留原文。
- 官网更新本身不改变产品包或生产服务；上述同日预设重切另行记录，避免混为一次文档部署。

English: Launch the Markdown-driven documentation site. A separate same-day v0.2.5 recut updates the public preset wording; source/deployment wording is unchanged.

## 2026-09-22

### 0.3 development

- 历史开发快照：围绕 alpha.6 完成消息编辑事件与 JSONL 持久化、编辑后记忆／小说来源、上下文计量、Session Controller、增量事件账本、Loader 和预设组合的分段迁移；各项有定点证据，完整产品安装与业务验收当时仍未完成。
- 官方附件和侧栏替代旧社区实现；anydoc 改用原生文件能力，最小 pi-ai 兼容分支升级至 0.85.1 并保留四协议终止清理。放弃自有 session-projection 和私有市场候选，沿用官方实现与上游市场。
- 当日后续评估 Harness 0.1.7-alpha.1 后替换 alpha.6 执行计划，转向 Session V4；旧会话兼容不再保留，迁移前需导出。此条保留当时的计划演变，不代表当日已完成升级或发布；后续交付见 10 月 1 日 0.2.8。

English: Historical staged migration of edits, persistence, metering, Loader and presets, followed by a move toward Session V4. Scoped tests did not establish complete product acceptance; later delivery is recorded under 0.2.8.

## 2026-09-21

### 0.3 development

- 恢复公开开发源码同步，整理 TypeScript 布局、模块职责、固定组件准备与 npm/pnpm 打包机制；新增尚未接入产品的 pi-ai、anydoc 与会话投影候选。
- pi-ai 兼容源码保留上游历史与 MIT 归属；市场分支曾验证自有控制入口，随后放弃作为必需依赖，改为复用上游市场。profile API、启动协作锁与完整生命周期当时仍待整合。
- 此为当时基于 0.1.2-alpha.3 的开发快照，后被 9 月 22 日迁移方向及 0.2.8 发布取代。没有随源码同步发布 0.3；局部打包测试不代表一条命令安装和完整宿主验收通过。

English: Development-source sync and scoped packaging/provider candidates. These historical candidates were not a complete installer and were later superseded by the Session V4 migration.

## 2026-09-16

### 0.2.5 Preview

- 重构长篇记忆：冻结设定前缀、保留衔接尾部的硬窗口、带来源和世界线锚点的后台导演笔记，以及按需关键词／语义／混合召回。修复旧维护任务无法回收、旧笔记和状态无限累积的问题；研究结果按对应 checkpoint 回收。
- 新增 Embedding 管理页，支持在线供应商和本地 BGE、Qwen3、Jina、Nomic 模型，含下载进度、暂停／恢复与自检。向量按模型配方标识失效，查询按世界线过滤；重建和清理保留正文、来源及账本。
- 新增预设页、16 种内置文风、200 个自定义名额，以及系统美学／融合卡片／仅卡片三种模式；支持会话及全局作用域。增加长文本转卡的分段精读与粗读检索，冻结 TXT 来源并独立建立小说索引；粗读不保证理解所有细节。
- 支持人物模型覆盖、问答式创作和完整度检查；修复草稿丢失、过期资源／导出回复及重复任务操作。决策建议统一进入可折叠、可拖动的独立卡片，保留作者状态 HTML/CSS，并限制作者脚本的页面访问与生命周期。
- 首发自有琥珀皮肤及日夜／阅读器主题，默认关闭；当时由 dshmarket 1.39.0 管理开关。完成 TypeScript 迁移，减少会话深拷贝和空闲轮询；相关测量是当时样本，不是延迟保证。
- 新增 Windows x64/arm64 与 Linux x86_64/aarch64 便携安装器，下载校验、缓存及本地端口选择统一处理；发布 CLI 1.4.0 和严格 TypeScript 的可选公开访问组件。测试目标为 Harness **0.1.2-alpha.3**、pi-ai **0.84.4**。
- 自有代码改为 **GPL-3.0-only**；第三方保留原许可，已按 MIT 分发的副本仍适用 MIT。首次打包遗漏皮肤 Loader，随后修复并再切许可；仅最终修订包保留公开，早期两版撤下。

**验证边界：** 本批没有新生产部署、付费剧情或供应商缓存基准。Windows 安装器未签名，未完成纯净 Win11 VM 或 ARM64 真机验证；Linux 发行版／架构仍受当时测试范围限制。合成 Embedding 评估不代表长期人工质量；程序窗口和来源处理不自行新增模型请求。

English: Memory and embedding management, presets and novel research, authoring improvements, Amber skin, TypeScript migration, portable installers and CLI 1.4.0. Owned code moves to GPL-3.0-only while prior MIT copies and third-party terms remain intact. Historical host and validation limits apply.

## 2026-09-12

### 0.1.2 Preview

- Ship the optional `@isund/dsh-auth-webserver` source, installable archive, license, contract tests and sanitized environment template for Cloudflare Access public access.
- Add explicit, fingerprint-checked and reversible compatibility for remote settings, continuous reconnect and JWT-authenticated uploads. Default local installation does not enable public access.
- Add the beginner-oriented phone/computer public-access guide, including AI-assisted deployment, obtaining scoped Cloudflare tokens and SSH keys, historical connection tuning, verification and rollback.
- Add a community-support section thanking @ljs1997sh for dsh-nexttavern-qq-mobile.
- This release is based on public 0.1.1. Concurrent internal debugging and TypeScript migration are outside this release.

### 0.1.1 Preview

- Protect author status templates at the native prompt boundary while preserving the original card source.
- Accept filled dynamic status values without losing the author's HTML/CSS/JS structure.
- Surface structured task-validation failures, failed timestamps and actionable retry diagnostics.
- Synchronize the verified official UI chat/workspace fixes included in the maintenance release.

## 2026-09-11

### Documentation Updates

- Add four-step onboarding, illustrated feature descriptions and a public architecture guide with source references.
- Document existing SillyTavern / TauriTavern PNG (`chara`/`ccv3` Base64 `tEXt`) and JSON v1/v2/v3 imports, embedded worldbooks and extension boundaries.
- Add repository topics `dsh`, `character-card` and `tavern`, alongside `dsh-plugin`, `deepseek-harness` and `roleplay`.
- These updates affect repository documentation; the original v0.1.0 tag and downloadable assets retain their published hashes.

### 0.1.0 Preview

- Public packaging of the existing roleplay workspace: cards, worldbooks, narrative/style rules, worldlines, isolated memory, status, decisions, usage, pricing, exports and optional character agents.
- Existing SillyTavern / TauriTavern PNG and JSON character-card import, original-source preservation and embedded character books.
- Portable preset installer and audit-first six-unit compatibility patcher with transaction backups, rollback, update and uninstall.
- Browser source and prebuilt UI, locked builder, authorized complete reference cards, authoring/diagnosis skills, included and standalone dsh-debug CLI.
- Attributed compatibility forks for file upload/read_document, anydoc and pi-ai; optional DOCX/PDF integrations retained.
- Tested target: Harness 0.1.2-alpha.3 and pi-ai 0.84.4.

No new production deployment, paid story generation, supplier latency or cache benchmark was performed for this release. Offline native fixtures suppress model dispatch and do not prove every provider workflow.

## 未标日期的历史候选

### 0.3.0-rc.1 - unpublished layout candidate

原记录没有日期，保留为历史候选，不推定其发布时间。后续正式布局与安装交付见 2026-10-01。

- Separate maintained TS/MTS in `src/` from generated JS/MJS in `lib/`, including the Auth and skin packages. Ship the complete strict-build source closure and a generated `tools/build-map.json`; see [Contributing](https://a86582751.github.io/dsh-nexttavern/development.html).
- Keep the package name, root and `./client` exports, host injection, and the three `tools/install.mjs`, `tools/patch-harness.mjs`, `tools/public-access.mjs` commands. These commands forward to one implementation in `lib/operations`; retirement requires a separately announced breaking CLI version.
- Internal deep paths change: `src/**/*.js` moves to the corresponding `lib/` tree; preset core and memory modules move to `preset/lib/core` and `preset/lib/memory`; Auth `index.js` moves to `lib/index.js`; the embedding dependency template moves from `src/memory/embedding-runtime` to `memory/embedding-runtime`. Consumers that bypass package exports must update their paths. Controlled Cordis paths are updated without changing plugin IDs or configuration semantics.
- Preserve persistent schemas, append-only provenance and failure recovery. Upgrades remove obsolete receipt-owned files, reject edited managed files and preserve user-owned material. Cohesion and readability improvements separate record, presentation and lifecycle responsibilities without changing those behavior contracts.
- This candidate's source is shared for development; its installation archives are not released. Existing installer links still describe the published 0.2.5 assets; candidate installers are bound to their own payload digest. Building Windows ARM64 and Linux artifacts does not establish real-device installation coverage.
