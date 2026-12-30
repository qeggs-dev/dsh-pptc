/**
 * dsh-pptc — Client half.
 *
 * Registers business toolviews for run_module, run_server and stop_server in
 * the official tool.call.toolview keyed slot. The rows stay collapsed with the
 * official disclosure semantics, then expand to show the program source, a
 * copy button, module metadata, the server id/log path (openable through the
 * host file preview) and the result text. For run_module (a program tool)
 * the collapsed row also hides the ToolCallTree sub-call wrapper, matching how
 * official run_code hides sub-calls until its program row is opened.
 */
window.__ModuleLoader__.load({
  id: '@qeggs-dev/dsh-pptc',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement

    const NS = 'dsh-pptc'
    const STYLE_ID = 'dsh-pptc-toolview-style'
    const SLOT = 'tool.call.toolview'
    const TOOL_NAMES = ['run_module', 'run_server', 'stop_server']
    const TITLE_KEYS = { run_module: 'titleRunModule', run_server: 'titleRunServer', stop_server: 'titleStopServer' }
    const DESCRIPTION_MAX = 500

    const MESSAGES = {
      zh: {
        titleRunModule: '运行模块',
        titleRunServer: '运行服务器',
        titleStopServer: '停止服务器',
        preparing: '准备中…',
        running: '运行中',
        failed: '失败',
        stopped: '已中断',
        noDescription: '未提供操作描述',
        moduleLabel: '模块',
        aliasLabel: '绑定别名',
        serverIdLabel: '服务器 ID',
        jobIdLabel: '后台任务 ID',
        logPathLabel: '日志文件',
        scriptPathLabel: '脚本文件',
        codeLabel: '程序',
        outputLabel: '输出',
        copyCode: '复制代码',
        copied: '已复制',
        openFileHint: '在文件预览中打开',
        inspectAction: '查看调用轨迹',
        subcallsHint: '子调用',
        titleToolCall: '工具调用',
        'activity.read': '读取文件',
        'activity.search': '查找文件',
        'activity.edit': '编辑文件',
        'activity.commands': '运行命令',
        'activity.web': '联网',
        'activity.agents': '子智能体',
        'activity.plan': '计划',
        'activity.questions': '提问',
        'activity.tasks': '管理任务',
        'activity.sessions': '读取会话',
        'activity.computer': '操作电脑',
        'activity.browser': '操作浏览器',
        'activity.messages': '消息',
        'activity.skills': '加载技能',
        'activity.deliverables': '交付文件',
        'activity.plugins': '管理插件',
      },
      en: {
        titleRunModule: 'Run module',
        titleRunServer: 'Run server',
        titleStopServer: 'Stop server',
        preparing: 'Preparing…',
        running: 'Running',
        failed: 'Failed',
        stopped: 'Stopped',
        noDescription: 'no description provided',
        moduleLabel: 'Module',
        aliasLabel: 'Bound as',
        serverIdLabel: 'Server ID',
        jobIdLabel: 'Background job ID',
        logPathLabel: 'Log file',
        scriptPathLabel: 'Script file',
        codeLabel: 'Program',
        outputLabel: 'Output',
        copyCode: 'Copy code',
        copied: 'Copied',
        openFileHint: 'Open in the file preview',
        inspectAction: 'Inspect call',
        subcallsHint: 'sub-calls',
        titleToolCall: 'Tool call',
        'activity.read': 'Read file',
        'activity.search': 'Find text',
        'activity.edit': 'Edit file',
        'activity.commands': 'Run command',
        'activity.web': 'Web',
        'activity.agents': 'Subagent',
        'activity.plan': 'Plan',
        'activity.questions': 'Ask question',
        'activity.tasks': 'Manage tasks',
        'activity.sessions': 'Read session',
        'activity.computer': 'Computer use',
        'activity.browser': 'Browser use',
        'activity.messages': 'Message',
        'activity.skills': 'Load skill',
        'activity.deliverables': 'Present file',
        'activity.plugins': 'Manage plugin',
      },
    }

    const CSS = "/* dsh-pptc toolviews: host-token-only styles, modelled on ui-tool's ToolRow/DisclosureRow. */\n.pptc-tv{display:flex;flex-direction:column;width:100%;min-width:0}\n.pptc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}\n.pptc-head{display:flex;align-items:center;min-width:0;min-height:calc(24px + var(--dsh-content-font-delta,0px));color:var(--dsw-alias-label-tertiary);transition:color 100ms ease}\n.pptc-head[data-expandable='true']{cursor:pointer}\n.pptc-head[data-expandable='true']:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px;border-radius:6px}\n@media (hover:hover){.pptc-head[data-expandable='true']:hover{color:var(--dsw-alias-label-secondary)}}\n.pptc-leading{flex:none;display:inline-flex;align-items:center;justify-content:center;width:calc(16px + var(--dsh-content-font-delta,0px));height:calc(16px + var(--dsh-content-font-delta,0px));margin-right:6px;color:inherit}\n.pptc-leading svg{width:calc(14px + var(--dsh-content-font-delta,0px));height:calc(14px + var(--dsh-content-font-delta,0px));display:block}\n.pptc-title{flex:none;font-size:var(--dsh-content-font-size-secondary,13px);line-height:calc(24px + var(--dsh-content-font-delta,0px));font-weight:400;color:inherit}\n.pptc-sep{flex:none;width:2px;height:2px;border-radius:1px;margin:0 8px;background:var(--dsw-alias-label-caption)}\n.pptc-summary{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--dsh-content-font-size-secondary,13px);line-height:calc(24px + var(--dsh-content-font-delta,0px))}\n.pptc-summary[data-state='error']{color:var(--dsw-alias-state-error-primary)}\n.pptc-summary[data-state='stopped']{color:var(--dsw-alias-state-warn-label)}\n.pptc-count{flex:none;margin-left:6px;font-size:var(--dsh-content-font-size-secondary,13px);color:var(--dsw-alias-label-caption)}\n.pptc-chip{flex:none;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-left:8px;padding:0 6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-markdown-code-block-banner);font:var(--dsw-font-markdown-code-block-small);color:var(--dsw-alias-label-secondary)}\n.pptc-body{display:flex;flex-direction:column;gap:4px;min-width:0;margin:4px 0 4px 4px}\n.pptc-code-card{border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-markdown-code-block);overflow:hidden}\n.pptc-code-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px 4px 12px;border-bottom:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-markdown-code-block-banner);font-size:11px;font-weight:500;line-height:16px;letter-spacing:.04em;color:var(--dsw-alias-label-caption);text-transform:uppercase}\n.pptc-copy{flex:none;padding:2px 8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:16px;letter-spacing:0;text-transform:none;cursor:pointer}\n.pptc-copy:hover{background:var(--dsw-alias-interactive-bg-hover)}\n.pptc-copy:focus-visible,.pptc-link:focus-visible,.pptc-inspect:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}\n.pptc-code-body{margin:0;max-height:260px;overflow:auto;padding:8px 0;font:var(--dsw-font-markdown-code-block-small);color:var(--dsw-alias-label-secondary);tab-size:2}\n.pptc-code-body code{display:block;min-width:max-content}\n.pptc-code-line{display:flex;min-width:max-content}\n.pptc-ln{flex:none;width:3em;padding-right:12px;text-align:right;color:var(--dsw-alias-label-caption);user-select:none}\n.pptc-code-text{flex:1 1 auto;white-space:pre}\n.pptc-meta{display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:12px;row-gap:3px;align-items:baseline;margin:0;padding:8px 12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-markdown-code-block);font:var(--dsw-font-markdown-code-block-small)}\n.pptc-meta-key{color:var(--dsw-alias-label-caption)}\n.pptc-meta-val{color:var(--dsw-alias-label-secondary);min-width:0;white-space:pre-wrap;overflow-wrap:anywhere}\n.pptc-link{margin:0;padding:0;border:0;background:none;font:inherit;color:inherit;text-align:left;text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer}\n.pptc-link:hover{color:var(--dsw-alias-label-primary)}\n.pptc-io-card{display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:14px;align-items:baseline;margin:0;padding:12px 16px;max-height:150px;overflow:auto;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-markdown-code-block);font:var(--dsw-font-markdown-code-block-small)}\n.pptc-io-label{position:sticky;top:0;align-self:start;color:var(--dsw-alias-label-caption)}\n.pptc-io-text{margin:0;min-width:0;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-secondary);font:inherit}\n.pptc-io-text[data-error='true']{color:var(--dsw-alias-state-error-primary)}\n.pptc-empty{color:var(--dsw-alias-label-tertiary);font-size:13px}\n.pptc-inspect{align-self:flex-start;margin:2px 0 0;padding:2px 8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;cursor:pointer}\n.pptc-inspect:hover{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover)}\n/* Match the official program-call behaviour: a non-code tool's view outlet is a\n   sibling of the tree's sub-calls wrapper. While our disclosure is collapsed,\n   hide that wrapper; the opened view shows the source/output and the tree's own\n   sub-call rows below (which keep their normal 20/24-and-reveal semantics). */\n[data-chat-call-id] > [data-slot='tool.call.toolview']:has(.pptc-tv[data-pptc-open='false']) ~ div:has(> [data-subcalls]){display:none}\n[data-chat-call-id]:has(> [data-slot='tool.call.toolview'] .pptc-tv[data-pptc-open='false']) > div:has(> [data-subcalls]){display:none}\n\n.pptc-tok-keyword{color:var(--shiki-token-keyword)}\n.pptc-tok-string{color:var(--shiki-token-string)}\n.pptc-tok-comment{color:var(--shiki-token-comment);font-style:italic}\n.pptc-tok-number,.pptc-tok-constant{color:var(--shiki-token-constant)}\n.pptc-tok-function{color:var(--shiki-token-function)}\n.pptc-tok-punctuation{color:var(--shiki-token-punctuation)}\n.pptc-tok-parameter{color:var(--shiki-token-parameter)}\n.pptc-tok-string-expression{color:var(--shiki-token-string-expression)}\n.pptc-tok-link{color:var(--shiki-token-link)}\n"

    function tx(props, key) {
      try { return typeof props.t === 'function' ? props.t(key) : key } catch { return key }
    }

    function parseArgs(block) {
      let raw = ''
      if (block !== null && typeof block === 'object') {
        if (block.kind === 'tool-result') raw = block.call && typeof block.call.argsRaw === 'string' ? block.call.argsRaw : ''
        else if (block.phase === 'start' && typeof block.argsRaw === 'string') raw = block.argsRaw
      }
      if (raw === '') return {}
      try {
        const parsed = JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
      } catch { return {} }
    }

    function resultText(block) {
      if (block === null || typeof block !== 'object' || block.kind !== 'tool-result') return null
      const parts = []
      if (Array.isArray(block.content)) {
        for (const item of block.content) {
          if (item !== null && typeof item === 'object' && item.type === 'text') parts.push(typeof item.text === 'string' ? item.text : '')
          else parts.push(JSON.stringify(item, null, 2))
        }
      }
      if (parts.length === 0 && block.error !== undefined) parts.push(String(block.error.name) + ': ' + String(block.error.code))
      const text = parts.join('\n')
      return text === '' ? null : text
    }

    function stateOf(block) {
      if (block === null || typeof block !== 'object') return 'running'
      if (block.kind !== 'tool-result') return block.phase === 'preparing' ? 'preparing' : 'running'
      if (block.error !== undefined && block.error !== null && block.error.code === 'interrupted') return 'stopped'
      return block.isError === true ? 'error' : 'ok'
    }

    /** Collapse a call's purpose to one bounded line; never derive it from args/results. */
    function summarizeDescription(value) {
      if (typeof value !== 'string') return ''
      const line = value.replace(/\s+/g, ' ').trim()
      if (line.length <= DESCRIPTION_MAX) return line
      return line.slice(0, DESCRIPTION_MAX - 1).trimEnd() + '…'
    }

    function stateLabel(state, props) {
      if (state === 'error') return tx(props, 'failed')
      if (state === 'stopped') return tx(props, 'stopped')
      if (state === 'running') return tx(props, 'running')
      if (state === 'preparing') return tx(props, 'preparing')
      return null
    }

    function toolIcon(toolName) {
      const common = { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' }
      if (toolName === 'run_module') {
        return h('svg', common, h('path', { key: 'a', d: 'M8.5 6 4 12l4.5 6M15.5 6l4.5 6-4.5 6M13.5 4l-3 16' }))
      }
      if (toolName === 'run_server') {
        return h('svg', common,
          h('rect', { key: 'a', x: 3, y: 4, width: 18, height: 6, rx: 2 }),
          h('rect', { key: 'b', x: 3, y: 14, width: 18, height: 6, rx: 2 }),
          h('circle', { key: 'c', cx: 7, cy: 7, r: 0.9, fill: 'currentColor', stroke: 'none' }),
          h('circle', { key: 'd', cx: 7, cy: 17, r: 0.9, fill: 'currentColor', stroke: 'none' }))
      }
      return h('svg', common,
        h('rect', { key: 'a', x: 4, y: 4, width: 16, height: 16, rx: 4 }),
        h('rect', { key: 'b', x: 9, y: 9, width: 6, height: 6, rx: 1, fill: 'currentColor', stroke: 'none' }))
    }

    function metaOf(block) {
      if (block === null || typeof block !== 'object' || block.kind !== 'tool-result') return null
      const meta = block.meta
      return meta !== null && typeof meta === 'object' && !Array.isArray(meta) ? meta : null
    }

    function metaString(meta, key) {
      if (meta === null || typeof meta !== 'object') return ''
      const value = meta[key]
      return typeof value === 'string' ? value : ''
    }

    function dataFromBlock(block) {
      const args = parseArgs(block)
      const meta = metaOf(block)
      const state = stateOf(block)
      const output = resultText(block)
      const code = typeof args.code === 'string' ? args.code : ''
      const moduleSpec = typeof args.module === 'string' ? args.module : ''
      const alias = metaString(meta, 'alias') || (typeof args.as === 'string' ? args.as : '')
      const serverId = metaString(meta, 'server_id') || (typeof args.server_id === 'string' ? args.server_id : '')
      const jobId = metaString(meta, 'job_id')
      const logPath = metaString(meta, 'log_path')
      const scriptPath = metaString(meta, 'script_path')
      const description = summarizeDescription(args.description)
      return { args, meta, state, output, code, moduleSpec, alias, serverId, jobId, logPath, scriptPath, description }
    }

    function metaGrid(entries, props) {
      if (entries.length === 0) return null
      const children = []
      for (let index = 0; index < entries.length; index++) {
        const entry = entries[index]
        children.push(h('span', { key: 'k' + index, className: 'pptc-meta-key' }, entry[0]))
        if (entry[2] === 'file' && typeof props.openFile === 'function') {
          const path = entry[1]
          children.push(h('button', {
            key: 'v' + index,
            type: 'button',
            className: 'pptc-meta-val pptc-link',
            title: tx(props, 'openFileHint'),
            onClick: (event) => {
              if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
              try {
                const result = props.openFile(path)
                if (result !== null && typeof result === 'object' && typeof result.catch === 'function') result.catch(() => {})
              } catch { /* the host openFile callback is best effort */ }
            },
          }, path))
        } else {
          children.push(h('span', { key: 'v' + index, className: 'pptc-meta-val' }, entry[1]))
        }
      }
      return h('div', { className: 'pptc-meta' }, children)
    }

    const CODE_KEYWORDS = new Set(('abstract any as async await boolean break case catch class const constructor continue debugger declare default delete do else enum export extends finally for from function get if implements import in infer instanceof interface is keyof let module namespace never new number object of package private protected public readonly require return satisfies set static string super switch symbol throw try type typeof unique unknown var void while with yield').split(' '))
    const CODE_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'this', 'super'])
    const CODE_OPERATORS = ['===', '!==', '>>>', '**=', '<<=', '>>=', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '**', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '...']

    function isIdentStart(ch) { return /[A-Za-z_$]/.test(ch) }
    function isIdentPart(ch) { return /[A-Za-z0-9_$]/.test(ch) }

    /** Tokenize TypeScript/JavaScript into per-line colour runs; no external highlighter is bundled. */
    function tokenizeCode(code) {
      const lines = [[]]
      const append = (kind, text) => {
        if (text === '') return
        const parts = text.split('\n')
        for (let partIndex = 0; partIndex < parts.length; partIndex++) {
          if (partIndex > 0) lines.push([])
          let part = parts[partIndex]
          if (part.endsWith('\r')) part = part.slice(0, -1)
          if (part === '') continue
          const line = lines[lines.length - 1]
          const last = line[line.length - 1]
          if (last !== undefined && last.kind === kind) last.text += part
          else line.push({ kind, text: part })
        }
      }
      const n = code.length
      let i = 0
      let blockComment = false
      let template = false
      while (i < n) {
        if (blockComment) {
          const end = code.indexOf('*/', i)
          if (end === -1) { append('comment', code.slice(i)); break }
          append('comment', code.slice(i, end + 2))
          i = end + 2
          blockComment = false
          continue
        }
        if (template) {
          let j = i
          while (j < n) {
            if (code[j] === '\\') { j += 2; continue }
            if (code[j] === '`') { j += 1; template = false; break }
            j += 1
          }
          if (j > n) j = n
          append('string', code.slice(i, j))
          i = j
          continue
        }
        const ch = code[i]
        if (ch === '\n') { lines.push([]); i += 1; continue }
        if (ch === '\r') { i += 1; continue }
        if (ch === ' ' || ch === '\t') {
          let j = i + 1
          while (j < n && (code[j] === ' ' || code[j] === '\t')) j += 1
          append('plain', code.slice(i, j)); i = j; continue
        }
        if (ch === '/' && code[i + 1] === '/') {
          let j = code.indexOf('\n', i)
          if (j === -1) j = n
          append('comment', code.slice(i, j)); i = j; continue
        }
        if (ch === '/' && code[i + 1] === '*') {
          blockComment = true; append('comment', '/*'); i += 2; continue
        }
        if (ch === "'" || ch === '"') {
          let j = i + 1
          while (j < n && code[j] !== ch && code[j] !== '\n') {
            if (code[j] === '\\') j += 2
            else j += 1
          }
          if (j < n && code[j] === ch) j += 1
          if (j > n) j = n
          append('string', code.slice(i, j)); i = j; continue
        }
        if (ch === '`') {
          template = true; append('string', '`'); i += 1; continue
        }
        if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
          const match = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/.exec(code.slice(i))
          const text = match === null ? ch : match[0]
          append('number', text); i += text.length; continue
        }
        if (isIdentStart(ch)) {
          let j = i + 1
          while (j < n && isIdentPart(code[j])) j += 1
          const word = code.slice(i, j)
          let kind = 'plain'
          if (CODE_KEYWORDS.has(word)) kind = 'keyword'
          else if (CODE_LITERALS.has(word)) kind = 'constant'
          else {
            let k = j
            while (k < n && (code[k] === ' ' || code[k] === '\t')) k += 1
            if (code[k] === '(') kind = 'function'
            else if (/^[A-Z]/.test(word)) kind = 'constant'
          }
          append(kind, word); i = j; continue
        }
        let operator = null
        for (const candidate of CODE_OPERATORS) {
          if (code.startsWith(candidate, i)) { operator = candidate; break }
        }
        if (operator !== null) { append('punctuation', operator); i += operator.length; continue }
        if ('{}()[].,;:<>+-*/%=&|!?~^'.includes(ch)) { append('punctuation', ch); i += 1; continue }
        append('plain', ch); i += 1
      }
      return lines
    }

    const TOOL_ACTIVITIES = {"read":"read","read_image":"read","grep":"search","glob":"search","lsp":"search","write":"edit","edit":"edit","apply_patch":"edit","str_replace_editor":"edit","document_render":"edit","document_convert":"edit","document_recalculate":"edit","office_render":"edit","office_convert":"edit","office_recalculate":"edit","bash":"commands","pwsh":"commands","exec_command":"commands","write_stdin":"commands","terminal_open":"commands","terminal_read":"commands","terminal_send":"commands","terminal_list":"commands","terminal_signal":"commands","terminal_close":"commands","user_terminal_list":"commands","user_terminal_read":"commands","run_code":"commands","cua_run_code":"commands","web_search":"web","web_fetch":"web","subagent":"agents","list_subagent_models":"agents","list_agents":"agents","send_message":"agents","session_send_message":"agents","interrupt_agent":"agents","wait_agent":"agents","spawn_teammate":"agents","todo_write":"plan","create_goal":"plan","get_goal":"plan","update_goal":"plan","exit_plan_mode":"plan","team_task_create":"plan","team_task_get":"plan","team_task_update":"plan","team_task_list":"plan","timeline_pull":"plan","timeline_read":"plan","timeline_reply":"plan","timeline_tasks":"plan","timeline_tree":"plan","ask_user_question":"questions","request_user_input":"questions","schedule_create":"tasks","schedule_list":"tasks","schedule_view":"tasks","schedule_edit":"tasks","schedule_delete":"tasks","schedule_update":"tasks","job_list":"tasks","job_output":"tasks","job_kill":"tasks","session_event_read":"sessions","session_event_search":"sessions","session_event_trace":"sessions","session_search":"sessions","session_trace":"sessions","list_session":"sessions","list_workspace":"sessions","cua":"computer","stagehand_act":"browser","stagehand_extract":"browser","stagehand_navigate":"browser","stagehand_observe":"browser","stagehand_screenshot":"browser","stagehand_tabs":"browser","im_history":"messages","im_members":"messages","im_read":"messages","im_read_file":"messages","im_read_image":"messages","im_reply":"messages","im_send":"messages","im_send_file":"messages","skill":"skills","present":"deliverables","plugin_manager":"plugins","plugin_market":"plugins","cordis_define":"plugins","cordis_run":"plugins","cordis_stop":"plugins","cordis_undefine":"plugins","cordis_inspect":"plugins","cordis_inspect_list":"plugins","cordis_inspect_query":"plugins","cordis_inspect_self":"plugins","cordis_package_inspect":"plugins","cordis_runtime_inspect":"plugins"}

    function toolActivity(toolName) {
      if (typeof toolName !== 'string' || toolName === '') return undefined
      if (Object.prototype.hasOwnProperty.call(TOOL_ACTIVITIES, toolName)) return TOOL_ACTIVITIES[toolName]
      if (toolName.startsWith('subagent_')) return 'agents'
      return undefined
    }

    function sharedSubCallActivity(subCalls) {
      let shared
      if (!Array.isArray(subCalls)) return undefined
      for (const subCall of subCalls) {
        const activity = subCall !== null && typeof subCall === 'object' ? toolActivity(subCall.name) : undefined
        if (activity === undefined || (shared !== undefined && activity !== shared)) return undefined
        shared = activity
      }
      return shared
    }

    function codeBlock(code, copied, onCopy, props) {
      const lines = tokenizeCode(code)
      const renderedLines = lines.map((tokens, index) => {
        const text = tokens.length === 0
          ? ' '
          : tokens.map((token, tokenIndex) => h('span', { key: tokenIndex, className: 'pptc-tok-' + token.kind }, token.text))
        return h('span', { key: index, className: 'pptc-code-line' },
          h('span', { className: 'pptc-ln', 'aria-hidden': 'true' }, String(index + 1)),
          h('span', { className: 'pptc-code-text' }, text))
      })
      return h('div', { className: 'pptc-code-card' },
        h('div', { className: 'pptc-code-bar' },
          h('span', null, tx(props, 'codeLabel')),
          h('button', { type: 'button', className: 'pptc-copy', onClick: (event) => { if (event && typeof event.stopPropagation === 'function') event.stopPropagation(); onCopy() } },
            copied ? tx(props, 'copied') : tx(props, 'copyCode'))),
        h('pre', { className: 'pptc-code-body', tabIndex: 0, 'data-language': 'typescript' }, h('code', null, renderedLines)))
    }

    function outputBlock(text, isError, props) {
      return h('div', { className: 'pptc-io-card' },
        h('span', { className: 'pptc-io-label' }, tx(props, 'outputLabel')),
        h('pre', { className: 'pptc-io-text', 'data-error': isError ? 'true' : undefined }, text))
    }

    function PreparingPptcToolView(props) {
      const title = tx(props, TITLE_KEYS[props.toolName] || 'titleRunModule')
      return h('div', { className: 'pptc-tv', 'data-pptc-view': '1', 'data-tool': props.toolName, 'data-state': 'preparing', 'data-pptc-open': 'false' },
        h('span', { className: 'pptc-sr' }, tx(props, 'preparing')),
        h('div', { className: 'pptc-head', 'data-expandable': 'false' },
          h('span', { className: 'pptc-leading', 'aria-hidden': 'true' }, toolIcon(props.toolName)),
          h('span', { className: 'pptc-title' }, title),
          h('span', { className: 'pptc-sep', 'aria-hidden': 'true' }),
          h('span', { className: 'pptc-summary' }, tx(props, 'preparing'))))
    }

    function StartedPptcToolView(props) {
      const block = props.block
      const disclosure = props.useDisclosure()
      const [copied, setCopied] = React.useState(false)
      const timerRef = React.useRef(null)
      React.useEffect(() => () => { if (timerRef.current !== null) clearTimeout(timerRef.current) }, [])
      const data = dataFromBlock(block)
      const state = data.state
      const subCalls = block !== null && typeof block === 'object' && Array.isArray(block.subCalls) ? block.subCalls : []
      const subCallCount = subCalls.length
      const activity = sharedSubCallActivity(subCalls)
      let title = tx(props, TITLE_KEYS[props.toolName] || 'titleRunModule')
      if (subCallCount > 0) title = activity === undefined ? tx(props, 'titleToolCall') : tx(props, 'activity.' + activity)
      // The summary is always the call's stated purpose; error styling comes from data-state.
      const summary = data.description !== '' ? data.description : tx(props, 'noDescription')
      const hasMeta = data.serverId !== '' || data.jobId !== '' || data.logPath !== '' || data.scriptPath !== ''
      const expandable = Boolean(data.code !== '' || data.moduleSpec !== '' || hasMeta || data.output !== null)
      const open = disclosure.expanded && expandable
      const onCopy = React.useCallback(() => {
        if (data.code === '' ) return
        if (typeof navigator === 'undefined' || navigator.clipboard === undefined || typeof navigator.clipboard.writeText !== 'function') return
        try {
          const pending = navigator.clipboard.writeText(data.code)
          if (pending !== null && typeof pending === 'object' && typeof pending.then === 'function') {
            pending.then(() => {
              setCopied(true)
              if (timerRef.current !== null) clearTimeout(timerRef.current)
              timerRef.current = setTimeout(() => { setCopied(false) }, 1500)
            }, () => {})
          }
        } catch { /* clipboard denial is silent */ }
      }, [data.code])
      const toggle = () => { if (expandable && typeof disclosure.toggle === 'function') disclosure.toggle() }
      const onKeyDown = (event) => {
        if (!expandable) return
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle() }
      }
      const badge = props.toolName === 'run_module'
        ? (data.alias !== '' ? data.alias : '')
        : (data.serverId !== '' ? data.serverId : '')

      const headChildren = [
        h('span', { key: 'lead', className: 'pptc-leading', 'aria-hidden': 'true' }, toolIcon(props.toolName)),
        h('span', { key: 'title', className: 'pptc-title' }, title),
      ]
      if (summary !== '') {
        headChildren.push(h('span', { key: 'sep', className: 'pptc-sep', 'aria-hidden': 'true' }))
        headChildren.push(h('span', { key: 'sum', className: 'pptc-summary', 'data-state': state }, summary))
      }
      if (subCallCount > 1) {
        headChildren.push(h('span', { key: 'count', className: 'pptc-count', title: tx(props, 'subcallsHint') }, '×' + subCallCount))
      }
      if (badge !== '') headChildren.push(h('span', { key: 'badge', className: 'pptc-chip' }, badge))

      if (open) {
        const body = []
        if (props.toolName === 'run_module') {
          const entries = [[tx(props, 'moduleLabel'), data.moduleSpec !== '' ? data.moduleSpec : '—']]
          if (data.alias !== '') entries.push([tx(props, 'aliasLabel'), data.alias])
          body.push(metaGrid(entries, props))
        } else {
          const entries = []
          if (data.serverId !== '') entries.push([tx(props, 'serverIdLabel'), data.serverId])
          if (data.jobId !== '') entries.push([tx(props, 'jobIdLabel'), data.jobId])
          if (data.logPath !== '') entries.push([tx(props, 'logPathLabel'), data.logPath, 'file'])
          if (data.scriptPath !== '') entries.push([tx(props, 'scriptPathLabel'), data.scriptPath, 'file'])
          const grid = metaGrid(entries, props)
          if (grid !== null) body.push(grid)
        }
        if (data.code !== '') body.push(codeBlock(data.code, copied, onCopy, props))
        if (data.output !== null) body.push(outputBlock(data.output, state === 'error', props))
        if (typeof props.inspect === 'function') {
          body.push(h('button', { key: 'inspect', type: 'button', className: 'pptc-inspect', onClick: (event) => {
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
            try { props.inspect() } catch { /* optional host affordance */ }
          } }, tx(props, 'inspectAction')))
        }
        if (body.length === 0) body.push(h('div', { key: 'empty', className: 'pptc-empty' }, tx(props, 'preparing')))
        return h('div', { className: 'pptc-tv', 'data-pptc-view': '1', 'data-tool': props.toolName, 'data-state': state, 'data-pptc-open': 'true', ...(activity === undefined ? {} : { 'data-activity': activity }) },
          stateLabel(state, props) !== null ? h('span', { className: 'pptc-sr' }, stateLabel(state, props)) : null,
          h('div', { className: 'pptc-head', 'data-expandable': 'true', role: 'button', tabIndex: 0, 'aria-expanded': true, onClick: toggle, onKeyDown },
            ...headChildren),
          h('div', { className: 'pptc-body' }, ...body))
      }
      return h('div', { className: 'pptc-tv', 'data-pptc-view': '1', 'data-tool': props.toolName, 'data-state': state, 'data-pptc-open': 'false', ...(activity === undefined ? {} : { 'data-activity': activity }) },
        stateLabel(state, props) !== null ? h('span', { className: 'pptc-sr' }, stateLabel(state, props)) : null,
        h('div', { className: 'pptc-head', ...(expandable ? { role: 'button', tabIndex: 0, 'aria-expanded': false, onClick: toggle, onKeyDown } : { 'data-expandable': 'false' }) , ...(expandable ? { 'data-expandable': 'true' } : {}) },
          ...headChildren))
    }

    function PptcToolView(props) {
      if (props.phase === 'preparing') return PreparingPptcToolView(props)
      return StartedPptcToolView(props)
    }

    const TRAJECTORY_MODULE_ID = '@deepseek-ai/dsh-client-ui-trajectory'
    const TRAJECTORY_PROGRAM_PATCH_REV = 'dsh-pptc-trajectory-programs-v1'

    /**
     * Extend the shipped Trajectory code inspector to understand dsh-pptc program tools.
     * The upstream module has no program-tool registry (isProgramTool is a closed literal
     * check), so the in-memory factory source is patched at runtime. Returns null when the
     * exact supported build shape is not present; no file on disk is changed.
     */
    function patchTrajectoryProgramFactory(source) {
      if (typeof source !== 'string') return null
      // Agent Mode CUA (`cua`, i.e. `tools.cua` inside PPTC) is a raw JSON tool with an
      // official action-row ToolView, not a JavaScript program. Keep the shipped
      // `cua_run_code` recognition for legacy programs and add only PPTC's own program tools.
      const oldProgram = 'function isProgramTool(name){return name===\`run_code\`||name===\`cua_run_code\`}'
      const newProgram = 'function isProgramTool(name){return name===\`run_code\`||name===\`cua_run_code\`||name===\`run_module\`||name===\`run_server\`}'
      const oldGuard = 'const args=parseRecord(cell.inputDetail);if(typeof args?.code!==\`string\`)return void 0;'
      const newGuard = 'const args=parseRecord(cell.inputDetail);if(typeof args?.code!==\`string\`){if(cell.toolName===\`run_module\`&&args&&args.code===void 0)args.code=\`\`;else return void 0;}'
      const oldLanguage = 'language:recordedLanguage(cell.schemaDetail)'
      const newLanguage = 'language:cell.toolName===\`run_server\`?\`typescript\`:recordedLanguage(cell.schemaDetail)'
      if (!source.includes(oldProgram) || !source.includes(oldGuard) || !source.includes(oldLanguage)) return null
      return source.replace(oldProgram, newProgram).replace(oldGuard, newGuard).replace(oldLanguage, newLanguage)
    }

    async function installTrajectoryProgramPatch(ctx, isCancelled = () => false, pollMs = 100) {
      const modules = ctx.modules
      if (modules === undefined || modules.entries === undefined || modules.factories === undefined || modules.loadCache === undefined) return false
      // The Trajectory package may be delivered lazily long after this immediately-loaded
      // plugin is applied (observed in 0.4.0-alpha.1). Wait until its module really exists
      // and the entry controller has finished syncing; do not give up after a fixed 6s.
      while (true) {
        if (isCancelled()) return false
        const state = modules.entries.state !== undefined && typeof modules.entries.state.getSnapshot === 'function' ? modules.entries.state.getSnapshot() : null
        if (modules.loadCache.has(TRAJECTORY_MODULE_ID) && modules.factories.has(TRAJECTORY_MODULE_ID)
          && modules.entries.managed !== undefined && modules.entries.managed.has(TRAJECTORY_MODULE_ID)
          && state !== null && state.syncing === false) break
        await new Promise(resolve => setTimeout(resolve, pollMs))
      }
      if (isCancelled()) return false
      const registered = modules.factories.get(TRAJECTORY_MODULE_ID)
      if (registered === undefined || typeof registered.factory !== 'function' || registered.manifest === undefined) return false
      const patchedSource = patchTrajectoryProgramFactory(Function.prototype.toString.call(registered.factory))
      if (patchedSource === null) return false
      const entries = modules.entries
      if (typeof entries.reload !== 'function' || entries.index === undefined || typeof entries.index.invalidateForReplacement !== 'function') return false
      const descriptor = Object.getOwnPropertyDescriptor(entries.index, 'invalidateForReplacement')
      if (descriptor !== undefined && descriptor.writable === false) return false
      if (typeof window === 'undefined' || window.__ModuleLoader__ === undefined || typeof window.__ModuleLoader__.load !== 'function') return false
      const patchedFactory = new Function('return (' + patchedSource + ')')()
      entries.index.invalidateForReplacement = () => {}
      try {
        modules.invalidate(TRAJECTORY_MODULE_ID, TRAJECTORY_PROGRAM_PATCH_REV)
        window.__ModuleLoader__.load(Object.assign({}, registered.manifest, { factory: patchedFactory }))
        await entries.reload(TRAJECTORY_MODULE_ID, TRAJECTORY_PROGRAM_PATCH_REV)
        return true
      } finally {
        if (descriptor !== undefined) Object.defineProperty(entries.index, 'invalidateForReplacement', descriptor)
      }
    }

    function installStyles(doc) {
      if (doc === undefined || doc === null) return () => {}
      let style = typeof doc.getElementById === 'function' ? doc.getElementById(STYLE_ID) : null
      if (style === null || style === undefined) {
        style = doc.createElement('style')
        style.id = STYLE_ID
        const parent = doc.head || doc.documentElement
        if (parent && typeof parent.appendChild === 'function') parent.appendChild(style)
      }
      style.textContent = CSS
      return () => { try { if (style && typeof style.remove === 'function') style.remove() } catch { /* ignore */ } }
    }

    return {
      inject: ['slots', 'locale', 'modules'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, MESSAGES), 'dsh-pptc: locale')
        if (typeof document !== 'undefined') ctx.effect(() => installStyles(document), 'dsh-pptc: toolview styles')
        if (ctx.modules !== undefined && typeof ctx.effect === 'function') {
          ctx.effect(() => {
            let cancelled = false
            installTrajectoryProgramPatch(ctx, () => cancelled).then((applied) => {
              if (!applied && !cancelled) console.warn('dsh-pptc: Trajectory program inspector enhancement was not applied (unsupported dsh-client-ui-trajectory build)')
            }, (error) => { if (!cancelled) console.warn('dsh-pptc: Trajectory program inspector enhancement failed', error) })
            return () => { cancelled = true }
          }, 'dsh-pptc: Trajectory program inspector')
        }
        ctx.slots.inject(SLOT, () => {
          const undo = []
          for (const toolName of TOOL_NAMES) {
            undo.push(ctx.slots.register({ name: SLOT, key: toolName, locale: NS }, PptcToolView))
          }
          return () => { for (const dispose of undo) { try { if (typeof dispose === 'function') dispose() } catch { /* ignore */ } } }
        })
      },
      __test: {
        NS, STYLE_ID, SLOT, TOOL_NAMES, MESSAGES, CSS,
        PptcToolView, StartedPptcToolView, PreparingPptcToolView,
        parseArgs, resultText, stateOf, dataFromBlock, metaOf, toolIcon, installStyles,
        tokenizeCode, sharedSubCallActivity, toolActivity, TOOL_ACTIVITIES,
        summarizeDescription, DESCRIPTION_MAX, patchTrajectoryProgramFactory, installTrajectoryProgramPatch, TRAJECTORY_MODULE_ID,
      },
    }
  },
})
