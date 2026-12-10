import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const MSG = { plugin: 'reply-contrast', surface: 'terminal', component: 'AssistantMessage' } as const

const MID = 'Reading the config file first.'
const FINAL = 'Done. The build passes and the docs are updated.'

// Nothing sits beneath the plugin: this hook stands for the model, one step per answer.
const answers = (on: On) => {
  const queue = [
    { answer: MID, toolUses: [{ id: 'a', name: 'Read', input: {} }], stopReason: 'tool_use' },
    { answer: FINAL, toolUses: [], stopReason: 'end_turn' },
  ]
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, ...queue.shift() } as never
  })
}

const run = async ($: Parameters<TestBody>[0]) => {
  for (const index of [0, 1]) {
    for await (const _ of $.turn.step({ turnId: 't', index, model: 'opus', messageCount: 1 })) {
      // drain
    }
  }
}

// A resumed chat: this process recorded no steps, the transcript holds them.
const transcript = (on: On, session: string, rows: unknown[]) => {
  on('session.id', () => ({ value: session }))
  on('session.messages', () => ({ value: rows }) as never)
}

test('text written between tool calls draws dim', async ($, on) => {
  answers(on)
  await run($)
  const ui = await $.ui.mount({ ...MSG, props: { text: MID, isFirstOfReply: true } })
  expect(await ui.find({ type: 'Markdown' })).toMatchObject({ props: { dimColor: true } })
  await ui.unmount()
})

test('the final answer is framed, whatever its line breaks', async ($, on) => {
  answers(on)
  await run($)
  const ui = await $.ui.mount({ ...MSG, props: { text: 'Done.  The build passes\nand the docs are updated.', isFirstOfReply: true } })
  expect(await ui.drawn()).toMatchObject({ type: 'Box', props: { borderStyle: 'round' } })
  await ui.unmount()
})

test('a block neither this process nor the transcript holds draws as usual', async ($, on) => {
  transcript(on, 'empty', [])
  const ui = await $.ui.mount({ ...MSG, props: { text: 'Something older.', isFirstOfReply: true } })
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.unmount()
})

const prompt = { role: 'user', text: 'Fix the build', toolUses: [] }
const results = { role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: 'a', text: 'ok', isError: false }] }
const read = { id: 'a', name: 'Read', input: {} }

// The transcript stores a step's text and its tool call as rows of their own.
const SPLIT = [
  prompt,
  { role: 'assistant', text: MID, toolUses: [] },
  { role: 'assistant', text: '', toolUses: [read] },
  results,
  { role: 'assistant', text: FINAL, toolUses: [] },
]

test('a resumed chat frames its final answer from the transcript', async ($, on) => {
  transcript(on, 'split-final', SPLIT)
  const ui = await $.ui.mount({ ...MSG, props: { text: FINAL, isFirstOfReply: true } })
  expect(await ui.drawn()).toMatchObject({ type: 'Box', props: { borderStyle: 'round' } })
  await ui.unmount()
})

test('a resumed chat dims text whose step went on to call a tool', async ($, on) => {
  transcript(on, 'split-mid', SPLIT)
  const ui = await $.ui.mount({ ...MSG, props: { text: MID, isFirstOfReply: true } })
  expect(await ui.find({ type: 'Markdown' })).toMatchObject({ props: { dimColor: true } })
  await ui.unmount()
})

test('a resumed chat dims text that shares its row with the tool call', async ($, on) => {
  transcript(on, 'merged', [prompt, { role: 'assistant', text: MID, toolUses: [read] }, results])
  const ui = await $.ui.mount({ ...MSG, props: { text: MID, isFirstOfReply: true } })
  expect(await ui.find({ type: 'Markdown' })).toMatchObject({ props: { dimColor: true } })
  await ui.unmount()
})
