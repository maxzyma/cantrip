import type { Cue, Entry, Level } from '../types'

const SECTION = /^## (.+)\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/gm
// Each entry is read on its own, so one dictionary may mix entries written in Chinese and in English:
// every label and separator has both forms. stats/usage.py reads the same layout; change them together.
const CALL = /\*\*(?:一句调用|辅助调用示例|Call|Call example)\*\*[：:][ \t]*(.*)/
const ALIASES = /^- \*\*(?:别名|Aliases)\*\*[：:][ \t]*(.*)$/m
const OTHER = /（(.+?)）$|\s\((.+?)\)$/
// An entry written before 适用卡点 had its own line opens 适用卡点与方法内核 with the sticking point; the method is its second sentence.
const CORE = /\*\*(适用卡点与)?(?:方法内核|Core)\*\*[：:][ \t]*(.*)/
// shortcut: a sentence ends at 。 or at a period before a space, so "e.g. x" ends one early; fine for one dim line.
const SENTENCE = /.+?(?:。|\.(?=\s|$)|$)/g
// Between the sticking point and the name: `：`, or `: ` (a colon inside a name has no space after it).
const AFTER_TRIGGER = /：|:\s/
const TEMPLATE = /模板|template/i

/** `卡点：中文名（Original）` or `Sticking point: Name (Other)` → the name; a heading with no separator is the name itself. */
function nameOf(heading: string): string {
  const last = (heading.split(/[：，]|:\s/).at(-1) ?? heading).trim()

  return last.replace(OTHER, '').replace(/《.*?》/g, '').trim()
}

function key(name: string): string {
  return name.trim().toLowerCase()
}

/** The same spellings as the usage scanner, including the original in parentheses. */
export function identities(entry: Entry): string[] {
  const other = OTHER.exec(entry.heading)
  return [entry.name, other?.[1] ?? other?.[2] ?? '', ...(entry.aliases ?? [])].map(key).filter(Boolean)
}

/** `卡点：中文名（Original）` → `卡点`. */
function triggerOf(heading: string): string | undefined {
  const at = heading.search(AFTER_TRIGGER)

  return at > 0 ? heading.slice(0, at).trim() : undefined
}

function line(pattern: RegExp, body: string): string | undefined {
  return pattern.exec(body)?.[1]?.trim().replace(/[。.]$/, '') || undefined
}

/** The one sentence of the entry that says what the method does. */
function coreOf(body: string): string | undefined {
  const [, afterTrigger, text = ''] = CORE.exec(body) ?? []

  return (text.match(SENTENCE) ?? [])[afterTrigger ? 1 : 0]?.trim().replace(/[。.]$/, '') || undefined
}

export function parseDictionary(markdown: string): Entry[] {
  const entries: Entry[] = []
  for (const [, heading = '', body = ''] of markdown.matchAll(SECTION)) {
    // The template section describes how to add an entry; it is not one.
    if (TEMPLATE.test(heading)) continue
    const name = nameOf(heading)
    const aliases = (ALIASES.exec(body)?.[1] ?? '').replace(/（.*?）|\(.*?\)|[。.]/g, '').split(/[、,]/).map(s => s.trim()).filter(Boolean)
    entries.push({
      heading: heading.trim(),
      name,
      ...(aliases.length ? { aliases } : {}),
      trigger: triggerOf(heading),
      core: coreOf(body),
      call: line(CALL, body) ?? name,
    })
  }

  return entries
}

type Pick = { name: string; level: Level; here: string; core?: string; call?: string }
const MAX_CALL = 100
type Picked = { picks?: unknown; unlisted?: unknown }
const LEVELS: Record<string, Level> = { 必要: 'needed', 有益: 'useful', needed: 'needed', useful: 'useful' }

/** A pick counts only with a band and its evidence: the line naming what the method gives for the matter at hand. */
function asPick(value: unknown): Pick | undefined {
  const v = value as { name?: unknown; level?: unknown; here?: unknown; core?: unknown; call?: unknown } | null
  const level = typeof v?.level === 'string' ? LEVELS[v.level.trim()] : undefined
  if (typeof v?.name !== 'string' || !level || typeof v.here !== 'string' || !v.here.trim()) return undefined

  // The list shows `name｜heading`; the model sometimes copies the whole line back.
  const name = (v.name.split('｜')[0] ?? '').trim()
  const core = typeof v.core === 'string' ? v.core.trim() : ''
  // An example of how the name is called: it must name the method, and stay short enough to read as one sentence.
  const said = typeof v.call === 'string' ? v.call.trim() : ''
  const call = said.toLowerCase().includes(name.toLowerCase()) && said !== name && said.length <= MAX_CALL ? said : ''

  return { name, level, here: v.here.trim(), ...(core ? { core } : {}), ...(call ? { call } : {}) }
}

/**
 * Turns the model's reply into cues, needed ones first, otherwise in the model's order.
 * A listed name counts only when the dictionary has it; whether a cue is listed, or a starter
 * candidate, is never taken from the model.
 */
/** The entry's own call sentence, shown after a press as an example to write from; none when the entry has no call. */
function exampleOf(e: Entry): string | undefined {
  return e.call !== e.name ? e.call : undefined
}

export function toCues(reply: string, entries: Entry[], max: number, candidates: Entry[] = [], blocked = new Set(entries.flatMap(identities))): Cue[] {
  const json = /\{[\s\S]*\}/.exec(reply)?.[0]
  if (!json) return []
  let picked: Picked
  try {
    picked = JSON.parse(json) as Picked
  } catch {
    return []
  }

  const byName = new Map(entries.map(e => [e.name, e]))
  const extra = asPick(picked.unlisted)
  const offered = extra?.name && !blocked.has(key(extra.name)) ? extra : undefined
  const seen = new Set<string>()
  const neededFirst = (a: { level: Level }, b: { level: Level }) => Number(b.level === 'needed') - Number(a.level === 'needed')
  const cues: Cue[] = (Array.isArray(picked.picks) ? picked.picks : [])
    .flatMap(p => asPick(p) ?? [])
    .filter(p => byName.has(p.name) && !seen.has(p.name) && seen.add(p.name))
    .sort(neededFirst)
    // An unlisted name keeps a place: the row is where new words are met.
    .slice(0, offered ? max - 1 : max)
    .flatMap(p => {
      const e = byName.get(p.name)

      return e ? [{ name: e.name, example: exampleOf(e), listed: true, level: p.level, here: p.here, trigger: e.trigger, core: e.core }] : []
    })

  if (offered && max > 0) {
    const starter = candidates.find(e => e.name === offered.name)
    cues.push(
      starter
        ? { name: starter.name, example: exampleOf(starter), listed: false, level: offered.level, here: offered.here, trigger: starter.trigger, core: starter.core, starter: true }
        : { name: offered.name, example: offered.call, listed: false, level: offered.level, here: offered.here, core: offered.core },
    )
    cues.sort(neededFirst)
  }

  return cues
}

/** Match the filled name, not an alias or part of a longer Latin word. */
function hasExample({ name, call }: Entry): boolean {
  if (!name || call === name) return false
  const left = /^[a-z0-9]/i.test(name) ? '(^|[^a-z0-9])' : ''
  const right = /[a-z0-9]$/i.test(name) ? '($|[^a-z0-9])' : ''
  const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(left + literal + right, 'i').test(call)
}

/** Excluding a starter must also close the ? route under every spelling of that method. */
export function choices(starter: Entry[], entries: Entry[], seen: string[], removed: string[][]) {
  const listed = new Set(entries.flatMap(identities))
  const known = new Set([...listed, ...seen.map(key), ...removed.flat().map(key)])
  const eligible = new Set(starter.filter(e => hasExample(e) && !identities(e).some(n => known.has(n))))
  const excluded = starter.filter(e => !eligible.has(e))
  const blocked = new Set([...known, ...excluded.flatMap(identities)])
  return { candidates: [...eligible], blocked, listed }
}

/** The whole `## ` section for `name`, as written; undefined when there is none. */
export function sectionOf(markdown: string, name: string): string | undefined {
  return [...markdown.matchAll(SECTION)].find(([, heading = '']) => nameOf(heading) === name)?.[0].trimEnd()
}

/** The dictionary with `section` added: before the template section when there is one, else at the end. */
export function withSection(markdown: string, section: string): string {
  const template = [...markdown.matchAll(SECTION)].find(([, heading = '']) => TEMPLATE.test(heading))
  if (template?.index === undefined) {
    const gap = !markdown || /\n\r?\n$/.test(markdown) ? '' : markdown.endsWith('\n') ? '\n' : '\n\n'
    return `${markdown}${gap}${section}\n`
  }

  return `${markdown.slice(0, template.index)}${section}\n\n${markdown.slice(template.index)}`
}
