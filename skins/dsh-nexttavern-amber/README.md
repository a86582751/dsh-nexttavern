# NextTavern 琥珀酒馆 · Amber Tavern skin

NextTavern 自有皮肤 `dsh-nexttavern-amber` 遵循 DSH 官方皮肤协议：`cordis.patch.yml` 登记 loader 条目，`skin.json` 提供管理器元数据，客户端 CSS 由 `bodyAttr` 限定作用域。皮肤管理器显示名为“NextTavern 琥珀酒馆”；包名与皮肤 id 保持稳定。

## 外观与发行版本

维护中的设计回归暖木与纸页的酒馆氛围：左栏使用暖纸层次，左工作区大印章改用用户提供的铜色鲸娘徽章，其他 NT 标志保留；日夜主题各有鲸娘招牌和场景插画，输入区采用信笺样式，并配有克制的铜色装饰和柔和灯光。插画以内嵌 data URL 随客户端 bundle 提供，因为宿主通过共享 combo URL 加载客户端，不能假定同目录文件会单独提供。

灯光和光尘仅在空态场景显示，`prefers-reduced-motion: reduce` 时关闭。当前开发迭代已通过指定 TypeScript 入口编译和生成，以及隔离 Harness 下的桌面/390×844 手机侧栏、设置切换、工作区菜单和输入框定点检查。Reader 作者样式和真实 Roleplay 生成没有在本轮重验；移动视图沿用宿主布局，也不代表全面的响应式重构。

官方 `0.3.0-rc.2` 插件已附带这版琥珀酒馆皮肤，包内目录为 `skins/dsh-nexttavern-amber/`。安装与更新见 [RC2 发行说明](https://github.com/a86582751/dsh-nexttavern/releases/tag/v0.3.0-rc.2)。

## 宿主钩子优先级

阅读区首先匹配稳定的类名后缀。侧栏与正文等其余钩子优先使用宿主属性。

| 用途 | 首选 | 兜底 |
| --- | --- | --- |
| 阅读滚动容器 | 含以 `_scrollBody` 结尾的类名的元素 | `[data-conversation-scroll]` |
| 场景宿主 / 相位 | 滚动容器最近的 `[data-phase]` 或 `[data-slot='conversation.session']` 祖先 | 滚动容器父元素 |
| 品牌行 / 字标 | `[data-slot='sidebar.brand.mark']`、`[data-slot='sidebar.brand.name']` | `[class*="_brandMark"]`、`[class*="_brandName"]` |
| 侧栏 | `[data-slot='sidebar'] > *` | 由 `[class*="_logoRow"]` 向上找高而窄的祖先 |
| 正文行 / 输入区 | `[data-chat-flow-kind]`、`[data-composer-seat]`、`[data-composer-card]` | — |

场景层与 body 的相位镜像使用**不同**属性（`data-nt-stage` / `data-nt-scene`）；
两者同名会让 `querySelector` 先命中 `body`，清理时也会误删。视觉改版期间须继续跟随宿主场景生命周期，
并保留侧栏官方 slot 优先定位、移动端排版以及阅读器作者 CSS 优先级。

## 与宿主的三个硬契约

这三条都不是风格问题；写错任何一条皮肤都会**静默失效**——不报错、不生效、控制台干净。

1. **注册 id 必须是包名**，不是 `cordis.patch.yml` 里的条目 id。
   `__ModuleLoader__.load({ id })` 要匹配 bundle 行里的包名（`dsh-nexttavern-amber`）；
   写条目 id（`ui-skin-nexttavern`）会让整个 roster 报
   `loaded without registering <package> via __ModuleLoader__.load`。
2. **factory 返回的 namespace 必须打上 Module 标记**：
   `Object.defineProperty(ns, Symbol.toStringTag, { value: 'Module' })`。
   少了它条目会正常加载、`apply` 永远不会被调用，也不会有任何提示。
3. **`ctx.effect` 收的是 thunk**：`ctx.effect(() => cleanup, label)`。
   cordis 会**立即调用**传入的回调并把返回值当作 disposer；直接传 `cleanup`
   等于在挂载的同一 tick 里把皮肤拆掉，表现是样式和挂载节点随即消失。

排查以上任一情况看 `window.__ntSkinTrace`：`apply` 留下的带时间戳面包屑，
即使插件已被 cordis 回滚也仍然保留。

设置面板和皮肤表面应随当前明暗主题切换；酒馆阅读模式的墨色、排版由作者 CSS 控制，皮肤不覆盖作者规则。

## 内嵌美术资源

明暗两版侧栏鲸娘招牌及四张场景插画以内嵌 data URL 随客户端 bundle 提供。客户端通过共享 combo URL 加载，因此不依赖同目录静态资源被单独服务。

## 预览

`./preview/light.png` 与 `./preview/dark.png` 是随包提供的浅色和深色预览。

![浅色主题预览](./preview/light.png)

![深色主题预览](./preview/dark.png)

## 本地安装与玩家启用

本地开发时如需直接加载这个目录，可使用官方插件命令：

```bash
dsh plugin --profile web add <此目录>
```

正式用户应按 NextTavern 官方插件包的发行说明安装和更新；不要将历史手工复制目录步骤当作通用升级流程。每次实际部署须完成目标 audit、精确备份，并留存当次文件哈希与服务健康证据。

RC2 发行安装默认关闭。RC5 开发候选中，先选 NextTavern 预设，再进入 **酒馆管理 → 用户信息 → 界面 · 内置皮肤** 切换，也可在侧栏的 **插件 → 已安装** 打开 `dsh-nexttavern-amber` 详情，从「包含的组件」切换皮肤。市场中的包开关和皮肤组件各有自己的启用状态。选择保存在当前 profile。如果页面仍显示旧样式，请刷新。整页皮肤一次只启用一个。

该皮肤没有独立上游更新仓库；更新应随 NextTavern 官方插件版本进行。
