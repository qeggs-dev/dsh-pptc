# dsh-pptc

**Persistent Programmatic Tool Calling**：给 DeepSeek Harness 的 **PTC 模式** 增加三个与 `run_code` 平级的直接工具。

- `run_module` — 把 JavaScript 模块 / npm 库带进 PTC 的持久运行时，然后可照常执行一段程序
- `run_server` — 持续运行一段 Node.js 程序，注册为 DSH 后台任务，stdout/stderr 写入工作区日志而不直接返回
- `stop_server` — 停止服务器并把对应后台任务回收
- 聊天 UI 里有与官方 `run_code` 同风格的可展开专用卡片：折叠时只显示摘要并收起子调用，展开后显示带行号的语法高亮源码（可复制）、模块别名 / 服务器 ID / 日志路径（可打开文件预览）与输出；`run_module` 调用了子工具时，标题会显示官方同款活动名（如 `glob` → 「查找文件」）
- 官方「轨迹」视图里，`run_module` 与 `run_server` 记录也按 `run_code` 的 program 行规则显示名称 + description；点开后有「代码」tab 的宿主 Shiki 高亮源码（`run_server` 的 JavaScript ESM 用 TypeScript grammar）以及「结果 / Schema / 计时」标签
- 适配 DSH 0.4.1-alpha.1 的 CUA 预设新规：PPTC 的预设行含官方 `tool-cua`（`exposedTool: cua`），程序里通过 `tools.cua` 使用电脑操作；传统 `cua_run_code` 只作为既有程序工具保持识别

## 安装

仓库：<https://github.com/qeggs-dev/dsh-pptc>。本包是 DSH bundle（`@qeggs-dev/dsh-pptc`，`engines.dsh: ^0.4.0-alpha.1`，已覆盖 `0.4.1-alpha.1`；当前预设快照、兼容审计与单测针对 `0.4.1-alpha.1`，此前 0.4.0-alpha.1 实机验收见 [docs/VERIFICATION.md](docs/VERIFICATION.md)；0.4.1-alpha.1 的实机回归范围与遗留限制见同一文档）。

1. 用 `plugin_manager` 的 `install_bundle`：`target` 填 `github:qeggs-dev/dsh-pptc`（或本目录 / `dist/` 里的 `.tgz`）。
   也可在 **Plugins → Add plugin** 里选择本目录或打包好的 `.tgz`。
2. 确认安装结果 `application: applied`。bundle patch 新增独立 **PPTC** 预设（Loader row `preset-pptc`、preset id `pptc`、显示名 `PPTC`），**不改写内置 `ptc`**。它的 plugins 是 DSH 0.4.1-alpha.1 内置 PTC 的副本（含 `progress-updates`、`tool-jobs`、`tool-cua` 的 `exposedTool: cua` 配置和只读 `tool-cordis`，已移除 workflow/ralph 相关条目），只把 `tool-registry-ptc` 换成 `dsh-pptc`。顶层直接工具仍只有四个；`cua`、`cordis_inspect` 等通过程序里的 `tools.*` SDK 调用。
3. **新开一个选择 PPTC 预设的会话**。原版 PTC 保留且仍只有 `run_code`；已有预设会话保留旧修订，不会自动切换。
4. PPTC 会话直接可调用的工具应为：`run_code`、`run_module`、`run_server`、`stop_server`。

卸载：`plugin_manager` `remove_bundle` target `@qeggs-dev/dsh-pptc`；独立 `PPTC` 预设随之移除，内置 `ptc` 从未被改写。

## 快速开始

- 加载内置模块并执行程序：`run_module({ module: "node:path", as: "path", description: "Load path for a basename demo", code: "inspect(path.basename('/a/b.txt'))" })`
- 加载 npm 库（有 `dsh-lib-cache` 时）：`run_module({ module: "npm:lodash@4", as: "lodash", description: "Load lodash", code: "inspect(lodash.chunk([1,2,3,4], 2))" })`
- 启动长驻程序：`run_server({ code: "...你的 Node ESM 程序...", description: "Serve synthetic HTTP requests" })`，看返回的 `log_path`，用 `stop_server({ server_id: "...", description: "Stop the synthetic server" })` 结束并回收任务。

## 文档索引

- [完整用法（参数、返回、例子）](docs/USAGE.md)
- [边界与已知限制](docs/BOUNDARIES.md)
- [验证步骤](docs/VERIFICATION.md)
- [开发与架构](docs/DEVELOPMENT.md)
- [给 Agent 的安装与验收 skill](SKILL.md)

## 环境要求

- DSH `0.4.1-alpha.1`（`engines.dsh: ^0.4.0-alpha.1` 已覆盖，无需修改）；安装后新增独立、自定义可见的 `PPTC` 预设。
- PPTC 预设的插件表复制 DSH 0.4.1-alpha.1 官方 PTC 快照，沿用其 `progress-updates`、`ptcRuntime`、`tools`、`systemPrompt`、`tool-jobs`（`ctx.jobs`）、`tool-cua`（`exposedTool: cua`）、只读 `tool-cordis` 与 shell 执行器；workflow/ralph 工具已移除，委派任务用 subagent。0.4.1-alpha.1 起预设不加载 `tool-cua` 就没有电脑操作工具，PPTC 已显式加载。
- 可选：`dsh-lib-cache`，用于 `npm:` / HTTP(S) 模块地址。

## 许可证

[MIT](LICENSE) © Qeggs
