# 边界与已知限制

## 版本与组合

- 本插件当前适配 DSH **0.4.1-alpha.1**（2026-12-30 实机验证真实 Host 的 PPTC 预设注册、客户端 toolview 注册、官方 ptc 的 `tools.cua`/`tools.cordis_inspect`，并以隔离无头 PPTC 组合跑通 run_code/run_module/run_server/stop_server；完整 GUI 目视验证因审批未应答仍遗留，见 VERIFICATION.md）。它复用 `@deepseek-ai/dsh-tool-registry-ptc` 公开导出的 `PtcToolRegistry` 类及其 `get` / `renderSdk` / `declaredBy` / `include` 行为；0.4.1-alpha.1 的该包源码与上一个运行版 0.4.0-rc.1 相同。此前 0.4.0-alpha.1 / Node 24.22.3 已在 0.3.1 上实机验收，结果见 VERIFICATION.md（更早实机为 0.3.0-rc.4 / 0.2.0）。
- 它**不改写内置 `ptc` 预设**：bundle patch 只 insert 独立的 `preset-pptc` row（preset id `pptc`、显示名 `PPTC`、order 4、自定义可见），其 plugins 是 `@deepseek-ai/dsh-web-app` 0.4.1-alpha.1 的 `presets/ptc.patch.yml` 快照副本，仅把 `tool-registry-ptc` 行换为 `dsh-pptc`（后者的 `include` 委托回内置 `PtcToolRegistry`，所以原生工具仍进入 SDK）。快照含 `progress-updates`、`tool-jobs`、`tool-cua`（`exposedTool: cua`）、只读 `tool-cordis`，保留无 workflow/ralph 及三个顶层 subagent 工具的结构，并同步官方 `tool-plugin-market` 的 `disabled` 条件。**DSH 升级带来的内置 PTC 预设改动不会自动合并进 PPTC 副本**；需要按 [DEVELOPMENT.md](DEVELOPMENT.md) 重新生成 `cordis.patch.yml`。
- 如果用户或别的 bundle 也定义了 `preset-pptc` / preset id `pptc`，后层覆盖或同名冲突可能影响新增的 PPTC 预设；安装后请确认预设列表同时有 `PTC` 与 `PPTC`，并在新 PPTC 会话出现四个直接工具。官方 `preset-ptc` 的覆盖不会影响 PPTC。
- 已存在的旧预设会话保留旧插件修订（DSH 的预设修订语义）。**必须新开一个选择 PPTC 的会话**才能看到新工具；原版 PTC 会话仍只有 `run_code`。
- 卸载时 bundle patch 一并移除，独立 `PPTC` 预设消失，内置 `ptc` 始终保持原样。
- 该插件只提供 `PPTC` 预设；standard / Legacy / chat / minimal / cordis 别名与内置 ptc 的改名、显隐和工具组合由 DSH 管理，不因本插件改变。

## run_module

- 依赖 PTC 运行时自身的状态保留。默认的 `persistent-in-memory` 下 `globalThis[as]` 在同一个 Agent 的后续 `run_code` 调用间保留；`per-call` / 不保留状态的运行时里，别名只在当次程序内有效。
- 运行时被重置、释放或因 `ptc-runtime/state-lost` 失效后，之前的 `globalThis[as]` 丢失；需要重新 `run_module`。
- 用 Node 的 `import()` 加载，受 Node 模块缓存语义约束：同一 URL 在同一会话中只执行一次顶层；修改磁盘文件后重新加载同 URL 不保证生效。
- `npm:` / HTTP(S) 模块依赖可选服务 `dsh-lib-cache`。`dsh-lib-cache` 缓存 npm 整包但不解析第三方依赖（包内相对 import 可用，裸依赖不可用）；HTTP URL 只缓存单文件。没有 `dsh-lib-cache` 时只支持内置模块、路径/file URL 及会话目录下 `node_modules` 可解析的裸包。
- `as` 被限制为合法 JS 标识符，且拒绝 `tools`、`inspect`、`Image`、`console`、`globalThis`、`process`、`require`、`module`、`exports`、`__dirname`、`__filename` 及 JS 保留字。
- `run_module` 的 `code` 与 `run_code` 同语义。模块加载失败发生在程序执行前（宿主侧解析/ `libCache.fetch` 报错），运行时 `import()` 失败以 `run_code` 的失败形式返回。
- 模块代码拥有 PTC 运行时同等的文件沙箱 / 主机权限；加载来源不可信的库前要明白它在会话权限下执行。

## run_server

- `code` 是 **纯 Node.js ESM**（`.mjs`）：不是 TypeScript，不能直接用 `tools.*` SDK、`inspect`、PTC 持久全局变量；用 `console.log` / `console.error` / `window` 之类普通 Node API。
- 服务器是单独的子进程，**不是**同一持久 REPL。它与 `run_code` 的 `inspect`/`tools` 不共享；需要交互就用网络、文件或端口。
- 文件沙箱沿用 spawn 当时的 `ctx.sandboxPolicy.resolve({ session })` 结果；之后改会话沙箱模式不会改变已启动进程的权限。
- 日志重定向需要写入会话工作区：会话处于 `read-only` 文件沙箱时该写入可能被拒，服务器无法正常起/写日志。请用 `workspace-write`（或 `danger-full-access`）的 PPTC 会话；目前没有为 `run_server` 单独提供 `sandbox_permissions` 升级参数。
- 日志只会写到 `<workspace>/.dsh-pptc/logs/<server_id>.log`，不写入 job 的 output ring；因此 `job_output` 不返回日志。日志没有轮转 / 大小上限，由服务器代码自己控制输出量。
- 没有 readiness 探针：`run_server` 启动后立即返回，`status` 是当时 job 的视图。验证服务器就绪请自己读日志、poll 端口或发请求。
- `run_server` 不接收 `timeoutMs`；服务器的寿命由它的代码 / `stop_server` / job 取消 / 插件卸载 / 会话 teardown 决定。
- 停止回收的默认等待上限 30 秒，超时会报错且**不** `jobs.remove`（任务仍在 `job_list`，可再试）。
- job 与 server 记录是进程内状态：DSH 重启后 `.dsh-pptc` 下的脚本、日志还在，但旧 `server_id` 不能再用 `stop_server`；不提供跨重启的守护或自动重启。
- 服务器 stdout/stderr 经过 shell 重定向追加。Windows 下用 PowerShell `2>&1 | Out-File -Append`（PowerShell 对 GUI 子系统的 Electron-as-Node 不会等待，必须消费输出；管道也会让它等待并把退出码交回 `exit $LASTEXITCODE`）；POSIX 下用 `>> ... 2>&1`。live 实测只在 Windows 的 desktop profile 做过；bash 命令构造有单测但未在真实 Linux 宿主上冒烟。
- 会话关闭时 `ctx.jobs` 的 owner teardown 调我们的 `cancel` 杀子进程；若取消期间子进程不退出，jobs 契约本身不保证强制。
- 服务器 label 最多 120 字符并被压成单行。

## 与其它工具的关系

- `job_list` 能看到 `pptc-server` 类型的任务；`job_kill` 可以取消它（走我们的 `cancel`）。`job_output` 不会得到日志。
- `tools.restrict` 约束的是继承来的工具绑定；四个 PTC 根入口始终直接可用。其它注册工具的 SDK 绑定仍受 scope 限制。
- `run_module` 的 `projectContent` 委托内层 `run_code` 的投影以保留图像输出；`finalizeContent` 统一补 `Purpose:` 行（含错误结果）。

## UI 视图的边界

- 「折叠时隐藏子调用」的样式依赖官方 `ToolCallTree` 当前的 DOM：同一 `[data-chat-call-id]` 下，`data-slot="tool.call.toolview"` 的 outlet 与 `div > [data-subcalls]` 是同级兄弟。DSH 改这层结构时该效果可能失效（只是不再隐藏，不影响功能）；届时需要更新 `client.js` 的 `:has()` 选择器并复查。
- 不接管官方 `run_code` 的 toolview，也不改官方 `classifyTool` 的静态 `code` 分类；`run_module` 是业务专用 keyed toolview 的近似，不是官方 program-call 分支本身。
- 源码块用 `client.js` 内置的轻量 JS/TS tokenizer，按宿主的 `--shiki-token-*` 变量着色（不是完整 Shiki）。不直接 import 官方 `CodeBlock` / primitives；因此只覆盖 JS/TS 关键字、字符串、注释、数字、常量、函数名与标点，正则字面量/JSX/多语言 grammar 尽力而为。复制按钮只用 `navigator.clipboard`；剪贴板不可用时不报错。
- 子工具活动标题复制官方 0.4.1-alpha.1 `TOOL_ACTIVITIES` 的完整映射（100 键与上一版相同，另含 `subagent_*` → `agents`）：`cua` → `computer`（操作电脑），传统 `cua_run_code` → `commands`；已删除 workflow/ralph 活动，未知工具与活动不同的一组子调用显示「工具调用」。展开后的原子子工具行由官方 `ToolCallTree` 的 `SubCallList` 渲染，我们只负责折叠态隐藏该 wrapper 与恢复显示。原始 `cua` 的独立行由 `@deepseek-ai/dsh-cua` 自己注册的 keyed ToolView 展示，不由本插件接管。
- **轨迹页 program Inspector 是运行时补丁，不是 DSH 公共 API**：上游 `isProgramTool` 是闭包内的硬编码 `run_code || cua_run_code`，没有 program-tools 注册表。`client.js` 读取 `ctx.modules.factories` 的编译后 factory 源码，匹配并替换三个字符串（`isProgramTool` 名称集、`codeProgram` 的 `args.code` 守卫、`language:recordedLanguage(...)`），然后 `new Function` 重建 factory，经 `ctx.modules.invalidate` + `entries.reload` 在内存里热替换（不改写 app.asar）；该流程依赖 `ctx.modules` 的 `factories/entries.managed/state/index` 等内部字段。0.4 中 Trajectory 可延迟到首次打开轨迹页才就绪：安装器持续轮询到 factory 可用且 boot 同步结束（插件卸载时取消）；不用固定 6 秒上限，否则会错过延迟加载并保留官方原始 JSON 行。`dsh-client-ui-trajectory` 0.4.1-alpha.1 的这三个字符串仍逐字相同（已对新 asar 静态核对）。补丁保留官方 `cua_run_code` 识别，只增加 `run_module` / `run_server`；Agent Mode 的原始 `cua` 是 JSON 工具（无 `code` 源程序）且由官方 CUA ToolView 展示，**不得**加入 `isProgramTool`。0.4.1-alpha.1 的 `client-modules` 仅调整生命周期判定，补丁使用的 `factories/loadCache/entries.managed/state/reload/index` 约定仍在；升级 DSH 后若编译文本不匹配，`patchTrajectoryProgramFactory` 返回 `null`，只 `console.warn` 并保留官方原行为，需要按新 bundle 重新适配。
- 订阅 slot 的客户端半遵循 `@deepseek-ai/dsh-client-ui-tool` 的改动；disabled profile 或未载入该 owner 时不会显示我们注册的 view。
- 只读文本 / 本地化的 `t` 用 `dsh-pptc` 自己的 locale namespace 和 JSON `locale/*.json` 的插件 meta 区分。
- bundle 需要一个顶层 `dsh-pptc-client-anchor` row 把 `dsh.client` 纳入 Client roster（`client-modules` 只扫描 active Loader row；preset 的 child config 不算）。删掉 anchor 会让 UI 退回通用工具行；anchor 的 `apply` 因 `clientAnchor:true` 立即返回，不建立任何 root / 工具。
