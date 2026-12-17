/**
 * A PTC root exposing four directly callable entries while keeping one
 * PtcToolRegistry as the program transport and the SDK-binding owner.
 */

/**
 * @param {{ registry: object, entries: readonly object[] }} options
 * @returns {{ get(name: string): object | undefined, getAll(): readonly object[], include(source: object): Function, register(tool: object): never }}
 */
export function createCompositeRoot({ registry, entries }) {
  const byName = new Map()
  for (const entry of entries) {
    if (byName.has(entry.name)) {
      throw new Error(`dsh-pptc: duplicate root entry name ${JSON.stringify(entry.name)}`)
    }
    byName.set(entry.name, entry)
  }
  const all = Object.freeze([...entries])
  return {
    get(name) {
      return byName.get(name)
    },
    getAll() {
      return all
    },
    // ToolsService.setRoot() calls include() with its scope-owned registrations.
    // PtcToolRegistry stores them as the SDK bindings of every program entry.
    include(source) {
      return registry.include(source)
    },
    register() {
      throw new Error('dsh-pptc: register tools through ctx.tools; the composite PTC root offers only its four fixed entries')
    },
  }
}

/**
 * Install a composite PTC root and its prompt sections as scoped effects.
 * @param {object} ctx
 * @param {object} registry - the PtcToolRegistry that renders the SDK
 * @param {object} root - {@link createCompositeRoot} result
 * @param {string} instruction - text for the tools:ptc-only section
 * @returns {Function} the effect disposer
 */
export function mountPptcRoot(ctx, registry, root, instruction) {
  return ctx.effect(function* () {
    yield ctx.tools.setRoot(root)
    yield ctx.systemPrompt.section({
      name: 'tools:ptc-only',
      order: ctx.systemPrompt.getSectionOrder('PTC_ONLY'),
      interpolate: false,
      text: ({ toolStep }) => toolStep !== undefined && registry.declaredBy(toolStep) ? instruction : '',
    })
    yield ctx.systemPrompt.section({
      name: 'tools:sdk',
      order: ctx.systemPrompt.getSectionOrder('TOOLS_SDK'),
      interpolate: false,
      text: ({ toolStep }) => toolStep !== undefined && registry.declaredBy(toolStep) ? registry.renderSdk(toolStep) : '',
    })
  }, 'pptc-tool-registry.root')
}
