import { expect, test } from 'claude-code/testing'

const MSG = { plugin: 'copy-button', surface: 'terminal', component: 'AssistantMessage' } as const

test('the button copies the block as written, without the drawing around it', async ($, on) => {
  const copied: string[] = []
  on('ui.copy', (_, e) => {
    copied.push(e.text)
    return { value: { isCopied: true as const } }
  })

  const ui = await $.ui.mount({ ...MSG, props: { text: '\nUsa **/copy**.\n\n| a | b |\n', isFirstOfReply: true } })
  await ui.press({ key: 'copy' })

  expect(copied).toEqual(['Usa **/copy**.\n\n| a | b |'])
  await ui.unmount()
})

test('a summary block gets no button', async $ => {
  const ui = await $.ui.mount({ ...MSG, props: { text: 'Read two files.', isFirstOfReply: false, isSummary: true } })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('the desktop app keeps its own copy control', async $ => {
  const ui = await $.ui.mount({ ...MSG, surface: 'desktop', props: { text: 'Hola.', isFirstOfReply: true } })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})
