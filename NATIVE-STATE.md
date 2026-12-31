# NextTavern 原生状态系统：MVU 兼容与 Ruby 分析

本文说明 **0.3 开发线的状态机制**，供卡作者设计初值、更新规则和可选分析。可玩开发版已验证追加样本中适用的开场初值、首轮结算与冷读。具体模型、卡片和恢复范围见[开发日志](DEVELOPMENT-0.3.md)，卡文件结构见[原生卡格式](NATIVE-CARD-FORMAT.md)。

**English summary.** Choose an opening and check its initial values in **Game Values**. A Story may propose a numerical update. Reader and original-manuscript export omit the protocol block only after the matching message version settles. When a reply shows **Numerical update unsettled**, expand its diagnostic and check the current worldline. A Ruby result becomes material for later Stories through its configured worldbook entry.

快速查阅：[设计定位](#设计定位原生运行机制兼容社区协议与作者能力) · [完整初值卡](#2-给-native-12-卡加入初值) · [回合更新](#3-一回合如何提交数值) · [Schema 与 EJS](#4-schemaejs-与纯数据路径的边界) · [世界线与编辑](#5-世界线编辑重生成与手动修改) · [Ruby 分析](#6-ruby按周期产生分析材料)

## 设计定位：原生运行机制，兼容社区协议与作者能力

**NextTavern 自己管理数值状态和分析任务；社区 MVU／RUBY 是这些原生机制的兼容入口。** 对卡作者来说，可以直接创作原生卡，也可以把已有社区卡的初值、更新协议、Schema 和分析配置接入受支持的执行链。

这里所说的“原生状态机”，指的是 NextTavern 掌握状态如何从初值推进到当前值，以及任务怎样调度、完成、取消、恢复和发布。数值内容是作者定义的 JSON；不要求每张卡写一张固定的有限状态转移表。实现上分为两个协作系统：

| 系统 | NextTavern 原生负责 | 兼容社区的部分 | 最终产物 |
| --- | --- | --- | --- |
| 数值状态系统 | 初始状态、回合基线、候选计算、提交记录、手动修改、世界线继承及版本恢复 | `[InitVar]`、`UpdateVariable`、JSONPatch、受支持的旧式命令、Schema 和作者事件能力 | 当前世界线已提交的结构化状态 |
| Ruby 分析任务系统 | 周期和增量窗口、任务身份、模型执行、取消／重试、结果发布与分支继承 | `RubyAnalyzer` 中受支持的任务、提示、关键词及输出配置 | 分析文本和可供后继剧情使用的聊天世界书材料 |

因此，Ruby 与数值系统有各自的状态和生命周期。Ruby 写出“来客已经疲惫”的分析，不会直接把 `角色.体力` 改成 0；分析先成为后继剧情的材料，真正的数值变化仍需经过数值更新与提交链。

### 代码中的职责边界

1. **作者资料决定输入。** 来源模块读取当前卡、所选开场和世界线，将纯数据初值或 Schema 作者程序交给对应执行器。
2. **计算只产生候选。** 纯数据 reducer 解析更新并计算新值，本身不写存档。正文完成后，原生完成流程把候选与本轮基线、实际正文版本联系起来。
3. **原生提交决定生效。** 状态模块保存版本化事件、当前状态头和提交结果；只有提交后的值进入下一轮。分支与恢复沿真实切点和既有记录处理，不让浏览器显示或一段新解析出的文本自行成为权威状态。
4. **分析有独立任务身份。** Ruby 调度器只确定哪些任务到期；原生任务系统负责模型执行和完成记录。成功结果经发布后，才作为世界书材料提供给后继剧情。

对应实现可从[数值提交](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-mvu-state.ts)、[正文完成协调](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-mvu-story.ts)、[世界线状态派生](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-mvu-derived.ts)、[Ruby 生命周期](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-ruby-owner.ts)及[原生任务调用](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-task-host.ts)核对。

### 兼容不只涉及标签解析

纯数据卡由 NextTavern 的确定性实现处理，无需加载社区 MVU 插件。已识别的固定 MVU loader 声明会映射到原生状态能力，原 loader 源码保留在来源中；它与真正需要执行的 Schema 作者脚本分别处理。

Schema 作者脚本中受支持的默认值、转换、校验和回调仍会在隔离执行器中运行，再将结果交回原生生命周期。因此这里的兼容覆盖**数据、协议及部分作者行为**，同时有明确的版本和 API 范围。它既不是完整搬运某个社区插件，也不能简化成只替换几种文本标签。作者仍需为作品依赖的具体能力选择正确入口。

## 1. 先分清三种“状态”

| 内容 | 保存什么 | 谁使它生效 |
| --- | --- | --- |
| 原生数值状态（MVU 兼容） | 角色、物品、位置、时间等 JSON 数据，字符串和开关也属于数值状态 | 初始化、更新执行器和原生持久提交链 |
| 状态栏／决策卡 | 面向玩家的叙事展示与建议 | 对应状态／决策任务和界面 |
| Ruby 分析 | 作者配置的分析文本，以及由结果形成的聊天世界书材料 | Ruby 调度、模型任务和发布链 |

正文说“守塔人恢复了体力”，不会直接修改 JSON。刷新状态栏也不会提交数值。只有更新候选被执行、接受并提交后，数值面板和后继剧情才读取新值。

在主线中询问预设或缓存时，如果助手调用了诊断工具并正常回答，且本轮没有提交剧情，数值会停留在上一次剧情结束时。重新打开存档，或在下一条剧情上点重生成，都使用这个起点。每条世界线独立保存后续更新。

卡中的 `data.status.text` 是作者状态设定，`data.character_book`／开场中的初值是新游戏的起点；两者都不是已经游玩的实时存档。导出当前原生卡保存作者设定，不应据此期待把整条世界线的数值历史搬到另一台机器。

## 2. 给 Native 1.2 卡加入初值

最小纯数据路径不要求安装远程 MVU 脚本。把初值放在 **`data.character_book.entries` 的 `[InitVar]` 条目**，把玩法规则放在唯一作者正文 `data.rules`。下面是 Native 1.2 初值示例，可保存为 `雾港灯塔.json`；本次新格式的完整导入和运行验证范围见[开发日志](DEVELOPMENT-0.3.md)：

```json
{
  "spec": "nexttavern_card",
  "spec_version": "1.2",
  "data": {
    "name": "雾港灯塔",
    "cards": [
      {"characterId": "visitor", "name": "来客", "kind": "user", "content": "玩家扮演来到雾港灯塔的来客。"},
      {"characterId": "keeper", "name": "守塔人", "kind": "npc", "content": "守塔人维护雾港灯塔，愿意陪玩家检查灯室。"}
    ],
    "worldbook": [],
    "rules": {
      "core": "玩家明确完成一次登塔行动时，角色.体力减少1；完整休息一次恢复2。没有发生行动时保持数值，不替玩家决定行动。"
    },
    "character_book": {
      "name": "雾港灯塔初值",
      "entries": [
        {
          "id": 1,
          "comment": "[InitVar] 游戏初值",
          "keys": [],
          "enabled": false,
          "insertion_order": 100,
          "content": "{\"角色\":{\"体力\":10,\"背包\":[\"提灯\"]},\"世界\":{\"地点\":\"灯塔门口\"}}"
        }
      ]
    },
    "opening": {
      "text": "雾港灯塔的门打开了。守塔人提起灯：要先登塔，还是在门厅休息？",
      "materialization": "materialized"
    }
  },
  "archive": {}
}
```

本例的 `角色.体力` 和 `角色.背包` 属于来客（玩家），预期初值为体力 10，背包有“提灯”。这里 `enabled:false` 是有意的：初值读取按条目的 `comment` 查找 `[InitVar]`，不以普通世界书的启用开关过滤；这样初值可以参与初始化，又不作为普通常驻世界书反复注入剧情。将这个条目放进 `data.worldbook` 的普通作者行，或只把它命名为“初始数值”，不等于建立相同初始化来源。

当前有效数值进入 Story 时，系统会附上完整 JSON 基线和更新协议说明。作者只需写清楚“什么剧情导致什么变化”，无需把整段更新标签复制到纯数据卡的规则里。初值导入成功仍需检查一次实际行动：向模型明确提出登塔，正常结果应给出减少体力的候选，提交后面板为 9；模型没有输出候选时，程序不会从叙事含义猜算减法。

### 初值字段与格式

| 字段／位置 | 当前含义 |
| --- | --- |
| `character_book.entries[*].comment` | 含 `[InitVar]`，大小写不敏感；参与初值读取 |
| `content` | JSON 对象文本；也有独立的 YAML 1.2 JSON 数据路径，不是 JavaScript |
| `enabled` | 普通世界书准入开关；不用于关闭已标记的 InitVar 数据读取 |
| `opening.text` 或目录项的 `rawText` | 可在模板开场中声明 `<InitVar>…</InitVar>`，仅对应实际选择的开场 |
| `opening.materialization` | `template` 是待处理作者模板；`materialized` 是已物化正文，不再扫描其 InitVar 来重新初始化 |

纯数据根必须是对象，例如 `{"角色":{"体力":10}}`；数组、单个数字不是可用根。JSON 使用双引号，不接受注释、尾逗号或把坏 JSON 自动改当 YAML。YAML 路径处理可转换为有限 JSON 的数据，不接受任意 YAML 对象标签或执行代码。初值数据受 1 MiB、32 层、32,000 节点、单数组 4,096 项等限额约束，数值必须有限且绝对值不超过 `Number.MAX_SAFE_INTEGER`。

初值中的 `{{user}}`、`{{char}}`、`{{user_gender}}` 只有在实际来源提供相应身份绑定时才可展开；这不是通用预设宏或 EJS 环境。`$schema`、`$default`、作者回调等不能塞入纯数据初值，期待它们在该路径执行。

### 合并与开场优先级

原生纯数据来源当前限定为卡内嵌的主 `character_book`，不能把全局／附加世界书当作已经接通的初始化输入。底层计算器支持的书顺序并不等于 Native 导入已经公开这些绑定。

1. 同一主世界书中，多个 `[InitVar]` 条目按来源顺序合并；对象递归合并，后条目的标量和数组替换前值。
2. 既有书基线保留自己的顶层值；已初始化书不会因为界面刷新再读一次。新卡的新游戏通常从空基线开始。
3. 如果**所选模板开场**含 InitVar，开场中的多个块先合并，然后**整份替换主书的初值**。不是仅覆盖开场写出的几个叶子字段。

例如，把下面的 **`data.opening` 替换片段**用于上面的卡，新游戏会从体力 6 开始；主书中的背包和地点不会自动补回，因而片段明确重新写全需要的字段：

```json
{
  "opening": {
    "text": "你已经登上灯室。\n<InitVar>{\"角色\":{\"体力\":6,\"背包\":[\"提灯\"]},\"世界\":{\"地点\":\"灯室\"}}</InitVar>",
    "materialization": "template"
  }
}
```

这是 `data` 内部片段，不是另一份完整卡。候选开场分别计算初值，实际正文和数值必须来自同一个被选中的开场。已经开玩的会话不会因为改了卡文件，自动变成“用新初值重开”。

## 3. 一回合如何提交数值

| 阶段 | 实际工作 | 作者可观察结果 |
| --- | --- | --- |
| 准备 | 读取当前世界线已提交的 JSON，冻结本轮基线；附加更新协议与玩法规则 | 模型看到当前值，而非只看卡里的初值 |
| Story | 模型写正文，并在需要变化时输出一个更新候选块 | 流式显示仍是候选，尚不等于提交 |
| 执行 | 正文完成后解析候选，按相应协议计算；Schema 卡另走其作者执行链 | 无更新、接受或具体拒绝原因 |
| 发布 | 核对本轮实际正文、来源、基线和执行身份，追加状态记录 | 面板出现新值／新版本，后继请求可用 |

开场同样需要实际正文先被 Native 历史提交，再发布与之对应的初值。失败正文、未选中的候选、过期生成结果不会仅因含有更新标签就成为有效状态。没有候选意味着保持当前值，不是请求另一个模型替作者推导更新。

### 推荐：JSONPatch

下面是**模型回复末尾片段**，用于初值已经是体力 10 的那一回合；不是卡 JSON，也不是要在聊天里执行的命令：

```text
守塔人带你登上灯室，你停下脚步喘了口气。
<UpdateVariable>
<JSONPatch>
[{"op":"replace","path":"/角色/体力","value":9}]
</JSONPatch>
</UpdateVariable>
```

接受后体力为 9。路径相对于状态对象，不带 `/stat_data` 前缀；`stat_data` 是部分作者 API 的数据包装名。

#### 纯数据 V2 操作

| 操作 | 数据语义 |
| --- | --- |
| `test` | 比较目标与 `value`，不相等则失败 |
| `replace` | 替换已存在的目标 |
| `add` | 向对象写 key，或向数组插入；父路径必须存在；数组 `-` 表示末尾 |
| `remove` | 删除已存在的目标；不支持删除根 |
| `copy`／`move` | 从 `from` 复制／移动到 `path`；不是执行表达式 |
| v2 的 `delta` | 数字增量，例如 `{"op":"delta","path":"/角色/体力","value":-1}` |
| v2 的 `insert` | 容器插入，最后一个路径段是 key／数组位置；不等同 RFC 的 `add` |

此表描述纯数据路径的 JSONPatch 与 v2 扩展。`path`／`from` 是严格 JSON Pointer：`~0` 表示 `~`，`~1` 表示 `/`。数组索引随前序操作变化。每个更新块和 JSON 载荷最多 65,536 字节，最多 64 操作，路径最多 32 层；结果仍须满足有限 JSON 数据合同。

#### 结构化 MVU 的可用操作

结构化 MVU 卡可使用 `replace`、`delta`、`add`／`insert` 和 `remove`。不要提交 `move`，Zod 管理的变量遇到它会拒绝整批更新，其他结构化模式也不会执行移动。`test` 和 `copy` 会被跳过。需要核对前值时，使用本轮提供的 `values`。

### v2：旧式字面量命令

下面是和上例**二选一**的模型回复片段。在体力 10、背包已有“提灯”的基线上，接受后体力为 9，背包增加“绳索”：

```text
<UpdateVariable>
_.add('角色.体力', -1);
_.insert('角色.背包', '绳索');
</UpdateVariable>
```

| 命令 | 支持的含义 |
| --- | --- |
| `_.set(path, value)`／`_.set(path, old, value)` | 写最后一个参数；三参数形式**不比较** `old`，需要比较请用 JSONPatch `test` |
| `_.add(path, delta)` | 现有数字加上数字增量；结果按十二位有效数字舍入 |
| `_.insert`／`_.assign` | 一个值时向数组追加或合并对象；key/index 加 value 时插入容器 |
| `_.delete`／`_.remove`／`_.unset` | 无选择器时删除路径；也可按数组索引／值、对象字面 key 删除 |

路径可用 `角色.体力` 或 `角色['体力']`，目标及所需父路径必须存在。`set` 对 `[值,"说明"]` 的二项数组可仅替换首项并保留说明（首项不能是数组）；`add` 可更新首项为数字的这种包装。建议新卡直接使用清晰的 JSON 值，避免让同形数组同时承担多种含义。

这些命令由有限字面量解析器解释，必须以分号结尾。字符串可用单／双引号或不含插值的反引号；不支持函数调用参数、表达式、`${…}`、`Date`、`undefined`、文本形式 `_.move`、按对象枚举位置的数字删除或隐式创建缺失路径。不要混用 JSONPatch 数组和旧式命令，也不要输出多个／嵌套的 UpdateVariable。可选 `<Analyze>…</Analyze>` 只作为块内分析文本，不获得执行能力。

纯数据 v1／v2 批次均不会发布半份结果；v2 明确采用 `atomic-refusal`。历史记录按其原协议解释，新协议的支持项不会反过来改变旧记录的含义。

## 4. Schema、EJS 与纯数据路径的边界

纯数据初值负责存值，不运行作者程序。**EJS 与纯数据 InitVar 可以在同一张 Native 卡内使用，无需增加 Schema**：普通人物／规则等作者内容由模板链处理，初值仍由程序按原始 JSON／YAML 计算。整卡会使用相应的 prompt-program 来源路径，不能把它仍描述成仅走旧纯数据来源。初值数据载荷自身不接受 EJS 或 `registerMvuSchema(...)`；也不要把上面的模型回复更新块原样贴到 `rules.core`，将协议输出混成作者规则。

如果卡还启用了 `data.extensions.tavern_helper.scripts`，组合执行链将真正的 Schema／固定数值 loader 交给数值 owner，把普通 helper 原始模块交给浏览器原生环境；generation hook 使用脚本实际注册的回调。禁用源码只保存不执行，已登记而不可用的外部插件会单独报告。需要原生数值的 helper 仍使用同一数值 owner，不再建立第二套变量框架；作者不必填写内部 profile、编译器版本或运行身份。编译成功、数值已就绪与界面实际挂载分别观察。

Schema 卡由受维护的作者脚本来源、编译器、固定依赖映射和隔离执行器共同处理。初值之后可应用作者 Schema 的默认值、转换和校验；Story 更新经过 `command-parsed`、`commands-parsed`、`update-ended` 阶段，手动改值有 `manual-replacement` 阶段。模型输出仍是数据候选，Schema 不把模型正文当任意程序执行。

下面是**Schema 作者脚本正文片段**，用于解释体力约束，不是可独立上传的卡；需由实际卡的作者脚本来源接入，且执行环境提供 `z` 与 `registerMvuSchema`：

```javascript
registerMvuSchema(z.object({
  角色: z.object({
    体力: z.number().min(0).max(10),
    背包: z.array(z.string())
  }),
  世界: z.object({地点: z.string()})
}));
```

例如，手动保存体力 11 会被这条规则拒绝。若希望体力上限自动截断，作者应编写对应转换规则。请在实际进入请求的规则或世界书中写明枚举、字段类型、范围和更新条件。Schema 负责校验，规则不会自动完整写入模型上下文。已识别的固定 helper 和 Schema 导入由原生映射处理，不会因此下载并运行任意远程模块。

若要让一条记录在后续回合继续增加，请在 Schema 脚本中声明元素类型，例如 `z.array(z.string())`。只给 InitVar 一个空数组，运行时推断的结构可能不允许追加。空数组不会告诉模型元素类型。请在生效的更新规则中写明每个元素的结构，例如“证据用一句文字合写事实与来源，每次追加一个字符串”。可参照[龙女皇示例](https://github.com/a86582751/dsh-nexttavern/blob/main/preset/reference/README.md)里的军情记录。

**当前开发线的新 Schema 程序**先应用整组操作，再按注册顺序解析最终状态。这样，分三次写入年、月、日也能作为一个日期接受校验。若某项把对象写进只允许字符串的数组，整批更新会被拒绝。已有数值保留，历史详情可在「状态机」的游戏数值面板展开查看。若更新写在剧情里，可更正该回复后保存。旧档按对应执行版本解释。

作者页面用 EJS 默认缓存读取 `stat_data` 时，尚未发布新值的空楼层可显示此前已选版本的数值。明确指定消息的查询仍只反映该楼层自身的值。显示旧值不会产生新的数值记录或赋予写入权限。

### 读取当前数值的 EJS 片段

在作者模板里用默认的合并视图读取本次已捕获的数值。`local` 对应聊天作用域，其中可能没有当前消息上的值。

```ejs
来客当前体力：<%= getvar('stat_data.角色.体力') %>
<% if (getvar('stat_data.角色.体力') <= 2) { %>
来客需要休息。
<% } %>
```

体力为 9 时输出“来客当前体力：9”，不会输出休息提醒。它是**普通作者内容中的模板片段**，可以与第 2 节初值同卡使用，但不能写进 InitVar 数据载荷。模板读冻结的当前作用域，不是每调用一次就读取实时数据库；读取不修改数值。

`getvar('键', {scope:'local', defaults:0})` 的默认值只用于该键缺失；作用域本身不可用会报错，不会借另一条世界线的值补齐。`initial` 也不是 InitVar 的别名。完整标签、变量作用域、`getwi`、激活与提示注入、执行时机及限制见[原生卡 EJS 作者章节](NATIVE-CARD-FORMAT.md#8-ejs-作者模板动态文本与世界书联动)。模板可以读取已提交值并影响提示文本；持久数值的权威仍属于更新与提交链。

预设的 `{{getvar::…}}` 是另一套宏变量语法，不能拿它读取 MVU 路径，详见[预设手册](COMMUNITY-PRESETS.md#5-宏变量世界书与历史的组装)。

### 浏览器页面读取与修改数值

页面里的 `getVariables()` 读取普通聊天变量；script／message scope 按实际脚本和消息选择。普通变量写入不等于数值提交。MVU 兼容页面可用 `Mvu.getMvuData({type:'chat'})` 读取包含 `stat_data` 的数据，修改其中数值后 `await Mvu.replaceMvuData(data, {type:'chat'})`；同次读取的其他 envelope 字段应保持原值，失败会抛错。历史消息可读，不代表任意旧消息仍可写。

原生页面也可用同步的 `nextTavern.getNumericalState()` 读取当前状态。只有 `ready`／`schema-ready` 且 `canEdit` 时，才用完整 `values` 配套本次 `expected` 调用 `await nextTavern.replaceNumericalValues(values, expected)` 并检查实际成功回执。页面广播、旧截图或普通变量副本不能替代本次读依据。对应 SDK 见 [author-native-mvu-sdk.ts](https://github.com/a86582751/dsh-nexttavern/blob/main/src/ui/author-native-mvu-sdk.ts)。

### 对话变量与消息变量

消息范围的写入只作用于选中的消息，不会自动把消息里的变量发布到对话变量。Story 是否同步到对话变量由卡片的“更新到聊天变量”设置决定；关闭时 Story 不改对话变量。数值面板展示当前已保存的数值状态。空对话首次通过面板明确保存时，只建立 MVU 所需的状态信息，不复制任意消息字段。

状态栏可以用 `getVariables({type:'message', message_id})` 读取这一楼的变量。读取和显示不需要先调用 `updateVariablesWith` 写回原值。确实要修改时，请等待更新完成再进行依赖它的下一步。已有变量的同值回填不会覆盖其他页面的编辑。即使数值已经显示，首次创建普通消息变量仍须等到保存成功。

普通卡的开场进入剧情归档后，作者页面仍按选中世界线的原始楼号读取消息和变量。不要把阅读区当前能看到的第一条消息当作第 0 楼。加载更早的消息可以查看原文，已经移出编辑窗口的原文保持只读。

Reader 保存某一楼的普通变量时，单独新增的后台任务记录不会使这次保存失效。保存成功但页面没收到回执时，原操作可以找回结果。切换消息版本、收到新消息，或另一页面已经改了这份变量时，旧页面不能覆盖新数据。请刷新后读取当前值再编辑。对话变量和数值修改仍按各自的版本判断。

## 5. 世界线、编辑、重生成与手动修改

| 操作 | 对状态的含义 |
| --- | --- |
| 从历史切点创建世界线 | 继承切点所对应的状态和来源；父线后来的更新不覆盖子线，子线也不回写父线 |
| 从更早位置重生成 | 使用该真实切点的有效基线；旧候选不能与新正文拼接 |
| 编辑已经提交的正文 | 原数值依赖的消息版本可能失效；按界面提示从编辑影响之前重生成 |
| 修改卡资料／Schema | 来源发生变化，旧派生结果不能当作新来源已执行；核对来源并重新载入相应流程 |
| 打开／刷新数值面板 | 读取当前提交结果，不重跑 InitVar 或更新块 |
| 在面板保存数值 | 单独的手动提交；Schema 卡按角色规则处理，保存不等于编辑卡初值 |

开发线的作者 Helper／Reader 接口也支持单目标历史正文编辑。先读取实际消息，再通过 `setChatMessages` 提交单条 `message` 更改；来源或消息版本冲突会拒绝，不把它自动变成另一条消息。正文没有变化时不新增历史事件；普通正文与变量混写、多目标批次会拒绝，开场 `swipes` 则沿独立的开场选页流程处理。这与编辑后重发、重生成和手工修改数值是不同动作，提交正文自身不会生成一条 Story。

回应丢失时先确认原操作；确认读取已提交的历史事实，重试仍需要当前页面与来源权限。旧页面失效不抹去已提交结果，也不授权它继续写入。多个变量作用域不承诺原子回滚；保存状态不确定时，应沿原操作恢复，不能通过另造操作身份重复提交。

在状态栏找到“**游戏数值**”，可编辑字段或展开“高级：完整数值 JSON”，再点“保存数值”。回合进行中、来源变化或正文编辑影响未确认时，面板会禁止保存并解释原因。其他操作改变了基线时，用“载入最新值并比较草稿”合并；回应丢失时用“重试上次保存”，它保留同一次保存身份，不会另做一次数值操作。

Reader 和小说原稿根据当前消息版本与实际结算结果处理协议块。结算成功且来源吻合时，正文省略对应的更新块，原始消息仍可用于追查。Reader 若显示「数值更新未结算」，展开对应诊断，再查看当前世界线的「游戏数值」、操作路径与规则。显示正则只改渲染结果，数值以状态提交为准。正常重开、取消和进程中断分别按各自恢复结果核对。

## 6. Ruby：按周期产生分析材料

这里的 Ruby 兼容入口读取 `data.extensions.RubyAnalyzer` 中的社区分析配置，交给 NextTavern 原生任务系统运行；不是 Ruby 编程语言，也不是 HTML `<ruby>` 注音。它与数值更新分开：分析输出是后继剧情可消费的材料，不自动取得修改数值的权限。

### 配置落点和常用字段

| 字段 | 当前作用 |
| --- | --- |
| `activePresetId`／`presets[*].id` | 选择活动分析方案；找不到指定 ID 时取第一项 |
| `tasks[*].id`、`enabled`、`displayName` | 任务身份、启用和界面名称；作者应保持 ID 唯一稳定 |
| `cyclePositions` | 周期位置，可为正整数数组或逗号字符串；别名 `cyclePosition`、`triggerFloor` 也可读取 |
| `promptKey` | 在角色世界书优先、聊天世界书次之查找的任务指令 key |
| `outputKey`／`outputVarName` | 有 `outputKey` 则发布聊天世界书条目，否则保存为 owner output；变量名默认 `task_ID_Output` |
| `keywordScanEnabled`／`keywordScanKeywords` | 对增量文本做不区分大小写的包含匹配；关键词可为数组或逗号字符串 |
| `referencePool`／`useReferences` | 将真实世界书 key 映射成模板变量；引用读取优先聊天世界书 |
| `useOutputs` | 读取指定任务输出变量对应的世界书材料 |
| `outputConstant`、`outputDisable`、`extraKeys` | 输出条目的常驻、禁用及逗号分隔附加 key |
| `position`、`depth`、`order` | 输出条目的注入位置和顺序；`depth` 在位置 4 的深度注入时使用 |
| `selective`、`selectiveKeysEnabled`、`selectiveKeys`、`noRecursion` | `selectiveKeysEnabled:true` 才采用 `selectiveKeys` 数组；输出的次级关键词还需 `selective:true`，不绕过正常世界书准入 |
| `presets[*].startupTask` | 可选开局分析，显式启用并遵循自己的周期位置；同轮到期时先于普通任务执行，结果发布后才供后续任务引用，名称不表示只运行一次 |
| `jailbreak.items` | 真实作者消息数组，含 `content`、`role`、`enabled`、`position`；位置为 `beforeUser`／`afterUser`／`tail` |

以下是**`data.extensions` 内部配置片段**，并非完整 Native 卡；还必须提供 key 为“灯塔分析指令”的实际世界书条目，内容例如“依据 {{recentMessages}}，只列出本次新确认的灯塔故障。”：

```json
{
  "RubyAnalyzer": {
    "activePresetId": "lighthouse",
    "jailbreak": {
      "items": [
        {"id": "author-system", "enabled": true, "position": "beforeUser", "role": "system", "content": "只整理已发生的剧情事实，不替玩家推进故事。"}
      ]
    },
    "presets": [
      {
        "id": "lighthouse",
        "tasks": [
          {"id": 1, "enabled": true, "displayName": "灯塔故障记录", "cyclePositions": [2], "promptKey": "灯塔分析指令", "outputKey": "灯塔故障记录", "outputVarName": "task_1_Output", "keywordScanEnabled": true, "keywordScanKeywords": ["灯室", "故障"], "outputConstant": true}
        ]
      }
    ]
  }
}
```

这段配置只演示静态任务子集；应与卡的实际世界书查找来源一起接入和测试。Native 作者资料的普通 `worldbook` 行与社区 `character_book.entries` 有不同格式，不能仅把 `promptKey` 当作作者行的展示名称便保证能找到。

### 真正的调度顺序

1. 初次接入采用当前规范助手回复数作为基线，**包含开场**，不补跑之前的任务。管理消息、失败正文和未选候选不计作规范新剧情。
2. 周期长度取所有启用任务的 `cyclePositions` 最大值。第 `n` 个助手回复的位置为 `((n-1) % 周期长度) + 1`。上例长度为 2，因此位置 2 到期，而非“启用后每两条必定立即执行”。
3. 到期任务按开局分析在前、普通任务配置顺序在后串行处理。后面的任务可以引用前面已经成功发布的输出；失败结果不会被当作新输出。每个任务读取自己上次成功发布书签之后的文本，最多最近 20 个助手回复及相伴玩家消息。默认尝试提取 `content/maintext/text/body/message` 正文，移除 statusblock、options、other、thinking 和 HTML 注释。
4. 无新文本则 `no-new-text`；启用关键词扫描而无匹配则 `keyword-miss`。这两种跳过均不调用模型，也不推进成功发布书签。
5. 找到真实指令、作者消息和引用后生成输入。正文最多保留 200,000 字符；使用 `{{recentMessages}}`、`{{CHAR_NAME}}` 和声明的引用／输出变量进行替换。
6. 模型任务成功且结果仍对应当前执行身份后发布；小于 2 个字符的结果拒绝。成功发布才推进该任务书签，后继 Story 经实际材料组装消费输出。

`startupTask` 已接入上述调度。外部 `summaryProvider` 的 `littlewhitebox/shujuku/yuzuki/baibaibook` 在本宿主缺席时，使用当前可用的原始剧情文本，配置记录标为 `unavailable-raw-text`。`director.enabled` 继续给出具体能力诊断。生产任务通过作者提供的 `jailbreak.items` 组织消息，自定义正文标签和模板变量名按受支持配置读取。

`gen.enabled:true` 时，`temperature` 和正整数 `max_tokens` 分别进入该次分析请求的温度与输出上限。温度范围为 0–2，`0` 有效。参数随任务输入冻结，显式重试沿用原值，面板显示当前卡片分析参数。只写启用位时使用原生任务设置。有效的 `top_p`、`top_k`、`presence_penalty`、`frequency_penalty`、卡内 `reasoning_effort` 及非整数输出上限会按具体字段报告能力限制。模型和思考强度继续由原生模型设置管理。

在设置 → “**Ruby额外分析**”查看配置状态、配置原因、轮次基线和任务。`supported-static` 表示已映射静态配置，不保证下一轮一定命中。读取／刷新只看状态；失败任务可在处理原因后显式重试。关闭额外分析会停止分析及其派生世界书注入，保留已完成记录；HTML 注音和普通显示正则不受这个开关影响。

### 作者命令：读取、手动分析与切换方案

作者页面可通过 `await triggerSlash(command)` 调用以下有限命令。成功时返回 **pipe 字符串**；拒绝或完成状态未知时 Promise 会抛错，不能把“已接受任务”当成分析已经发布。它与 EJS 的 `getwi` 是不同接口：`getwi` 按标题／UID查询模板目录，`/ruby read` 按世界书 keys 读取。

| 命令示例 | 实际结果 |
| --- | --- |
| `/ruby read key="灯塔故障记录"` | 默认读取聊天世界书；先精确 key，再包含匹配；返回去除首尾空白的正文 |
| `/ruby read book=char key="灯塔分析指令" json=true` | 读取当前主角色世界书；`book` 也可用该主书的实际名称 |
| `/ruby read key="灯塔" all=true json=true` | 返回所有匹配记录数组；精确匹配在前，不重复同一条目 |
| `/ruby read book=char key="灯塔分析指令" raw=true` | 返回捕获的原始内容，不做通常的内容解析；显式读取仍可读禁用条目，不表示将它激活 |
| `/ruby run task=1 json=true` | 手动执行启用的指定任务并等待真实结果；也可用 `tasks=1,2`，或按名称、指令 key、输出 key 等受支持标识选择 |
| `/ruby run startup`、`/ruby run all` | 执行已启用的开局分析，或依配置顺序执行全部启用任务；分析会产生实际模型用量 |
| `/ruby preset`、`/ruby preset "灯塔方案"` | 查看方案列表，或按 ID／名称选择方案；先保存当前卡的 Ruby 配置，再更新生效状态与调度基线 |
| `/ruby status` | 读取当前启用、运行、配置、轮次基线与最近任务状态 |
| `/ruby panel` | 打开原生“Ruby额外分析”面板，`/ruby open` 与 `/ruby` 使用相同入口 |
| `/ruby reload`、`/ruby reinit` | 重新武装当前方案并更新调度基线，保留同一配置已接受的阅读进度 |

`json=true` 的 read 在单条命中时返回对象，`all=true` 返回数组；无结果统一为 `[]`。记录含 `uid`、`book`、`keys`、`comment`、`content`、`disabled` 和 `constant`。普通文本的多条结果以空行、`---`、空行分隔；无匹配返回说明文字。read 不触发分析模型，也不推进任务书签。

```js
const pipe = await triggerSlash('/ruby read key="灯塔故障记录" json=true');
const record = JSON.parse(pipe);
const content = Array.isArray(record) ? '' : record.content;
```

run 的 JSON 结果提供总体 `ok`、`completed`、`failed`、逐任务 `tasks` 和 `summary`，逐任务说明成功、输出 key 或失败原因。只把成功发布的结果用于下一步；多任务可以部分成功。切换 preset 修改的是 `data.extensions.RubyAnalyzer.activePresetId` 的当前已保存作者配置，原上传文件保持原字节。当前配置、后续剧情与当前卡导出应沿这份已保存选择；来源改变或停止后的结果不能写回旧目标。保存完成但重新启用状态尚待确认时，按同一操作确认／恢复，不把未知结果当成功，也不另发一次分析来掩盖它。

## 7. 成本和问题定位

| 工作 | 新增模型请求 |
| --- | --- |
| 初值解码、纯数据更新、Schema 的确定性处理、调度、读取和显示 | 0 |
| Story 附带数值候选 | 沿原剧情请求，不新增数值审查请求 |
| 一个到期或手动选中、输入合格的 Ruby 模型任务的一次 generation | 正常 1，自动重试 0，回退 0；显式 retry 另计；开局任务也计入 |
| `/ruby read/status/panel/reload`、查看／切换 preset、保存配置与重新启用调度 | 0，显式分析由 run 或实际到期任务执行 |
| 作者程序显式生成、用户主动生成开场等 | 按该操作实际请求另计 |

额外处理会改变提示长度、等待时间和输出预算；请求数不变不代表 token 费用不变。Ruby 有多个命中任务就可能有多次额外请求，实际用量仍以任务和“使用统计”为准。

| 现象 | 先检查什么 | 正常预期 |
| --- | --- | --- |
| 没有初值／`GENESIS_UNPROVEN` | 是否经导入建立会话；InitVar 是否在主 `character_book`；是否已选有效开场；是否混入未支持作者程序 | 能确认初值后出现游戏数值，而不是从状态栏猜值 |
| 开场丢了背包字段 | 开场 InitVar 是否只写体力；是否误以为它深合并主书 | 开场替换对象应写全所需字段 |
| 正文正确，数值没变 | 是否真的输出合法更新；路径是否存在；是否有 test／Schema 拒绝；本轮是否已完成提交 | 接受后才有新面板值 |
| 「数值更新未结算」 | 展开消息诊断，核对所处世界线、消息版本和实际状态提交 | 已结算后重新读取当前状态，正文省略对应协议块 |
| `PATH_MISSING`／非法操作 | JSON Pointer、数组顺序、旧式命令路径及是否试图创建缺失父对象 | 修正下一次候选或从有效切点重生成 |
| 编辑后暂不可保存 | 正文版本与数值依赖是否已经失效 | 按提示从影响之前重生成，不用旧草稿覆盖 |
| Ruby 没运行 | enabled、周期基线、到期位置、关键词、真实指令 key、配置原因 | skipped 与 unsupported 都有具体原因，无额外模型调用 |
| Ruby 已发布但后续没引用 | 开关、outputKey、输出条目的 enabled／constant／位置／关键词和世界书预算 | 输出只有进入实际请求材料才影响 Story |

源码定位：[初始化](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/tavern-mvu-initvar.ts)、[来源策略](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-mvu-source.ts)、[Story 提示](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-author-context.ts)、[纯数据 v2](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-mvu-update-v2.ts)、[提交](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-mvu-story.ts)、[模板合同](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/tavern-template-data.mts)、[Ruby 配置](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-ruby-config.ts)、[调度](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-ruby-scheduler.ts)、[输入输出](https://github.com/a86582751/dsh-nexttavern/blob/main/src/core/roleplay-ruby-input.ts)。源码说明现有开发能力，完整用户操作与卡片兼容仍以对应版本的实际结果为准。
