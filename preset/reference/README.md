# Native 1.2 参考卡

本目录提供两张 Native 1.2 作者示例，供交互写卡 AI 与社区作者参考。两张卡均以 `data.cards/rules` 保存唯一作者正文，使用稳定的 `characterId`。龙女皇卡保留既有 Markdown 原文及实际字段映射。Steam Tide 卡组合数值、世界书、EJS、Ruby、作者前端、值班简报 Prompt hook 与结构化日志。

| 文件 | 用途 |
| --- | --- |
| [`dragon-empress.native.json`](dragon-empress.native.json) | 原文保真与分段映射示例 |
| [`steam-tide.native.json`](steam-tide.native.json) | Native 功能组合与作者体验示例 |
| [`模块化卡格式示例-暴躁龙女皇.md`](模块化卡格式示例-暴躁龙女皇.md) | 保留的龙女皇原文与历史参考 |
| [`steam-tide-full-card.md`](steam-tide-full-card.md) | 保留的 Steam Tide 原文与历史参考 |

两份 Markdown 在原路径保存历史原文。直接创作流程与字段约定见[写卡技能入口](https://github.com/a86582751/dsh-nexttavern/blob/main/preset/skills/roleplay-card-authoring/SKILL.md)。

两张卡已有明确作者栏目，无需附加 `classification`。社区转换的可选顶层分类保存实际 `/data/...` 原文坐标，高级人物视图由程序派生。普通作者正文、当前作者扩展和归档各有独立职责。人物私有记忆、数值提交和 ordinary 变量的运行期记录由运行时 owner 保存。

## 龙女皇：原文归档与字段映射

这张卡让作者可以追溯原始 Markdown，同时在 Native 卡中演示数据、世界书、可选 Ruby 分析与只读展示：

- `/archive/referenceSource` 保存源文件名、字节编码、Base64 原文、字节长度和 SHA-256；原文没有被改写。`/archive/referenceSource/ranges` 保存逐段映射。每项的 `pointer` 指向卡内承载文字的字段，`kind: "primary"` 范围覆盖完整原文，`kind: "reference"` 范围标出引用内容；行号、UTF-16 与字节偏移用于定位对应片段。
- `/data/authorNotes/originalActionAndModelAdvice` 单独保存原稿中的行动与模型建议；`/data/authorNotes/nativeDemo` 说明新增的 Native 示范。两者与开场目录分开，避免把旧建议当作默认开场内容。
- `/data/character_book/entries/0` 是禁用的 `[InitVar]` 纯数据入口，提供根案卷的初始值；`/data/worldbook/9/content` 使用 EJS 展示已提交的 `stat_data.案卷`。
- `/data/extensions/tavern_helper/scripts/1` 用 Zod 声明案卷数组的元素类型。`[InitVar]` 仍负责初值，`z.array(z.string())` 让作者能在后续回合继续追加军情和记录。
- `/data/character_book/entries/1` 是禁用的 Ruby 指令；对应 `/data/extensions/RubyAnalyzer/presets/0/tasks/0` 默认关闭，启用额外分析并满足关键词条件时才整理军情，不回写数值。
- `/data/extensions/tavern_helper/scripts/0/content` 启动时在共享阅读场景挂载隐藏的同源展示 iframe，并注册「查看战局案卷」按钮。点击按钮显示面板；子页面通过 `frameElement` 使用当前脚本提供的 Tavern Helper API。面板可收起，支持 Escape，并在 `pagehide` 时清理。它只读展示案卷，不负责生成 Story 或写入数值。

龙女皇只声明作者数据和脚本。数值、EJS 与作者页面由当前 Combined／Native 运行时处理。

## Steam Tide：功能组合示例

这张卡把港口设定、角色边界、状态、世界书和前端展示组合成教学用样例：

- `/data/cards/0` 是玩家角色“归港修复师”，包含角色定位与港口场景上下文；`/data/cards/1` 到 `/data/cards/3` 是三名 NPC 及各自的知识边界。
- `/data/character_book/entries` 包含 22 条世界书入口；第 0 条是 `[InitVar]`，承载初始港口状态。扫描深度、预算与递归策略由会话 owner 提供，不由世界书根部的额外声明设置。
- `/data/character_book/entries/19`（条目 ID 60）与 `/data/character_book/entries/20`（条目 ID 61）使用同一 `steam_market_rumor` 组，演示两条市场闲谈互斥；`/data/character_book/entries/21`（条目 ID 62）演示带持续与冷却字段的临时巡港告示。
- `/data/rules/core` 中的 `{{outlet::steam_tide_watch}}` 消费世界书“值班台出口”条目；简报脚本另在生成事件中注入一次性聊天提示。
- `/data/extensions/tavern_helper/scripts/0` 提供固定 loader，`/data/extensions/tavern_helper/scripts/1` 放置 Zod schema，`/data/extensions/tavern_helper/scripts/2/data/html` 在脚本启动时挂载到共享阅读场景的隐藏同源 iframe。点击「查看港口值班台」显示面板；iframe 通过 `frameElement` 取得当前脚本 API，支持收起、Escape 和 `pagehide` 清理。`/data/extensions/tavern_helper/scripts/3` 提供值班简报 Prompt hook。
- `/data/extensions/regex_scripts` 有两条展示正则，可对照 `/data/extensions/tavern_helper/scripts/2/data/html` 查看呈现与 Native 状态的分工。
- `/data/extensions/RubyAnalyzer/presets/0/tasks/0` 是可选分析任务，默认 `enabled: false`、`keywordScanEnabled: false`；启用时按 `cyclePositions: [8]` 每八个 assistant 位置运行一次，不经过关键词筛选。

1.2 值班台使用 `await getWorldbook(name)` 读取当前主书，创建与删除回执分别读取 `new_entries` 和 `deleted_entries`。人工校准使用同次读取的完整数值与 `expected`，确认 ACK 后更新提示。顶层分类和普通变量都不会授予数值写权限。

可在卡内查看世界书关键词、次关键词、递归、插入位置与 outlet，EJS 的 `getvar`、`getwi` 和 `activateWI`，以及 MVU 数值更新、前端事件与人工电荷校准。EJS 的 `getvar('stat_data.案卷.地点')` 默认从合并 cache 读取当前已捕获的 MVU 数值。`local`／`chat` 对应聊天作用域，可能缺少当前消息的值。值班台的 `author.log` 属于普通聊天变量，使用 `getVariables({type:'chat'})` 读取，并以 `insertOrAssignVariables` 追加写入。日志采用 `schemaVersion: 1` 的 `entries` 数组，累计观察与顾问对话。个人笔记可按所有权增删。确定性状态和展示流程不调用模型，独立顾问由受信点击触发，每次受信点击对应一次模型请求。

## 如何试用两张卡

上传对应的 `.native.json` 文件，选择开场，在酒馆阅读器的正文末尾找到作者按钮。两张卡都在打开面板时读取最新状态，关闭后暂停重绘。

- **龙女皇**　点击“查看战局案卷”，先核对地点和计数。让角色确认并登记一份战报，再核对计数和军情记录。继续登记第二份，看两条记录是否同时保留。下一轮的 EJS 文本读取上轮已提交的结果。
- **Steam Tide**　点击“查看港口值班台”，手动校准电荷，记录一条观察，添加一条个人笔记。收起并重开面板，核对数值和日志。只删除自己创建的笔记。独立顾问会调用模型，默认关闭的 Ruby 分析不影响这些操作。

上传原件可用于逐字节比对。导出当前原生卡再导入新会话时，使用作者设定的初值，原会话的电荷、剧情和私有日志仍留在原存档。
