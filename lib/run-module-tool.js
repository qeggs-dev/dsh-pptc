/** The run_module model-facing entry: load a JS module, then reuse run_code's transport. */

import { buildModuleProgram, deriveModuleAlias, isValidModuleAlias } from './module-program.js'
import { resolveModuleImport } from './module-resolver.js'
import { withPurpose } from './purpose.js'

async function workingDirectoryFor(ctx, exec) {
  const directories = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined
  if (directories === undefined || exec.agent === undefined) return process.cwd()
  return await directories.ensure(exec.agent, exec.signal)
}

function moduleParameters(base) {
  const properties = base.properties ?? {}
  const required = Array.isArray(base.required) ? base.required.filter(name => name !== 'code') : []
  return {
    ...base,
    properties: {
      module: {
        type: 'string',
        description: 'Module or library to load: a node: builtin, an absolute or relative file path (resolved from the session working directory), a file: or data: URL, a bare package name, or npm:<package>@<range>[/<file>] (resolved through dsh-lib-cache when available). HTTP(S) module URLs are fetched through dsh-lib-cache.',
      },
      ...properties,
      ...(properties.code === undefined ? {} : {
        code: {
          ...properties.code,
          description: 'Optional TypeScript program to execute after the module is loaded. It has the same tools SDK, inspect output, timeout, state retention, and sandbox behavior as run_code. Omit it to only load the module and list its export keys.',
        },
      }),
      as: {
        type: 'string',
        description: 'Global identifier to assign the imported module namespace to in the persistent runtime. Defaults to a name derived from module. The binding stays available to later run_code and run_module calls in this session.',
      },
    },
    required: [...new Set([...required, 'module'])],
  }
}

function describe(runCodeEntry) {
  const base = runCodeEntry.description
  const tail = base.indexOf('Call tools as')
  return 'Load a JavaScript module into this session\'s persistent PTC runtime and optionally execute a TypeScript program against the available tools. The module is imported into the same retained environment as run_code and assigned to globalThis[as], so later run_code and run_module calls can use it. `module` is required; `code` is optional and otherwise follows run_code rules. '
    + (tail >= 0 ? base.slice(tail) : base)
}

/**
 * Build the run_module entry around the real run_code entry's transport.
 * @param {{ ctx: object, runCodeEntry: object }} options
 * @returns {object} a ToolDefinition
 */
export function createRunModuleTool({ ctx, runCodeEntry }) {
  const output = {
    ...runCodeEntry.output,
    presentationMeta(args) {
      try {
        const meta = { module: typeof args?.module === 'string' ? args.module : '' }
        const alias = args?.as === undefined ? deriveModuleAlias(args.module) : args.as
        if (typeof alias === 'string' && alias !== '') meta.alias = alias
        return meta
      } catch {
        return { module: typeof args?.module === 'string' ? args.module : '' }
      }
    },
  }
  const definition = {
    name: 'run_module',
    ...(runCodeEntry.host === undefined ? {} : { host: runCodeEntry.host }),
    output,
    async execute(args, exec) {
      if (typeof args.description !== 'string' || args.description.trim() === '') {
        throw new Error('run_module: description must be a non-empty string')
      }
      if (typeof args.module !== 'string' || args.module.trim() === '') {
        throw new Error('run_module: module must be a non-empty string')
      }
      const alias = args.as === undefined ? deriveModuleAlias(args.module) : args.as
      if (!isValidModuleAlias(alias)) {
        throw new Error(`run_module: invalid module alias ${JSON.stringify(alias)}; use a valid JavaScript identifier that is not a reserved word or runtime global`)
      }
      const cwd = await workingDirectoryFor(ctx, exec)
      const libCache = typeof ctx.get === 'function' ? ctx.get('libCache') : undefined
      const moduleUrl = await resolveModuleImport(args.module, { cwd, libCache })
      const next = {
        description: args.description,
        code: buildModuleProgram({ alias, moduleUrl, code: args.code }),
      }
      const base = runCodeEntry.parameters ?? {}
      for (const key of Object.keys(base.properties ?? {})) {
        if (key === 'code' || key === 'description') continue
        if (args[key] !== undefined) next[key] = args[key]
      }
      return await runCodeEntry.execute(next, exec)
    },
    finalizeContent: withPurpose,
  }

  if (typeof runCodeEntry.projectContent === 'function') {
    definition.projectContent = (exec, result) => runCodeEntry.projectContent(exec, result)
  }
  definition.presentCall = args => ({
    card: 'generic',
    title: typeof args?.description === 'string' ? args.description : 'run_module',
    kind: 'execute',
    rawInput: [args?.module, args?.code].filter(value => typeof value === 'string' && value !== '').join('\n'),
  })

  Object.defineProperty(definition, 'description', {
    enumerable: true,
    get: () => describe(runCodeEntry),
  })
  Object.defineProperty(definition, 'parameters', {
    enumerable: true,
    get: () => moduleParameters(runCodeEntry.parameters),
  })
  return definition
}
