import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Cue, Phase, Setup } from '../types'
import { candidatesOf, parseDictionary, sectionOf, toCues, withSection } from './dictionary'
import { offerEval, registerEval } from './eval'
import { loadConfig, type Config, type Language } from './config'
import { cells, fit, lead, marker } from './layout'
import { MAX_CUES, MIN_SCORE, PRODUCTION_VARIANT, RULES, matchPrompt } from './match'

const cues = atom({ plugin: 'cantrip', key: 'cues' } as const, [] as Cue[])
const setup = atom({ plugin: 'cantrip', key: 'setup' } as const, null as Setup | null)
// Where the row is in the turn cycle; the row stays up in every phase, as a status line does.
const phase = atom({ plugin: 'cantrip', key: 'phase' } as const, 'waiting' as Phase)
// "not now": the setup notice stays away for the rest of this session.
const dismissed = atom({ plugin: 'cantrip', key: 'dismissed' } as const, false)

// Filled into the prompt, never sent: the magic-words skill writes the config file from the reply.
// The person writes on from these, so they follow the config's language; the row's own text is English.
const FILLED: Record<Language, { setDictionary: string; editConfig: string }> = {
  zh: { setDictionary: '设置锦囊词典路径：', editConfig: '修改锦囊配置：' },
  en: { setDictionary: 'Set the cantrip dictionary path: ', editConfig: 'Change the cantrip config: ' },
}
const BRAND = 'Cantrip'
const SETTINGS = 'settings'

// A brand color apart from the theme's keys, so no other row shares it; mid luminance reads on light and dark.
const BRAND_COLOR = '#E0569E'
const GAP = 3

const WHEN_EMPTY: Record<Phase, string> = {
  waiting: 'cues appear here after each turn',
  running: 'matching after this turn',
  matching: 'matching…',
  done: 'no cue fits this turn',
}

// $.fs has no append: read, then write the file whole. $.fs.write creates the directory.
async function record($: EngineInterface, file: string, row: Record<string, unknown>) {
  const line = JSON.stringify({ at: new Date(await $.clock.now()).toISOString(), session: await $.session.id(), ...row })
  const existing = await $.fs.read(file).catch(() => '')
  await $.fs.write(file, `${existing}${line}\n`)
}

/**
 * Adopting a starter cue is choosing the word: its starter section goes into the person's dictionary as written.
 * Read first and written whole; nothing is written when either file cannot be read or the word is already there.
 */
async function addFromStarter($: EngineInterface, { dictionary, starter }: Config, name: string): Promise<boolean> {
  try {
    if (!starter) return false
    const [markdown, starterText] = await Promise.all([$.fs.read(dictionary), $.fs.read(starter)])
    const section = sectionOf(starterText, name)
    if (!section || sectionOf(markdown, name)) return false
    await $.fs.write(dictionary, withSection(markdown, section))

    return true
  } catch {
    $.ui.status(`cantrip: could not add ${name} to the dictionary`)

    return false
  }
}

async function showSetup($: EngineInterface, state: Setup | null) {
  const quiet = await read($, dismissed)
  await update($, setup, () => (state && !quiet ? state : null))
}

async function suggest($: EngineInterface, answer: string) {
  const { dictionary, ledger, seen, starter } = await loadConfig($)
  const markdown = await $.fs.read(dictionary).catch(() => undefined)
  if (markdown === undefined) return showSetup($, 'unreadable')
  await showSetup($, null)

  // No length floor: whether a short turn has anything to match is the model's call ("宁缺毋滥").
  const asked = (await $.session.messages()).findLast(m => m.role === 'user' && m.text.trim())?.text ?? ''
  if (!asked) return update($, cues, () => [])
  const entries = parseDictionary(markdown)
  // A starter that cannot be read only means no candidates this turn.
  const starterText = starter ? await $.fs.read(starter).catch(() => '') : ''
  const candidates = candidatesOf(parseDictionary(starterText), entries, seen)
  const reply = await $.model.complete({
    model: 'haiku',
    system: RULES,
    prompt: matchPrompt(entries, asked, answer, PRODUCTION_VARIANT, candidates),
    maxTokens: 300,
  })
  const found = reply.isAnswered ? toCues(reply.text, entries, MAX_CUES, MIN_SCORE, candidates) : []
  await update($, cues, () => found)
  await update($, phase, () => 'done' as const)
  if (found.length > 0) {
    await record($, ledger, { event: 'cued', words: found.map(c => ({ name: c.name, score: c.score })) })
  }
}

export const register: Register = on => {
  registerEval(on)

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await offerEval($)
    const { dictionary } = await loadConfig($)
    const state: Setup | null = await $.fs.read(dictionary).then(() => null, () => 'unreadable' as const)
    await showSetup($, state)

    return result
  })

  on('prompt.submit', async ($, e, next) => {
    // The last cues stay, dimmed, until this turn's are matched. A failed update must not hold the prompt back.
    await update($, phase, () => 'running' as const).catch(() => undefined)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined) return result
    if (e.reason !== 'answer') {
      await update($, phase, () => 'done' as const)

      return result
    }
    await update($, phase, () => 'matching' as const)
    // After the dispatch resolves, so matching never holds the turn open. The config is read
    // each turn, so a path set during the session takes effect on the next answer.
    $.clock.after(0, () => {
      void suggest($, e.answer).catch(async () => {
        await update($, phase, () => 'done' as const)
        $.ui.status('cantrip: could not match this turn')
      })
    })

    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    // Other mods share this slot (ponytail's band): draw theirs with ours instead of replacing it.
    const below = await next(e).catch(() => undefined)
    const { Box, Button, Text } = $.ui.resolve(e)
    // bodyColumns counts terminal cells; a graphical surface draws Buttons wider, so it gets no fixed width.
    const width = e.surface === 'terminal' ? e.props.bodyColumns : undefined
    const stack = (mine: NonNullable<typeof below>) => (below ? <Box flexDirection="column">{below}{mine}</Box> : mine)
    // Mouse only: no hotkeys, so a digit typed into the prompt is never taken as an adoption.
    // The config is read when pressed, so a language just set applies without a restart.
    const fillIn = async (which: keyof (typeof FILLED)[Language]) =>
      $.prompt.fill({ text: FILLED[(await loadConfig($)).language][which], mode: 'replace' })
    const brand = (
      <Text>
        <Text bold color={BRAND_COLOR}>✦</Text> <Text bold>{BRAND}</Text>
      </Text>
    )
    const settings = (
      <Button key="settings" plain dimColor onPress={() => void fillIn('editConfig')}>
        {SETTINGS}
      </Button>
    )

    const needed = await read($, setup)
    if (needed) {
      const quiet = async () => {
        await update($, dismissed, () => true)
        await update($, setup, () => null)
      }
      const fill = async () => {
        await fillIn('setDictionary')
        await update($, setup, () => null)
      }

      return stack(
        <Box gap={2}>
          {brand}
          <Text dimColor>dictionary not readable</Text>
          <Button key="set" plain onPress={() => void fill()}>
            set dictionary
          </Button>
          <Button key="later" plain dimColor onPress={() => void quiet()}>
            not now
          </Button>
        </Box>
      )
    }

    const shown = await read($, cues)
    const now = await read($, phase)
    // Cues from the turn before stay pressable while this one runs, drawn dim.
    const stale = now === 'running' || now === 'matching'
    const adopt = async (cue: Cue, surface: typeof e.surface) => {
      await $.ui.copy({ text: cue.name, surface })
      // Filled, never submitted: sending it stays the person's choice.
      await $.prompt.fill({ text: cue.call, mode: 'insert' })
      const config = await loadConfig($)
      await record($, config.ledger, { event: 'adopted', word: cue.name, listed: cue.listed, score: cue.score })
      const added = cue.starter ? await addFromStarter($, config, cue.name) : false
      // The row stays: the pressed cue is marked ✓, and an added starter word is now listed.
      await update($, cues, list =>
        list.map(c => (c.name === cue.name ? { ...c, adopted: true, ...(added ? { listed: true, starter: false } : {}) } : c)),
      )
    }

    // The sticking point leads to the name: recall needs the situation tied to the word. On a narrow
    // terminal it gives way, then the lowest cues do, so the row never wraps: brand, spacer and settings take the rest.
    const busy = shown.length > 0 && now === 'matching'
    const fixed = cells(`✦ ${BRAND}`) + cells(SETTINGS) + GAP + (busy ? cells(WHEN_EMPTY.matching) + GAP : 0)
    const room = width === undefined ? undefined : width - fixed

    return stack(
      <Box gap={GAP} width={width}>
        {brand}
        {shown.length === 0 && <Text dimColor>{WHEN_EMPTY[now]}</Text>}
        {fit(shown, room, GAP).map(({ cue, withTrigger }) => (
          <Button
            key={cue.name}
            plain
            dimColor={stale}
            hover={{ scope: `cantrip:${cue.name}`, underline: true }}
            onPress={press => void adopt(cue, press.surface)}
          >
            <Text color={lead(cue).color}>{lead(cue).text} </Text>
            {withTrigger ? <Text dimColor>{cue.trigger} → </Text> : ''}
            {cue.name}
            {marker(cue) && <Text bold color={marker(cue)?.color}>{marker(cue)?.text}</Text>}
          </Button>
        ))}
        {busy && <Text dimColor>{WHEN_EMPTY.matching}</Text>}
        {/* settings at the right edge, as ponytail's controls: its place never moves with the cues. */}
        <Box flexGrow={1} />
        {settings}
      </Box>
    )
  })
}
