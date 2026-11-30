import type { EngineInterface } from 'claude-code'

/**
 * One config file for every agent that carries cantrip, read each time it is needed so
 * an edit applies on the next turn. An environment variable wins over the file; with no dictionary
 * set, the starter one the plugin ships is used.
 */
export type Config = {
  dictionary: string
  ledger: string
  /** Starter names the person has already seen: those in it when the starter dictionary was copied. */
  seen: string[]
  /** The starter dictionary, when another one is set: its newer entries are offered as cues. */
  starter?: string
}

/** `$XDG_CONFIG_HOME/cantrip`, else `~/.config/cantrip`. */
// shortcut: no %APPDATA% on Windows; add it when cantrip runs there.
export function configDir(xdg: string | undefined, home: string | undefined): string {
  return xdg ? `${xdg}/cantrip` : `${home ?? ''}/.config/cantrip`
}

/** The file's text into a config; a missing, unreadable or malformed file gives empty values. */
export function parseConfig(text: string | undefined, dir: string, env: Partial<Record<'dictionary' | 'ledger', string>>): Config {
  let file: Partial<Record<'dictionary' | 'ledger' | 'starterSeen', unknown>> = {}
  try {
    file = text ? (JSON.parse(text) as typeof file) : {}
  } catch {
    file = {}
  }
  const pick = (key: 'dictionary' | 'ledger') => env[key]?.trim() || (typeof file[key] === 'string' ? file[key].trim() : '')
  const seen = Array.isArray(file.starterSeen) ? file.starterSeen.filter((n): n is string => typeof n === 'string') : []

  return { dictionary: pick('dictionary'), ledger: pick('ledger') || `${dir}/ledger.jsonl`, seen }
}

export async function loadConfig($: EngineInterface): Promise<Config> {
  const dir = configDir(await $.env.get('XDG_CONFIG_HOME'), (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')))
  const text = await $.fs.read(`${dir}/config.json`).catch(() => undefined)

  const config = parseConfig(text, dir, {
    dictionary: await $.env.get('CANTRIP_DICTIONARY'),
    ledger: await $.env.get('CANTRIP_LEDGER'),
  })

  const starter = `${$.plugin.root}/dictionary/starter.md`

  return config.dictionary ? { ...config, starter } : { ...config, dictionary: starter }
}
