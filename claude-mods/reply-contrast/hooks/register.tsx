import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMessage } from 'claude-code'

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

/**
 * The steps a transcript holds. A step's rows are the assistant rows between two
 * user rows (a prompt or the tool results it waits for): it is `mid` once one of
 * them calls a tool, and `final` when none does.
 */
const fromTranscript = (messages: readonly SessionMessage[]) => {
  const found: StepText[] = []
  let step: string[] = []
  let calls = false
  const close = () => {
    found.push(...step.map(text => ({ kind: calls ? ('mid' as const) : ('final' as const), text })))
    step = []
    calls = false
  }
  for (const m of messages) {
    if (m.role === 'user') {
      close()
      continue
    }
    const text = collapse(m.text)
    if (text !== '') {
      step.push(text)
    }
    calls ||= m.toolUses.length > 0
  }
  close()
  return found
}

/**
 * `$.state` lives as long as the process, so a resumed chat (`claude --resume`,
 * `/resume`) starts with no steps: its older blocks are read from the transcript,
 * once per session.
 */
let history: { session: string; steps: Promise<readonly StepText[]> } | undefined

const earlier = async ($: EngineInterface): Promise<readonly StepText[]> => {
  const session = await $.session.id().catch(() => undefined)
  if (session === undefined) {
    return []
  }
  if (history?.session !== session) {
    const read = $.session.messages().then(fromTranscript, () => {
      if (history?.steps === read) {
        history = undefined
      }
      return []
    })
    history = { session, steps: read }
  }
  return history.steps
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

  // A block still streaming matches nothing yet and draws as usual until its step ends.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const kind = kindOf(e.props.text, await read($, steps)) ?? kindOf(e.props.text, await earlier($))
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
