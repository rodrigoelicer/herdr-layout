import { expect, test } from 'claude-code/testing'

const MSG = { plugin: 'reply-contrast', surface: 'terminal', component: 'AssistantMessage' } as const

const MID = 'Reading the config file first.'
const FINAL = 'Done. The build passes and the docs are updated.'

// Nothing sits beneath the plugin: this hook stands for the model, one step per answer.
const answers = (on: Parameters<Parameters<typeof test>[1]>[1]) => {
  const queue = [
    { answer: MID, toolUses: [{ id: 'a', name: 'Read', input: {} }], stopReason: 'tool_use' },
    { answer: FINAL, toolUses: [], stopReason: 'end_turn' },
  ]
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, ...queue.shift() } as never
  })
}

const run = async ($: Parameters<Parameters<typeof test>[1]>[0]) => {
  for (const index of [0, 1]) {
    for await (const _ of $.turn.step({ turnId: 't', index, model: 'opus', messageCount: 1 })) {
      // drain
    }
  }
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

test('a block from before the mod loaded draws as usual', async $ => {
  const ui = await $.ui.mount({ ...MSG, props: { text: 'Something older.', isFirstOfReply: true } })
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.unmount()
})
