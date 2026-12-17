---
name: dsh-pptc
description: Install and verify dsh-pptc for DeepSeek Harness PTC mode — adds run_module, run_server and stop_server as direct peers of run_code, plus ships the plugin bundle in this skill package.
---

# dsh-pptc — Persistent Programmatic Tool Calling

在 DSH 的 **PTC 预设** 中，把三个工具和 `run_code` 平级直接暴露给模型：

- `run_module`：把 JS 模块 / npm 库加载到 PTC 的持久运行时（与 `run_code` 同一个环境），其余参数与语义同 `run_code`。
- `run_server`：把一段长驻 Node ESM 程序作为后台任务启动，日志追加到工作区 `<cwd>/.dsh-pptc/logs/<server_id>.log`，不直接返回日志。
- `stop_server`：停止服务器，等待进程结束并用 `ctx.jobs.remove` 回收后台任务。

本 skill 包结构：`SKILL.md`、`references/`、`plugin/dsh-pptc-0.1.1.tgz`。

## 要求

- 运行中的 DSH 为 0.3.0-rc.3（`engines.dsh: ^0.3.0-rc.3`）。
- 使用 PTC 预设（`ptc`），其中带 `tool-jobs`、shell 执行器、sandboxPolicy。`dsh-lib-cache` 是 npm/HTTP 模块的可选依赖。
- 安装会覆盖 `preset-ptc` 行（bundle patch），把内置的 `tool-registry-ptc` 替换为 `@qeggs-dev/dsh-pptc`。

## 安装

1. 从 GitHub 安装：`plugin_manager` → `action: install_bundle` → `target: github:qeggs-dev/dsh-pptc`。
2. 或离线安装：用 `plugin_manager` 的 `install_bundle`，`target` 指向本 skill 包内 `plugin/dsh-pptc-0.1.1.tgz` 的绝对路径；也可在 **Plugins → Add plugin** 里选择该 tgz（或解压出来的 `dsh-pptc` 源目录）。安装包会解压到 profile，由 DSH 安装它的依赖并把它加入 bundle 列表。
3. 等返回 `application: applied`。确认没有别的 bundle 在更后层覆盖 `preset-ptc`。
4. **新开一个 PTC 会话**（已存在的 PTC 会话保持旧修订）。

## 验收

1. 单元测试（如果拿到的是源码目录）：

   ```sh
   node --test --test-isolation=none "tests/*.test.mjs"
   ```

   预期 47 项全绿。

2. 在新 PTC 会话中直接调用以下三个工具（它们应和 `run_code` 同时出现在模型可见的工具 schema 中）：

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

4. UI：新 PTC 会话里三个工具显示为专用折叠行；展开有带行号源码、复制按钮和输出，`run_server` 的 `log_path` 可点击在文件预览打开。

## 卸载

`plugin_manager` `remove_bundle` target `@qeggs-dev/dsh-pptc`。卸载后内置的 `ptc` 预设（仅 `run_code`）恢复。
