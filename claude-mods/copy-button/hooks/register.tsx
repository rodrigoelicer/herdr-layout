import type { Register, UiCopyArgs } from 'claude-code'

/**
 * The copy control is two overlaid squares (U+2FFB), a wide character: it draws across two cells,
 * where a narrow symbol such as U+29C9 drew too small to read. Dim, like the transcript's secondary text.
 */
export const register: Register = on => {
  // Only the terminal: the desktop app has its own copy control, and $.ui.copy reaches no remote surface yet.
  // A summary block holds the engine's summary of the reply, not text Claude wrote, so it gets no button.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const text = e.props.text.trim()
    if (e.surface !== 'terminal' || e.props.isSummary === true || text === '') {
      return next(e)
    }
    const { Box, Button } = $.ui.resolve(e)

    const copy = async (surface: UiCopyArgs['surface']) => {
      const result = await $.ui.copy({ text, surface })
      $.ui.toast(result.isCopied ? 'Copiado' : `No se pudo copiar (${result.reason})`)
    }

    return (
      <Box flexDirection="column">
        {await next(e)}
        <Box flexDirection="row" justifyContent="flex-end">
          <Button key="copy" label={'\u2FFB'} plain dimColor onPress={press => void copy(press.surface)} />
        </Box>
      </Box>
    )
  })
}
