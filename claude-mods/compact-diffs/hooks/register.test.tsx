import { expect, test } from 'claude-code/testing'

/** The compact line, as the transcript shows it. */
const COUNTS = /^\+\d+ (−\d+|new file)$/

const RESULT = { plugin: 'compact-diffs', surface: 'terminal', component: 'ToolResult' } as const

const EDIT = {
  filePath: '/repo/src/a.ts',
  oldString: 'a',
  newString: 'b',
  originalFile: 'a\n',
  structuredPatch: [
    { oldStart: 1, oldLines: 3, newStart: 1, newLines: 4, lines: [' keep', '-old', '+new', '+more', ' keep'] },
    { oldStart: 20, oldLines: 1, newStart: 21, newLines: 1, lines: ['-x', '+y'] },
  ],
  userModified: false,
  replaceAll: false,
}

const props = (tool: string, output: unknown, extra: object = {}) => ({
  tool_use_id: 't1',
  tool,
  output,
  isErrored: false,
  ...extra,
})

test('an edit draws as one line of counts', async $ => {
  const ui = await $.ui.mount({ ...RESULT, props: props('Edit', EDIT) })
  expect(await ui.find({ type: 'Text', text: '+3 −2' })).toBeDefined()
  await ui.unmount()
})

test('a new file draws its line count', async $ => {
  const ui = await $.ui.mount({
    ...RESULT,
    props: props('Write', { type: 'create', filePath: '/repo/b.ts', content: 'one\ntwo\nthree\n', structuredPatch: [], originalFile: null }),
  })
  expect(await ui.find({ type: 'Text', text: '+3 new file' })).toBeDefined()
  await ui.unmount()
})

test('ctrl+o, errors, held changes and other tools draw as usual', async $ => {
  for (const p of [
    props('Edit', EDIT, { isExpanded: true }),
    props('Edit', EDIT, { isErrored: true }),
    props('Edit', { ...EDIT, staged: true }),
    props('Write', { type: 'update', filePath: '/repo/b.ts', content: 'x', structuredPatch: [], originalFile: null }),
    props('Bash', { stdout: '+1 -1', stderr: '' }),
  ]) {
    const ui = await $.ui.mount({ ...RESULT, props: p })
    expect(await ui.find({ type: 'Text', text: COUNTS })).toBeUndefined()
    await ui.unmount()
  }
})

test('other surfaces draw as usual', async $ => {
  const ui = await $.ui.mount({ ...RESULT, surface: 'desktop', props: props('Edit', EDIT) })
  expect(await ui.find({ type: 'Text', text: COUNTS })).toBeUndefined()
  await ui.unmount()
})
