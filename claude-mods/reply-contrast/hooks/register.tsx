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

/**
 * The step a block belongs to: one whose text is the block's (a step of one short block), else
 * one that starts with it, else one that holds it, newest first within each. A short final
 * answer ("Done.") stays its own step's when a later step that called a tool happens to hold
 * the same words ("Done. Now running the tests…"), as it does when the transcript redraws.
 */
const kindOf = (text: string, known: readonly StepText[]) => {
  const probe = collapse(text).slice(0, PROBE)
  if (probe === '') {
    return undefined
  }
  const newest = [...known].reverse()
  return (
    newest.find(step => step.text === probe) ??
    newest.find(step => step.text.startsWith(probe)) ??
    newest.find(step => step.text.includes(probe))
  )?.kind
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
 * once per session. `again`: `steps` kept only its last KEEP, so a block that misses both
 * may be an older one of this process (redrawn when the window's width changes), which the
 * transcript, read at the session's first block, didn't hold yet: it is read again, once
 * REREAD_STEPS more steps have ended (a block still streaming misses too, and isn't worth it).
 */
const REREAD_STEPS = 20
let ended = 0
let history: { session: string; at: number; steps: Promise<readonly StepText[]> } | undefined

const earlier = async ($: EngineInterface, again = false): Promise<readonly StepText[]> => {
  const session = await $.session.id().catch(() => undefined)
  if (session === undefined) {
    return []
  }
  const now = ended
  if (history?.session !== session || (again && now - history.at >= REREAD_STEPS)) {
    const read = $.session.messages().then(fromTranscript, () => {
      if (history?.steps === read) {
        history = undefined
      }
      return []
    })
    history = { session, at: now, steps: read }
  }
  return history.steps
}

export const register: Register = on => {
  // A main-loop step that calls no tool ends the turn: its text is the answer.
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    const text = collapse(r.answer)
    if (e.agentId === undefined && text !== '') {
      ended++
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
    const known = await read($, steps)
    const kind =
      kindOf(e.props.text, known) ??
      kindOf(e.props.text, await earlier($)) ??
      (known.length >= KEEP ? kindOf(e.props.text, await earlier($, true)) : undefined)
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
