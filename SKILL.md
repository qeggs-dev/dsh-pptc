---
name: dsh-pptc
description: Install and verify dsh-pptc for DeepSeek Harness PTC mode — adds run_module, run_server and stop_server as direct peers of run_code, plus ships the plugin bundle in this skill package.
---

# dsh-pptc — Persistent Programmatic Tool Calling

安装后注册独立的 **PPTC** 预设（不改写内置 PTC）；在其中把三个工具和 `run_code` 平级直接暴露给模型：

- `run_module`：把 JS 模块 / npm 库加载到 PTC 的持久运行时（与 `run_code` 同一个环境），其余参数与语义同 `run_code`。
- `run_server`：把一段长驻 Node ESM 程序作为后台任务启动，日志追加到工作区 `<cwd>/.dsh-pptc/logs/<server_id>.log`，不直接返回日志。
- `stop_server`：停止服务器，等待进程结束并用 `ctx.jobs.remove` 回收后台任务。

本 skill 包结构：`SKILL.md`、`references/`、`plugin/dsh-pptc-0.4.0.tgz`。

## 要求

- DSH `0.4.1-alpha.1`（`engines.dsh: ^0.4.0-alpha.1` 已覆盖；更早的 0.4.0-alpha.1 实机验收见仓库 docs/VERIFICATION.md）。
- 新 **PPTC** 预设（`id: pptc` / Loader row `preset-pptc`）的插件表复制 DSH 0.4.1-alpha.1 官方 PTC（含 `progress-updates`、`tool-jobs`、`tool-cua`（`exposedTool: cua`）、只读 `tool-cordis`、shell 执行器、sandboxPolicy），只把 `tool-registry-ptc` 替换为 `@qeggs-dev/dsh-pptc`；原版 PTC 预设保留。workflow/ralph 工具已移除，委派任务用 subagent 工具；`dsh-lib-cache` 是 npm/HTTP 模块的可选依赖。

  0.4.1-alpha.1 起电脑操作必须由预设显式加载 `@deepseek-ai/dsh-tool-cua`。PPTC 用 `exposedTool: cua`：在 `run_code` / `run_module` 程序里通过 `tools.cua` 调用（不是第五个顶层直接工具；传统 `cua_run_code` 仍保持官方兼容识别）。

## 安装

1. 从 GitHub 安装：`plugin_manager` → `action: install_bundle` → `target: github:qeggs-dev/dsh-pptc`。
2. 或离线安装：用 `plugin_manager` 的 `install_bundle`，`target` 指向本 skill 包内 `plugin/dsh-pptc-0.4.0.tgz` 的绝对路径；也可在 **Plugins → Add plugin** 里选择该 tgz（或解压出来的 `dsh-pptc` 源目录）。安装包会解压到 profile，由 DSH 安装它的依赖并把它加入 bundle 列表。
3. 等返回 `application: applied`。确认预设列表里同时有原版 `ptc` 和新增的 **PPTC**（`preset-pptc`）；没有别的 bundle 以相同 id 覆盖 `preset-pptc`。
4. **新开一个选择 PPTC 预设的会话**（旧会话与 PTC 会话保持旧修订，原版 PTC 仍只有 `run_code`）。

## 验收

1. 单元测试（如果拿到的是源码目录）：

   ```sh
   node --test --test-isolation=none "tests/*.test.mjs"
   ```

   预期 56 项全绿（含 15 项 node:vm 客户端测试）。

2. 在新 PPTC 会话中直接调用以下三个工具（它们应和 `run_code` 同时出现在模型可见的工具 schema 中）：

   ```ts
   run_module({ module: 'node:path', as: 'pptc_path', description: 'Load path for smoke check', code: 'inspect(pptc_path.basename("/a/b.txt"))' })
   ```

   期望结果含 `Purpose:` 行并以 `b.txt` 结尾；随后调用 `run_code` 能直接用 `pptc_path`。

   ```ts
   const started = run_server({ code: "setInterval(() => console.log('pptc tick'), 200)", description: 'Start a synthetic ticking server' })
   ```

   期望返回 `server_id`、`job_id`、`log_path`（在会话工作区 `.dsh-pptc/logs/` 下）；`read` 该 log_path 能看到 `pptc tick`；`job_list` 出现 `pptc-server` 任务；run_server 返回里没有日志正文。

   ```ts
   stop_server({ server_id: started.server_id, description: 'Stop the synthetic ticking server' })
   ```

   期望返回 `status: 'stopped'`，`job_list` 中该任务消失，日志文件仍在。

3. 详细参数 / 边界见 `references/USAGE.md` 与 `references/BOUNDARIES.md`。

4. UI：新 PPTC 会话里三个工具显示为专用折叠行；展开有带行号源码、复制按钮和输出，`run_server` 的 `log_path` 可点击在文件预览打开。

## 卸载

`plugin_manager` `remove_bundle` target `@qeggs-dev/dsh-pptc`。卸载后独立的 `PPTC` 预设消失；内置 `ptc` 始终未改写（仅 `run_code`）。
