# 验证

## 1. 单元测试

在 `dsh-pptc` 包目录执行：

```sh
node --test --test-isolation=none "tests/*.test.mjs"
```

预期：**52** 项全部通过（其中 12 项是 node:vm 客户端 toolview 测试）。覆盖复合 root、`run_module`、模块解析、`run_server` / `stop_server`、后续回收、Purpose 行、presentationMeta、客户端 toolview、语法高亮、子工具活动标题与轨迹 factory 补丁；另含 0.4.0-alpha.1 PPTC 快照与 activity 映射回归（见 [DEVELOPMENT.md](DEVELOPMENT.md#测试)）。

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
- 失败的结果折叠摘要用错误色显示首行；刷新/重新挂载后默认折叠。
- 配置了 `dsh.client` 后，页面启动时加载 `client.js` 并在 `tool.call.toolview` 注册三个 key；扩展的 `presentationMeta` 在 `tool/result.meta` 可见。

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
