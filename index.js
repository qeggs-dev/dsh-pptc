/**
 * dsh-pptc — Persistent Programmatic Tool Calling for DSH's PTC preset.
 *
 * Adds three directly callable tools beside run_code:
 *   - run_module loads a JavaScript module into the persistent PTC runtime
 *   - run_server runs a long-lived Node program as a managed background job
 *   - stop_server stops that server and reclaims its job
 */

import { loadDshModule } from './lib/dsh-modules.js'
import { createCompositeRoot, mountPptcRoot } from './lib/composite-root.js'
import { createRunModuleTool } from './lib/run-module-tool.js'
import { createServerManager } from './lib/server-manager.js'
import { createServerTools } from './lib/server-tools.js'

const registryModule = await loadDshModule('@deepseek-ai/dsh-tool-registry-ptc')

/** Cordis plugin name. */
export const name = 'dsh-pptc'

/** Same service requirements as the shipped PTC root. */
export const inject = ['tools', 'systemPrompt', 'ptcRuntime']

/** Program call limits, validated by the shipped PTC registry schema. */
export const Config = registryModule.Config

const PTC_ONLY_INSTRUCTION = 'Directly callable tools are `run_code`, `run_module`, `run_server`, and `stop_server` — a tool call naming any other tool fails. Reach every SDK-declared tool from inside a `run_code` or `run_module` program. `run_module` loads a JS module into the same persistent runtime as `run_code`; `run_server` starts a persistent Node.js server as a background job with logs in the workspace; `stop_server` stops it and reclaims the job.'

/**
 * Mount the composite PTC root with run_code, run_module, run_server and
 * stop_server as its four directly callable entries.
 * @param {object} ctx - Cordis preset scope context.
 * @param {object} [rawConfig] - maxSubCallsPerMinute / maxParallelSubCalls.
 */
export function apply(ctx, rawConfig = {}) {
  // A top-level anchor row only enrolls this package's dsh.client bundle in the
  // Client module roster. It must not mount a second PTC root in the Host scope.
  if (rawConfig?.clientAnchor === true) return
  const { clientAnchor: _clientAnchor, ...config } = rawConfig ?? {}
  const registry = new registryModule.PtcToolRegistry(ctx, { name: 'run_code', config, host: 'bound' })
  const runCode = registry.get('run_code')
  if (runCode === undefined) throw new Error('dsh-pptc: the PTC registry did not expose its run_code entry')
  const runModule = createRunModuleTool({ ctx, runCodeEntry: runCode })
  const manager = createServerManager(ctx)
  const { runServer, stopServer } = createServerTools({ manager })
  const root = createCompositeRoot({ registry, entries: [runCode, runModule, runServer, stopServer] })
  mountPptcRoot(ctx, registry, root, PTC_ONLY_INSTRUCTION)
  ctx.effect(() => () => manager.dispose(), 'dsh-pptc.server-manager')
}
