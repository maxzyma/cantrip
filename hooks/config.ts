import type { EngineInterface } from 'claude-code'

/**
 * One config file for every agent that carries cantrip, read each time it is needed so
 * an edit applies on the next turn. An environment variable wins over the file; with no dictionary
 * set, the starter one the plugin ships is used.
 */
export type Language = 'zh' | 'en'

/**
 * The first tag that is set decides: a BCP 47 tag (`zh-Hans`) or a POSIX locale (`zh_CN.UTF-8`) alike,
 * by its primary language subtag. Chinese when that is `zh`; English for every other language and for none.
 */
export function languageOf(...tags: (string | undefined)[]): Language {
  const tag = tags.find(t => t?.trim())?.trim().toLowerCase() ?? ''

  return /^zh(?![a-z])/.test(tag) ? 'zh' : 'en'
}

export type Config = {
  dictionary: string
  /** The language of the sentences cantrip fills into the prompt for the person to continue, and of the starter dictionary. */
  language: Language
  /** The ledger as configured; each session writes its own file beside it (`ledgerFile`). */
  ledger: string
  /** Names the person has typed without a cue: `{ name: first time }`. Such a word is cued by its name alone. */
  familiar: string
  /** Starter names the person has already seen: those in it when the starter dictionary was copied. */
  seen: string[]
  /** Never import a starter while configuration cannot be trusted. */
  invalid?: true
  /** The starter dictionary, when another one is set: its newer entries are offered as cues. */
  starter?: string
}

/**
 * Where one session's ledger rows go: `<ledger without .jsonl>/<session>.jsonl`. $.fs has no append, so a file
 * shared by sessions running at once would lose rows to each other's whole-file writes.
 */
export function ledgerFile(ledger: string, session: string): string {
  return `${ledger.endsWith('.jsonl') ? ledger.slice(0, -'.jsonl'.length) : `${ledger}.d`}/${session}.jsonl`
}

/** `$XDG_CONFIG_HOME/cantrip`, else `~/.config/cantrip`. */
// shortcut: no %APPDATA% on Windows; add it when cantrip runs there.
export function configDir(xdg: string | undefined, home: string | undefined): string {
  return xdg ? `${xdg}/cantrip` : `${home ?? ''}/.config/cantrip`
}

type Settings = Partial<Record<'dictionary' | 'ledger' | 'language' | 'starterSeen' | 'starterSeenByDictionary', unknown>>

function isNames(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(name => typeof name === 'string' && name.trim())
}

function isSettings(value: unknown): value is Settings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const file = value as Settings
  const saved = file.starterSeenByDictionary
  return [file.dictionary, file.language, file.ledger].every(v => v === undefined || typeof v === 'string')
    && (file.starterSeen === undefined || isNames(file.starterSeen))
    && (saved === undefined || (!!saved && typeof saved === 'object' && !Array.isArray(saved) && Object.values(saved).every(isNames)))
}

/** A missing file uses defaults. Broken settings must not authorize an import. */
export function parseConfig(text: string | undefined, dir: string, env: Partial<Record<'dictionary' | 'ledger' | 'language', string>>, locale: (string | undefined)[] = []): Config {
  let parsed: unknown
  try {
    parsed = JSON.parse(text ?? '{}')
  } catch {
    parsed = null
  }
  const settings = isSettings(parsed) ? parsed : undefined
  const file: Settings = settings ?? {}
  const pick = (key: 'dictionary' | 'ledger' | 'language') => env[key]?.trim() || (typeof file[key] === 'string' ? file[key].trim() : '')
  const dictionary = pick('dictionary')
  const saved = (file.starterSeenByDictionary as Record<string, unknown> | undefined)?.[dictionary]
  const names = dictionary && dictionary === (file.dictionary as string | undefined)?.trim() ? file.starterSeen ?? saved : saved
  const seen = isNames(names) ? names : []

  return {
    dictionary, ledger: pick('ledger') || `${dir}/ledger.jsonl`, language: languageOf(pick('language'), ...locale),
    seen, familiar: `${dir}/familiar.json`, ...(settings ? {} : { invalid: true }),
  }
}

/** What the file itself says: `auto` when it names no language, so the system locale decides. */
export type LanguageChoice = Language | 'auto'

export function languageChoice(text: string | undefined): LanguageChoice {
  try {
    const set = (JSON.parse(text || '{}') as { language?: unknown }).language

    return typeof set === 'string' && set.trim() ? languageOf(set) : 'auto'
  } catch {
    return 'auto'
  }
}

/** The file's text with the language set, every other key kept; `auto` removes the key. A file that is not a JSON object is left alone: undefined. */
export function withLanguage(text: string | undefined, choice: LanguageChoice): string | undefined {
  let file: unknown
  try {
    file = JSON.parse(text?.trim() ? text : '{}')
  } catch {
    return undefined
  }
  if (typeof file !== 'object' || file === null || Array.isArray(file)) return undefined
  const { language: _, ...rest } = file as Record<string, unknown>

  return `${JSON.stringify(choice === 'auto' ? rest : { ...rest, language: choice }, null, 2)}\n`
}

export async function configFile($: EngineInterface): Promise<string> {
  return `${configDir(await $.env.get('XDG_CONFIG_HOME'), (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')))}/config.json`
}

export async function loadConfig($: EngineInterface): Promise<Config> {
  const file = await configFile($)
  const dir = file.slice(0, -'/config.json'.length)
  const text = await $.fs.read(file).catch(() => undefined)

  // With no language set, the POSIX locale decides, in POSIX's own order of precedence.
  const locale = [await $.env.get('LC_ALL'), await $.env.get('LC_MESSAGES'), await $.env.get('LANG')]
  const config = parseConfig(
    text,
    dir,
    { dictionary: await $.env.get('CANTRIP_DICTIONARY'), ledger: await $.env.get('CANTRIP_LEDGER'), language: await $.env.get('CANTRIP_LANGUAGE') },
    locale,
  )

  // One starter per language, each compiled for that language; their entries differ.
  const starter = `${$.plugin.root}/dictionary/${config.language === 'zh' ? 'starter.md' : 'starter.en.md'}`

  const bundled = ['starter.md', 'starter.en.md'].some(name => config.dictionary === `${$.plugin.root}/dictionary/${name}`)
  if (bundled) return config
  return config.dictionary ? { ...config, starter } : { ...config, dictionary: starter }
}
