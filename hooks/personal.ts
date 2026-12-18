import type { EngineInterface } from 'claude-code'

import type { Cue } from '../types'
import { loadConfig, type Config } from './config'
import { choices, identities, parseDictionary, sectionOf, withSection } from './dictionary'

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

// The deletion history travels with the dictionary. Match stats/dictionary_state.py byte for byte.
const PREFIX = '<!-- cantrip:'

function isGroup(group: unknown): group is string[] {
  return Array.isArray(group) && group.length > 0 && group.every(v => typeof v === 'string' && v.trim())
}

async function history(markdown: string) {
  if (!markdown.includes(PREFIX)) return { removed: [] as string[][], empty: false, writable: markdown }
  const split = markdown.indexOf('\n')
  const line = markdown.slice(0, split).replace(/\r$/, '')
  const body = markdown.slice(split + 1)
  if (split < 0 || !line.startsWith(PREFIX) || !line.endsWith(' -->') || body.includes(PREFIX)) return
  const state = JSON.parse(line.slice(PREFIX.length, -4)) as { removed?: unknown; empty?: unknown }
  if (!state || Object.keys(state).some(k => k !== 'removed' && k !== 'empty')) return
  const { removed, empty } = state
  if (!Array.isArray(removed) || !removed.every(isGroup)) return
  if (empty === undefined) return { removed, empty: false, writable: markdown }
  if (!removed.length || empty !== await digest(body)) return
  const header = JSON.stringify({ removed }).replace(/--/g, '\\u002d\\u002d')
  return { removed, empty: true, writable: PREFIX + header + ' -->\n' + body }
}

export async function catalog($: EngineInterface, config: Config) {
  if (config.invalid) return
  const markdown = await $.fs.read(config.dictionary).catch(() => undefined)
  if (markdown === undefined) return
  const state = await history(markdown).catch(() => undefined)
  if (!state) return
  const entries = parseDictionary(markdown)
  if (state.empty !== (entries.length === 0) || entries.some(entry => !entry.name)) return
  // A missing starter file costs no personal entries.
  const source = config.starter ? await $.fs.read(config.starter).catch(() => '') : ''
  const starter = parseDictionary(source)
  return {
    markdown, source, starter, entries, writable: state.writable,
    ...choices(starter, entries, config.seen, state.removed),
  }
}

type Catalog = NonNullable<Awaited<ReturnType<typeof catalog>>>

async function fingerprint(config: Config, current: Catalog, section: string) {
  const target = await digest(JSON.stringify([config.dictionary, current.markdown]))
  const source = await digest(JSON.stringify([config.starter, section]))
  return { target, section: source }
}

/** Bind the + to what the user saw, without putting either document in the cue state. */
export async function bindOffer(config: Config, current: Catalog, cue: Cue): Promise<Cue> {
  if (!cue.starter) return cue
  const section = sectionOf(current.source, cue.name)
  if (!section) throw new Error('Starter section not found')
  return { ...cue, offer: await fingerprint(config, current, section) }
}

export async function importStarter($: EngineInterface, cue: Cue) {
  const config = await loadConfig($)
  if (config.invalid) return 'config'
  if (!config.starter || !cue.offer) return 'changed'
  try {
    // Stat before reading. An unconditional write would overwrite another session's edit.
    const { version, isLink, kind } = await $.fs.stat(config.dictionary)
    if (!version || isLink || kind !== 'file') return 'unreadable'
    const current = await catalog($, config)
    if (!current) return 'unreadable'
    const section = sectionOf(current.source, cue.name)
    const entry = current.starter.find(e => e.name === cue.name)
    if (!entry || !section) return 'source'
    if (identities(entry).some(n => current.listed.has(n))) return 'already'
    const checked = await fingerprint(config, current, section)
    if (checked.section !== cue.offer.section) return 'source'
    if (!current.candidates.includes(entry)) return 'removed'
    if (checked.target !== cue.offer.target) return 'changed'
    const latest = await loadConfig($)
    if (latest.invalid) return 'config'
    if (latest.dictionary !== config.dictionary || latest.starter !== config.starter || JSON.stringify(latest.seen) !== JSON.stringify(config.seen)) return 'changed'
    const next = withSection(current.writable, section)
    const { isSet } = await $.fs.write(config.dictionary, next, { ifVersion: version })
    if (!isSet) return 'changed'
    if ((await $.fs.read(config.dictionary)) !== next) return 'verify'
    return 'added'
  } catch {
    return 'failed'
  }
}
