/** Final-content helper: every self-defined tool result carries its Purpose line. */

/**
 * Prefix a `Purpose: <description>` text block to a tool result once.
 * Never throws: ToolDefinition.finalizeContent must be total.
 * @param {object} exec
 * @param {object} result
 * @returns {any[] | undefined}
 */
export function withPurpose(exec, result) {
  try {
    const args = exec !== null && typeof exec === 'object' ? exec.arguments : undefined
    const description = args !== null && typeof args === 'object' ? args.description : undefined
    if (typeof description !== 'string' || description.trim() === '') return undefined
    const content = result !== null && typeof result === 'object' && Array.isArray(result.content) ? result.content : undefined
    if (content === undefined) return undefined
    const first = content[0]
    if (first !== undefined && first !== null && first.type === 'text' && typeof first.text === 'string' && first.text.startsWith('Purpose:')) {
      return undefined
    }
    return [{ type: 'text', text: `Purpose: ${description}` }, ...content]
  } catch {
    return undefined
  }
}
