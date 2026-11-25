import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { StepText } from '../types'

/** How many recent steps are remembered for matching transcript blocks. */
const KEEP = 400
/** A block matches a step when the step's text contains the block's opening. */
const PROBE = 200

const steps = atom({ plugin: 'reply-contrast', key: 'steps' } as const, [] as StepText[], {
  shape: 'steps-1',
})

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Newest step first, so a short block ("Done.") takes the kind of its own step. */
const kindOf = (text: string, known: readonly StepText[]) => {
  const probe = collapse(text).slice(0, PROBE)
  if (probe === '') {
    return undefined
  }
  return [...known].reverse().find(step => step.text.includes(probe))?.kind
}

export const register: Register = on => {
  // A main-loop step that calls no tool ends the turn: its text is the answer.
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    const text = collapse(r.answer)
    if (e.agentId === undefined && text !== '') {
      const step: StepText = { kind: r.toolUses.length === 0 ? 'final' : 'mid', text }
      await update($, steps, known => [...known, step].slice(-KEEP))
    }

    return r
  })

  // Blocks from before the mod loaded (or still streaming) match nothing and draw as usual.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const kind = kindOf(e.props.text, await read($, steps))
    if (kind === undefined) {
      return next(e)
    }
    const { Box, Text, Markdown } = $.ui.resolve(e)

    if (kind === 'final') {
      return (
        <Box borderStyle="round" borderColor="claude" paddingX={1}>
          {await next(e)}
        </Box>
      )
    }

    return (
      <Box flexDirection="row">
        <Text dimColor>{e.props.isFirstOfReply ? '· ' : '  '}</Text>
        <Box flexGrow={1} flexShrink={1}>
          <Markdown text={e.props.text} dimColor />
        </Box>
      </Box>
    )
  })
}
