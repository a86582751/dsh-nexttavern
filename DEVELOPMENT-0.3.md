# 0.3 开发日志

[返回首页](README.md) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/a86582751/dsh-nexttavern/issues/new/choose)

**当前公开发行是 0.3.0-rc.3。** 本页保留各阶段的开发与验证记录。RC3 要求 DeepSeek Harness `0.4.0-rc.2` 或更高兼容版本，Node.js 为 `^24.22.3 || >=26.13.1`；便携安装器内置 Node.js `24.24.0`。安装和升级步骤见[项目首页](README.md)，发行页见 [v0.3.0-rc.3](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3)。

**Current public release.** NextTavern `0.3.0-rc.3` requires DeepSeek Harness `0.4.0-rc.2` or a compatible newer release and Node.js `^24.22.3 || >=26.13.1`. Portable installers include Node.js `24.24.0`. See the [project README](README.md) for installation and upgrade instructions, the [RC3 release](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3), and [third-party notices](NOTICE.md).

## 2026-12-31 · v0.3.0-rc.3 发布范围

本次升级覆盖从交互式写卡、选择开场，到长档恢复和分支续玩的流程。下面区分两版公开归档、开发期间的性能对照和 RC3 发行包实测。[对比 RC2 与 RC3 的 211 个公开提交](https://github.com/a86582751/dsh-nexttavern/compare/v0.3.0-rc.2...v0.3.0-rc.3)

- **从问答到开局。** 交互式写卡会先确认偏好，完成十二项创作检查后，由你决定是否定稿。正在游玩时，新卡会另存到工作区的资源库，原剧情可以继续。定稿后可点击「下载成稿」。想玩新卡时，在同一工作区新建会话，从「酒馆管理」的资源库载入即可。
- **两张参考卡。** 龙女皇的五轮和《雾港第十三声钟》的四轮数值更新均成功。重开后，战局案卷中的三条战报、港口值班台中的十一条证据都与存档一致。值班台的手动校准、日志和顾问按钮也已实测。
- **旧会话。** 用官方格式生成的 V3 测试档验证了确认流程。取消时原文件不变，确认时创建 V4 并保留 V3。
- **社区卡。** 在 Web 上用五份社区预设测试了六张卡，每张完成五轮对话、两次重生成和前后切换。个别早期回复缺少作者规定的状态标记。遇到这种情况，界面不会自行补造状态。
- **长会话。** 修复了长档里新回复已写入、阅读器却无法打开的问题。更新后重开同一份第 56 轮存档，继续到第 69 轮。原回复和数值保留，无需重发。
- **导入与排版。** 在真实 Web 面板里选择一张普通 PNG，结束失败的导入后，重新选择有效 PNG 卡即可开局。模拟上传回执失效后，重新选择 JSON 卡也能开局。使用 [#27](https://github.com/a86582751/dsh-nexttavern/issues/27) 的原文，在正文宽度为 942 和 686 像素时，旁白宽度均为 272 像素。

### 性能、缓存与实装

| 观察项目 | 实测结果 | 测量范围 |
| --- | --- | --- |
| 下载插件主包 | 47.15 MB → 20.90 MB，减少 55.7% | RC2 与 RC3 的公开 `.tgz`，条目从 22,820 减到 6,008。 |
| 重开六张卡并切换 12 次 | 7.99 MB → 3.62 MB | DSH `0.4.0-rc.2` 开发期间，比较两次构建中主要响应压缩后的合计大小。 |
| 重载大型角色卡 | 31.84 MB → 10.07 MB | 同一份存档，统计展示数据和作者页面加载的两份压缩响应。 |
| 页面内容不变时的定期刷新 | 原来一次传输 2,405,479 B，RC3 连续三次各 895 B | 仅统计作者页挂接请求，约每 30 秒一次。初次载入、剧情更新和重生成仍会传输变化内容。 |

我们把稳定的预设、人物资料和世界书内容留给后续请求复用。每回合仍按作者的顺序处理动态世界书、正则和数值。模型服务商按实际前缀计算缓存，网页传输量单独统计。

在 DSH `0.4.0-rc.2` 上，第二组六张新档用 DeepSeek Flash 完成 30 次续写和 12 次重生成。按输入 token 加权，正文命中率分别为 **37.86%** 和 **82.34%**。同组首 token 中位耗时 854 ms。

另用 [RC3 发行包](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3) 打开一份已玩 70 轮的长档，续写、重生成、前后切换三次，再重新加载并继续到第 72 轮。作者面板和数据均可操作。六笔正文及维护请求合计命中 1,035,904 / 1,086,356 个输入 token，约 **95.36%**。这一数字只代表该热档。

Windows x64 官方桌面升级后，实点作者面板页签、数值、预设和导入入口。手动刷新另一份会话的状态栏，退出再启动后，标题和七个字段逐项一致。Windows x64 便携版完成全新安装与启动。Windows ARM64 和 Linux 完成构建和安装逻辑检查，未在对应设备实装。

## December 31, 2026 · NextTavern 0.3 RC3

We tested authoring, opening a card, resuming long saves and switching replies. The results below distinguish released archives, development comparisons and tests of the final RC3 package. [Compare RC2 with RC3 across 211 public commits](https://github.com/a86582751/dsh-nexttavern/compare/v0.3.0-rc.2...v0.3.0-rc.3).

- **From draft to opening.** The writing assistant asks about your preferences and reviews the draft against twelve criteria before you approve it. If a story is already open, the new card goes to the workspace library and you can continue the original story. You can download the finished card or start a new conversation in the same workspace and load it from the library in Tavern Management.
- **Reference cards.** All five Dragon Empress turns and four Steam Tide turns applied their state updates. After reopening, the three reports in the dossier and eleven clues on the port watch panel matched the saved records. We also tested manual calibration, the watch log and the advisor.
- **Older sessions.** We tested a V3 session generated with the official codec. Cancelling left the file unchanged. Confirming created a V4 session and kept the V3 original.
- **Community cards.** We used five presets with six cards on the Web. Each test included five turns, two regenerations and switching between replies. Some early replies lacked the tags their authors required for the status display. The Reader leaves missing values out.
- **Long sessions.** We fixed a replay limit that could prevent the Reader from opening after a reply had been saved. We reopened the affected conversation at turn 56 and continued through turn 69 without resending the saved reply.
- **Import and layout.** We ended a failed import of an ordinary PNG and selected a valid PNG card in the same Web panel. We also simulated an expired upload receipt and successfully retried with JSON. The narration from [#27](https://github.com/a86582751/dsh-nexttavern/issues/27) measured 272 pixels at both 942 and 686 pixels of available width.

### Performance, caching and installation

| Measurement | Result | Scope |
| --- | --- | --- |
| Plugin download | 47.15 MB to 20.90 MB, down 55.7% | Published RC2 and RC3 archives. Entry count fell from 22,820 to 6,008. |
| Twelve switches across six cards | 7.99 MB to 3.62 MB | Combined compressed response bodies in two development builds on DSH `0.4.0-rc.2`. |
| Reloading one large card | 31.84 MB to 10.07 MB | Compressed Reader and author-page responses for the same save. |
| Periodic refresh with unchanged content | 2,405,479 bytes before the change, 895 bytes each on three consecutive RC3 refreshes | Only the author attachment request, about every 30 seconds. Initial loads, new turns and regeneration can transfer more data. |

Requests reuse stable presets, character data and Worldbook text. Dynamic entries, regex rules and variables still run in their original order. Model providers meter prefix cache reads separately from Web transfers.

In the second six-card trial on DSH `0.4.0-rc.2`, DeepSeek Flash reported **37.86%** cached input for 30 continuations of new stories and **82.34%** for 12 regenerations, weighted by input tokens. Median time to first token was 854 ms.

With the [RC3 release package](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3) we reopened a 70-turn save, continued it, regenerated a reply, switched versions three times and resumed after reloading. Both controls and data worked at turn 72. Across six story and maintenance requests, the provider reported 1,035,904 cached tokens out of 1,086,356 inputs (**95.36%**). This result applies to that warm save.

On official Windows x64 Desktop, we clicked through author tabs, state, presets and card import after upgrading. A manually refreshed status panel retained its heading and all seven fields after restarting. We also installed and launched the Windows x64 portable build from scratch. Windows ARM64 and Linux received build and installer checks only.

[查看 RC3 的安装方式与限制](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3) · [RC3 installation and test coverage](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.3)

## 12 月 30 日的十卡复测与预设加载（未发行开发线）

此前 RC5 Web 开发阶段的十卡复测中，回复已写入、数值没有结算时，可以回到最后一个确认点，点击「准备干净世界线」。刷新后仍可点击「切换到新世界线」。原回复和排队输入留在原线，新线不会自动重发。笔记任务中断后，先查询结果不会发起生成。选择「仅重试这批」可能再次计费。本组数据对应 DSH 0.3.0-rc.5。

切换会话时，阅读器和作者脚本能复用已收到的预设模板。只改提示词时，未变的作者扩展不用跟着重传。工作稿和保存模板仍能分别修改，采样开关继续按会话生效。在同一套 Web 环境里按相同顺序切换十张卡，升级前后各 30 次。会话显示和作者界面的 66 条主要响应，压缩后合计从 64.51 MB 降到 9.83 MB。另在八张带面板的卡上交替测试，最终保留页面中的正文开始显示，中位用时从 475 ms 降至 347 ms。

在 Web 端使用 DeepSeek Flash，十张原卡轮换五套社区预设。每张完成 10 轮续写和 2 次第 4 轮重生成，另有一张卡重生成了第 10 轮。重启后，十份存档里的末轮正文、数值和笔记都与关闭前一致。带作者面板的八张卡在最后选中的回复上都能看到面板。部分早期回复缺少作者要求的标记，状态栏会随回复版本变化。

按输入 token 加权，100 次续写的正文缓存命中率为 **47.38%**，21 次重生成的正文为 **78.77%**。计入轮后维护、笔记、标题及已计量的失败请求，290 笔合计 **53.00%**。另有 3 笔没有用量数据。新档、频繁变化的前置世界书和重生成会影响结果。程序保留作者指定的位置与当轮变量。

## Ten-card tests and preset loading on December 30 (unreleased)

In an earlier RC5 Web development run, when a reply survived but its numerical update had no confirmed result, players could prepare a clean worldline at the last confirmed point. The switch stayed available after a reload. The original worldline kept the reply and any queued input. Switching never resent it. Checking an interrupted notes job did not start generation. Retrying the batch could incur another charge. These results do not qualify the DSH 0.4.0-rc.2 host or its six-card test.

The Reader and author scripts can reuse saved templates across conversations. Editing a prompt can leave the author's unchanged extensions in place. Saved templates and working drafts remain independently editable. Each conversation keeps its own sampling choice. We made 30 switches across ten cards on the Web before the upgrade and repeated them afterward. The compressed size of 66 large responses from the display and author interfaces fell from 64.51 MB to 9.83 MB. A separate comparison on eight cards with panels put the median time to the first visible story text in the final view at 475 ms with full templates and 347 ms with reuse.

We tested ten original cards with five community presets and DeepSeek Flash on the Web. Each card completed ten turns and two regenerations of turn four. One also had turn ten regenerated. After a restart, all ten saves retained the selected reply, numerical state where applicable, and notes. All eight cards with author panels showed them on the final selected reply. Earlier replies sometimes lacked the markers required by a panel.

Weighted by input tokens, the cache hit rate for story generation was **47.38%** for the 100 ordinary turns and **78.77%** for the 21 regenerations. Across **290 metered requests**, including follow-up work, notes, titles, and metered failures, the rate was **53.00%**. Three other requests had no usage figures. New conversations, changing lore near the start of a prompt, and regenerations all affect reuse. Author-defined positions and live variables stay intact.

## 12 月 29 日的世界线恢复与资料复用（未发行开发线）

渠道不支持当前预设所需的消息格式时，原输入会保留。选好兼容渠道后，点击「切换当前对话主模型」，看到确认后再点「准备干净世界线」和「切换到新世界线」。检查原输入后手动发送。只保存辅助任务路由不会更换主模型，切换世界线也不会自动重发。

重开世界线时，程序先核对历史资料的引用，需要完整恢复时再读取正文。新建的数值记录可引用本分支已确认的同一份角色资料。旧记录保留原样。

轮后维护遇到临时激活的一条世界书内容时，若其余预设和资料仍与上次投递逐字一致，程序可以单独标出新条目及其原位置。多处变化、无法逐字还原或空间不足时，沿用完整投递或分页读取。

连续重生成后，轮后维护也能识别选中剧情里连续两轮未变的世界书内容，即使这两轮来自不同的上级世界线。每轮都使用当前渲染的文本。

重生成需要重建普通状态栏时，程序会按当前分支的剧情顺序核对旧回复。仍在上下文中、文字一致的长回复可以直接引用。已离开窗口的剧情仍保留在任务里。导演笔记的小节标题也可以使用中文数字序号。

轮后数值任务会区分嵌套路径与键名里的斜杠。同一批更新可以先创建物品，再改数量。已保存的旧结果保留原值。

**没有正文也可能产生用量。** 模型只返回推理时，点击原输入旁的「恢复失败轮次并生成 Agent 回复」可以重试。重试会发起新请求。用量记录会保留第一次的实际消耗，并区分失败、取消和达到输出上限。

三组测试都使用五张原卡和社区预设。命中率按输入 token 加权。正文两列只计成功生成，最后一列还包含轮后维护、后台任务和已计量的失败请求。

| 测试 | 普通正文 | 重生成正文 | 全部请求 |
| --- | ---: | ---: | ---: |
| 新开与续写 | 60 次，75.18% | 5 次，88.83% | 155 笔，76.02% |
| 续写与长档 | 28 次，80.27% | 1 次，77.51% | 67 笔，82.42% |
| 连续分支复测 | 14 次，80.06% | 2 次，95.43% | 39 笔，82.58% |

同一条长世界线第 33–45 轮合计命中 91.15%，第 46–49 轮为 92.64%。样本长度、渠道和卡片行为都会影响结果。前置世界书内容变化，或正则随对话深度改写历史回复时，能复用的前缀会缩短。

## Worldline recovery and context reuse on December 29 (unreleased)

If a provider cannot handle the preset’s message layout, the original input stays available. Select a compatible provider and confirm the main model change for the current conversation. Then prepare a clean worldline, switch to it, review the input and send it manually. Saving auxiliary routes leaves the main model unchanged. Switching worldlines never resends the input automatically.

Reopening a worldline checks its historical references before loading the full material. New numerical records can point to identical character data already accepted on the same branch. Existing records are unchanged.

If one lore entry activates temporarily and the remaining material exactly matches the previous document, follow-up tasks can receive the new entry with its original position. For more complex changes or tight budgets, the complete current text remains available inline or through paged reads.

After repeated regenerations, follow-up tasks can recognize lore that stayed the same over the last two turns of the selected story, even when different ancestor worldlines supplied those turns. Each request still uses the current rendering.

When regenerating a reply requires rebuilding a status panel, NextTavern checks the earlier replies in the current branch. Long passages that still match the visible context can be referenced directly. The task keeps any evidence outside that window. Director notes also accept headings numbered with Chinese numerals.

Follow-up updates distinguish nested paths from slashes in a field name. A batch can create an item and then change its quantity. Previously saved results keep their original values.

**A response with no story text can still incur usage.** If the model only returned reasoning, use the recovery button next to the original input. Retrying sends a new request. Usage records keep the cost of the first attempt and distinguish failure, cancellation and output limits.

All three trials used five original cards with community presets. Rates are weighted by input tokens. The two story columns count successful generations. The final column also includes maintenance, background tasks and metered failures.

| Trial | Regular stories | Regenerations | All requests |
| --- | ---: | ---: | ---: |
| New and existing stories | 60 at 75.18% | 5 at 88.83% | 155 at 76.02% |
| Longer conversations | 28 at 80.27% | 1 at 77.51% | 67 at 82.42% |
| Successive branches | 14 at 80.06% | 2 at 95.43% | 39 at 82.58% |

One long worldline reached 91.15% across turns 33–45 and 92.64% across turns 46–49. Results vary with sample length, route and card behavior. Dynamic lore near the start of a prompt and history filters tied to conversation depth can shorten the reusable prefix.

## 12 月 27–28 日：长对话、记忆与恢复（未发行开发线）

### 长对话与上下文复用

正文请求已移除日常办公及桌面控制工具，宿主仍可提供简短技能说明。轮后决策可以引用同一条剧情里已验证的导演笔记，只补充新增内容。七张卡配合五份社区预设，在隔离 Web 环境用 DeepSeek Flash 完成 52 个玩家回合；53 笔正文请求的输入 token 加权缓存命中率为 73.83%，一张卡连续 13 轮达到 96.02%。作者把动态世界书放在历史前时，数值变化可能降低后续长段历史的复用率，效果取决于卡片与预设。

打开或创建世界线时，核对历史引用只读材料目录。需要重放完整内容时再读取快照正文。新回复中，世界书预处理和正式渲染若使用同一份模板环境，存档只保存一份环境，各次执行的结果仍各自保留。升级不会重写旧回复。这能减少部分卡片的新增存储量。长对话首次打开仍可能需要十几秒或更久。

剧情归档后可用「加载更早」阅读原文。移出编辑窗口的消息保持只读，仍可切换版本或重新生成。完成的诊断问答在后续追问中保留问题和回答，不再重复发送已成功用于答复的整份诊断技能说明与结果；失败、未完成过程和其他技能仍按原规则处理。

**Long conversations and context reuse.** Story requests omit routine work and desktop-control tools while the host can still supply short skill descriptions. Follow-up decisions can reuse verified director notes from the same story and send only the added text. Seven cards and five presets completed 52 player turns with DeepSeek Flash in isolated Web profiles. Across 53 story requests, input-token-weighted cache reads were 73.83%; one card reached 96.02% across 13 consecutive turns. Dynamic world information placed before history can reduce reuse when values change.

When opening or creating a worldline, the app uses the material catalog to check historical references. Full replay still loads the required snapshot data. If Worldbook preprocessing and rendering use the same template environment, new replies store it once and keep each execution result. This reduces storage growth for some cards. Existing replies stay unchanged. Opening a long conversation for the first time can still take more than 15 seconds.

Use “Load earlier” (“加载更早”) to read archived messages. Messages outside the editable window remain read-only, but can still be switched or regenerated. A completed diagnostic exchange keeps its question and answer for follow-up without repeating the full diagnostic skill guide and successful results. Failures, unfinished exchanges and other skills retain their existing history.

### 记忆与后台任务恢复

**回看与刷新状态栏。** 如果状态栏生成失败或被取消，回看相同版本不会自动重发这项任务。可以继续读已保存的正文和上一次可用的状态。展开提示「状态栏未更新」的面板，点「刷新状态栏」会调用模型，按当前世界线最新正文重算。若模型没有提交结果，仍可再次手动刷新。若提交后立即按停止，系统会尝试显示已经保存且仍匹配的结果，不再为此请求模型。角色卡的独立数值面板沿用原来的结算方式。

**Revisiting a reply and refreshing its status.** Opening the same version after a failed or cancelled status update leaves the saved story and any previous panel available without resending that task. Expand the panel marked “状态栏未更新” and choose “刷新状态栏” to call the model for the latest reply on that branch. If the model submits no result, you can try again. If you press Stop just after submission, the panel can use the saved result when it still matches, without another model call. Cards with a separate numerical state panel keep their existing update process.

**阅读位置与请求用量。** 在长存档里，点向下箭头「跳到最新正文」可回到最新回复并跟随续写。手动向上滚动后可以停在原处。关闭思考且渠道支持指定工具时，拿到完整资料的状态栏和行动建议可以在第一次请求一起提交。如果模型只回复普通文字，且各项任务能按种类区分，首次提醒可要求使用提交工具。请求重试前若已收到用量，酒馆能在实时记录缺失时从历史中找回这一笔。

**Reading position and request usage.** Use the down arrow (“跳到最新正文”) to jump to the latest reply and follow new text. Scroll up to keep your place. With reasoning off and a provider that supports named tools, the model can submit both status and action suggestions on the first request when it has the full source for each. If it replies only in prose and each task has a distinct kind, the first reminder can request a tool call. After a retry, the usage panel can recover a missing sample from the saved attempt when the provider supplied one.

**重生成与数值更新。** 重生成会沿用分叉前已保存、当前世界线仍可见且版本一致的导演笔记。改写旧剧情、切换玩家资料或改变上下文窗口后，若原有底稿不再匹配，就重新发送当前笔记。数值更新可以引用本轮已有的完整状态和作者原文。重生成时，完整数值排在版本与来源信息前面。轮后任务可以把反复出现的世界书原文或整段预设提到前面，正文仍按作者的预设顺序生成。

还修复了部分长卡因重复传输世界书而无法打开状态栏的问题。历史记录整理后，如果用量面板正在刷新，请等扫描结束再核对正文与轮后任务的分类。分类修正不会发起新的模型请求。

**Regeneration and state updates.** Regeneration can reuse the director notes saved before a fork when the same version is still visible on the selected worldline. If an edit, player change or window shift invalidates that version, the current notes are supplied again. Each new reply gets the full state with the values before the version details. State updates can refer to the full values and author text already present in the request. Unchanged Worldbook passages or whole preset sections can move earlier in follow-up requests. Story generation keeps the order chosen by the preset.

Some large cards could lose their status panel when duplicate Worldbook text exceeded the rendering limit. This has been fixed. After a history rollover, allow the usage panel to finish scanning before checking how it groups story and follow-up calls. Reclassification makes no new model request.

**分支中断后。** 如果正文已经出现，结算却没完成，先查看保留的正文和最近一次成功的数值。在中断的分支上点「返回原世界线」可以回到之前的回复。手动点「重新生成」会再次请求模型，可能计费。重试只使用对应回合的玩家输入。

**Interrupted branches.** If a reply appeared but the turn did not finish, review the saved text and the last confirmed values. Use “返回原世界线” to return to the previous reply. Selecting “重新生成” sends a new model request for that turn and may incur a charge.

**轮后结算与流式显示。** 使用支持指定工具的 Chat 渠道并关闭思考时，单个资料齐全的变量任务可在第一步直接请求提交，减少模型先回复文字、再读一遍长任务的情况。旧队列仍按原格式处理。Reader 加载作者文档时遇到书库变化，会在当前页重读一次。再次失败时保留正文和手动重试入口。只有思考内容变化时，沿用当前正文的排版。

**Turn completion and live text.** On a supported Chat connection with thinking off, a single fully supplied variable task can request the submission tool on its first call. This can avoid sending a large task again after a prose reply. Pending tasks keep their original format. If the library changes while Reader loads an author document, the active page retries the read once. A second failure leaves the story text and a manual retry option in place. Reasoning updates can now reuse the current Markdown rendering while the visible text stays the same.

新分支继承开场前锁定的事实；窗口提示只合并相邻项，重生成沿用该回合已保存的窗口。旧剧情归档后可跨过失败回合翻阅，搜索命中也能回读长消息中的原文。

导演笔记从上次保存的位置继续。「记忆」→「查看后台笔记任务」可检查最近一批。来源仍匹配的失败批次可显式点「仅重试这批（可能收费）」；格式错误或结果未知不会自动重发。模型生成成功但写入失败时，可用「恢复已生成结果」补写而不再调用模型，草稿保留；已覆盖或无法恢复的批次不提供重试。

打开或刷新人物详情不会调用模型，已有感知结果可以恢复。玩家可对尚未派发的任务选择「继续共享感知」，或对失败／中断的任务选择「重新请求共享感知」；操作可能收费，已有成功结果不会重算。编辑正文会撤回已失效且尚未派发的索引任务，其他世界线仍在使用的内容保留。暂停前已发送的在线嵌入请求仍可能计费，恢复索引不会重发暂停后才返回的批次；需要时可在「索引与进度」选择「补齐历史 / 重试失败」。

**Memory and background-task recovery.** New branches inherit facts locked before the opening. Only adjacent window notices are combined, and regeneration uses the window saved for that turn. After compaction, players can page back past failed turns and retrieve a matching passage from a long message.

Director notes resume from the last saved batch. In Memory, choose “View background note tasks” (“查看后台笔记任务”). A failed batch can be retried only if its sources still match, with a possible charge. Invalid results and requests with unknown outcomes are not resent automatically. If generation succeeded but saving failed, “Restore generated result” (“恢复已生成结果”) completes the write without another model call. Drafts remain intact; covered or unrecoverable batches have no retry action.

Opening or refreshing character details restores saved perception results without a model call. Players can choose “Continue shared perception” (“继续共享感知”) for an unsubmitted task or “Request shared perception again” (“重新请求共享感知”) after failure or interruption. These actions may incur charges, and successful results are not recalculated. Editing prose withdraws stale indexing work that has not been sent, while material still used by another worldline is retained. Online embedding requests sent before a pause may still incur charges; resuming does not resend a batch that returned while paused. Use “Backfill history / Retry failures” (“补齐历史 / 重试失败”) in Indexing and progress when needed.

### 失败输入、世界线与数值

当作者预先发布的原消息仍属于当前世界线，且应用确认首次请求在第一步前被拒，玩家可点「用原消息继续生成」。它沿用原楼层和消息 ID，不新增重复玩家行。取消、已处理或结果未知时不自动重试；手动继续可能收费。成功回合可将原楼层纳入记忆与归档。已派发失败或中断的输入仍留在聊天和检索中，不进入导演笔记。

连续在子分支上重新生成时，普通开场和纯提示模板只保留一份原始开场依据，旧存档可按原记录读取。若新输入已入队，但系统在请求模型前明确拒绝了本次输入，酒馆会提示原因并保留分支和队列。仍停在该子线时会返回原版，已切换到别处则保留当前选择。如果你在提交成功后撤回排队输入，界面会结束等待，分支仍会保留。查看待确认分支时，即使还没有新回复，也能点「返回原世界线」。返回不会取消请求。重新生成会另发请求，请先确认此前的请求状态。

如果本次正文后只有一项数值任务，且提交已经确定失败，酒馆会停止这轮的后续模型请求。正文和错误提示都会保留。需要换一版时，可在保留的回复上点「重新生成 Agent 回复」。这会发起新请求，可能收费。

出现「正文已保留，回合未完整结算」时，原世界线仍可查看正文。点「准备干净世界线」，再点出现的「切换到新世界线」。新线从上次完整回合继续；核对预设和渠道，粘贴保留的输入、按需重新添加附件，再手动发送。准备和切换都不会自动发送；重发会重新生成正文并可能收费。

最新回复的数值更新被拒绝时，作者状态栏仍可读取当前保留值。只改发言人名称会保留同一正文对应的已保存数值；升级不会改写现有存档。如果旧数据曾被覆盖，先切换到仍保留正确数值的版本，再决定是否重新生成。

**Failed input, worldlines and numerical state.** When an author-published message remains on the active worldline and the app confirms the first request was refused before its first step, players can choose “Continue with the original message.” It reuses the original floor and message ID without adding a duplicate player row. Cancellation, a processed message or an unknown outcome does not trigger an automatic retry. Manual continuation may incur a charge. A successful turn can include the original floor in memory and archive history. Dispatched failures and interruptions stay in chat and retrieval, outside director notes.

Repeated regeneration on a branch keeps the original opening facts for plain and prompt-template openings. The reader can still use earlier records. If the host queues a branch input and then explicitly refuses it before calling the model, the app reports the reason and preserves the branch and its queued input. It returns to the original reply if you are still on that branch. If you have moved elsewhere, it keeps your selection. If you remove a queued input after submission is confirmed, the app stops waiting and keeps the branch. On a pending branch, “返回原世界线” takes you back even before a reply appears. This leaves the request in place. Check the earlier request before regenerating, since regeneration sends a new request.

When a story has only one follow-up task and that numerical update has definitively failed, the app stops further model requests for that turn. It keeps the story and the error. To try a different reply, use “重新生成 Agent 回复” on the saved message. This starts a new request and may incur a charge.

If story text was saved but the turn did not finish, it remains available on the original branch. Choose “Prepare clean worldline” (“准备干净世界线”), then “Switch to new worldline” (“切换到新世界线”). The new branch starts from the last completed turn. Check the preset and channel, paste the retained input, reattach files if needed, and send manually. Preparing or switching does not send the message; sending it again generates a new reply and may incur charges.

After a rejected numerical update, the author status panel can still read the current saved values. Renaming a speaker preserves values for the same message body, and upgrading leaves existing saves untouched. If older data was overwritten, switch to a version with the correct values before deciding whether to regenerate.

### Reader、预设与排障

安全正则排版只作用于共享 Reader 的普通消息正文；交互页面、脚本、SVG 和独立文档保留自己的空间。定点验证通过 131 项 Reader 显示／文档／Worker 检查和另一组 43 项真实浏览器检查，涵盖楼层地址晚到时 1→2→1、下拉框保留、独立脚本通知和脚本出错后的地址恢复。它们不代表完整安装验收或广泛原卡玩法通过。

导入原文、共享库版本和当前生效副本可分别查看与导出；应用预设与启用采样是两项设置。面板可核对当前分支最近一次剧情请求的条目和准备参数。独立正则的写入规则可能影响持久正文与数值提取；五份原档的受控响应覆盖连续请求、重生成、切换和导出。详见[社区预设与正则手册](COMMUNITY-PRESETS.md)。

侧聊设为「只读」后可以核对上轮准备的预设参数和用量记录，但“已准备”本身不能证明供应商已收到请求。若正文已保存而整个作者页面启动失败，故障弹窗可提供手动重载；这会再次运行作者脚本。提交状态与行动建议时，分两步提交的受控 SDK 流程由四次调用降至三次；两项一起提交仍需两次。

后台笔记登记会等待同一会话的数值更新完成，避免打断剧情结算。新玩家输入不会因旧笔记批次失败而再次触发内容相同的付费尝试；额外后台记录也不再让 Reader 保存本楼普通变量失效。若消息或变量已经改变，刷新面板后再编辑。应用确认主剧情请求尚未发出时，会在对话或酒馆保留可复制输入；模板超时后的刷新、展开和收起详情均已核对，手动重发只新增一次主剧情请求，超时上限没有改变。DeepSeek Messages 只有在响应结算并带有输入、输出 token 数时才记录用量；缺数或流中断仍标为未知，重试策略不变。

**Reader, presets and troubleshooting.** Safe regex formatting applies to ordinary message prose in the shared Reader. Interactive pages, scripts, SVG and standalone documents keep separate spaces. Targeted checks passed for 131 Reader display/document/Worker cases and a separate 43-case real-browser group. They covered a late floor address changing 1→2→1, a retained dropdown choice, an author-script notification and address recovery after a script error. These checks do not establish full installed-host acceptance or broad card gameplay.

The imported file, shared-library version and active preset copy have separate exports. Applying a preset and enabling sampling are independent. The panel shows the selected branch’s latest story request and prepared parameters. Source regexes can change saved prose and numerical extraction. Controlled responses for five presets covered consecutive turns, regeneration, switching and export. See the [community preset guide](COMMUNITY-PRESETS.md).

With side chat set to read-only, players can inspect prepared preset settings and recorded usage for the previous story request. Preparation alone does not prove that the provider received it. If a saved reply's author page fails to start, the live error dialog can offer a manual reload, which runs that page's scripts again. A controlled SDK flow reduced calls from four to three when status and action suggestions were submitted separately; submitting them together still took two calls.

Background-note registration waits for numerical updates in the same session. New input no longer triggers another paid attempt for an identical failed note batch, and background records no longer interrupt a Reader save of message variables. If the message or values have changed, reload the panel before editing. When the app confirms the story request was never sent, the original text remains copyable in Chat or Tavern. Reloading and opening or closing timeout details preserved it; a manual retry sent one story request without changing timeout limits. DeepSeek Messages records usage only for settled responses containing both input and output counts. Missing counts and interrupted streams remain unknown, with no retry-policy change.

## 12 月 24–26 日：桌面与 Web 实卡测试

### 12 月 25–26 日九张原卡

Windows x64 桌面端以五份预设配合九张原卡，每张完成三轮对话、重生成和双向切换。一张卡的第一轮使用 GLM，其余使用 DeepSeek Flash；随后在隔离 Web 环境用 DeepSeek Flash 完成两轮复测。最近一轮核对了 36 份选定正文和 54 次作者页面或状态栏显示，并用鼠标完成重型前端卡的建角。

渠道拒绝后，测试者从界面改选已配置的 OpenAI Chat 渠道。刷新后仍可手动切入已准备世界线，切换不自动重发。一次仅返回推理的响应可从玩家消息旁恢复；一次变量维护失败后，保留旧分支并在新分支继续。模型可能漏写作者要求的状态块，重生成会提供另一个版本，但不保证补齐。

**Nine original cards, December 25–26.** On Windows x64 Desktop, five presets were paired with nine original cards. Each completed three turns, a regeneration and switches in both directions. One opening turn used GLM; other turns and two further rounds of isolated Web tests used DeepSeek Flash. The latest Web round checked 36 selected replies and 54 author interface or status views, including mouse-driven character creation on a complex page.

After a provider rejection, testers selected a configured OpenAI Chat channel. The prepared branch remained available after reload, and switching did not resend the input. A reasoning-only response could be recovered from the player message. After a numerical maintenance failure, the previous branch remained available while play continued on a new one. Regeneration offers another answer when a model omits a required status block, but does not guarantee the block will be present.

### 12 月 24 日七张原卡

Chromium 中每张卡完成三轮 DeepSeek Flash 真实对话，并核对作者页面、重生成、前后切换、刷新和相应状态栏。六张卡在当时最新开发候选完成对话；一张重型建角卡先在前一候选完成鼠标建角和对话，升级后再次检查头像、人物页、世界书及两个分支。另一张卡首次重生成返回无效状态 JSON，面板显示示例值；保留该分支并再次重生成后，状态与消息一致。面板可见不等于数据正确。

**Seven original cards, December 24.** In Chromium, each card completed three live DeepSeek Flash turns. We checked author pages, regeneration, switching in both directions, reload and the relevant status panel. Six cards ran on the latest development candidate. A complex creation form was tested by mouse on the preceding candidate, then checked again after upgrade. Another card returned invalid state JSON on its first regeneration and showed sample values. We retained that branch, regenerated again and confirmed that the values matched the saved message.

## 会话迁移与历史数值回放

当前开发源码只对能够识别并完整校验的旧格式开放只读检查。玩家取消时不创建新代；确认只对检查时的档案 revision 有效，来源变化后必须重新检查。成功迁移在同一会话目录创建新的 v4 文件并保留旧文件；旧文件是迁移时的原件，不含新代后续进度，也不是自动回滚。未知、损坏或语义不受支持的档案不会自动取得写入权限。迁移由程序处理，不调用模型，也不承诺所有历史档案都可迁入。

开发线保留一份 `mvu-196` 用于回放 RC1 和 RC2 的历史数值更新；旧事件继续按当时的规则解释。新的计算使用 MVU `0.201.0`。

**Opening an older save.** The development build offers read-only inspection for recognized and fully validated older formats. Canceling creates no new generation. Confirmation applies only to the inspected file revision; if the source changes, it must be checked again. A successful migration writes a new v4 file in the same session directory and keeps the original. That original does not contain later progress and is not an automatic rollback. Unknown, damaged or unsupported archives do not gain write access. Migration is local and uses no model request, but not every old archive is promised to migrate.

One copy of `mvu-196` remains to replay the numerical updates saved by RC1 and RC2. Old events keep their original interpretation. New calculations use MVU `0.201.0`.

## 兼容修复与依赖边界

以下改动已进入开发源码，公开安装包 `0.3.0-rc.2` 尚未包含。

- [#26 导入角色卡](https://github.com/a86582751/dsh-nexttavern/issues/26)。面板能识别宿主返回的文件回执。若提示上传已失效且导入未开始，请重新选择文件。若结果尚未确认，请先查看原任务，避免重复提交。
- [#27 正文排版](https://github.com/a86582751/dsh-nexttavern/issues/27)。普通旁白和强制换行的对话改为左对齐。作者自有页面和编辑器沿用各自样式。
- [SachaHu 的 PR #29](https://github.com/a86582751/dsh-nexttavern/pull/29)。开发线吸收了作者脚本通知和决策卡首次点击显示选项两项改动。感谢贡献。完整变更见[更新日志](CHANGELOG.md#2026-12-24)。

**In development, outside the public RC2 package.** For [#26](https://github.com/a86582751/dsh-nexttavern/issues/26), select the file again if the panel confirms that the upload expired before import began. If the outcome is unknown, check the original task first. For [#27](https://github.com/a86582751/dsh-nexttavern/issues/27), standard narration and dialogue now use left alignment. Custom author pages and the editor keep their styles. We adapted the script notifications and first-click decision options from [PR #29](https://github.com/a86582751/dsh-nexttavern/pull/29).

公开 RC2 使用 pi-ai `0.85.1` 和 Firecrawl AnyDoc `0.2.4`。开发线更新依赖不改变发行包内容；各版本来源、许可证和修改记录见[第三方声明](NOTICE.md)。RC2 安装步骤见[项目首页](README.md)，不要用未发行开发源码的说明替代正式发行合同。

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
