/** One model step's visible text, whitespace-collapsed, and whether it ended the turn. */
export type StepText = { kind: 'final' | 'mid'; text: string }

declare module 'claude-code' {
  interface PluginState {
    'reply-contrast': { steps: Shaped<StepText[]> }
  }
}
