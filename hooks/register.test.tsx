import { expect, test } from 'claude-code/testing'
import type { ModelCompleteResult, SessionUsage } from 'claude-code'

import { cacheSvg, cacheText, duration, ringsSvg, tokenCount } from './register'

const NOW = 1_000_000_000
const BAR = {
  plugin: 'prompt-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 3,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 3 },
    view: {},
  },
} as const

const USAGE: SessionUsage = {
  startedAt: 0,
  context: { tokens: 84_000, window: 200_000, percent: 42 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 12.5 },
    { kind: 'seven_day', percentUsed: 61 },
  ],
  promptCache: { isWarm: true, expiresAt: NOW + 42 * 60_000 + 5_000, ttl: '1h' },
}

const NO_USAGE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
const answer = (text: string): ModelCompleteResult => ({ isAnswered: true, text, usage: NO_USAGE })
const FAILED: ModelCompleteResult = {
  isAnswered: false,
  reason: 'api-error',
  status: 529,
  error: 'overloaded',
  usage: NO_USAGE,
}

test('cache text: minutes left, else cold', () => {
  expect(cacheText(NOW + 60 * 60_000, NOW)).toBe('60m')
  expect(cacheText(NOW + 30_000, NOW)).toBe('<1m')
  expect(cacheText(NOW - 1, NOW)).toBe('cold')
  expect(cacheText(undefined, NOW)).toBe('cold')
})

test('durations read short', () => {
  expect(duration(42 * 60_000)).toBe('42m')
  expect(duration(134 * 60_000)).toBe('2h 14m')
  expect(duration((3 * 1440 + 5 * 60) * 60_000)).toBe('3d 5h')
  expect(duration(-5)).toBe('0m')
})

test('rings draw an arc only for a reading above zero, red when nearly full', () => {
  const empty = ringsSvg({ context: 0 }, 'tip')
  expect((empty.match(/stroke-dasharray/g) ?? []).length).toBe(0)
  const full = ringsSvg({ context: 90, fiveHour: 10, sevenDay: 50 }, 'a < b & c')
  expect((full.match(/stroke-dasharray/g) ?? []).length).toBe(3)
  expect(full).toContain('#ef4444')
  expect(full).toContain('<title>a &lt; b &amp; c</title>')
})

test('the cache ring pulses only while warm and turns amber under 5 minutes', () => {
  expect(cacheSvg(undefined, 3_600_000, 't')).not.toContain('<animate')
  expect(cacheSvg(42, 3_600_000, 't')).toContain('<animate')
  expect(cacheSvg(42, 3_600_000, 't')).toContain('#34d399')
  expect(cacheSvg(3, 3_600_000, 't')).toContain('#fbbf24')
})

test('the bar shows rings and the cache, with no model call, on terminal and desktop', async ($, on) => {
  let modelCalls = 0
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: USAGE }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('model.complete', () => {
    modelCalls += 1
    return { value: answer('x') }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAR, surface })
    for (const words of ['ctx', '84.0k', '5h', '13%', '7d', '61%', 'cache', '42m']) {
      expect((await ui.find({ type: 'Text', text: new RegExp(`^${words}$`) }))?.text).toBe(words)
    }
    const svg = await ui.find({ type: 'Svg' })
    expect(Boolean(svg)).toBe(surface === 'desktop')
    expect((await ui.find({ type: 'Button', key: 'master-prompt' }))?.props.label).toBe('✦ Master prompt')
    await ui.unmount()
  }
  expect(modelCalls).toBe(0)
})

test('Master prompt rewrites the draft into the box', async ($, on) => {
  const DRAFT = 'um so could you maybe look at the login page and like fix the bug if you can'
  const filled: { text: string; mode?: string }[] = []
  let box = DRAFT
  on('prompt.read', () => ({ value: { text: box, cursor: box.length } }))
  on('model.complete', (_, e) => {
    expect(String(e.prompt)).toContain('login page')
    return { value: answer('  Fix the login page bug, add a test for it, and verify it passes.\n') }
  })
  on('prompt.fill', (_, e) => {
    filled.push(e)
    box = e.text
    return { isFilled: true }
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    filled.length = 0
    box = DRAFT
    const ui = await $.ui.mount({ ...BAR, surface })
    await ui.press({ key: 'master-prompt' })
    expect(filled.length).toBe(1)
    expect(filled[0]?.text).toBe('Fix the login page bug, add a test for it, and verify it passes.')
    expect(filled[0]?.mode).toBe('replace')
    await ui.unmount()
  }
})

test('an empty draft makes no model call', async ($, on) => {
  let modelCalls = 0
  on('prompt.read', () => ({ value: { text: '   ', cursor: 0 } }))
  on('model.complete', () => {
    modelCalls += 1
    return { value: answer('x') }
  })
  on('ui.toast', () => ({ value: undefined }))

  const ui = await $.ui.mount({ ...BAR, surface: 'terminal' })
  await ui.press({ key: 'master-prompt' })
  expect(modelCalls).toBe(0)
  await ui.unmount()
})

test('a failed rewrite leaves the draft alone', async ($, on) => {
  let fills = 0
  on('prompt.read', () => ({ value: { text: 'do the thing', cursor: 0 } }))
  on('model.complete', () => ({ value: FAILED }))
  on('prompt.fill', () => {
    fills += 1
    return { isFilled: true }
  })
  on('ui.toast', () => ({ value: undefined }))

  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.press({ key: 'master-prompt' })
  expect(fills).toBe(0)
  await ui.unmount()
})

test('context reads as a token count', () => {
  expect(tokenCount(140_912)).toBe('140.9k')
  expect(tokenCount(999)).toBe('999')
  expect(tokenCount(1_000_000)).toBe('1.00M')
  expect(tokenCount(undefined)).toBe('–')
})


test('in the apps, the draft typed in the bar field is rewritten into the prompt box', async ($, on) => {
  const filled: string[] = []
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } })) // the app's own box reads as empty
  on('model.complete', (_, e) => {
    expect(String(e.prompt)).toBe('um fix the login bug pls')
    return { value: answer(' Fix the login bug. ') }
  })
  on('prompt.fill', (_, e) => {
    filled.push(e.text)
    return { isFilled: true }
  })

  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.input({ key: 'master-draft', text: 'um fix the login bug pls', kind: 'change' })
  await ui.press({ key: 'master-prompt' })
  expect(filled).toEqual(['Fix the login bug.'])
  expect((await ui.find({ type: 'Input', key: 'master-draft' }))?.props.value).toBe('')
  await ui.unmount()

  const term = await $.ui.mount({ ...BAR, surface: 'terminal' })
  expect(await term.find({ type: 'Input', key: 'master-draft' })).toBeUndefined()
  await term.unmount()
})
