import { expect, test } from 'claude-code/testing'

const ok = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
const edit = (text: string, inputText: string, end = text.length) =>
  ({ origin: { kind: 'composer' }, text, cursor: text.length, start: inputText ? text.length : 0, end, inputText }) as const
const settle = () => new Promise<void>(done => setTimeout(done, 20))

test('labels once when a draft starts and once when it is gone', async ($, on) => {
  const labels: string[] = []
  on('process.run', (_, e) => {
    labels.push(e.argv.at(-1) ?? '')
    return { value: ok }
  })
  on('prompt.edit', (_, e) => {
    const text = e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end)
    return { text, cursor: text.length }
  })
  on('prompt.change', (_, e) => ({ text: e.text }))

  await $.prompt.edit(edit('', 'h'))
  await settle()
  await $.prompt.edit(edit('h', 'i'))
  await settle()
  expect(labels).toEqual(['1'])

  await $.prompt.change({ text: '', cursor: 0, origin: { kind: 'clear' } })
  await settle()
  expect(labels).toEqual(['1', ''])

  await $.prompt.edit(edit('', '  '))
  await settle()
  expect(labels).toEqual(['1', ''])
})
