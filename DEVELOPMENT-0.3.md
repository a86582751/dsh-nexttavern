# 0.3 开发日志

[返回首页](README.md) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/a86582751/dsh-nexttavern/issues/new/choose)

**公开发行仍为 0.3.0-rc.2。** 本页保留各阶段的实现、验收与兼容性记录。RC2 的当前安装与迁移说明见[项目首页](README.md)，发行页：[v0.3.0-rc.2](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.2)。

**截至 2026-12-28 的开发状态。** 公开发行仍为 NextTavern `0.3.0-rc.2`，最低宿主为 DeepSeek Harness `0.2.2-rc.5`。当前开发源码面向 Harness `0.3.0-rc.5`，新增的 Reader 显示、输入恢复和记忆归属仍属未发行开发内容。定点源码与浏览器检查覆盖了所列路径，完整安装环境、广泛原卡玩法和整体发行验收仍未完成。未测试新安装器或其他平台。公开 RC2 的内容和依赖记录不变，开发线来源见[第三方声明](NOTICE.md)。

**Development status as of 2026-12-28.** NextTavern remains published at `0.3.0-rc.2`, requiring DeepSeek Harness `0.2.2-rc.5` or newer. The current development source targets Harness `0.3.0-rc.5`. The Reader, input recovery and memory changes described here remain unreleased. Focused source and browser checks cover the listed paths, while full installed-host acceptance, broad original-card gameplay and overall release qualification remain open. New installers and other platforms remain untested.

**12 月 27 日长对话测试（开发版）。** 正文请求已移除日常办公及桌面控制工具，宿主的技能目录仍有简短说明。轮后决策可以引用同一条剧情里已验证的导演笔记，只补充新增部分。七张卡配合五份社区预设，在隔离 Web 环境中用 DeepSeek Flash 完成 52 个玩家回合。按服务端返回的输入 token 加权，53 笔正文请求命中 73.83%。一张卡连续 13 轮达到 96.02%。作者把动态世界书放在历史之前时，几个数值的变化就可能让后面的长段历史无法复用，实际效果取决于卡片与预设。

剧情归档后可以从「加载更早」查看原文。已经移出编辑窗口的消息只读，仍可切换版本或重新生成。遇到准备失败时，请先查看输入旁的恢复选项。切换世界线后，确认模型、预设和输入再手动发送。

在主线问完诊断后，玩家的问题和助手回答仍可用于追问。下一轮不再重复发送已用于答复的自诊断技能全文和诊断结果。执行失败、尚未回复的过程和其他技能按原有规则保留。

**Long conversations, December 27 (development builds).** Story requests omit desktop controls and routine work tools. The host can still include short skill descriptions. Follow-up decisions refer to verified director notes already in the selected history and send only the added text when possible. Seven cards and five presets completed 52 player turns on DeepSeek Flash in isolated Web profiles. Across 53 story requests, the provider reported cache reads for 73.83% of input tokens. One card reached 96.02% across 13 consecutive turns. Changes to dynamic world information placed before the conversation can cut reuse even when only a few values change.

After compaction, use Load earlier to read archived messages. Messages outside the editable window are read-only. You can still switch versions or regenerate. If preparation fails, use the recovery controls beside the input. After switching branches, check the model, preset and draft before sending manually.

After a completed diagnostic exchange in the main chat, the next request keeps the question and answer. It omits the full diagnostic guide and the successful read-only tool results used for that answer. Other skills, failures and unfinished exchanges retain their existing history.

**12 月 27–28 日记忆与恢复（开发版）。** 新分支会继承玩家在开场前锁定的事实。换窗时只合并相邻的窗口提示。重生成会沿用该回合已提交的窗口。旧剧情归档后也能跨过失败回合往前翻，搜索结果可回读长消息里命中的原文。

导演笔记从上次保存的位置继续。打开「记忆」并点「查看后台笔记任务」。如果最近一批失败且来源仍匹配，可以点「仅重试这批（可能收费）」。格式有误或请求结果未知时，不会自动重发同一批。若生成成功但写入失败，点「恢复已生成结果」就能补写，无需再次调用模型。手动草稿会保留。已覆盖或无法恢复的批次不显示重试按钮。

打开或刷新人物详情不会请求模型，已有的感知结果可直接恢复。尚未发出的任务可以点「继续共享感知」，失败或中断后可以点「重新请求共享感知」。两种操作都有计费提示，已成功的人物无需重算。

修改正文时，已失效且尚未派发的索引任务会撤回，其他世界线仍在使用的内容会保留。暂停前发出的在线嵌入请求仍可能计费。若结果在暂停后才返回，重新开启不会重发这批请求。需要时可在「索引与进度」选择「补齐历史 / 重试失败」。

**Memory and recovery, December 27–28 (development builds).** New branches inherit facts you locked before the opening. Only adjacent window notices are combined. Regenerating a reply uses the window saved for that turn. You can page back past failed turns and find the original passage even near the end of a long message.

Director notes resume from the last saved batch. On the Memory page, check the latest background task. You can retry a failed batch if its sources still match. A retry may incur a charge. Invalid results and interrupted requests with an unknown outcome do not trigger an automatic resend. If generation succeeded but saving failed, you can restore the result without another request. Your draft stays intact. No retry button appears for a batch already covered or unavailable for recovery.

Opening a character’s memories can restore a saved result without calling the model. The panel warns you before you request another paid perception run. Characters with successful results keep them.

Editing a message withdraws unsent indexing work for the old text unless another branch still uses it. Embedding requests sent before a pause may still incur a charge. Resuming indexing won’t resend a batch completed during the pause.

**12 月 28 日开发版行为与定点范围。** 当作者预先发布的原消息仍属于当前世界线，且应用确认首次请求在第一步前被拒时，玩家可以点「用原消息继续生成」。操作沿用原楼层与消息 ID，不新增重复玩家行。取消、已处理或结果未知时不会自动重试，手动继续可能产生模型费用。成功回合可将原楼层纳入记忆与归档。已派发失败或中断的输入仍留在聊天和检索中，不进入导演笔记。

**December 28 development behavior and focused checks.** When an author-published message remains on the active worldline and the app confirms that the initial request was refused before its first step, players can choose “Continue with the original message.” It reuses the original floor and message ID without adding a duplicate player row. Cancellation, a processed message or an unknown outcome does not trigger an automatic retry. A manual continuation may incur a model charge. A successful turn can include the original floor in memory and archive history. Dispatched failures and interruptions stay visible in chat and retrieval, outside director notes.

最新一条剧情的数值更新被拒绝时，作者状态栏仍可读取当前保留值，避免把角色误判为初次登场。只改发言人名称时，已经保存的数值跟随同一段正文。此前如果角色数据已被覆盖，升级不会改写存档。可先切回仍保留正确数值的版本，再决定是否重新生成。重新生成可能产生模型费用。

After a rejected update, the author’s status panel can still read the current values for the latest reply. Renaming a speaker preserves saved values for the same message body. Upgrading leaves existing saves untouched. If older data was overwritten, switch to a version with the correct values before deciding whether to regenerate. Regeneration may incur model charges.

出现“正文已保留，回合未完整结算”时，原世界线里仍能查看正文。点“准备干净世界线”，等“切换到新世界线”出现后再点它。新世界线从上次完成的回合继续。核对预设和渠道，粘贴保留的文字，按需重新添加附件，手动发送。准备和切换不会自动发送，重发会重新生成正文并可能收费。

If the story text was saved but the turn did not finish, you can still read it on the original branch. Choose “准备干净世界线” and then “切换到新世界线” when it appears. The new branch starts from the last completed turn. Check your preset and model, paste the saved text and reattach any files before sending. Switching does not send the message. Sending it again generates a new reply and may incur charges.

普通安全正则排版在共享 Reader 消息正文显示。交互页面、脚本、SVG 和独立文档保留独立空间。定点验证通过 131 项 Reader 显示／文档／Worker 检查和另一组 43 项真实浏览器检查。浏览器覆盖了楼层地址晚到时 1→2→1、下拉框保留、独立作者脚本通知和脚本出错后的楼层地址恢复。UI 与输入恢复也完成了定点检查。完整安装环境和广泛原卡玩法仍未验收，这些改动尚未发行。

Ordinary safe regex formatting appears in the shared Reader message body. Interactive pages, scripts, SVG and standalone documents keep separate execution spaces. The final targeted checks passed for 131 Reader display/document/Worker cases and a separate 43-case real-browser group. Browser coverage included a late floor address changing 1→2→1, retained dropdown selection, an independent author-script notification and floor-address recovery after a script error. Further UI and input-recovery checks were also completed. These results do not establish full installed-host acceptance or broad original-card gameplay. The changes remain unreleased.

**未发布的社区预设更新。** 导入原文、库中版本和当前副本可以分别查看和导出。应用预设与启用采样分开选择。可在面板核对当前分支上一次剧情请求的条目和准备参数。独立正则的写入规则也会影响持久正文和数值提取。用五份原档的受控响应核对了连续请求、重生成、切换和导出。详见[作者手册](COMMUNITY-PRESETS.md)。

**Unreleased preset changes.** The imported file, library version and active copy have separate exports. Applying a preset and enabling its sampling settings are independent choices. The panel shows the selected branch’s most recent story request. Standalone source regexes can change saved replies and numerical updates. Controlled tests covered five presets across consecutive turns, regeneration, switching and export. See the [author guide](COMMUNITY-PRESETS.md).

**排障和恢复（开发版）。** 需要核对预设时，可以把酒馆侧聊的权限设为「只读」，再问“上轮正文用了哪些预设参数，实际读了多少缓存？” 侧聊会区分当前配置、上一次准备的正文请求和已有的用量记录。只有准备记录时，无法确认服务端是否收到了请求。若正文已保存、整个作者页面启动失败，可在当前故障弹窗中手动重新加载该页。重载会再次运行作者脚本。

**Troubleshooting and recovery (development build).** Set side chat to read-only and ask which preset settings were prepared for the last story reply and how many input tokens came from cache. The current selection, prepared request and recorded usage are separate. Preparation alone cannot confirm delivery to the provider. If a saved reply has an author page that failed to start, the live error dialog can offer a manual reload. This runs the page scripts again.

**12 月 25–26 日桌面与网页实测（开发版）。** 在 Windows x64 桌面端，用五份预设搭配九张原卡，每张完成三轮对话、重生成和双向切换。一张卡的第一轮使用 GLM，其余使用 DeepSeek Flash。随后在隔离 Web 环境用 DeepSeek Flash 完成两轮复测。最近一轮核对了 36 份选定正文和 54 次作者页面或状态栏显示，还用鼠标完成了重型前端卡的建角。

遇到渠道拒绝后，我们从界面改选了已配置的 OpenAI Chat 渠道。准备好世界线后，即使刷新也能手动切入，系统不会自动重发。一次只返回推理的请求在刷新后仍可从玩家消息旁恢复。另一次变量维护失败，保留旧分支后在新分支继续。模型偶尔漏写作者要求的状态块，重生成能提供另一个版本，但不保证补齐。

**Desktop and Web trials, December 25–26 (development builds).** On Windows x64 Desktop, we paired five presets with nine original cards. For each card we completed three turns, regenerated a reply and switched versions in both directions. One opening turn used GLM. All other turns and two further rounds of isolated Web trials used DeepSeek Flash. In the latest Web trial we checked 36 selected replies and 54 author interface or status views, including character creation by mouse.

After a provider rejection we selected a configured OpenAI Chat connection. The button for switching to the prepared branch was still available after reload. Switching did not resend the input. We also recovered a reasoning-only response from the player’s message and continued on a new branch after a variable update failed. Regeneration offers another version when the model omits a required status block, but the model can still omit it.

**分步提交。** 模型分两步提交状态和行动建议时，最后一项保存成功后可以直接结束本轮。在受控 SDK 测试中，模型调用由四次降到三次。两项一起提交时仍为两次。

**Separate submissions.** When the model submits status and suggestions in separate steps, the turn can end as soon as both are saved. This reduced model calls from four to three in a controlled SDK test. Submitting both together still took two calls.

**修复后台整理与作者保存的冲突。** 后台整理记忆时，登记子任务会等当前的一组数值写完，避免剧情结算到一半被打断。如果本批整理失败，尚未写入这批笔记的玩家输入不会触发一次内容相同的付费重试。作者页面保存本楼普通变量时，单独增加一条后台记录也不会使保存失效。若消息或变量已经改变，请刷新后再编辑。

**Background notes and author saves.** Child registration now waits for a numerical update in the same session to finish. A new player input outside the current notes batch no longer triggers another paid attempt for that failed batch. Background entries alone no longer interrupt a Reader panel saving variables for one message. If the message or its variables have changed, reload the panel before editing.

**保留准备失败的输入。** 看到「本轮主剧情请求尚未发出」时，可以在对话和酒馆中复制原来的文字。复测中，升级后打开此前模板超时的会话，刷新页面、展开和收起详情都保留了输入。手动重发后只新增一次主剧情请求。模板运行时会按实际完成时刻处理结果，主线程忙于显示页面时也能接收已按时完成的任务。超时上限不变。

**Keeping unsent text.** When the app confirms the story request was never sent, you can copy the original text in Chat or Tavern. We reopened a conversation that had hit a template timeout. Reloading the page and opening or closing the error details kept the text intact. A manual retry sent one story request. Template workers now report when they finished, so delayed delivery to a busy host no longer discards a timely result. The time limits stay the same.

**变量维护与用量记录。** 如果变量维护任务只能提交一次，失败后会提示玩家重新生成整条回复。DeepSeek Messages 仅在响应已结算且同时有输入、输出 token 计数时记录用量，包括工具参数错误或空回复。计数缺失或流中断时，用量仍为未知，重试策略保持不变。

**Variable maintenance and usage reporting.** If a variable update only permits one submission and fails, the player is prompted to regenerate the reply. DeepSeek Messages records usage only for settled responses that include both input and output token counts, including tool-argument errors and empty replies. Missing counts or interrupted streams remain unknown, and no retry was added.

**12 月 24 日七张原卡的网页实测。** 用 Chromium 操作作者页面和输入框，每张卡完成三轮 DeepSeek Flash 真实对话，再核对重生成、前后切换、刷新及相应状态栏。六张卡在本次候选完成对话。一张重型前端卡在前一候选以鼠标建角并完成对话，升级后又核对了头像、人物页、世界书和两个分支。另有一张卡首次重生成返回的状态 JSON 无效，作者面板显示了示例值。这个分支被保留，再次重生成后状态与消息一致。面板可见本身不能证明数据正确。

**Seven original cards in Chromium on December 24.** Each card completed three live DeepSeek Flash turns. We checked the author's interface, regenerated a reply, switched both ways and reloaded the selected branch. Six cards ran on the latest candidate. On a card with an extensive creation form, we used the mouse to create the character and completed the turns on the preceding build. After upgrading we checked the avatar, character sheet, worldbook and both branches again. On another card the first regenerated reply contained invalid JSON. Its panel showed the author's sample values. We kept that branch, regenerated the reply again and confirmed that the displayed values matched the saved message.

**会话迁移边界。** 当前维护源码只对能识别并完整校验的旧格式开放只读检查。玩家取消时不创建新代；确认仅对检查时的档案 revision 有效，源文件发生变化时必须重新检查并确认。成功迁移在同一会话目录生成新的 v4 文件并保留旧文件。旧文件是迁移时点的原件，不含新代后续进度，也不构成自动回滚。未知、损坏或语义不受支持的档案不会自动获得写入权限。迁移由程序处理，不调用模型。该边界不承诺所有历史档案都可迁入。

**为何还保留一份旧版数值计算器？** 迁移解决会话文件的读写。旧剧情里的数值操作仍需要按当时的规则回放，否则同一条记录可能算出不同的结果。公开 RC1 和 RC2 使用同一份 `mvu-196`，现在只保留一份用于回放。新的计算使用 MVU `0.201.0`。

**Opening an older save.** The development build asks before converting a supported session to v4. Canceling leaves the original alone. If the source changes, the app asks you to review it again. The conversion runs locally without a model request. It keeps the original file and writes subsequent progress to the new file. The old file cannot restore later progress. Unsupported or damaged saves remain protected from conversion.

**Replaying older values.** RC1 and RC2 shipped the same MVU engine. One copy of `mvu-196` is retained to replay their recorded updates, since applying new rules to old events can change the result. New calculations use MVU `0.201.0`.

**兼容修复与上游贡献。** 开发源码修正了 issue [#27](https://github.com/a86582751/dsh-nexttavern/issues/27) 中普通酒馆旁白和强制另起一行对话的对齐，同时保留作者自有页面与编辑器的样式行为。感谢 [SachaHu 的 PR #29](https://github.com/a86582751/dsh-nexttavern/pull/29)。我们适配了其中两项改动，让作者脚本能显示通知，并让收起的决策卡在首次点击时显示当前选项。其余相近问题在维护线独立处理，PR 未整体合并。基于 Harness 0.3.0-rc.5 的 NextTavern 仍处于开发阶段。

**Compatibility fix and upstream contribution.** The maintenance source fixes the alignment in [issue #27](https://github.com/a86582751/dsh-nexttavern/issues/27) for ordinary Tavern narration and forced new-line dialogue, while preserving styles on author-owned pages and in the editor. Thanks to [SachaHu](https://github.com/SachaHu) for [PR #29](https://github.com/a86582751/dsh-nexttavern/pull/29). We adapted its author notifications and the change that opens the current decision card on the first click. We addressed the other issues independently and did not merge the full branch.

测试者应按候选归档随附的版本说明选择匹配的宿主。公开 RC2 的安装步骤见[项目首页](README.md)。验证 Harness 0.3.0-rc.5 开发候选时请使用对应源码的安装说明。若宿主提示重启，请完全退出并重开应用，让已保存的插件配置生效。旧版安装器留下的客户端占位行会在准备阶段自动补齐名称，禁用状态保持不变。

已发布 RC2 随附的 AnyDoc 解析引擎及原生绑定保留 Firecrawl AnyDoc 0.2.4 的原始 MIT 许可证；其 Pi AI SDK 基于 0.85.1。当前开发线依赖更新的 SDK，公开 RC2 的实际内容不因此改变。各版本的来源与修改记录见[第三方声明](NOTICE.md)。

## 桌面稳定性开发（2026-12-10）

本节记录未发布的开发候选。当前公开安装说明仍对应 v0.3.0-rc.2。

| 场景 | 实测范围 |
| --- | --- |
| 作者开场与再次阅读 | 历次候选积累九张原卡各三轮真实剧情。对选定原卡核对了作者开场导航、完整正文和适用的状态栏。后续候选复用存档核对九张卡的冷打开、切换和侧边聊天绑定。 |
| 共享玩家消息保存 | 固定测试环境中，15 和 47 个关联成员的两次保存分别在约 14.8 秒和 6.5 秒释放编辑器。全组同步分别约 61.0 秒和 43.6 秒。正常重启后同一次保存可重试，原回执与数值版本保留，未重复写入编辑或调用模型。另验证了最终响应中断时的提示。 |
| 导入与长期存档 | 同一隔离环境的导入对照覆盖管理面板上传和资源库载入。候选两路均到首轮正文，RC2 样本分别停在上传后的导入拒绝和资源库导入后缺少自动开场交接。大历史测试记录了按需读取和有限时段内存表现。 |
| 协议与归档 | 在线对照覆盖保存配置中的 Gemini、OpenAI Responses 和 Claude 路线，核对角色、可表达位置和工具次序。另验证本地注入失败后，能带着原工具结果向真实渠道重试。归档后永久删除用一组真实会话验证，另一个会话仍能读取共用的库卡和预设。 |

共享保存的编辑器释放和全组同步是两个可观察的时刻。以上是指定路线和数据的候选结果，其他卡片、渠道组合与更长运行时段仍按实际覆盖判断。

**English summary.** Unreleased work improves the path from authored openings to Story, separates the current worldline's saved state from all-member completion, scopes cold reads to the active material, and preserves reusable cards and presets when deleting an archived conversation. Fixed-profile checks covered nine existing card histories, two shared-save groups, and selected online provider routes. Public installation remains on v0.3.0-rc.2.

## 让人物、页面和玩法一起进入故事

一张喜欢的角色卡，往往还有自己的状态栏、按钮、世界书、立绘和音乐。0.3 的目标，是让这些作者精心设计的玩法与 NextTavern 的剧情、世界线和创作工具一起工作：读原来的设定，用熟悉的页面交互，修改故事后继续写，把当前卡片带到新的创作中。

10 月 28 日以来，我们围绕作者页面、变量与数值、模板、世界书和原生故事流程完成了一轮底层重构。重点是让常见写法由通用运行环境处理，减少逐卡适配，让相同能力服务更多作品。

11 月 14 日进一步对齐 Native 1.2 单正文、两张参考卡和作者文档，并补齐 Ruby 分析、资料保存与导出流程。相关结果按受影响范围分批核对；完整创作、真实社区卡动态玩法和新进程恢复仍待验证，详见下方记录。

11 月 18 日完成最后一批可玩版抽测，随后在官方桌面版继续复现和复验手测发现的问题。[实卡测试覆盖](#实卡测试覆盖)

## 这一轮带来了什么

0.2.9 已经支持 PNG／JSON 社区卡、内嵌世界书、静态美化和原生文风库。0.3 的改动让卡片内的开场、界面、数值与分析可以参与同一条剧情。[0.2.9-rc.4 发行时的说明](https://github.com/a86582751/dsh-nexttavern/blob/v0.2.9-rc.4/README.md)

- **社区卡导入与开场。** 原始文件留在资源库，默认和备选开场可预览和选择。选定开场后，作者原文和对应初值进入当前世界线。
- **作者前端。** 酒馆渲染作者的 HTML、CSS 与 JavaScript。建角、按钮和状态栏通过受支持的 Helper 接口读取或更新剧情所用数据。
- **MVU 数值。** 从卡片初值和 Schema 开始结算行动产生的变化。角色属性、物品和关系可以随世界线提交、分支与恢复。
- **Ruby 额外分析。** 卡片可在开局、指定轮次或关键词触发时运行分析。结果可写入聊天世界书，玩家也可以手动运行、读结果和切换方案。
- **世界书、EJS 与社区预设。** 独立世界书按全局、角色或聊天绑定，条目按触发、顺序与预算进入提示。EJS 可动态读变量与资料，社区 JSON 预设可选全局或指定会话应用。
- **创作与续玩。** Native 1.2 将作者资料整理到一份卡片，侧边聊天有独立对话，可讨论或修订设定，主剧情随后沿当前世界线续写。

每项功能入口与支持范围见[核心能力](README.md#核心能力)。

## 实卡测试覆盖

| 阶段 | 记录范围 |
| --- | --- |
| 导入与开场目录 | 34 张原卡、161 项开场目录，用于核对导入与开场枚举。 |
| 重构后两批随机原卡 | 先抽 10 张，再从剩余卡中抽 10 张。20 张均有实际运行记录，按卡覆盖导入、开场、作者界面、数值、剧情、恢复或原件导出。遇到阻断时沿实际调用链修复，并在后续开发候选上做定点复验。 |
| 修复后加测 | 从剩余原卡再抽 5 张，均走通作者开场和第一轮剧情，并检查各卡适用的数值、状态栏、作者终端或续玩。其中特别对两张用真实模型续写的原卡核对了重启后的原稿导出。 |
| 发布前桌面手测 | 维护者额外测试官方桌面版，报告了开场确认、建角表单、作者界面按钮、正文渲染、状态栏收起和滚动等问题。沿实际触发路径修复，对受影响场景做定点复验。 |

社区卡的可玩范围随所用 API、外部资源及模型渠道而变化。每张卡的记录按其实际走过的流程计入。

## 重点功能

### 侧边聊天：给灵感和修改留一个专门的位置

主剧情旁边，多一个可以认真讨论故事的空间。你可以整理灵感、询问人物与世界设定，或请它检查作者脚本和状态问题。侧聊拥有独立会话与流式回复，可设置模型、思考强度和权限，也支持停止、加载较早消息与重置；重置会开启新会话，旧历史继续保留。

它能按需参考当前世界线的角色卡、世界书、规则、数值、记忆和有效剧情。聊出一个满意的想法后，你可以明确要求保存为设定或状态修改，再继续主剧情。例如，先补充某个组织的背景，确认措辞，再让下一段故事沿用新设定；也可以请它定位一个失灵的作者脚本，修好后接着玩。写入会配合当前剧情的运行状态处理。

此前样本走通了“侧聊修改人物／世界书 → 主剧情使用新资料”，以及脚本修复、数值修改、审批、重置、当时 Native 1.1 的导出和正常重开等流程。旧输入的结果不替代新格式验证。真正发送的侧聊消息与生成、分类操作按实际模型调用计费，面板与设置由程序处理。

### Native 原生角色卡：一份有清晰目录的创作稿

Native 卡使用 `nexttavern_card` JSON 文档。它用栏目声明内容和用途，把一部作品的作者资料分开维护：修改一个人物、换一段开场、调整叙事风格，都有明确的位置。作者负责写清设定，程序按栏目组织材料。

| 作者资料 | 可以怎样创作 |
| --- | --- |
| 人物 `cards` | 分别写玩家与 NPC 的身份、关系、行为和知识边界，以稳定的人物标识继续编辑 |
| 世界资料 `worldbook`／`character_book` | 整理地点、组织、物品与秘密；社区结构化世界书保留触发、顺序等玩法设置 |
| 规则 `rules` | 分别安排世界事实、剧情推进、叙事视角、回复要求、文风与正文美化 |
| 状态栏 `status` | 编写状态展示的说明与模板，配合原生变量和数值系统呈现变化 |
| 开场 `opening` | 保存当前开场与多个开场的原文目录，为同一组人物设计不同起点 |
| 作者扩展与归档 | 携带受支持的脚本、分析配置和来源资料，方便追溯原稿与继续开发 |

**Native 作者源码统一为 1.2，整合与验证继续进行。** 新合同只保存一份作者正文：普通剧情直接使用人物与规则栏目，需要语义分类的社区资料另外保存人物、真实原文位置和关联，高级人物视图按这些位置只读生成。明确分栏的作者稿、自然写卡和完成研究后的小说改编不因此多付一次分类请求。完整示例与两张参考卡按同一合同更新。一个隔离场景已走通原创、人物编辑、当前卡导出与重新导入，短篇小说精读也已生成原生卡。一个 DOCX 样本已复验分类导入、原文开场、真实续写、状态更新和 Native 1.2 往返。长篇创作和复杂动态规则的人物归属仍需按实际流程验证。

这些栏目也让创作更像搭积木。已有的《龙女皇》参考卡展示如何保留 Markdown 原稿并整理成 Native 栏目；《雾港第十三声钟》展示值班简报、互斥闲谈、持续／冷却告示、世界书与累计日志的组合写法。作者可以从完整示例出发，按栏目替换自己的设定，逐步加入脚本和动态玩法。

导出提供两个清楚的选择：**下载上传原件**保留最初文件及其名称，**导出当前原生卡**带走当前已保存的人物、规则、世界书与作者配置。故事进度继续由世界线保存，卡片则适合分享、重新导入或继续创作。原创写卡与完成研究后的小说改编已经接入同一定稿入口；Markdown／DOCX 的格式处理与提取也已补齐，完整创作和导入体验是接下来的实测重点。详见[原生卡教程与完整示例](NATIVE-CARD-FORMAT.md)。

### 预设：为每个故事选择合适的叙述方式

原生文风库支持新增、修改、另存副本与选择。你可以沿用系统美学、融合卡片文风，或完全采用卡片文风；选择可以用于当前对话、指定对话或全局。同一对话的不同世界线沿用对应配置，方便在同一种叙述风格下探索分支。

社区预设则把提示条目、开关、正文覆盖、顺序、功能组、宏变量和正则集中管理。先导入资料库，再选择应用范围；采样参数也有单独开关。六类标签帮助整理选项，切换时保留草稿与选择，模型渠道可以单独配置。例如，一部作品可以保留原卡的世界事实，同时换上更克制的文风，再通过显示正则调整阅读效果。

宏、正则与模板组装由程序完成，实际内容会影响请求长度与 token 用量；剧情、侧聊和显式分析按各自的模型调用记账。详见[社区预设与正则作者手册](COMMUNITY-PRESETS.md)。

### 角色集群：让每个人物带着自己的经历走进下一幕

群像故事的乐趣，来自人物各自的视角。有人亲眼看见了真相，有人只听到传闻，也有人带着误解继续行动。这次角色集群扩展，将**独立记忆、知情边界、动态人物状态与持续目标**接入同一套角色视角：人物带着自己的经历与想法参与推演，再通过行动和台词影响故事。

**记忆有归属，人物有变化。** 亲历、听闻、信念、情绪、关系与目标分别记录。作者写下的人设是起点，后来发生的经历可以让人物改变看法、调整关系，或继续追求尚未完成的心愿。例如，一次没有说出口的怀疑，可以留在这个人物的记忆里；后来听到解释时，再沿自己的经历修正理解。

**玩家可以看见并整理人物的内心世界。** 新版面板分为“人物与记忆”“场外推理”“模型设置”，可以逐人物查看记忆时间线、当前状态和持续目标，补充或修订记忆，停用或恢复条目。玩家的管理视角与人物的故事视角各有用途：你能梳理整部作品，人物则沿自己的认知行动。

**镜头之外，生活也能继续。** 可选的场外推理会为少量场外角色安排一小段进展，主剧情同时继续生成。进展记入该人物的私有记忆，等他再次登场时，成为表现近况、关系和目标的材料。你可以设置每批人数与独立模型，默认每批最多两人，按作品节奏安排后台活动。

这些能力已接入开发线，接下来会在连续故事中检验人物行为、记忆修订和场外活动的实际体验。启用角色记忆后，新剧情会增加共享感知整理；场外活动按实际参与人数调用模型，相关开关、模型和用量可在面板管理。

## 按日期记录

### 11 月 18 日可玩开发版验收

五张追加原卡沿各自的作者开场进入剧情，分别检查了适用的数值、状态栏、终端等交互。对两张真实模型续写的样本，重启宿主后的首次原稿导出保留了已核对的正文。导出过程由程序处理，未增加模型请求。Native 1.2 已走通创作、当前编辑、导出与回导。DOCX 使用作者原文开场，该正文后续编辑后也已在新会话回导验证。debug CLI 对齐当前世界线原稿、卡片导入导出和隔离侧聊诊断。

**English**

Five additional original cards reached a first Story from their authored openings. Checks covered each card's applicable features, including numerical state, status displays and author terminals. Two cards played with a live model also passed original-manuscript export as their first operation after a host restart. The exported prose matched the verified text, and exports made no additional model requests. The playable development build also passed a Native 1.2 authoring, current-edit, export and reimport workflow. A DOCX opening kept its authored text, and a later edit survived export and reimport into a fresh session. The debug CLI follows the same manuscript, card and isolated side-chat workflows.

### 11 月 16 日原作者页面、连续剧情与恢复

原作者 HTML 围栏在显示时会正确移除，正文与状态面板可以同时保留。补齐了完整当前人物资料的按需读取，并修正普通数据刷新中预留事件丢失、拒绝输入后下一轮数值结算失败，以及状态恢复时重复读取未完成剧情的问题。

一个实卡路径已验证建角、连续剧情、页面重生成，以及新进程中的数值和记忆恢复。历史剧情正文与四个作者状态面板已在更新后的页面显示，场景按钮能打开当前回合的内容。失败世界线保留原记录，通过正常分支继续游玩。更多作品、完整玩法与 Native 创作和导出往返继续验证。

**English**

Reader preserves story prose alongside author status panels and handles HTML fences in authored pages. Current character data is read on demand. Fixes cover reserved hooks across ordinary data refreshes, numerical settlement after a refused input, and state recovery while a Story remains unsettled. One real-card workflow has scoped results for character setup, continued Stories, UI regeneration, and new-process numerical and memory recovery. Saved prose and four author panels render together, including the current scene control. Failed worldlines retain their history. Broader card coverage, complete gameplay and Native authoring/export round trips remain under validation.

### 11 月 16 日补齐世界书管理与预设工作值

世界书管理增加独立 JSON 导入及 profile、角色和聊天绑定。Helper 与 Reader 使用各自需要的世界书资料，提交后的读取故障保留原操作凭据，重复 UID 原始条目的整书替换保留各自来源身份。预设控件从当前所选范围读取工作值，全局与对话覆盖分别保存；声明式 profile 模块、参数与响应设置接入实际请求消费者。

本批修复了数值提交后的权限误撤销、EJS 在 pending 消息上的变量缓存，以及世界书提交后继续读取旧过滤器快照的问题。Source 回归与受控 Core 消费者已有分项通过结果，当前候选安装、真实卡玩法、自然创作与新进程恢复继续验证。0.3 尚未发布。

**English**

The Worldbook manager adds standalone JSON import with profile, character and chat bindings. Helper and Reader consume their corresponding Worldbook data. Postcommit read failures retain the original operation receipt, and full replacements preserve the source identities of original entries sharing a UID. Preset controls use the selected scope's working values, with global and conversation overrides saved independently. Declared profile modules, parameters and response settings reach the actual request consumers.

This batch also fixes a permission revocation after numerical commits, EJS variable-cache reconstruction around pending messages, and stale filter reads after Worldbook commits. Scoped Source regressions and controlled Core consumers have passing results. Current-candidate installation, real-card play, natural authoring and new-process recovery remain under validation. Version 0.3 remains unreleased.

### 11 月 15 日：补齐 Ruby 请求设置与 Reader 消息操作

Ruby 增加状态、面板和 reload 的基础操作。卡片中的温度与 token 限额随独立 Ruby 请求发送，显式重试复用同一组冻结参数。Reader 增加事件清理与当前只读 parent 数据入口，Helper generation callback 现在能读取完整的当前开场资料。完整消息资料可以按读取范围写回，保存非当前开场候选后，按旧读取依据发起的写入会被拒绝。

对应 Source、受控 Core 定点检查和开发构建有通过结果。真实社区卡交互、自然创作和新进程冷恢复仍待验证。0.3 尚未发布，正式版本仍为 0.2.9-rc.4。

**English**

Ruby adds basic status, panel and reload controls. Per-card temperature and token limits go through a separate Ruby request, and an explicit retry reuses the same frozen parameters. Reader adds event cleanup and read-only parent data access, and Helper generation callbacks can read the complete current opening data. Full message data can be written back against its read scope. After a non-current opening candidate is saved, writes based on the old read scope are rejected.

Scoped Source checks, controlled Core cases and a development build have passing results. Real community-card interaction, natural authoring and new-process recovery remain unverified. 0.3 is unreleased, and the formal release is still 0.2.9-rc.4.

### 11 月 14 日：对齐 Native 1.2，补齐 Ruby 使用路径

Native 作者源码、两张完整参考卡和作者文档已统一为 1.2 单正文结构。普通剧情使用作者正文；需要分类的高级视图保留原文位置并从原文生成。格式与文档对齐不代表新格式的完整导入、创作和导出流程已经验收。

Ruby 流程补入辅助关键词；外部摘要缺席时回退到原始剧情文本；开局分析与未声明输出键的任务按顺序衔接。作者也可以读取资料、运行分析、选择预设，并保存和导出方案及相关元数据。此处记录的是已实现路径，不代表所有 Ruby 场景都已验证。

同步修正工作流克隆后的当前项选择、静态就绪标记、常驻角色专用文本生成，以及原创资料下载按当前分类生成并剔除过期结果；侧聊工具说明和作者文档也有更新。继续步骤已与 Native 候选及可选的 Phase A 解耦。

源码和受控 Core 检查按子项取得限定结果；一个先前失败的动态场景在修复后以同一用例复验通过（1/1）。独立审查报告已返回；维护者核实并修正其中已确认的可行动问题，再对相应修复作定点复核。这只说明已核实项的结果，不构成完整双审或 0.3 验收通过。自然模型创作、真实原卡 HTML 与交互、首批十张及第二批随机十张真实卡的完整玩法、新 Native 输入与导出流程，以及新进程恢复仍待验证；本次也未据此宣称整体性能提升。**0.3 尚未发布，正式版本仍为 0.2.9-rc.4。**

English: Align the Native 1.2 author source, two complete reference cards and author guides around a single body. Ruby now supports auxiliary keywords, falls back to the original story when an external summary is missing, orders startup and tasks without output keys, and saves or exports read/run/preset selections and metadata. Follow-up fixes cover cloned workflow selection, readiness state, resident-specific text generation, current classification in original-material downloads, expired outputs and side-chat tool descriptions; continuation is decoupled from the Native candidate and optional Phase A. Source and controlled Core checks remain scoped. One previously failing dynamic case passed a same-case follow-up (1/1). Review reports have been received; maintainers verified and fixed confirmed actionable findings, with follow-up checks limited to those fixes. This does not claim a complete dual-review or 0.3 acceptance pass. Natural-model authoring, real-card HTML interactions, full gameplay across the first ten and second random ten cards, the new Native input/export flows and new-process recovery remain unverified. No overall performance gain is claimed. 0.3 remains unreleased; the formal release is still 0.2.9-rc.4.

### 11 月 6 日：让作者页面、动态规则与原生故事一起工作

接续 10 月 28 日的路线调整，这段时间的主要成果，是把分散的兼容能力接入共同的原生底座。重构围绕“作者写了什么，页面怎样操作，下一轮故事实际拿到什么”展开。

**原作者的页面有了更完整的舞台。** 开发线已默认使用浏览器原生执行作者页面，支持页面需要的样式、图片、字体，以及经典、模块和动态脚本。页面自动展开，宽内容可以适配阅读区；正文美化与独立前端设置也接入了 Reader。过去那条依赖特定脚本形状的前端执行路径已退役。

**交互后的变化真正进入剧情。** 通用 Helper 事件与命令已经连接原生输入，发送与触发可以衔接同一份玩家输入；人物和世界书修改使用共同的保存流程。消息编辑、变化的楼层／滑动目标，以及普通聊天／消息变量都有对应的原生来源。变量卡和 MVU 卡分别沿适合自己的更新流程运行，阅读页和后续提示可以读取已经保存的结果。

**模板可以接续处理同一轮内容。** EJS、世界书条件、预处理、提示注入和动态正则一起参与材料准备。生成后的文本再经过正则与后置 EJS，前段模板的结果能被后续段落使用。本轮已在开发检查中核对实际发给模型的材料，也修复了多个 EJS 段落共同修改当前消息时被错误拒绝的问题，以及消息修改重试、保存后重新读取的衔接。模板计算由程序完成，使用所选模型生成故事。

**作者资料与原件保存得更完整。** Native 导入、当前卡导出和参考卡补齐作者元数据；上传原件保留各次的名称与格式。Markdown／DOCX 上传工具补齐格式处理，实际 DOCX 提取已读到中文段落和表格，接下来继续验证从上传、创作到激活和开场的完整体验。

**Ruby 的基础操作接上作者页面。** `/ruby read` 不调用分析模型，能读当前主角色书或聊天书；`run` 等待实际分析结果，`preset` 先保存卡片的方案选择，再更新生效状态。开局分析先于同轮普通任务，后面的任务可以引用已发布结果；次级关键词只在对应开关开启时使用。外部总结插件缺席时使用原始剧情文本，并在配置记录中标明该来源不可用，不再仅因此停掉可运行的分析。当前 Source 配置、方案选择和导出内容沿同一份已保存资料，上传原件仍保持不变。

此前限定检查累计覆盖了跨批 Source 行为的 140 个去重等价用例，以及分别取得结果的两个受控 Core 流程，均按当时输入保留；它们不是一次140/140或同轮Core全量通过，也不替代后续修正、新格式和完整原卡玩法的验证。独立双审尚未完成：已返回报告中的可行动问题正在修正，另一份独立静态审查继续进行；技术错误不计作审查通过。Native 单正文源码与两张参考卡已对齐 1.2，相关新输入结果另行记录。

此前已公开的整合成果继续保留；本次 Ruby 与 Native 文档随后续源码批次同步。下一步推进 1.2 的完整流程，再验证首批十张真实卡及第二批随机十张，并继续自然写卡、小说改编、文档导入和新的导出往返。我们会用实际页面、交互和连续故事来介绍后续结果。

相关用法见[社区卡指南](COMMUNITY-CARDS.md)、[EJS 作者模板](NATIVE-CARD-FORMAT.md#8-ejs-作者模板动态文本与世界书联动)、[状态指南](NATIVE-STATE.md)和[预设指南](COMMUNITY-PRESETS.md)。

### 10 月 28 日：调整兼容路线，0.3 还需要更多时间

复杂社区卡的验证和架构复查，让我们看清了原先路线的问题：兼容层过于依赖有限样本和特定脚本写法。有的卡能导入、能开始对话，作者设计的页面或动态规则却还没有接全；编辑、分支和重新打开也会暴露新的衔接问题。这是当天决定继续延期 0.3、调整路线的主要原因。

新的方向，是保留已有的导入、Native 卡、世界线、数值、预设和记忆成果，把作者前端与媒体、状态恢复、动态模板、世界书和任务分别交给合适的运行环境与共同接口。原作者的按钮、状态栏、立绘、音乐和持续游玩体验，成为后续工作的重点。固定卡继续用于回归，同时检查编辑、分支、重开和长历史下的表现。

当天确定的是方向与实施安排，新的运行方案还需要后续实现。当时维持 **0.2.9-rc.4** 为正式版本，并决定暂不给出新的发布日期。

### 10 月 27 日：同步整合成果，验证 Reader 原件交互与冷恢复

公开源码补入预设管理、当前会话模型选择、分支与设置界面，以及 Reader 原件消息定位、浏览器包和键盘交互修复。

一张普通社区卡完成原件界面操作和三回合剧情，正常关闭后由新进程读回，原开场、各回合正文与所测状态显示一致。此前两次尝试失败，后续修复得到这一张卡的成功结果。

数值、图片和音乐的共享工具窗口已合入工作树：游戏数值可先查看再显式编辑，图片和音乐可在独立窗口管理。窗口操作完成桌面、窄视口及模拟触摸检查，合并后的数值窗口完成读取、取消草稿和刷新检查。

当天原作者系统面板仍受历史运行材料缺失阻断，模板资源、动画时长、窗口层级和长文本编辑也有待修项；这批运行时代码尚未公开投影。早先三项自动检查失败的修复及[对应检查](https://github.com/a86582751/dsh-nexttavern/actions/runs/40410523808)、[后继源码检查](https://github.com/a86582751/dsh-nexttavern/actions/runs/40493342970)分别通过。

### 10 月 26 日：整合四条开发线，补齐原卡交互与冷态显示

四条开发线完成主线整合，补齐原卡交互、Reader 样式与读取优化；预设面板与渠道恢复的后继源码于次日同步。

- 修正浏览器包的插件标识，生成入口与实际插件一致。
- 音频组件验证了自动播放受限后的手动恢复、传输中断后的同资源重试，以及重挂载时保留播放／暂停选择；完整应用中的原卡媒体继续验证。
- 为 16 张卡补齐历史导入、来源与往返记录，新增 82 条可达引用；另有 15 项玩法记录仍待定位。
- 预设面板提供六类标签，按需加载并保留草稿；接入会话模型选择、协议提示与新世界线恢复准备，继续验证完整界面及更多供应商渠道。

两张复杂原卡分别完成创建器填入草稿、连续三回合数值更新，以及重开后的状态与界面检查。同一会话的一次可比开场读取由约 3.33 秒降到 0.39 秒，冷态界面的开场恢复弹窗也得到改善；该数字衡量这次开场读取。

### 10 月 25 日：推进编辑后续写、分支恢复和独立侧聊

实际场景验证了编辑后续写、截断分支及正常关闭后的新进程读取，继续处理共享编辑中暴露的写入和状态问题。

侧边聊天走通了修改人物设定、世界书并让后继主剧情使用新资料的流程；另一故障样本经侧聊修复脚本与数值后继续写作。审批、运行中重置、模型与权限保留、窗口和主题交互也取得对应结果。

Native 1.1 导出与程序化重导入保留作者资料、当前修改和原稿归档，部分重开流程验证通过。当时较长流程仍有超时，后续继续完善保存与重开体验。

### 10 月 24 日：补齐作者示例与写卡流程，继续定位剧情准备超时

提供两张完整 Native 1.0 参考卡及字段导览：《龙女皇》保留原稿，《雾港第十三声钟》展示作者脚本、世界书、值班简报、互斥闲谈、持续／冷却告示和累计日志。交互写卡与完成研究后的小说改编共用定稿入口，并修复原稿归档和作者脚本开场的分流。

卡片示例与开发场景持续验证，四篇作者手册及官网补充了机制、字段、示例和下载入口。琥珀酒馆的暖纸、NT 徽记与日夜场景改版完成本地界面检查。

当天原生后继剧情的材料准备仍有超时。性能工作开始集中减少回合准备、Reader 展示及卡片下载中的重复处理，完整故事体验继续验证。

### 10 月 23 日：改善原生状态与保存恢复

修复剧情状态变更的协议解释，在一个原生场景中核对了剧情、数值和正常重开后首次读取的一致性。同批的启动、脚本执行及准备超时问题继续处理。维护 CLI 补入社区预设、原件、转换与数值操作，方便定位实际使用问题。

### 10 月 22 日：补充 JSON 导入、剧情与重开结果

自写 JSON v2／v3 样例完成导入、剧情和新进程 Reader 读取；一张原卡完成自然数值更新与作者界面检查。人物材料预算、PNG 样本、记忆和启动表现继续完善。

### 10 月 21 日：接通原生卡与高级人物，继续修复整合后的使用路径

社区预设、正则、上下文优化和请求恢复合入主线并同步源码。开发检查已覆盖提示条目、功能控件、卡片字段、世界书及历史之间的请求组装。

Native 卡与转换接入主线：1.0 使用直接作者栏目，1.1 保存完整作者原文并提供分类后的高级人物视图，互动写卡定稿和高级人物资料已有接线。分类由玩家选择后发起，模型识别人物和段落归属，程序从原文组织资料；复杂动态规则的人物分配继续完善。

原件与当前卡分别导出，DOCX 原文件与提取文本分别保存，转换应用保持当前故事进度。一个真实模型场景完成子世界线继承续写，正常重开后读回正文、数值、人物、世界书和笔记，阅读界面显示相符；冷读新增模型调用为零。旧开场、继承状态和旧 JSON 后继剧情中的问题继续修复。

四篇玩家与作者专题上线，介绍社区卡、Native 格式、数值／Ruby 及社区预设。

### 10 月 20 日：扩大原卡自然剧情与重开检查，处理世界书和状态问题

四张原卡各完成三条自然剧情，共 12 条；正常关闭后由另一进程读取开场、正文和相关状态，冷读新增模型调用为零。发现的世界书显示重排问题继续修复。

世界书预算设置开始作用于剧情及作者对话的实际材料，保存、清除覆盖、刷新和分支按对应场景核对。继承状态编辑、后继剧情与部分输入中止仍有缺口，启动等待和冷首读继续排查。

### 10 月 19 日：整理世界线来源与冷启动复用，核对实际验证边界

世界线冷启动开始复用已保存的继承资料，减少重复回放，同时保留消息、来源和状态记录。旧版数据、继承前编辑及后继剧情继续核对；状态任务的额外调用与恢复缺口仍在排查。当天也整理了公开源码、运维与实际安装版本的对应关系。

### 10 月 18 日：推进原卡数值与 Reader，明确原生记忆范围

日期／时间变量在测试故事中完成连续更新与新进程读取，原卡 HTML、状态页、模板宏和图片逐项接入。页面就绪、世界书预算和普通输入中止等问题继续处理，旧故事的恢复资料继续保留。

记忆方向收敛到 NextTavern 原生能力：保存、召回、世界线隔离，以及有来源的人物约定要素等增量。智脑插件接口兼容不在本轮开发范围内。

### 10 月 17 日：补原卡恢复，开始真实模型校准

五张原 PNG 样本在测试场景中累计完成 16 条剧情，其中一张覆盖原开场、三轮剧情和新进程恢复。人物资料、数值修改与续写完成对应场景检查，一次重开进程意外消失的问题另行处理。

真实模型校准开始：第一张卡导入使用 7 次实际调用，原开场由程序复制。首轮剧情遇到消息位置问题后，沿现有连接修复了消息顺序与思考内容处理，继续验证复杂卡的剧情质量和费用。

### 10 月 16 日：完成一组上下文优化的来源验证，继续补界面和分支

上下文优化完成一组本地实现与检查，覆盖阶段工具、已结束的维护材料、长工具结果及窗口与检查点衔接。连续剧情和开场恢复走通了对应测试场景；人物／世界书操作、状态来源与分支恢复继续接入实际故事，按钮、媒体和复杂玩法仍在补齐。

### 10 月 14～15 日：连接作者界面、人物资料和剧情输入

重点核对作者页的人物、世界书修改与剧情输入，让保存后的资料进入实际请求和阅读界面。部分刷新、分支切换和重开取得结果，同时处理历史脚本资源、状态来源和测试版本装配问题。

### 10 月 8～13 日：推进复杂脚本、状态与媒体

大页面脚本、世界书操作、变量更新和作者界面持续接入原生剧情。代表原卡走通了连续剧情、分支隔离、保存和新进程恢复场景，音乐资源选择与播放／暂停也开始进入检查；小手机交互和动态媒体继续完善。

10 月 13 日发布的 0.2.9-rc.3 另行处理安装、登录探测和等待就绪问题，0.3 兼容工作继续在开发线推进。

### 10 月 6 日：验证 Ruby 任务、重试和原卡流程

Ruby 辅助分析走通了人工重试、启停、刷新及不同进程恢复的测试流程。重试沿用原输入，关闭后停止接收旧任务结果，面板的过期失败提示得到修复。

一张原卡完成 18 轮剧情和 8 次 Ruby 分析，共 64 次请求，自动重试与回退均为零；另一张无 Ruby 任务的卡完成原开场和两轮剧情。复杂页面初始化与大 HTML 读取也取得独立结果，人物／世界书交互和实际性能继续验证。

### 10 月 5 日：补确定性导出、分支与页面数值联动

默认卡片导出采用 Native JSON，小说按选定世界线导出 Markdown；所测往返保留未知字段与归档，程序化路径新增模型调用为零。V2／V3 兼容导出也补入开发源码。

自写大素材卡走通分支与重启的测试流程，作者页面、连续剧情数值、动态世界书启停和失败重试完成对应联动检查，后续继续转向真实社区卡。

### 10 月 4 日：减少重复读取，继续补开场与恢复

输入和状态读取重构进入开发源码，代表变量卡、后续玩家输入和正常重开已有验证。固定数据的重复读取由约 0.8～6.4 秒降到约 0.5～1.5 毫秒，这项数字衡量重复读取本身。

开场、来源与导出接入共同读取流程，修复恢复时误判开场未就绪的问题，中断的检查后续继续。

### 10 月 3 日：改善阅读显示，重新核对完成范围

阅读界面隐藏已接受的变量更新块，复制和编辑继续保留原文。显示模块已有独立结果，完整界面联动继续核对；代表流程的后继输入暴露准备超时，开发转向减少重复读取，并把导入、显示和持续游玩分别核对。

### 10 月 2 日：补旧状态恢复、数值显示和停止行为

核对旧变量状态的升级与恢复，验证代表数值界面，继续接入固定脚本入口；停止后的迟到数值发布也纳入处理。

### 10 月 1 日：让数值跟随编辑、重生成和世界线

推进初始化、剧情数值变化、玩家手动修改，以及编辑、重生成和分叉后的状态处理。部分代表流程完成实际调用与不同进程保存恢复检查，更多协议和样本继续补齐。

### 9 月 29～30 日：建立兼容基线，验证导入与开场目录

完成研究与实施计划，核对 34 张真实卡的实际导入及 161 项开场目录。上传、丢失回应、重复提交和刷新恢复沿用同一来源与任务身份，减少重复创建导入任务。这批工作建立了读取与来源保留的基础，完整玩法随之后的开发逐步展开。

## 接下来会继续展示什么

1. **作者按钮与分析面板的联动。** 继续验证 RUBY 读取、执行、方案选择和页面刷新在真实卡中的体验，保留失败原因与实际任务结果。
2. **更多真实作品的持续游玩。** 在两批随机实卡、五张加测和桌面手测的基础上，继续积累连续剧情、编辑、分支及恢复的证据。
3. **长文本创作。** 继续验证更长篇的选择、改编与整理导出，以及高级社区能力。

## 专题阅读

- [社区角色卡兼容与转换](COMMUNITY-CARDS.md)：导入、普通游玩、高级转换与导出。
- [原生角色卡格式](NATIVE-CARD-FORMAT.md)：作者栏目、分类来源、模板与完整示例；1.2 实施进度见本页。
- [数值状态、MVU 与 Ruby](NATIVE-STATE.md)：数值更新、世界线与可选分析。
- [社区预设与正则](COMMUNITY-PRESETS.md)：文风、选择范围与提示词配置。

感谢大家带着自己的作品和玩法参与反馈。我们希望 0.3 留下的，是更完整、更顺手，也更方便继续创作的故事体验。
