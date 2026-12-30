# 开发与架构

## 文件地图

| 文件 | 职责 |
| --- | --- |
| `index.js` | Cordis 插件入口：动态解析 DSH 的 PTC 注册表模块；创建 `PtcToolRegistry`、三个新工具、复合 root；挂载 prompt section 与卸任清理 |
| `lib/composite-root.js` | `createCompositeRoot`：提供四个 entry 的 root，`include(source)` 转发给内层 registry；`mountPptcRoot` 安装 root 与 `tools:ptc-only`/`tools:sdk` prompt section |
| `lib/run-module-tool.js` | 从 `run_code` entry 派生 `run_module`：合并 schema，解析 module，生成 `globalThis[as] = await import(url)` 前缀后调用内层 `run_code` 的 `execute` |
| `lib/module-program.js` | 纯函数：别名派生 / 校验，程序前缀生成 |
| `lib/module-resolver.js` | 纯异步：内置模块、路径、URL、npm / 裸包解析，接 `dsh-lib-cache` |
| `lib/server-program.js` | 纯函数：路径布局、bash/pwsh 引号转义、启动命令、子进程环境 |
| `lib/server-manager.js` | `run_server` / `stop_server` 生命周期：`ctx.shell` 启动、`ctx.jobs.start/kill/wait/remove`、server 表、owner fence、卸载回收 |
| `lib/server-tools.js` | `run_server` / `stop_server` 的 ToolDefinition（参数 schema、output schema、render） |
| `client.js` | 浏览器半：向 `tool.call.toolview` 注册三个 keyed view，显示可展开源码/输出/服务器元数据，并收起折叠态子调用 |
| `lib/purpose.js` | `finalizeContent` 助手：给每次结果补 `Purpose: <description>` |
| `lib/dsh-modules.js` | 从 `DSH_INSTALL_DIR` / `resourcesPath/app.asar` 锚点用 `createRequire` 解析 `@deepseek-ai/*`，`import(file URL)` |
| `cordis.patch.yml` | bundle patch：insert 独立 `preset-pptc`（preset id `pptc`、name `PPTC`、order 4）；其 plugins 是官方 0.4.1-alpha.1 `ptc` 的快照副本（含 `tool-cua: exposedTool cua` 与只读 `tool-cordis`），只把 `tool-registry-ptc` 换成 `dsh-pptc`；**不覆盖内置 `preset-ptc`** |
| `tests/*.test.mjs` | 合成数据 / 临时目录的 node:test 单测 |

## 为什么是「复合 PTC 根」

DSH 0.3/0.4 的 `ToolsService` 每个 scope 只允许一个 root；`PtcToolRegistry` 的一个实例只暴露它自己的一个程序入口（名为 `run_code`），其余注册都变成程序内 SDK 绑定而不是可直接调用的工具。

因此 `dsh-pptc` 不再挂第二层 root（会冲突），而是：

1. 创建**一个**真正的 `PtcToolRegistry(ctx, { name: 'run_code', host: 'bound', config })`；不调用它的 `mountRoot()`（原版会把「`run_code` 是唯一直接工具」的 prompt 写死）。
2. 用它的 `run_code` entry 作为程序 transport；`run_module` 是同一 transport 的包装（生成 module 前缀，再把 `execute` 直接委托给该 entry）。
3. `run_server` / `stop_server` 是普通 Host ToolDefinition，直接注册为 root entries。
4. `createCompositeRoot({ registry, entries: [runCode, runModule, runServer, stopServer] })` 实现 `ToolRegistry` 的 `get/getAll/include`；当 `ctx.tools.setRoot(root)` 调 `root.include(serviceRegistrations)` 时，转调 `PtcToolRegistry.include(source)`，于是 SDK 绑定与 `run_code` 原本完全一致（作用域过滤、限制、step pinning、日志都还在内层）。
5. 自己安装两个 prompt section：`tools:ptc-only`（新文案，列出四个直接工具）与 `tools:sdk`（调用内层 registry 的 `renderSdk(toolStep)`）。

`PtcToolRegistry.declaredBy(toolStep)` 仍可复用：`toolStep.declarations` 里就是 root 返回的同一批 entry 对象，`run_code` 一直声明着，因此 SDK section 逻辑照旧。

### 为什么 run_module 直接调 entry.execute 可行

`createRunCodeTransport` 返回的 ToolDefinition 的 `execute(args, exec)` 是 `defineTool` 验证后的闭包，捕获了 `toolName='run_code'`、runtime、pipeline、calls 状态机。把 `exec` 原样传进去意味着：

- `stateOwner` 仍是同一个 `exec.agent` → 共享同一持久 REPL；
- `exec.toolStep` 不变 → 该 step 的 SDK 绑定 pinning 一致；
- `exec.callId/rootCallId` 不变 → dispatch 日志照旧记在 `run_module` 的调用树里；
- `run_code` 的 `projectContent` 用 `exec` 作为 WeakMap key，所以图像输出仍能找到 inspections。

代价是内层报错文案会用 `run_code` 的名字（例如 timeout 文案），不影响语义。

## 服务依赖与容错

- `inject = ['tools', 'systemPrompt', 'ptcRuntime']` 与内置 PTC root 一致；缺少时 Cordis 不激活插件。
- `ctx.get('jobs')`、`ctx.get('shell')`、`ctx.get('sandboxPolicy')`、`ctx.get('workingDirectory')`、`ctx.get('libCache')` 都是惰性 `ctx.get` 读取：
  - `run_server` / `stop_server` 没有 `ctx.jobs`（或 dsh-tool-jobs 的 controller）时给可读错误，并在 spawn 前就失败；
  - 没有 `ctx.shell` 时 `run_server` 报错；
  - 没有 `dsh-lib-cache` 时只有需要 npm/HTTP 的 `run_module` 调用报错，其余仍可用；
  - `sandboxPolicy` 有则 resolve 后显式交给 `ctx.shell.resolve(...sandboxPolicy)`；
  - `workingDirectory.ensure(exec.agent, exec.signal)` 得到会话 cwd，与 run_code 一致。

## UI 半（client.js）

- `client.js` 用 `window.__ModuleLoader__.load({ id:'@qeggs-dev/dsh-pptc', factory(require) {...} })` 的本地插件格式；React 从 `require('react')` 取，样式用 `ctx.effect` 注入一个 `<style>`。
- 返回模块 `inject: ['slots','locale','modules']`；`apply` 里 `ctx.locale.register('dsh-pptc', MESSAGES)`，然后对 `TOOL_NAMES` 每个 key 调 `ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({name:'tool.call.toolview', key, locale:'dsh-pptc'}, PptcToolView))`。
- package.json 加 `./client` export 与 `dsh.client: {platform:'web', immediately:true, inject:['@deepseek-ai/dsh-client-ui-tool']}`，让 owner slot 在客户端先载入。
- **client anchor row**：`cordis.patch.yml` 顶部 `- insert` 了一条顶层 `dsh-pptc-client-anchor`（`name: @qeggs-dev/dsh-pptc`, `config: {clientAnchor:true}`）。DSH 的 `client-modules` 只从 active Loader row 的精确包名解析 `dsh.client`，而 `preset-ptc` 的 child config 不是 Loader row，所以必须有这条顶层 row 才能把 client bundle 送进 `__DSH_BOOT__`。`apply()` 对 `clientAnchor === true` 立即 return，绝不会在 Host 根作用域二次 setRoot。
- `StartedPptcToolView` 用 slot 的 `useDisclosure()` 存展开态（随 Turn 重置）：折叠摘要始终取本次调用的 `description`（`summarizeDescription` 把换行/连续空白折叠为单行，最长 500 字符含省略号；缺失/空白用本地化 `noDescription`；错误态不采用输出首行，仅保留错误色与 `data-state='error'`），别名或 server chip 作为尾部徽标；有 `block.subCalls` 时标题改为共享活动（`sharedSubCallActivity`/`toolActivity` 复制官方 `TOOL_ACTIVITIES` 映射，`glob`→`search`→「查找文件」），没有共享活动为「工具调用」，`subCallCount > 1` 才显示 `×N`。展开才渲染 `pptc-body`。
- 折叠隐藏子调用用 CSS：`[data-chat-call-id] > [data-slot='tool.call.toolview']:has(.pptc-tv[data-pptc-open='false']) ~ div:has(> [data-subcalls]) { display:none }`，只命中同一 call 的直接兄弟 wrapper。
- `output.presentationMeta`: `run_module` 返回 `{module, alias}`，server 工具返回整个结果对象；客户端读 `block.meta`，不解析结果文本。
- 测试：`tests/client.test.mjs` 用 `node:vm` 执行 client.js，stub `window.__ModuleLoader__`/React hooks 后真实调用组件，覆盖注册、折叠/展开、元数据、日志链接、错误态（原始错误只在展开输出）与样式注入，以及 description 多空白/截断/本地化回退和轨迹安装器延迟等待/取消。
- 语法高亮：`tokenizeCode(code)` 返回逐行 `{kind,text}` tokens（keyword/string/comment/number/constant/function/punctuation/plain），`codeBlock` 把它们渲染成带 `pptc-tok-*` class 的 span（CSS 颜色引用 `--shiki-token-*` 宿主变量）。支持单/双引号字符串、跨行模板字符串、块注释、常见 JS/TS 关键字与调用名。`tests/client.test.mjs` 覆盖 token 分类、跨行稳定性和 `--shiki-token-*` CSS。
- 轨迹页程序化展示：`patchTrajectoryProgramFactory(source)` 是纯函数（单测传入含三个原版签名的合成源码），成功时把 `isProgramTool` 扩到 `run_module`/`run_server`、允许无 code 的 `run_module`、把 `run_server` 的 `language` 固定为 `typescript`；`installTrajectoryProgramPatch(ctx, isCancelled)` 轮询等待（每 100ms、可取消、不设固定重试上限）：`dsh-pptc` 是 `immediately` 客户端，而 0.4 的 Trajectory 可能延迟到首次打开轨迹页才就绪。直到 Trajectory 的 factory/loadCache/managed 均可用且 `ctx.modules.entries.state.getSnapshot().syncing === false` 后，读取 `factories` 中官方 trajectory 的 `factory.toString()`，用 `new Function('return (' + patchedSource + ')')()` 生成 patched factory；先 `modules.invalidate(id, rev)`，再 `window.__ModuleLoader__.load({...registered.manifest, factory})`，并临时把 `entries.index.invalidateForReplacement` 设空以阻止 `entries.reload` 重新下载官方 bundle；`await entries.reload(id, rev)` 完成旧 fiber teardown + 新 apply（slot 重新注册、轨迹快照重建）。`finally` 恢复该内部方法。`apply` 用 `ctx.effect` 调度安装器，因此 inject 里加了 `modules`。

## server 生命周期细节

`run_server` 的顺序是：校验 → cwd → 生成 `server-<8hex>` id → 写 `.mjs` 与空日志 → `shell.resolve`/`shell.execute` 得 handle → `jobs.start` → 返回元数据。

- `Jobs.start(...).run()` 返回 `{ cancel(reason) { handle.kill() }, done: handle.done.then(outcomeFromHandle) }`。
- 若 `jobs.start` 抛错（没 controller、超限等），立即 `handle.kill()` 并以该错误拒绝调用；`servers` 表不留记录。
- 自然退出：`handle.exitCode === 0` → `completed`；非 0 → `failed` + `exitCode`；`handle.status === 'killed'` → `killed`。
- `stop_server`：`jobs.kill` → `jobs.wait(…, 30000)` → 仍 running/stopping 则报错；否则 `jobs.remove` → 从 server 表删除并返回 `{status:'stopped'}`。自然退出的记录同样可 remove。
- 插件 effect disposal：对所有记录 `jobs.kill`，`await handle.done`，`await jobs.wait`，终态后 `jobs.remove`。
- server 表以 serverId 键，`ownerId` 是 `exec.agent.id`（= SessionId）；`stop_server` 对不存在或 owner 不同的 id 返回同一句错误。

## 更新 PPTC 预设快照

`cordis.patch.yml` 里 `preset-pptc.config.plugins` 是以下文件 `config.plugins` 的快照副本：

`<DSH 安装>/node_modules/@deepseek-ai/dsh-web-app/presets/ptc.patch.yml`

维护方式（DSH 0.4.1-alpha.1 时；用 `yaml` 解析官方文件确认与原版列表相等后再写回）：

1. 保留官方 `ptc.patch.yml` 中 `config.plugins` 的完整列表与顺序（含 `!!js` 表达式、空白/段落文本）；
2. 只把 `          - id: tool-registry-ptc` / `            name: '@deepseek-ai/dsh-tool-registry-ptc'` 两行替换成 `          - id: dsh-pptc` / `            name: '@qeggs-dev/dsh-pptc'`；
3. 放到 `preset-pptc.config.plugins` 下（整个 preset 行在 `- insert:` 里，因此每个子项比官方多 4 个空格缩进）；不要动内置 `preset-ptc`；
4. 改完在 DSH 里确认预设列表仍有 `PTC` 且新增 `PPTC`，新建 PPTC 会话确认四个入口都在，并跑单测。

0.4.0-alpha.1 的官方列表相对 0.3.0-rc.4：在 `persona` 后新增 `progress-updates`；删除 `delegation` 组及其 `workflowEngine` isolate，把 `tool-subagent-control`、`tool-subagent`、`tool-subagent-fork` 提到顶层，并删掉 `workflow-ptc`、`tool-workflow` 两行（workflow/ralph 工具已从 DSH 移除，委派用 subagent）。

0.4.1-alpha.1 的官方 `ptc` 相对上一个运行版 0.4.0-rc.1：在 `tool-jobs` 后新增 `tool-cua`（`@deepseek-ai/dsh-tool-cua`，`config.exposedTool: cua`，在 `tool-schedule` 前）；根之后新增只读 `tool-cordis`（`@deepseek-ai/dsh-tool-cordis`，当前只注册 `cordis_inspect`）；`tool-plugin-market` 的 `disabled` 由 `true` 改为 `!!js "!ctx.get('profileContext')"`。0.4.1-alpha.1 不再自动给每个 Agent 注册 CUA；`exposedTool: cua` 注册原始 JSON 工具 `cua`，在 PPTC 中只是 `tools.cua` SDK 绑定，由 `ToolsService.setRoot` → 复合根 `include` → `PtcToolRegistry.include(bindingEntries)` 暴露并路由。PPTC 必须保留自身作为唯一 root（不再添加 `tool-registry-ptc`），但同步加入新增的 `tool-cua` 与 `tool-cordis`。

回归测试 `tests/preset.test.mjs` 断言：patch 没有 `preset-ptc` override、`preset-pptc` 是顶层 insert、包含 `id: dsh-pptc` 根且不含 `tool-registry-ptc`，并锁定 0.4.1-alpha.1 的顶层插件顺序、`tool-cua` 的 `exposedTool: cua` 配置、`tool-cordis`、`tool-plugin-market` 的官方 disabled 表达式与无 workflow/ralph 残留。

## 测试

```sh
node --test --test-isolation=none "tests/*.test.mjs"
```

单测全部使用 `os.tmpdir()` 临时工作区和合成对象（`tests/helpers.mjs` 的 FakeShell / FakeJobs / FakeHandle），不读写真实用户工作区，也不加载真实 DSH profile。

覆盖点：复合 root 与 prompt section，含新增 raw `cua` / `cordis_inspect` 只经 `include` 作为 SDK 绑定、不成为第五个顶层入口；module 别名派生 / 校验 / 程序生成；模块解析（内置、路径、URL、npm、bare）；`run_module` schema 合并、参数转发、projectContent、Purpose、presentationMeta；server 路径/引号/命令；`run_server` 的 spawn/注册/失败清理/owner fence；`stop_server` 的 kill/wait/remove；自然退出；manager disposal；客户端 toolview 注册、折叠/展开、日志打开、错误态，CUA 命名（`cua → computer` 聚合标题与 `cua_run_code` 保留为 legacy program / commands）、轨迹补丁延迟安装与描述摘要回归。

## 新增文件时的同步要求

- 插件行为改动要加或改 `tests/*.test.mjs`；
- `package.json` 的 `files` 要包含运行文件、`cordis.patch.yml`、locale、文档、icon；
- `docs/` 里介绍用户可见行为；README 只留入口。

## 打包

```powershell
pwsh -NoProfile -File packaging/build.ps1
```

产物在 `dist/`（gitignored）：`dsh-pptc-<version>.tgz`（`npm pack`，按 `package.json` 的 `files` 过滤）与
`dsh-pptc-skill-<version>.zip`（根为 `dsh-pptc/`，含 `SKILL.md`、`references/`、`plugin/dsh-pptc-<version>.tgz`）。
打包脚本把 npm cache 指到仓库 `.tmp/npm-cache`，以免在 workspace-write 沙箱下写不到用户级 npm cache。
