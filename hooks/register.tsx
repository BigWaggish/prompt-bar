import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMeasureInput, Timer } from 'claude-code'

import type { Figures } from '../types'

const figures = atom({ plugin: 'prompt-bar', key: 'figures' } as const, null)
const now = atom({ plugin: 'prompt-bar', key: 'now' } as const, 0)
const isBusy = atom({ plugin: 'prompt-bar', key: 'isBusy' } as const, false)
// The draft typed in the bar's own field, for apps whose prompt box plugins can't read.
const fieldDraft = atom({ plugin: 'prompt-bar', key: 'draft' } as const, '')

const REWRITE = `You rewrite a draft prompt for Claude Code, an AI coding agent.
Make it clearer, not bigger. Keep every concrete fact, file, name and constraint
from the draft and the reason behind the request; cut filler and hedging; fix
anything ambiguous; aim at the complete outcome the author wants.
Add nothing the author did not ask for: no new rules, steps, checklists, output
formats, personas or must/never constraints. The agent already knows how to
work, and extra rules narrow what it tries. If the draft is already clear,
return it almost unchanged. Write it in the author's voice, as one direct
request. Reply with the rewritten prompt only: no preamble, no quotes, no
explanation.`

// One hue per meter, red once it is nearly full.
const HUE = { ctx: '#a78bfa', '5h': '#22d3ee', '7d': '#fbbf24' } as const
const DANGER = '#ef4444'
const WARM = '#34d399'
const COOLING = '#fbbf24'
const COLD = '#94a3b8'
const GLYPHS = ['○', '◔', '◑', '◕', '●']

type Meter = keyof typeof HUE
type Measure = Pick<SessionMeasureInput, 'context' | 'rateLimits' | 'promptCache'>

const clamp = (p: number) => Math.min(100, Math.max(0, p))
const hueOf = (m: Meter, p: number | undefined) => (p !== undefined && p >= 85 ? DANGER : HUE[m])
const pct = (p: number | undefined) => (p === undefined ? '–' : `${Math.round(p)}%`)

export function toFigures(m: Measure): Figures {
  const limit = (kind: string) => m.rateLimits.find(r => r.kind === kind)
  const resets = (iso: string | undefined) => {
    const t = iso === undefined ? NaN : Date.parse(iso)
    return Number.isFinite(t) ? t : undefined
  }
  const five = limit('five_hour')
  const seven = limit('seven_day')
  const cache = m.promptCache

  return {
    context: m.context.percent,
    contextTokens: m.context.tokens,
    contextWindow: m.context.window,
    fiveHour: five?.percentUsed,
    fiveHourResetsAt: resets(five?.resetsAt),
    sevenDay: seven?.percentUsed,
    sevenDayResetsAt: resets(seven?.resetsAt),
    cacheExpiresAt: cache?.isWarm ? cache.expiresAt : undefined,
    cacheTtlMs: cache ? (cache.ttl === '1h' ? 3_600_000 : 300_000) : undefined,
  }
}

// Minutes the cache has left: undefined when it is cold or never warmed.
export function cacheMinutesLeft(expiresAt: number | undefined, at: number): number | undefined {
  const left = expiresAt === undefined ? 0 : expiresAt - at
  return left > 0 ? left / 60_000 : undefined
}

export function cacheText(expiresAt: number | undefined, at: number): string {
  const minutes = cacheMinutesLeft(expiresAt, at)
  if (minutes === undefined) return 'cold'
  return minutes < 1 ? '<1m' : `${Math.floor(minutes)}m`
}

export function duration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  const d = Math.floor(minutes / 1440)
  const h = Math.floor((minutes % 1440) / 60)
  const m = minutes % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

const kTokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)
// 140_912 -> "140.9k", 1_000_000 -> "1.00M": the ctx figure shown in the bar.
export const tokenCount = (n: number | undefined) =>
  n === undefined ? '–' : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function arc(r: number, percent: number, color: string, width: number): string {
  const c = 2 * Math.PI * r
  const track = `<circle cx="20" cy="20" r="${r}" fill="none" stroke="${color}" stroke-opacity="0.18" stroke-width="${width}"/>`
  const fill = (clamp(percent) / 100) * c
  // A zero-length dash with a round cap still draws a dot, so draw no arc at 0.
  if (fill < 0.5) return track

  return `${track}<circle cx="20" cy="20" r="${r}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${fill.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 20 20)"/>`
}

export function ringsSvg(f: Figures | null, tip: string): string {
  const ring = (m: Meter, r: number, p: number | undefined) => arc(r, p ?? 0, hueOf(m, p), 4.2)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><title>${esc(tip)}</title>${ring('ctx', 17, f?.context)}${ring('5h', 11.6, f?.fiveHour)}${ring('7d', 6.2, f?.sevenDay)}</svg>`
}

export function cacheSvg(minutesLeft: number | undefined, ttlMs: number | undefined, tip: string): string {
  const total = (ttlMs ?? 3_600_000) / 60_000
  const color = minutesLeft === undefined ? COLD : minutesLeft < 5 ? COOLING : WARM
  const pulse =
    minutesLeft === undefined
      ? `<circle cx="20" cy="20" r="4.5" fill="${COLD}" fill-opacity="0.55"/>`
      : `<circle cx="20" cy="20" r="4.5" fill="${color}"/><circle cx="20" cy="20" r="4.5" fill="none" stroke="${color}" stroke-width="2"><animate attributeName="r" values="4.5;11" dur="2s" repeatCount="indefinite"/><animate attributeName="stroke-opacity" values="0.8;0" dur="2s" repeatCount="indefinite"/></circle>`
  const left = minutesLeft === undefined ? 0 : (minutesLeft / total) * 100

  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><title>${esc(tip)}</title>${arc(16, left, color, 3.4)}${pulse}</svg>`
}

async function remeasure($: EngineInterface, m: Measure) {
  const f = toFigures(m)
  const t = await $.clock.now()
  await update($, figures, () => f)
  await update($, now, () => t)
}

// One Sonnet call; undefined (after a toast) when it fails.
async function rewrite($: EngineInterface, draft: string) {
  const r = await $.model.complete({ model: 'sonnet', system: REWRITE, prompt: draft, maxTokens: 2048, effort: 'low' })
  if (r.isAnswered) return r.text.trim()
  $.ui.toast(`Master prompt failed (${r.reason}); your draft is unchanged`)
  return undefined
}

export const register: Register = on => {
  let tick: Timer | undefined

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await remeasure($, await $.session.usage()) // free: no breakdown asked
    tick?.cancel()
    // Redraws the cache countdown; reads the local clock only, never the model.
    tick = $.clock.every(30_000, () => {
      void $.clock.now().then(t => update($, now, () => t))
    })

    return result
  })

  on('session.measure', async ($, e, next) => {
    await remeasure($, e)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const els = $.ui.resolve(e)
    const { Box, Text, Button, Input } = els
    const f = await read($, figures)
    const at = await read($, now)
    const busy = await read($, isBusy)
    const field = await read($, fieldDraft)

    const masterPrompt = async () => {
      if (await read($, isBusy)) return
      // The desktop and mobile apps draw their own prompt box, which reads as empty here:
      // there the draft comes from the bar's field instead.
      const typed = (await $.prompt.read()).text
      const isFromField = !typed.trim()
      const draft = isFromField ? await read($, fieldDraft) : typed
      if (!draft.trim()) {
        $.ui.toast(
          e.surface === 'terminal'
            ? 'Type a draft first, then press Master prompt'
            : 'Type your draft in the field next to Master prompt, then press it',
        )
        return
      }

      await update($, isBusy, () => true)
      try {
        const text = await rewrite($, draft)
        if (text === undefined) return
        // Never overwrite words typed while the model was answering.
        const current = isFromField ? await read($, fieldDraft) : (await $.prompt.read()).text
        if (current !== draft) {
          $.ui.toast('Draft changed while rewriting; left it as you typed it')
          return
        }
        const filled = await $.prompt.fill({ text, mode: 'replace' })
        if (isFromField && filled.isFilled) await update($, fieldDraft, () => '')
      } finally {
        await update($, isBusy, () => false)
      }
    }

    const resetsIn = (t: number | undefined) => (t === undefined ? '' : `, resets in ${duration(t - at)}`)
    const ctxDetail =
      f?.contextTokens !== undefined && f.contextWindow
        ? ` (${kTokens(f.contextTokens)} of ${kTokens(f.contextWindow)} tokens)`
        : ''
    const ringsTip = [
      `Context window: ${pct(f?.context)} full${ctxDetail}`,
      `5-hour limit: ${pct(f?.fiveHour)} used${resetsIn(f?.fiveHourResetsAt)}`,
      `7-day limit: ${pct(f?.sevenDay)} used${resetsIn(f?.sevenDayResetsAt)}`,
    ].join('\n')

    const minutes = cacheMinutesLeft(f?.cacheExpiresAt, at)
    const cache = f ? cacheText(f.cacheExpiresAt, at) : '–'
    const cacheColor = minutes === undefined ? COLD : minutes < 5 ? COOLING : WARM
    const cacheTip =
      minutes === undefined
        ? 'Prompt cache is cold: the next request re-reads the whole conversation'
        : `Prompt cache is warm for ${cache} more; each request restarts it`

    const stat = (m: Meter, p: number | undefined, label = pct(p)) => (
      <Box flexDirection="row" alignItems="center" gap={1}>
        {'Svg' in els ? (
          <Text color={hueOf(m, p)}>●</Text>
        ) : (
          <Text color={hueOf(m, p)}>{GLYPHS[Math.round((clamp(p ?? 0) / 100) * 4)]}</Text>
        )}
        <Text dimColor size="caption">
          {m}
        </Text>
        <Text bold tabular color={p !== undefined && p >= 85 ? DANGER : undefined}>
          {label}
        </Text>
      </Box>
    )

    const button = (
      <Button
        key="master-prompt"
        label={busy ? '✦ Rewriting…' : '✦ Master prompt'}
        hotkey="m"
        variant="primary"
        onPress={masterPrompt}
      />
    )

    if ('Svg' in els) {
      return (
        <Box flexDirection="row" alignItems="center" gap={2} paddingX={1}>
          <els.Svg source={ringsSvg(f, ringsTip)} alt={ringsTip} width={30} height={30} isInteractive />
          {stat('ctx', f?.context, tokenCount(f?.contextTokens))}
          {stat('5h', f?.fiveHour)}
          {stat('7d', f?.sevenDay)}
          <Text dimColor>│</Text>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <els.Svg
              source={cacheSvg(minutes, f?.cacheTtlMs, cacheTip)}
              alt={cacheTip}
              width={24}
              height={24}
              isInteractive
            />
            <Text dimColor size="caption">
              cache
            </Text>
            <Text bold={minutes !== undefined} tabular dimColor={minutes === undefined}>
              {cache}
            </Text>
          </Box>
          <Box flexGrow={1}>
            {e.surface === 'terminal' ? null : (
              <Input
                key="master-draft"
                placeholder="Draft for Master prompt…"
                value={field}
                submitLabel="rewrite"
                onInput={v => void update($, fieldDraft, () => v)}
                onSubmit={() => void masterPrompt()}
              />
            )}
          </Box>
          {button}
        </Box>
      )
    }

    return (
      <Box flexDirection="row" alignItems="center" gap={2}>
        {stat('ctx', f?.context, tokenCount(f?.contextTokens))}
        {stat('5h', f?.fiveHour)}
        {stat('7d', f?.sevenDay)}
        <Text dimColor>│</Text>
        <Box flexDirection="row" gap={1}>
          <Text color={cacheColor}>{minutes === undefined ? '○' : '●'}</Text>
          <Text dimColor>cache</Text>
          <Text bold={minutes !== undefined} dimColor={minutes === undefined}>
            {cache}
          </Text>
        </Box>
        <Box flexGrow={1} />
        {button}
      </Box>
    )
  })
}
