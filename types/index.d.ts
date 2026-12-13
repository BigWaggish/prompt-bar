export type Figures = {
  context?: number
  contextTokens?: number
  contextWindow?: number
  fiveHour?: number
  fiveHourResetsAt?: number
  sevenDay?: number
  sevenDayResetsAt?: number
  cacheExpiresAt?: number
  cacheTtlMs?: number
}

declare module 'claude-code' {
  interface PluginState {
    'prompt-bar': { figures: Figures | null; now: number; isBusy: boolean; draft: string }
  }
}
