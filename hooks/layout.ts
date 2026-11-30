import type { Cue } from '../types'

/** A cue as drawn: with or without its sticking point. */
export type Shown = { cue: Cue; withTrigger: boolean }

/** Terminal cells a string takes. */
// shortcut: everything from U+2E80 up counts as wide (CJK, full-width forms); emoji and rare scripts may be off by one.
export function cells(text: string): number {
  return [...text].reduce((sum, ch) => sum + ((ch.codePointAt(0) ?? 0) >= 0x2e80 ? 2 : 1), 0)
}

const UNLISTED = ' · 新'
const STARTER = ' · 入门'

/** After the score: nothing for a listed name; 入门 for a starter candidate; 新 for a name nobody checked. */
export function marker(cue: Cue): string {
  return cue.listed ? '' : cue.starter ? STARTER : UNLISTED
}

function width({ cue, withTrigger }: Shown): number {
  const trigger = withTrigger && cue.trigger ? cells(cue.trigger) + cells(' → ') : 0

  return trigger + cells(cue.name) + cells(` · ${cue.score}`) + cells(marker(cue))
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
