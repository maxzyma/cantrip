import type { Cue, Entry } from '../types'

const SECTION = /^## (.+)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm
// Entries name their call sentence one of these two ways.
const CALL = /\*\*(?:一句调用|辅助调用示例)\*\*：(.+)/

/** `卡点：中文名（Original）` → `中文名`; a heading with no `：` is the name itself. */
function nameOf(heading: string): string {
  const last = (heading.split(/[：，]/).at(-1) ?? heading).trim()

  return last.replace(/（.+?）$/, '').replace(/《.*?》/g, '').trim()
}

export function parseDictionary(markdown: string): Entry[] {
  const entries: Entry[] = []
  for (const [, heading = '', body = ''] of markdown.matchAll(SECTION)) {
    // The template section describes how to add an entry; it is not one.
    if (heading.includes('模板')) continue
    const name = nameOf(heading)
    const call = CALL.exec(body)?.[1]?.trim().replace(/。$/, '') ?? name
    entries.push({ heading: heading.trim(), name, call })
  }

  return entries
}

type Picked = { listed?: unknown; unlisted?: unknown }

/**
 * Turns the model's reply into cues. A listed name counts only when the
 * dictionary has it; whether a cue is listed is never taken from the model.
 */
export function toCues(reply: string, entries: Entry[], max: number): Cue[] {
  const json = /\{[\s\S]*\}/.exec(reply)?.[0]
  if (!json) return []
  let picked: Picked
  try {
    picked = JSON.parse(json) as Picked
  } catch {
    return []
  }

  const byName = new Map(entries.map(e => [e.name, e]))
  const names = Array.isArray(picked.listed) ? picked.listed.filter(n => typeof n === 'string') : []
  const cues: Cue[] = [...new Set(names)]
    .flatMap(n => byName.get(n) ?? [])
    .slice(0, max)
    .map(e => ({ name: e.name, call: e.call, listed: true }))

  const extra = typeof picked.unlisted === 'string' ? picked.unlisted.trim() : ''
  // An unlisted name only when the dictionary had nothing: at most one.
  if (cues.length === 0 && extra && !byName.has(extra)) {
    cues.push({ name: extra, call: extra, listed: false })
  }

  return cues
}
