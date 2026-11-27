import type { Register } from 'claude-code'

// Herdr's claude-usage mod reads this file. The windows are the account's, not the
// session's, so every session writes the same file and the latest reading wins.
const FILE = 'Library/Caches/herdr-claude-usage/limits.json'

export const register: Register = on => {
  on('session.measure', async ($, e, next) => {
    // Empty off a subscription and before the first response: nothing to say then.
    if (e.rateLimits.length > 0) {
      const home = await $.env.get('HOME')
      if (home) {
        const windows = e.rateLimits.map(({ kind, percentUsed, resetsAt }) => ({ kind, percentUsed, resetsAt }))
        await $.fs.write(`${home}/${FILE}`, `${JSON.stringify({ at: await $.clock.now(), windows })}\n`)
      }
    }
    return next(e)
  }).catch(($, e, next) => next(e))
}
