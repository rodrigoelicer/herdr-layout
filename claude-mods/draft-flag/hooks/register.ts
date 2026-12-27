import type { EngineInterface, Register } from 'claude-code'

// Keeps the label claude.draft=1 on the herdr-core terminal this session runs in while its
// prompt box holds unsent text; Herdr's sidebar (mods/spaces-tree) draws a pencil for it.
// Only that there is a draft, never its text. As in background-agents, only the terminal's own
// `claude` writes it, not one that something inside it started.
const LABEL = `[ -n "\${HC_TERMINAL_ID:-}" ] && command -v hc >/dev/null 2>&1 || exit 0
pid=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null | plutil -extract foreground.pid raw -o - - 2>/dev/null)
[ "$pid" = "$PPID" ] && hc label "$HC_TERMINAL_ID" "claude.draft=$1" >/dev/null 2>&1
exit 0`

let want = false
let written: boolean | undefined // unknown until the first write: a crash can leave a label behind
let busy = false

// One write at a time, and only when the box goes from empty to not, or back. Never awaited
// by the hooks of the prompt box, so typing doesn't wait for it.
async function sync($: EngineInterface, text: string) {
  want = text.trim() !== ''
  if (busy) return
  busy = true
  try {
    while (written !== want) {
      const value = want
      await $.process.run(['/bin/sh', '-c', LABEL, 'sh', value ? '1' : ''], { timeoutMs: 5000 })
      written = value
    }
  } catch {
    // The next change of the box tries again.
  } finally {
    busy = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // A reload of the mod starts here too, with a draft maybe in the box.
    if (e.isInteractive) {
      const box = await $.prompt.read()
      void sync($, box.text)
    }
    return result
  })
  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    void sync($, box.text)
    return box
  })
  on('prompt.change', ($, e, next) => {
    void sync($, e.text)
    return next(e)
  })
  on('session.end', async ($, e, next) => {
    // /clear and /resume keep the process and its box: prompt.change tells of those.
    if (e.reason !== 'clear' && e.reason !== 'resume') await sync($, '')
    return next(e)
  })
}
