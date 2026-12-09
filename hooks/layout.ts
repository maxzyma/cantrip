import type { Cue } from '../types'

/** A cue as drawn: with or without its sticking point. */
export type Shown = { cue: Cue; withTrigger: boolean }

/** Terminal cells a string takes. */
// shortcut: everything from U+2E80 up counts as wide (CJK, full-width forms); emoji and rare scripts may be off by one.
export function cells(text: string): number {
  return [...text].reduce((sum, ch) => sum + ((ch.codePointAt(0) ?? 0) >= 0x2e80 ? 2 : 1), 0)
}

/** A theme key, so the colors follow the person's light or dark theme. */
export type Tone = 'success' | 'warning' | 'suggestion'
export type Mark = { text: string; color: Tone }

/**
 * Before the name, one cell for how much the next step needs it, in the RULES' bands: ◆ (needed, likely
 * wrong without it), ◇ (useful, clearly better with it); ✓ once adopted. Shape and color both carry it.
 */
export function lead(cue: Cue): Mark {
  if (cue.adopted) return { text: '✓', color: 'success' }

  return cue.level === 'needed' ? { text: '◆', color: 'warning' } : { text: '◇', color: 'suggestion' }
}

/** After the name, one cell or none: + a starter candidate (adopting adds it), ? a name nobody checked. */
export function marker(cue: Cue): Mark | undefined {
  if (cue.listed) return undefined

  return cue.starter ? { text: '+', color: 'success' } : { text: '?', color: 'warning' }
}

function width({ cue, withTrigger }: Shown): number {
  const trigger = withTrigger && cue.trigger ? cells(cue.trigger) + cells(' → ') : 0

  return cells(`${lead(cue).text} `) + trigger + cells(cue.name) + cells(marker(cue)?.text ?? '')
}

/** Whether the one-line row leaves something out: a cue, a line before a name, or the end of a line. */
export function cut(cues: Cue[], laid: Shown[]): boolean {
  return laid.length < cues.length || laid.some(({ cue, withTrigger }) => cue.trigger !== undefined && (!withTrigger || cue.trigger !== cue.here))
}

/**
 * The cues that fit in `room` cells, each costing its width plus `gap`. Gives way in order:
 * sticking points go first, the lowest-ranked cue's first; then the lowest-ranked cues; one always stays.
 * No room given (a surface with no fixed width): every cue in full.
 */
export function fit(cues: Cue[], room: number | undefined, gap: number): Shown[] {
  let shown = cues.map(cue => ({ cue, withTrigger: Boolean(cue.trigger) }))
  if (room === undefined) return shown
  const fits = (row: Shown[]) => row.reduce((sum, s) => sum + width(s) + gap, 0) <= room

  for (let i = shown.length - 1; i >= 0 && !fits(shown); i--) {
    shown = shown.map((s, j) => (j === i ? { ...s, withTrigger: false } : s))
  }
  while (shown.length > 1 && !fits(shown)) shown = shown.slice(0, -1)

  return shown
}
