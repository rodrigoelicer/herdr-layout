import type { Register } from 'claude-code'

type Hunk = { readonly lines: readonly string[] }

type FileChange = {
  readonly type?: 'create' | 'update'
  readonly content?: string
  readonly structuredPatch?: readonly Hunk[]
  readonly staged?: boolean
}

/** The tools whose result block draws a diff of the file they changed. */
const TOOLS = new Set(['Edit', 'Write'])

/** Lines added and removed across a patch's hunks. */
const countLines = (patch: readonly Hunk[]) => {
  let added = 0
  let removed = 0
  for (const hunk of patch) {
    for (const line of hunk.lines) {
      if (line.startsWith('+')) {
        added++
      } else if (line.startsWith('-')) {
        removed++
      }
    }
  }
  return { added, removed }
}

/** A new file's line count, not counting the empty line after a final newline. */
const linesIn = (content: string) => (content === '' ? 0 : content.replace(/\n$/, '').split('\n').length)

/** What the compact line says, or undefined to leave the engine's block as it is. */
const summarize = (tool: string, output: unknown) => {
  if (!TOOLS.has(tool) || typeof output !== 'object' || output === null) {
    return undefined
  }
  const change = output as FileChange
  // A held change wrote nothing: the engine's own message says so.
  if (change.staged === true) {
    return undefined
  }
  if (tool === 'Write' && change.type === 'create' && typeof change.content === 'string') {
    return { added: linesIn(change.content), removed: 0, isNew: true }
  }
  if (!Array.isArray(change.structuredPatch) || change.structuredPatch.length === 0) {
    return undefined
  }
  return { ...countLines(change.structuredPatch), isNew: false }
}

export const register: Register = on => {
  // Edit and Write results draw as one line of counts; ctrl+o (or --verbose) shows the diff.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const { tool, output, isErrored, isExpanded } = e.props
    if (e.surface !== 'terminal' || isErrored || isExpanded === true) {
      return next(e)
    }
    const counts = summarize(tool, output)
    if (counts === undefined) {
      return next(e)
    }
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="row">
        <Text dimColor>{'  ⎿  '}</Text>
        <Text>
          <Text color="diffAdded">+{counts.added}</Text>
          {counts.isNew ? <Text dimColor> new file</Text> : <Text color="diffRemoved"> −{counts.removed}</Text>}
        </Text>
      </Box>
    )
  })
}
