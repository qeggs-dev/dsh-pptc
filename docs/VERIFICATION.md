# 验证

## 1. 单元测试

在 `dsh-pptc` 包目录执行：

```sh
node --test --test-isolation=none "tests/*.test.mjs"
```

预期：**34** 项全部通过。覆盖复合 root、`run_module`、模块解析、`run_server` / `stop_server`、后续回收与 Purpose 行（见 [DEVELOPMENT.md](DEVELOPMENT.md#测试)）。

## 2. 安装后检查

1. `plugin_manager` 的 `install_bundle` 返回 `application: applied`（或 UI 的 Plugins 页显示启用）。
2. **新开一个 PTC 会话**（已有 PTC 会话仍保留旧插件修订）。
3. 模型可直调的四个工具是 `run_code`、`run_module`、`run_server`、`stop_server`；其它工具仍只作为 SDK 绑定出现。可以查看 `list_agent_presets` 的 ptc 行（4 tools）或新会话第一轮的工具 schema。

## 3. run_module 冒烟

在新 PTC 会话直接调用：

```ts
run_module({ module: 'node:path', as: 'pptc_path', description: 'Load path for smoke check', code: 'inspect(pptc_path.basename("/a/b.txt"))', timeoutMs: 30000 })
```

- 返回的第一段应有 `Purpose: Load path for smoke check`；程序输出含 `b.txt`。
- 随后在同一会话 `run_code`：`inspect(typeof pptc_path, pptc_path.join('a','b'))` → 显示 `object` 且能 `join`（证明别名进入同一持久运行时）。
- 无 `code` 时只加载模块并输出 `Export keys:`。
- 有 `dsh-lib-cache` 时可试 `run_module({ module: 'npm:lodash@4', as: 'pptc_lodash', description: 'Load lodash for smoke check', code: 'inspect(pptc_lodash.chunk([1,2,3,4],2))' })`。
- 无效别名（如 `as: 'tools'`）应在未执行 code 前被拒绝。

## 4. run_server / stop_server 冒烟

在新 PTC 会话直接调用：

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
- 安装 / 卸载后：卸载 bundle 会移除覆盖层，内置 PTC 预设恢复只暴露 `run_code`。

## 实测记录

待填：安装后按以上步骤执行的实际结果（日期、DSH 版本、是否全通过）。
