# 用法

## PTC 模式里直接可调用的工具

-内置 PTC 预设只把 `run_code` 一个入口直接给模型；其余工具都作为 SDK 函数藏在程序里的 `tools.*`。本插件**不改写内置 PTC**，而是注册一个独立的 **PPTC** 预设（Loader row `preset-pptc`、preset id `pptc`、显示名 `PPTC`、order 4），将 DSH 0.4.1-alpha.1 官方 PTC 的插件表复制一份并把工具根换成 `dsh-pptc`。新开一个选择 **PPTC** 预设的会话后，根注册表同时暴露四个直接入口（原版 PTC 仍只有 `run_code`）：

| 工具 | 作用 |
| --- | --- |
| `run_code` | 与原版完全相同的 PTC 程序入口 |
| `run_module` | 把 JS 模块加载进持久 PTC 运行时，然后可照常执行 TypeScript 程序 |
| `run_server` | 把一段长驻 Node.js 程序注册为后台任务，日志追加到工作区文件 |
| `stop_server` | 停掉 `run_server` 启动的服务器并回收后台任务 |

它们四个都出现在模型可见的工具 schema 里。其余工具（包括 0.4.1-alpha.1 的 `cua` 与只读 `cordis_inspect`）仍只能从 `run_code` / `run_module` 的程序中通过 SDK `tools.<name>(args)` 调用。

### DSH 0.4.1-alpha.1：CUA 与只读 Cordis 检查

- 0.4.1-alpha.1 起，原生提供方不再自动给所有 Agent 注册电脑操作；预设必须显式挂载 `@deepseek-ai/dsh-tool-cua`。PPTC 快照按官方 `ptc` 在 `tool-jobs` 后加入 `id: tool-cua`、`name: '@deepseek-ai/dsh-tool-cua'`、`config.exposedTool: cua`。
- 此配置下 `tool-cua` 注册的是原名 `cua` 的普通 JSON 工具（不是旧的独立 `cua_run_code` 程序）。因为 PPTC 的工具根是复合 PTC 注册表，它不是模型可直调的第五个顶层工具，而是进入 SDK：在 `run_code` 或 `run_module` 里调用 `await tools.cua({ method: 'getCapabilities', ... })`。它走官方 CUA 路由、权限、原生连接和官方 `CuaActionRow` ToolView；本插件没有重写 `cua` 的 ToolView。
- 活动分类：官方 0.4.1-alpha.1 与 dsh-pptc 的映射一致，`cua → computer → 操作电脑 / Computer use`，传统 `cua_run_code → commands`。因此 `run_module` 只调用两次 `tools.cua` 时聚合标题为「操作电脑 ×2」；`cua` 与 `cua_run_code` 混合调用不共享活动，显示通用「工具调用」。
- 轨迹识别：`cua` 参数是 JSON（没有 `code` 字段），官方和本插件都**不**把它当 program 行；传统 `cua_run_code` 仍保留在 `isProgramTool` 的官方名单里，补丁只追加 `run_module` / `run_server`。
- 为保持官方 PTC 快照一致，PPTC 同时加入新版新增的只读 `tool-cordis`（`cordis_inspect`）；它也只经 `tools.cordis_inspect` 作为 SDK 绑定出现。`tool-plugin-market` 的 `disabled` 条件同步为官方值。

三个新工具都要求必填 `description`（英文即可，5–10 词说明本次调用目的）。每个工具结果的第一段会以 `Purpose: <description>` 开头。

## UI 上的专用工具视图

`dsh-pptc` 的客户端在官方 `tool.call.toolview` slot 里为 `run_module`、`run_server`、`stop_server` 各注册一个专用 view（[client.js](../client.js)）：

- 无子调用时的行标题分别是「运行模块 / 运行服务器 / 停止服务器」；后面是 `description` 摘要。折叠态**不显示**源码 / 输出；点击或按 Enter / Space 展开。
- `run_module` 是程序入口：一旦调用了子工具（`block.subCalls` 非空），折叠标题按官方 `ProgramCallRow` 同一套 `tool.activity.*` 文案显示共享活动（`glob`/`grep` → 「查找文件」、`read` → 「读取文件」等），没有共享活动时显示「工具调用」；子调用多于 1 个才在标题后加 `×N`。折叠时把该调用自己的 `[data-subcalls]` wrapper 用 CSS `:has(…)` 收起；展开后恢复显示官方 `SubCallList` 的子工具行（保留 20/24 展开语义）。
- 展开的源码块有行号、JS/TS 语法高亮与「复制代码」按钮：token 用 `--shiki-token-*` 的宿主配色（keyword / string / comment / number / constant / function / punctuation），跟随亮暗主题；输出放在 host 的 code-block 色 token 上。
- `run_module` 展开显示模块名、绑定别名、源码、输出。
- `run_server` / `stop_server` 展开显示 `server_id`、`job_id`、`log_path`、`script_path`；日志与脚本路径可点击，交给宿主的 `openFile` 在右侧文件预览里打开。
- 折叠摘要始终显示本次调用的 `description`：换行/连续空白折叠为单行，超长截断至最多 500 字符（含 …），缺失/空白时显示本地化回退「未提供操作描述 / no description provided」。失败时仍显示该描述，只用 Error 色与 `data-state='error'` 标红，原始错误仅在展开的输出里；interrupted 显示 Stopped 色；失败/中断/运行状态有不可见的 assistive 文本。
- UI 用的结构化信息来自 Host 工具的 `output.presentationMeta`（`{module, alias}` 与 server 返回的字段），不靠解析结果文本。

样式全部走宿主 `--dsw-alias-*` / `--dsw-*` / `--shiki-*` token，不引入第三方 UI 依赖；`useDisclosure` 使用宿主 slot 提供的 hook，随 Turn 重置。

### 轨迹（Trajectory）视图

- 官方「轨迹」标签的 `dsh-client-ui-trajectory` 把 program 工具写死为 `run_code` / `cua_run_code`。本插件在客户端启动后（等待 `ctx.modules` 就绪、Trajectory 延迟加载完成且 boot 同步结束后）对它的**内存 factory** 做一次定向源码补丁，不改磁盘上的 DSH 安装文件；`stop_server` 无源码，仍是普通工具行。
- `run_module`、`run_server` 加入 `isProgramTool` 后，轨迹列表的行摘要按 `run_code` 同一规则显示为工具名 + `description`（不再直接展示原始 JSON 参数）；点开记录进入 Inspector 后出现「代码 / 结果 / Schema / 计时」标签，源码由官方 Shiki `CodeBlock` 渲染并随亮暗主题着色。
- `run_server` 的 `code` 是 JavaScript ESM，但用 TypeScript grammar 着色（与 `run_code` 同一 Shiki 语法，JS 是 TS 子集）；没有 `code` 的 `run_module`（只加载模块）也可识别为 program 行并显示 description（代码 tab 为空）。
- 补丁只接受已适配的 `dsh-client-ui-trajectory` 编译文本：0.4.1-alpha.1 的三个匹配字符串与 0.4.0 系列仍逐字相同（0.4.0-alpha.1 已实机验证；0.4.1-alpha.1 已在真实安装包编译文本上实测命中补丁锚点）；不匹配时跳过并 `console.warn`，原轨迹 UI 不受影响。Trajectory 可能在 `dsh-pptc` 立即加载后延迟就绪；0.3.1 起安装器持续等待到可替换且同步结束（可取消），不再固定 6 秒后放弃。

## run_module

参数与 `run_code` 相同：`code`（这里可选）、`description`（必填）、`timeoutMs`、`sandbox_permissions`、`justification` 等；另外多两个参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `module` | 是 | 要加载的模块：`node:` 内置模块、绝对路径、相对当前工作目录的路径、`file:` / `data:` URL、裸包名，或 `npm:<package>@<range>[/<file>]` |
| `as` | 否 | 把模块命名空间挂到 `globalThis[as]` 的合法 JS 标识符；默认从模块名派生（`node:path` → `path`，`lodash@4` → `lodash`，`./my-lib.js` → `my_lib`） |
| `code` | 否 | 加载模块之后要执行的 TypeScript 程序。与 `run_code` 的 `code` 完全同语义；省略时只加载模块并列出 export 键 |

### 发生了什么

`run_module` 把下面这样的前缀拼到你的 `code` 前面，然后**直接委托给真正的 `run_code` 入口**执行：

```ts
globalThis["path"] = await import("node:path");
<你的 code>
```

因此：

- 与 `run_code` 共享同一个持久 REPL 环境（`stateOwner` 是同一个 Agent）：同一会话里后续的 `run_code` 可以直接用这个全局别名，直到运行时被重置/释放。
- 共享同一套 `tools.*` SDK、`inspect(...)` 输出、图像、超时预算、沙箱策略、审批、持久状态与子调用日志。
- `timeoutMs`、`sandbox_permissions`、`justification` 会原样交给 `run_code` 执行。
- 返回值的形状与 `run_code` 完全相同（`logs` + 可选 `outputTruncated` / `sandbox`）。

### module 说明符怎么解析

1. Node 内置模块（`node:path`、`fs` 等）原样使用；
2. `file:`、`data:` URL 原样使用；`http(s)://` URL 经 `dsh-lib-cache` 下载缓存后变成 `file:` URL；
3. 绝对路径、`./` / `../` 相对路径在宿主侧相对会话当前目录解析成 `file:` URL；
4. `npm:<spec>` 经 `dsh-lib-cache` 的 npm 源解析并缓存（整包），返回缓存入口的 `file:` URL；
5. 裸包名先尝试从会话工作目录的 `node_modules` 解析（`createRequire`）；失败后若 `dsh-lib-cache` 可用，再按 `npm:<spec>` 解析。

`dsh-lib-cache` 是可选依赖：没有它时 `npm:` 与 HTTP(S) 模块会给出明确错误；本地路径、内置模块与工作区 node_modules 里的包仍可用。

### 默认别名怎么来

`node:path` → `path`；`lodash@4.17.21` → `lodash`；`@scope/pkg@1` → `pkg`；`./libs/my-tools.js` → `my_tools`；数字开头加 `_`。

`as` 必须是合法 JS 标识符，且不能是 JS 保留字或运行时全局名（`tools`、`inspect`、`Image`、`console`、`globalThis`、`process`、`require`、`module`、`exports`、`__dirname`、`__filename`）。非法别名会在执行前拒绝。

### 例子

```ts
// 加载内置模块并马上用
run_module({
  module: 'node:path',
  as: 'path',
  code: 'inspect(path.basename("/a/b.txt"))',
  description: 'Load path and inspect a basename',
})

// 加载 npm 库（需要 dsh-lib-cache），然后之后直接 run_code 使用 lodash
run_module({ module: 'npm:lodash@4', as: 'lodash', description: 'Load lodash into the PTC runtime' })
// 之后的 run_code 里可写：inspect(lodash.chunk([1,2,3,4], 2))

// 从工作区文件加载一个 ESM 模块；code 省略时返回 export 键
run_module({ module: './libs/math-tools.mjs', as: 'mathTools', description: 'Load local math tools' })
```

模块解析后由 Node 的 `import()` 执行并缓存（Node 语义：同一个 URL 再 import 得到同一个命名空间实例）。所以在会话内重复加载同 URL 不会重新执行模块顶层；重置运行时状态后需重新加载。

## run_server

参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `code` | 是 | 长驻的 Node.js **ESM** 程序源码（`.mjs`，允许顶层 `await`）。不能是 TypeScript；也**不提供** `tools` SDK / `inspect` 这些 PTC 程序全局 |
| `description` | 是 | 本次调用的目的；默认同时作为后台任务 label 的主体 |
| `label` | 否 | 给 `job_list` 显示的一行短标签；默认用 `description`；最终 label 以 `[<server_id>] ` 前缀且最多 120 字符 |

### 发生了什么

1. 在 `<会话工作区>/.dsh-pptc/servers/<server_id>.mjs` 写入 `code`；
2. 通过 `ctx.shell`（保留当前会话的文件沙箱策略）在会话工作目录启动 Node 进程。Electron 宿主下会给子进程 `ELECTRON_RUN_AS_NODE=1`；
3. 用 shell 的追加重定向把该进程的 stdout 与 stderr 追加到 `<会话工作区>/.dsh-pptc/logs/<server_id>.log`；**日志不会作为 `run_server` 的返回值**；
4. 用 `ctx.jobs.start` 注册 kind 为 `pptc-server` 的后台任务，owner 是当前会话；`toolCall` 记录本次调用身份；
5. 立即返回元数据：

```json
{
  "server_id": "server-1a2b3c4d",
  "job_id": "pptc-server-<16 位短 uuid>",
  "status": "running",
  "log_path": "<workspace>/.dsh-pptc/logs/server-1a2b3c4d.log",
  "script_path": "<workspace>/.dsh-pptc/servers/server-1a2b3c4d.mjs"
}
```

`server_id` 是稳定、可见、每次会话内唯一的 id，用 `stop_server` 时要传它。`job_id` 是 `job_list` / `job_output` / `job_kill` 看到的那个任务 id。

### 日志与后台任务

- 读日志用普通 `read` / `grep` 工具读 `log_path`。日志文件在工作区内，跨 DSH 重启仍在。
- 后台任务会出现在 `job_list`；它的 output ring 不接收日志（日志只在文件里），所以 `job_output` 看到的是空输出。
- 进程自然退出时：退出码 0 → job `completed`；非 0 → job `failed`（带 `exit code: N` detail）。`dsh-tool-jobs` 的完成通知照常发送（没有内联输出）。
- 如果 `job_kill` 或会话 teardown 取消了这个 job，我们的 `cancel` 会杀掉子进程。
- 日志追加写，不做轮转。文件名就是 server_id，脚本和日志都留在 `.dsh-pptc/` 下。

### 例子

```ts
const { server_id, log_path } = run_server({
  code: `
import http from 'node:http'
const server = http.createServer((_req, res) => res.end('ok'))
server.listen(0, '127.0.0.1', () => console.log(JSON.stringify(server.address())))
`,
  description: 'Start a synthetic HTTP echo server',
})
// 用 read 工具读 log_path，找到实际端口。
// 之后：stop_server({ server_id, description: 'Stop the synthetic HTTP server' })
```

## stop_server

参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `server_id` | 是 | `run_server` 返回的 server_id |
| `description` | 是 | 本次调用的目的 |

它只允许当前会话停自己名下的服务器（owner 是当前 Agent 的 SessionId）。流程：

1. 若 job 在 `running` / `stopping`：`ctx.jobs.kill(job_id, owner, 'stop_server')` 触发我们的 `cancel` → `handle.kill()`；
2. `ctx.jobs.wait(...)` 等到终态（默认最多 30 秒；超时抛错且不删任务）；
3. `ctx.jobs.remove(...)` 把已终结的 job 从 `job_list` 移除（回收后台任务）；
4. 从插件内存的 server 表删除该 server，返回 `{ server_id, job_id, status: 'stopped', log_path, script_path }`。

自然退出但尚未回收的任务也可以再调用 `stop_server`：它会直接 `remove` 这个已终结的 job，不再 kill。
未知的或别的会话的 server_id 一律报 `no server with id "..." belongs to this session`。

## 生命周期与清理

- 插件卸载 / 预设重载时，会先对每个仍登记的 server 调 `ctx.jobs.kill`，等终态后 `jobs.remove`；
- 会话关闭时 `ctx.jobs` 会做 owner teardown，经我们的 `cancel` 杀子进程；
- 服务器自然退出后，后台任务记录仍留在 `job_list`，直到用 `stop_server`（或 `job_kill` 后 `stop_server`）回收；
- DSH 重启后，`.dsh-pptc/` 下的脚本与日志还在，但插件内存中的 server 记录与 job 记录消失，不能再 `stop_server` 旧 id。

## 配置

`dsh-pptc` 接收与 `@deepseek-ai/dsh-tool-registry-ptc` 相同的配置 schema，可在 PPTC 预设的 `dsh-pptc` 行加 `config`：

```yaml
config:
  maxSubCallsPerMinute: 1024
  maxParallelSubCalls: 10
```

这两个值原样交给内层 `PtcToolRegistry`，控制 `run_code` / `run_module` 程序的子调用预算与并发。
