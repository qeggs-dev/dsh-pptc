# 验证

## 1. 单元测试

在 `dsh-pptc` 包目录执行：

```sh
node --test --test-isolation=none "tests/*.test.mjs"
```

预期：**56** 项全部通过（其中 15 项是 node:vm 客户端 toolview 测试）。覆盖复合 root、`run_module`、模块解析、`run_server` / `stop_server`、后续回收、Purpose 行、presentationMeta、客户端 toolview、语法高亮、子工具活动标题与轨迹 factory 补丁及延迟安装、description 单行化/500 字符上限/本地化回退；另含 0.4.1-alpha.1 PPTC 快照（`tool-cua`/`tool-cordis`）、CUA 活动与兼容回归（见 [DEVELOPMENT.md](DEVELOPMENT.md#测试)）。

## 2. 安装后检查

1. `plugin_manager` 的 `install_bundle` 返回 `application: applied`（或 UI 的 Plugins 页显示启用）。
2. 预设列表中同时存在原版 **PTC** 与新增的 **PPTC**（`preset-pptc`，id `pptc`）；**新开一个选择 PPTC 的会话**（已有预设会话仍保留旧插件修订）。
3. PPTC 会话里模型可直调的四个工具是 `run_code`、`run_module`、`run_server`、`stop_server`；其它工具仍只作为 SDK 绑定出现。可查看 `list_agent_presets` 的 `pptc` 行（4 tools）。原版 `ptc` 应仍是 1 个工具 `run_code`。

## 3. run_module 冒烟

在新 PPTC 会话直接调用：

```ts
run_module({ module: 'node:path', as: 'pptc_path', description: 'Load path for smoke check', code: 'inspect(pptc_path.basename("/a/b.txt"))', timeoutMs: 30000 })
```

- 返回的第一段应有 `Purpose: Load path for smoke check`；程序输出含 `b.txt`。
- 随后在同一会话 `run_code`：`inspect(typeof pptc_path, pptc_path.join('a','b'))` → 显示 `object` 且能 `join`（证明别名进入同一持久运行时）。
- 无 `code` 时只加载模块并输出 `Export keys:`。
- 有 `dsh-lib-cache` 时可试 `run_module({ module: 'npm:lodash@4', as: 'pptc_lodash', description: 'Load lodash for smoke check', code: 'inspect(pptc_lodash.chunk([1,2,3,4],2))' })`。
- 无效别名（如 `as: 'tools'`）应在未执行 code 前被拒绝。

## 4. run_server / stop_server 冒烟

在新 PPTC 会话直接调用：

```ts
run_server({
  code: "setInterval(() => console.log('pptc tick'), 200)",
  description: 'Start a synthetic ticking server',
})
```

- 返回 `server_id`、`job_id`、`status: running`、`log_path`（位于会话工作区 `.dsh-pptc/logs/`）与 `script_path`。
- 用 `read` 读 `log_path` 应看到 `pptc tick`；`run_server` 结果本身不含日志。
- `job_list` 应列出这个 `pptc-server` 任务（label 以 `[server_id]` 开头）。
- 直接调用 `stop_server({ server_id, description: 'Stop the synthetic ticking server' })`：返回 `status: stopped`；之后 `job_list` 不再有该任务，日志文件保留。
- 再调一次同 server_id 应报 `belongs to this session`。
- 另起一个 `run_server` 程序 `process.exit(0)` 或 `throw new Error('boom')`，验证自然退出后的 job 状态（completed / failed）及 `stop_server` 仍能回收已终结 job。

## 5. 边界检查

- `stop_server` 用别的会话拿到的 server_id 应被拒绝（owner fence）。
- `run_server` 的 `code` 只是 Node ESM：用 `process.stdout.write` 或 `console.log`，没有 `tools` SDK / `inspect`。
- 安装 / 卸载后：安装新增的 PPTC 预设不影响内置 PTC；卸载 bundle 后 PPTC 消失，内置 PTC 始终只暴露 `run_code`。

## 6. UI 验收

- 在新 PPTC 会话里直接调 `run_module` 后，未调用子工具时出现「运行模块」专用行；`run_module` 的 `code` 调 `tools.glob(...)` 后折叠标题应变成「查找文件」（多于 1 个子调用加 `×N`），展开后出现官方 `SubCallList` 的子工具行（例如「查找文件 dsh_plugins/...」）。折叠时看不到源码（也看不到它内部的子调用行）；点击或键盘 Enter/Space 展开后出现模块名/别名、带行号与语法高亮的源码块、复制按钮和输出。
- 源码块里的 `const` / `'hi'` / `// comment` / `42` / `inspect(` 分别渲染为 `pptc-tok-keyword` / `pptc-tok-string` / `pptc-tok-comment` / `pptc-tok-number` / `pptc-tok-function` span，并有来自 `--shiki-token-*` 的实际颜色。
- `run_server` 行折叠显示 description，展开显示 `server_id`、`job_id`、`log_path`、`script_path`、源码与输出；点击 `log_path` 能在文件预览中打开日志。
- `stop_server` 行展开同样显示 server 元数据与输出。
- 折叠摘要始终显示本次调用的 `description`：换行/多空白折叠单行，超长截断（最多 500 字符含 …），缺失/空白时显示本地化回退。失败时仍显示 description，仅以错误色/`data-state="error"` 标识；原始错误只在展开输出可见。刷新/重新挂载后默认折叠。
- 配置了 `dsh.client` 后，页面启动时加载 `client.js` 并在 `tool.call.toolview` 注册三个 key；扩展的 `presentationMeta` 在 `tool/result.meta` 可见。
- Trajectory：`run_module`/`run_server` 行按程序工具显示工具名 + description（不是原始 JSON），点开 Inspector 有「代码」tab，源码由官方 Shiki `pre.shiki css-variables` 渲染；`stop_server` 仍是普通工具行。

## 实测记录

2026-12-17，DSH 0.3.0-rc.4 desktop profile：

- `node --test --test-isolation=none "tests/*.test.mjs"` → **50/50 通过**（含 11 项 node:vm 客户端 toolview 测试，新增轨迹 factory 补丁断言）。
- 新 PTC 会话直接调用 `run_module(node:path, as:pptc_smoke_path)`：返回首行 `Purpose:`，输出含 `b.txt 1`（其中 1 来自 `tools.glob` 子调用）；随后 `run_code` 能读到 `pptc_smoke_path` → 持久别名共享 PASS。
- `run_server`（`setInterval` 写日志）→ `job_list` 看到 `pptc-server` running，`read` log_path 含 tick → `stop_server` 后 `job_list` 为空 PASS。首轮重启前的失败（Electron-as-Node 在 PowerShell 下不等待）已在改 `Out-File` 管道修复并复测。
- 页面 `__DSH_BOOT__.entries` 出现 `@qeggs-dev/dsh-pptc`（client anchor 生效）。在新 PTC 会话 UI 中 3 个 `.pptc-tv` 专用行均渲染：折叠文本分别为「运行模块 / 运行服务器 / 停止服务器」+ description +别名/server chip + `×1` 计数；折叠时 `[data-subcalls]` 的 `offsetWidth/offsetHeight` 为 0（隐藏），点击后 `data-pptc-open=true`，出现 `.pptc-meta`、带行号的 `.pptc-code-card`、`.pptc-copy`、`.pptc-io-card` 且子调用恢复可见。
- `run_server` 展开文本含 server_id / job_id / log_path / script_path，2 个 `.pptc-link`；点击 log link 后右侧 document 预览打开并显示约 20 次 `pptc tick after ui restart`。

### 2026-12-17 用户反馈后的修复

- 新增 `tokenizeCode` 语法高亮（`pptc-tok-*` → `--shiki-token-*`）与 `sharedSubCallActivity` 活动标题（`glob`/`grep` → 「查找文件」等）。
- `node --test --test-isolation=none "tests/*.test.mjs"` → **50/50 通过**。新增 4 项客户端测试与 2 项 preset patch 结构测试分别覆盖：共享子工具活动的折叠标题（单个 / 多个 / 混合 / 未知）、展开后 keyword/string/comment/number/function/punctuation token span 与 shiki CSS、跨行块注释/模板字符串的文本保真、轨迹 factory 源字符串补丁（isProgramTool / codeProgram / language）。
- 已提交并推送 `27cd089`（0.1.1）与 `55b6d1e`。申请 10 分钟 access-token（`ui_restart` + `developer_console`）后 `ui_restart` 成功，`__DSH_BOOT__.entries` 的 `@qeggs-dev/dsh-pptc` rev 更新为 `2aabf8e9c44e`。
- 重载后实机复验（既有 smoke 会话的 `run_module` 中带一次 `tools.glob` 子调用）：折叠 header 的 `data-activity=search`，文本为「查找文件 / Load path and run a glob smoke subcall / pptc_smoke_path」；展开后 `data-pptc-open=true`，共测得 30 个 `pptc-tok-*` span，computed color：keyword `rgb(214,51,108)`、function `rgb(103,65,217)`、string `rgb(47,158,68)`、punctuation `rgb(73,80,87)`（来自 `--shiki-token-*`）；该调用的 `[data-subcalls]` 可见，文本为「查找文件 / dsh_plugins/dsh-pptc/package.json」→ **子工具行确实显示**。随后切回主会话。

### 2026-12-17 轨迹（Trajectory）页与 run_code 同款展示

- 实现：`client.js` 启动后把官方 `@deepseek-ai/dsh-client-ui-trajectory` 的内存 factory 做精确补丁并 `entries.reload` 热重载：`isProgramTool` 纳入 `run_module` + `run_server`；无 `code` 的 `run_module` 允许 codeProgram；`run_server` 的语言固定为 `typescript`。`inject` 增加 `modules`。全量单测 **50/50 通过**。
- 实机（smoke 会话轨迹 tab，同一份旧记录）：`run_module` 行 aria-label 从 `run_module{"module":...}` 变为 `工具，run_module Load path and a run glob smoke subcall`；`run_server` 行为 `工具，run_server Start a synthetic ticking server for ui smoke`。点开 `run_module` 行：Inspector tabs 为「概述 / 代码 / 结果 / Schema / 计时」，`<pre class="shiki css-variables">` 显示完整带高亮 TypeScript 源；点开 `run_server` 行同样有「代码」tab 且 `<pre class="shiki css-variables">`（TypeScript grammar 高亮 JS ESM 源码）。
- 验证方式：首次以 dev console 读取 `ctx.modules` 并在内存中试验；随后写进正式 `client.js`，`ui_restart` 重载（不保留 dev 调试句柄）后自动补丁生效，页面与 smoke 会话正常。

### 2026-12-17 独立 PPTC 预设（0.2.0）

- 不再覆盖内置 `preset-ptc`：`cordis.patch.yml` 仅用另一条顶层 `- insert:` 注册 `preset-pptc`（preset id `pptc`、显示名 `PPTC`、order 4），plugins 是官方 PTC 0.3.0-rc.4 列表的逐项副本，只把 `tool-registry-ptc` 换成 `dsh-pptc`。
- `node --test --test-isolation=none "tests/*.test.mjs"` → **50/50 通过**。新增 `tests/preset.test.mjs` 两项：断言没有 preset-ptc override、存在独立 preset-pptc；断言 PPTC 列表完整且含 dsh-pptc 根、不含 tool-registry-ptc。
- 通过 plugin_manager 提示完成重启流程后，`list_agent_presets`：`Agent presets: 6 declared`；原 `ptc` 为 1 tools（只有 `run_code`），新增 `pptc — PPTC: 4 tools`（`run_code, run_module, run_server, stop_server`）。旧会话仍使用启动时的 `ptc` 修订（当前会话 system reminder 只允许 direct `run_code`）。新会话需选择 **PPTC** 预设才有四个直接入口。
- 随后在主会话调用 `switch_agent_preset({id:'pptc'})`：返回 “Switched this session's main Agent Preset from "ptc" to "pptc" (PPTC). 4 tools are available now; 3 added, 0 removed.”，preset-switch notice 的 tools now available 为 `run_code, run_module, run_server, stop_server`——新 PPTC 预设的四工具在真实会话生效。

### 2026-12-23 DSH 0.4.0-alpha.1 适配（0.3.0）

- 按新版 `@deepseek-ai/dsh-web-app/presets/ptc.patch.yml` 重写 PPTC 快照：新增 `progress-updates`；移除 `delegation` group 与 `workflowEngine` isolate；`tool-subagent-control` / `tool-subagent` / `tool-subagent-fork` 提为顶层；删除 workflow-ptc / tool-workflow 等已移除的包引用。用脚本验证 PPTC plugins 块（将 root 行反向替换后）与新版官方文件逐字相等。
- 对照 0.4.0-alpha.1 的待重启 asar：`PtcToolRegistry` 的 `get` / `getAll` / `include` / `renderSdk` / `declaredBy` 合同仍兼容 composite root；`ToolsService.setRoot` 仍调用 `include(registrations)` / `getAll(scope)`；`workingDirectory.ensure`、`sandboxPolicy.resolve({session})` 签名未变；`dsh-jobs` 的变更只新增 `detach` / `description` / `attached`；`dsh-client-ui-tool` 的 toolview props（`useDisclosure`, `inspect`, block shape）与 `data-chat-call-id` / `data-subcalls` DOM 未变；`dsh-client-ui-trajectory` 的 3 个补丁字符串仍逐字存在。
- `client.js` 的 `TOOL_ACTIVITIES` 已与新版官方 100 键映射逐键相等：移除 workflow/ralph，补入 interrupt_agent / office_* / session_event_* / stagehand_* / im_* 等；`activity.workflows` 文案删除。
- `node --test --test-isolation=none "tests/*.test.mjs"` → **52/52 通过**（12 项 node:vm 客户端测试）。preset 测试锁定 0.4.0-alpha.1 顶层插件顺序、progress-updates 与无 workflow/ralph 残留。
- 按协作通知未重启 DSH；本记录是静态源码对照 + 离线单测，不是 0.4.0-alpha.1 实机结果。重启后应再跑 preset 列表 / 四工具 / UI 验证。

### 2026-12-26～27 DSH 0.4.0-alpha.1 实机验收（0.3.1）

环境：真实运行中的 DSH 0.4.0-alpha.1 / Node 24.22.3（desktop profile），`dsh-pptc` 以 link 本地目录安装。验收期间遇到 Harness 自动重启（不是本验收调用 `restart_dsh`）；重启后重新确认版本、PPTC overlay 与工具执行均正常。

#### 通过项与实机证据

- **预设/加载 PASS**：`list_agent_presets` 列出 6 个 preset：`ptc — ptc [default, started as]: 1 tools`、`pptc — PPTC [running]: 4 tools`，PPTC 的四个工具为 `run_code, run_module, run_server, stop_server`。`load_agent_preset({id:'pptc'})` 实际加载并返回 `Tools now composed (4)`；重启后仍显示当前运行 `pptc`（运行时 overlay），原版 PTC 默认和历史标签未被覆盖。
- **run_code / run_module PASS**：`run_module(node:path, as:pptc_path)` 返回 `Purpose: Load path for smoke check` 与输出 `b.txt`；随后 `run_code` 读到 `typeof pptc_path === 'object'` 且 `pptc_path.join('a','b') === 'a\\b'`（共享持久运行时）。无 `code` 的 `run_module(node:os, as:pptc_os_nocode)` 返回 `Export keys: EOL, arch, …`；`as:'tools'` 返回无效别名错误。
- **run_server / stop_server PASS**：直接调用 `run_server` 启动 ticking server `server-9a250a2c`（job `pptc-server-846954e4354d427c`），`job_list` 可见 `kind:"pptc-server"`、`status:"running"`、label 以 `[server-9a250a2c]` 开头；`read` 日志见多条 `pptc tick 0.4`；`stop_server` 后 `job_list` 无该 job 且日志保留（35 行）。自然退出 `server-a1b35733` → `completed` / `exit code: 0`；未捕获异常 `server-543d7ca8` → `failed` / `exit code: 1`，日志含 `Error: pptc boom 0.4`；`stop_server` 可回收这两种已终结 job，再停已回收的 `server-9a250a2c` 报不属于本会话。验收后新建的 `server-b96969ce`（Trajectory 探针）也已 stop 回收，无遗留测试 server。
- **边界 PASS（已验范围）**：`run_server` 程序的日志输出 `sdk types: undefined undefined`，确认不暴露 PTC 的 `tools`/`inspect`。跨会话真实 owner fence 本次仅由既有 `tests/server-manager.test.mjs` 单测覆盖，未用第二个真实会话单独实测；`npm:lodash` 可选路径、安装/卸载后复查本次未执行。
- **ToolView PASS**：约 0.4 页面 boot entries 含 `@qeggs-dev/dsh-pptc`（`immediately:true`，注入官方 `dsh-client-ui-tool`），页面渲染 13 张初测 `.pptc-tv`（后续新增 token/Trajectory 探针卡片），均默认 `data-pptc-open="false"`、`aria-expanded="false"`，折叠时无源码/子调用；重载后重新默认折叠。点击首张 `run_module` 行后 `data-pptc-open="true"`、`aria-expanded="true"`，展开含 `模块 node:path`、`绑定别名 pptc_path`、带行号的源码块、`复制代码` 按钮、`输出 Purpose: … b.txt …`、`查看调用轨迹`。键盘实测：含子调用的卡片上 `Enter` 展开成功且焦点仍在 header，另一个 `run_module` 上 `Space` 同样展开。
- **活动标题与子调用 PASS**：执行 `await tools.glob(...)` 两次的 `run_module` 折叠标题为 `查找文件 Run a glob subcall pair for UI activity check ×2 pptc_ui_path`（`data-activity="search"`），即 0.4 映射 `glob→search→查找文件` 生效；`workflow/ralph` 与 `activity.workflows` 已移除并保留在 `tests/client.test.mjs` 的 0.4 活动映射回归。折叠态官方 `pDft-q_nested` 为 `display:none`、高 0；点击展开后为 `display:block`、高 52，出现 `[data-subcalls]` 与两条官方子工具行 `查找文件 dsh_plugins/dsh-pptc/package.json` / `README.md`。键盘 `Enter` 展开同样恢复 `display:block`。
- **源码高亮 PASS**：`run_module` 执行 `const greeting = 'hi'; // comment\nconst answer = 42;\ninspect(greeting, answer);` 后展开，源码行为 `1 …` / `2 …` / `3 …`，实际 computed color：`pptc-tok-keyword`（const）`rgb(214, 51, 108)`、`pptc-tok-string`（'hi'）`rgb(47, 158, 68)`、`pptc-tok-comment`（// comment）`rgb(134, 142, 150)`、`pptc-tok-number`（42）`rgb(28, 126, 214)`、`pptc-tok-function`（inspect）`rgb(103, 65, 217)`；CSS 中 keyword/string/comment/function 使用对应 `--shiki-token-*`，number 按官方映射使用 `--shiki-token-constant`。
- **run_server / stop_server ToolView PASS**：展开 ticking `run_server` 显示 `服务器 ID server-9a250a2c`、`后台任务 ID pptc-server-846954e4354d427c`、`日志文件 …\logs\server-9a250a2c.log`、`脚本文件 …\servers\server-9a250a2c.mjs`、源码 `setInterval(() => console.log('pptc tick 0.4'), 200)`、`输出 Purpose: … status running`。日志/脚本路径是带 `title="在文件预览中打开"` 的按钮；点击日志后右侧激活 tab `server-9a250a2c.log`（`[role=tab]`、`aria-selected="true"`），面板显示同一路径、1–35 行及 35 条 `pptc tick 0.4`。`stop_server` 展开包含同一组 server/job/日志/脚本元数据与 `Stopped server … reclaimed background job …` 输出；无源码块。展开元数据里的 `server_id/job_id/log_path/script_path` 对应工具 `presentationMeta`（单测核对 `tool/result.meta`；本次实机由 Host 返回的这些字段出现在展开态）。
- **Trajectory PASS（修复后）**：刷新加载 0.3.1 的 client 后新执行 `run_module`（description `Verify Trajectory program row after live patch`），轨迹行 `data-kind="tool"`、`aria-label="工具，run_module Verify Trajectory program row after live patch"`；点击行后 Inspector tabs 为 `概述/代码/结果/Schema/计时`，选中「代码」后有 `pre.shiki.css-variables`，源码 `inspect('trajectory patch live')`。新执行短命 `run_server`（description `Verify Trajectory run_server program row`）的轨迹行标题为 `工具，run_server Verify Trajectory run_server program row`，其「代码」tab 也显示 `pre.shiki.css-variables`，源码 `console.log('pptc traj run_server live'); process.exit(0)`，内部 span 使用 `var(--shiki-token-constant/function/string-expression/foreground)` 着色。新 `stop_server` 行仍是普通原始参数 JSON 行，没有被错误当程序行。0.4 中 Trajectory 的客户端 bundle 是延迟加载的（`__DSH_BOOT__.entries` 中无 `immediately:true`），打开轨迹页会触发加载。

#### 本次发现并修复

- **R-116 ToolView 摘要回归（0.3.0 失败 → 0.3.1 通过）**：实机发现失败卡片折叠摘要显示 `Purpose: Check invalid reserved alias is rejected before running code` / `Purpose: Confirm stopping an already-stopped unknown server is rejected`，即错误态用原始输出的首行覆盖了操作描述，原始输出还混入摘要。0.3.1 的 `client.js` 移除该逻辑：`summarizeDescription(args.description)` 把空白折叠为单行，最多 500 字符含 `…`；`summary` 始终取 description，缺失/空白用本地化 `noDescription`（未提供操作描述 / no description provided）；错误仍由 `data-state="error"` 与错误色标记，原始错误仅在展开的 `.pptc-io-text[data-error=true]`。用 `ui_restart` 刷新（未重启 Host）复验：原两张失败卡摘要变为 `Check invalid reserved alias is rejected before running code`、`Confirm stopping an already-stopped unknown server is rejected`，computed color 仍为 `rgb(236, 19, 19)`。
- **Trajectory 补丁错过延迟加载（0.3.0 失败 → 0.3.1 通过）**：实机首次打开轨迹页，`run_module` 行仍显示 `工具，run_module {"module":"node:path","code":…}` 原始 JSON，且没有程序 Inspector。根因：`dsh-pptc` 是立即加载客户端，旧 `installTrajectoryProgramPatch` 只在启动后最多轮询 120×50ms=6 秒；0.4.0-alpha.1 的 Trajectory 是延迟加载的，启动阶段等不到 `loadCache/managed` 就放弃了。0.3.1 改为持续每 100ms 检查 `isCancelled`，待 Trajectory 的 factory/loadCache/managed 可用且 `state.syncing === false` 后热替换，插件卸载/effect 清理时取消等待；不匹配未知编译文本仍返回 null 并仅 warn。用 `ui_restart` 后重新打开轨迹页、执行上面两个程序工具探针，复验通过（见上条）。
- **自动化回归**：`tests/client.test.mjs` 现在 14 项；新增/改写测试覆盖三种工具的空格折叠、500 字符上限、中英本地化回退、失败态保留 description/错误样式且原始错误只在展开输出；以及 Trajectory 模块延迟超过旧 120 次预算后才就绪仍安装成功、取消时停止轮询。全量 `node --test --test-isolation=none "tests/*.test.mjs"` 在工作区临时目录（`TEMP/TMP=.tmp/unit-temp`）下 **54/54 通过**。注：本机验收时默认 `os.tmpdir()` 的共享父目录 `D:\Deepseek_Harness_Temp` 出现 `lstat EPERM`（仅既有的裸包解析测试受影响），改用工作区内临时目录后全量通过；与本次 client.js 改动无关。
- **版本/分发**：版本 `0.3.1`，`engines.dsh: ^0.4.0-alpha.1`。`packaging/build.ps1` 重建 `dist/dsh-pptc-0.3.1.tgz` 与 `dist/dsh-pptc-skill-0.3.1.zip`（大小与 sha256 记录在发布交接说明；`dist/` 不提交 git）。


### 2026-12-30 DSH 0.4.1-alpha.1 适配（0.4.0，静态源码对照 + 单测，未实机）

本轮收到 0.4.1-alpha.1（commit `dbc578bf0c`）适配通知。实际运行仍是 0.4.0-rc.1（报告当前 `ffc697bec9`，`dsh_self_info` 确认 0.4.0-rc.1 / Node 24.22.3）；按要求**没有重启 DSH、没有修改 profile**。以下不是 0.4.1-alpha.1 实机结果，实机待验点列在末尾。

#### 官方对照与预设更新

- 将候选 0.4.1-alpha.1 asar 中 `@deepseek-ai/dsh-web-app/presets/ptc.patch.yml` 与实际运行的 0.4.0-rc.1 官方 `ptc`、当前 `cordis.patch.yml` 逐块对比：当前 PPTC 的 plugins 在把 `dsh-pptc` 反向替换为 `tool-registry-ptc` 后与旧官方逐字相等；新官方只新增 `tool-cua`（`tool-jobs` 后、`tool-schedule` 前，`@deepseek-ai/dsh-tool-cua`，`config.exposedTool: cua`）、新增只读 `tool-cordis`（根之后），并把 `tool-plugin-market` 的 `disabled` 改为 `!!js "!ctx.get('profileContext')"`。
- 0.4.1-alpha.1 的 `preset-pptc.plugins` 已重新同步为官方 0.4.1-alpha.1 的 29 项快照：仅将 `tool-registry-ptc` 两行换为 `dsh-pptc` / `@qeggs-dev/dsh-pptc`，其余与官方新文件逐字相等（脚本断言通过）。因此加入 `tool-cua`（`exposedTool: cua`）、`tool-cordis`，同步 market 行；`order:4`、`id:pptc`、显示名 `PPTC` 保持自定义可见。`engines.dsh: ^0.4.0-alpha.1` 未改，按官方通知它已覆盖 0.4.1-alpha.1。
- **`tool-registry-ptc` 缺失是有意的必要替换**：官方包源码 `src/index.ts` 在 0.4.0-rc.1 与 0.4.1-alpha.1 哈希一致；`ToolsService.setRoot` 每 scope 只允许一个 root，并把 scope registrations 经 `registry.include(this.registrations)` 绑定。`dsh-pptc` 的复合 root 提供 4 个直接入口并把这个 include 委托给内部 `PtcToolRegistry`；若再加官方 root 会成为第二个 root/入口，破坏 PPTC。
- **`tool-cordis` 不是此前刻意去掉的**：历史/旧官方都没有该行，PPTC 的旧快照本来与旧官方完全一致，仓库和记忆也无“去 Creator”约定；新官方新增的是只读 Host/Client API 发现工具 `cordis_inspect`，本快照已随官方加入。它与其他原生工具一样经 scope registrations → 复合根 include → `PtcToolRegistry` 成为 `tools.cordis_inspect`，不会新增第五个直接入口。
- `tool-cua` 源码核对：0.4.1 `dsh-tool-cua` 的 `exposedTool:'cua'` 分支调用 `ctx.cuaTools.mount(scope,'cua')` → `register(scope,tool)`，tool 的 `name:'cua'`；不同于默认 `cua_run_code` 分支挂私有 PTC program。因此在 PPTC 中它是普通 JSON 工具、只作为 `tools.cua` SDK 绑定，由官方 CUA 路由/权限/连接执行。

#### 客户端 CUA 兼容审计

- 官方 0.4.1 `@deepseek-ai/dsh-client-ui-tool` 的 `sub-call-activity.ts` 中 `TOOL_ACTIVITIES` 100 键与 dsh-pptc `client.js` 逐键相等：`cua → computer`、`cua_run_code → commands`；官方 `tool.activity.computer` 中文/英文仍是「操作电脑 / Computer use」。`run_module` 仅调用 `tools.cua` 时 `sharedSubCallActivity` 返回 `computer`，聚合标题为操作电脑且多个加 `×N`；与 `cua_run_code` 混合则退回「工具调用」。
- 原始 `cua` 的独立 ToolView 由 `@deepseek-ai/dsh-cua/src/client/actions/register.ts` 以 keyed `tool.call.toolview` key `cua` → `CuaActionRow` 注册；PPTC 只给三个自有工具注册 View，不覆盖 `cua`。`cua` 不加入 `isProgramTool`：它没有 `code` 源程序，加入会让 `codeProgram` 错判/无代码源；`cua_run_code` 作为旧模式 program 保留官方识别。
- 官方 0.4.1 `dsh-client-ui-trajectory/lib/client.js` 的三个补丁锚点（`isProgramTool` 含 `run_code`/`cua_run_code`、`codeProgram` 的 `typeof args?.code` 守卫、`language:recordedLanguage(cell.schemaDetail)`）仍逐字存在。补丁只追加 `run_module`/`run_server`，保持 `cua_run_code`，原始 `cua` 返回非 program；`client.js` 只补了说明注释，无行为改动。
- `dsh-client-ui-tool` 0.4.1 的改动集中在自动审核/恢复状态/批注等，`useDisclosure`、`block`、`inspect`、`openFile` 等 PPTC 使用的 slot props 仍存在；`dsh-client-modules` 仅生命周期判定等小改，补丁依赖的 `factories/loadCache/entries.managed/state/reload/index` 仍在（`system.ts` 哈希相同）；`dsh-tool-registry-ptc` 与 `dsh-tools` 的源码行为未变。

#### 单测与产物

- `tests/preset.test.mjs` 锁定 29 项顺序、`tool-cua` 在 jobs/schedule 之间且 `exposedTool:cua`、`tool-cordis` 在根后、market 官方条件；`tests/client.test.mjs` 新增 0.4.1 CUA 用例（map、中英标题、computer 聚合、混合不聚合、渲染 ×2），轨迹补丁测试实际执行 patched `isProgramTool/codeProgram`，验证 `cua` 非 program、`cua_run_code` 仍为 program；`tests/composite-root.test.mjs` 验证 `cua`/`cordis_inspect` 经 include 成为 binding 而 root 仍只有四个入口。
- `node --test --test-isolation=none "tests/*.test.mjs"`（工作区 `.tmp/unit-temp` 作为 TEMP/TMP）→ **56/56 通过**（其中 15 项 node:vm 客户端测试）。此前的 DSH 0.4.0-alpha.1 实机 PASS 记录保留；本轮没有 0.4.1-alpha.1 实机结论。
- 版本升至 `0.4.0`，`engines.dsh: ^0.4.0-alpha.1` 保持；`packaging/build.ps1` 重建 `dist/dsh-pptc-0.4.0.tgz` 与 `dist/dsh-pptc-skill-0.4.0.zip`（大小与哈希记录在交付回报；`dist/` 不提交 git）。

#### 需在 0.4.1-alpha.1 实机回归

- 升级并重启后 `list_agent_presets` 仍列出独立可见的 `PPTC`（4 tools），原版 `ptc` 与其它预设按 DSH 新规则可见性正常。
- 在 PPTC 会话的模型工具表仍只有 `run_code/run_module/run_server/stop_server` 四个直接工具；`run_code` 内 `typeof tools.cua === 'function'`，用无副作用 `tools.cua({method:'getCapabilities'})` 能路由并返回能力（真操作需官方权限）；`run_module` 内也可用 `tools.cua`。
- UI/Trajectory：仅调用 `tools.cua` 的 `run_module` 显示「操作电脑 ×2」且原始 cua 子行走官方 CuaActionRow；`cua` 不被当作程序行；旧 `cua_run_code` 的 program 识别仍在（如可从传统模式/历史记录观察），PPTC 三个自研 ToolView 及延迟安装的 Trajectory 补丁继续生效。
- 官方新增只读 `tool-cordis`：PPTC 程序内 `tools.cordis_inspect` 可用且仍只读，主模型直调仍只有四个入口；不出现第五个顶层工具。
- 回归 `run_module` 共享别名、`run_server/stop_server` 回收与日志、日志文件预览、R-116 摘要、CUA 新行中文 UI 与亮暗主题；如未来工具命名再变需重跑静态锚点对比。

### 2026-12-30 DSH 0.4.1-alpha.1 实机回归（0.4.0，真实 Host 部分核验 + 隔离无头链路）

DSH 已由 lead 安装并重启到 0.4.1-alpha.1。`dsh_self_info` 与 `cordis_inspect` Host `Runtime.getVersion` 均返回 `0.4.1-alpha.1`（Electron 44.11.5 / Chrome 152 / Node 24.22.3，Host PID 15808）。本轮没有重启 DSH、没有改真实 profile。

#### 真实 Host（运行中的桌面实例）

- **PPTC 预设注册**：`list_agent_presets` 列出 `ptc — ptc [default, running, started as]: 1 tools / run_code` 与 `pptc — PPTC: 4 tools / run_code, run_module, run_server, stop_server`；PPTC 为独立可见预设，直接工具恰为四个，无 broken/重复项。实时 `Config.listConfigs` 目录（323 项）存在 `include:preset-pptc` 与 `include:dsh-pptc-client-anchor`。
- **SDK binding 实测（官方 ptc 会话）**：同一个真实 Host 的当前 `ptc` 会话里，`tools.cua` 与 `tools.cordis_inspect` 均为 `function` 且实际调用成功：`tools.cua({method:'getCapabilities',params:{}})` 返回 `platform:windows, sessionLocked:false, systemInput:true, permissions.accessibility/screenRecording:true`；`tools.cordis_inspect` 查询 `Runtime.getVersion` 得到 `0.4.1-alpha.1`，`Tool.listTools` 在官方 ptc 根只列 `run_code`。说明 0.4.1 的 CUA 与只读 Cordis 插件在桌面 Host 正常加载。
- **客户端实时注册**：`cordis_inspect` client `Slots.listSubTree {root:'tool.call.toolview'}` 的 `occupants` 中，PPTC 自研的三个 keyed view `run_module`、`run_server`、`stop_server` 均 `active:true, priority:0`；官方 `run_code`/`cua_run_code` 由 `source-code-toolview` 提供，`cordis_inspect` 由 `details-toolview` 提供，`cua` key 也已有 active 注册（官方 CUA）。说明 `dsh-pptc` 客户端锚点在 0.4.1 页面已加载并完成注册。
- **Trajectory 编译文本**：对升级后实际安装的 `@deepseek-ai/dsh-client-ui-trajectory/lib/client.js` 调用 PPTC `patchTrajectoryProgramFactory` 返回 patched source（+162 B），三个锚点全部命中。补丁后的 `isProgramTool` 仍为 `run_code || cua_run_code || run_module || run_server`，不包含原始 `cua`；原始 `cua` 保持 JSON 工具/官方 `CuaActionRow`，传统 `cua_run_code` 仍被识别为 program。

#### 隔离无头 PPTC 组合（真实 0.4.1 安装包与运行时）

HEADLESS runner `agents.create` 不使用 Agent Preset，因此为核验 PPTC 复合根的实际执行链路，在真实 0.4.1 安装上使用工作区临时 `DSH_HOME`（`.tmp/pptc-041/home`，隔离 profile、临时符号安装 dsh-pptc；已清理，未触碰真实 profile）：

- `dsh --profile headless --dump-config` 真实解析 bundle patch 得到 `preset-pptc`（`id:pptc / order:4`），其 plugins 含 `tool-cua`（`config.exposedTool:cua`）、`tool-cordis` 与 market 条件行；未出现组合错误。
- 因 headless 一条式 runner 直接创建无 preset 的 Agent，另在该**临时** profile 顶层把官方 `tool-registry-ptc` 设为 disabled，挂载 `@qeggs-dev/dsh-pptc` 复合根并加入 `tool-cua`/`tool-cordis` 行以模拟 PPTC 预设；由本机 PyServer 真实用户进程启动 Electron-as-Node 的 DSH 0.4.1 无头会话（隔离 workspace、`workspace-write`、`approval-policy never`），真实模型实际直接工具表只有 `run_code`、`run_module`、`run_server`、`stop_server` 四个。
  - `run_code`：`inspect('PPTC_RUN_CODE_OK', 1 + 1)` → `PPTC_RUN_CODE_OK 2`。同一程序中 `typeof tools.cua` 与 `typeof tools.cordis_inspect` 在该隔离 headless 组合为 `undefined`：headless base 没有桌面 Host 的 `cuaTools`/`cordisInspect` 服务，`tool-cua` 未挂载、`tool-cordis` 启动警告 `pending (waiting for service: cordisInspect)`；这是无头基础组合与桌面环境的差异，不是 PPTC 预设加载错误。真实桌面 Host 的这两项已在上节官方 ptc 会话实测可用。
  - `run_module`：`module:'node:path', as:'path'`，程序 `inspect('MODULE_BASENAME', path.basename('D:/Projects/Deepseek_Harness_Workspace/dsh_plugins/dsh-pptc/package.json'))` → `MODULE_BASENAME package.json`，Purpose 行为正常。注：PTC 程序不允许顶层 `return`（首轮探针写成 `return path.basename(...)` 时返回 `Return statement is not allowed here`），与 `run_code` 语法一致，改为 `inspect(...)` 后通过，不是插件缺陷。
  - `run_server`：实际启动 Node ESM HTTP 服务监听 `127.0.0.1:48761`，返回 `server_id: server-2e8b2ace`、后台任务 `pptc-server-c2d689d2de85452f` 与日志/脚本路径。随后 `run_code` 中 `fetch('http://127.0.0.1:48761/')` 返回 `SERVER_FETCH_STATUS 200 BODY pptc-041-ok`。
  - `stop_server`：返回 `Stopped server server-2e8b2ace and reclaimed background job pptc-server-c2d689d2de85452f`；随后 `run_code` 再 fetch 返回 `POST_STOP_FETCH stopped ECONNREFUSED`。
- 回归单测（Node 24.22.3，工作区 `.tmp/unit-temp` 作为 TEMP/TMP）：`node --test --test-isolation=none "tests/*.test.mjs"` → **56/56 通过**。本轮未修改插件代码，HEAD 基线 `17475c7`。

#### 遗留限制（未在真实 PPTC 会话里目视/直测的部分）

- 真实 Host 中新建 PPTC 会话所需的 `session_create` 审批卡，以及 `get_access_token`、CUA `getApp`、`developer_console` 的审批在本会话均未获用户应答（超时取消）；因此无法在真实桌面 GUI 的新 PPTC 会话里直接验证：PPTC preset scope 内 `tools.cua`/`tools.cordis_inspect` 的激活、仅调用 `tools.cua` 的 `run_module` 聚合显示「操作电脑 ×N」、Trajectory 打开后 `cua` 行与 `run_module/run_server` 代码面板的实际观感、R-116 错误摘要与亮暗主题。
- 已取得的替代证据：真实 Host 的 PPTC 预设已 active 且只有四个直接工具；真实桌面官方 ptc 会话（与 PPTC 共用相同 `tool-cua`/`tool-cordis` 行）内两个 SDK binding 实测成功；真实客户端页面三项 PPTC toolview active 且轨迹补丁对实际编译文件匹配；隔离真实 0.4.1 无头 PPTC 组合跑通四个直接工具与 HTTP 服务全链路。完成最后的 GUI 目视验收需要在已升级实例中由用户新建一个 PPTC 会话并执行一条含 `tools.cua` 与 `run_module`/`run_server` 的探针。
