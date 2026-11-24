import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Cue, Setup } from '../types'
import { parseDictionary, toCues } from './dictionary'
import { offerEval, registerEval } from './eval'
import { MAX_CUES, MIN_SCORE, PRODUCTION_VARIANT, RULES, matchPrompt } from './match'

const cues = atom({ plugin: 'cantrip', key: 'cues' } as const, [] as Cue[])
const setup = atom({ plugin: 'cantrip', key: 'setup' } as const, null as Setup | null)

// The /config row of the dictionary option; filled in so the person only types the path.
const SET_DICTIONARY = '/config cantrip.dictionary='

async function ledgerPath($: EngineInterface, configured: string): Promise<string> {
  if (configured) return configured
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))

  return `${(await $.env.get('XDG_CONFIG_HOME')) ?? `${home}/.config`}/cantrip/ledger.jsonl`
}

// $.fs has no append: read, then write the file whole. $.fs.write creates the directory.
async function record($: EngineInterface, file: string, row: Record<string, unknown>) {
  const line = JSON.stringify({ at: new Date(await $.clock.now()).toISOString(), session: await $.session.id(), ...row })
  const existing = await $.fs.read(file).catch(() => '')
  await $.fs.write(file, `${existing}${line}\n`)
}

async function suggest($: EngineInterface, dictionary: string, ledger: string, answer: string) {
  // No length floor: whether a short turn has anything to match is the model's call ("宁缺毋滥").
  const asked = (await $.session.messages()).findLast(m => m.role === 'user' && m.text.trim())?.text ?? ''
  if (!asked) return update($, cues, () => [])

  const markdown = await $.fs.read(dictionary).catch(() => undefined)
  if (markdown === undefined) return update($, setup, () => 'unreadable' as const)
  const entries = parseDictionary(markdown)
  const reply = await $.model.complete({
    model: 'haiku',
    system: RULES,
    prompt: matchPrompt(entries, asked, answer, PRODUCTION_VARIANT),
    maxTokens: 300,
  })
  const found = reply.isAnswered ? toCues(reply.text, entries, MAX_CUES, MIN_SCORE) : []
  await update($, cues, () => found)
  if (found.length > 0) {
    await record($, await ledgerPath($, ledger), { event: 'cued', words: found.map(c => ({ name: c.name, score: c.score })) })
  }
}

export const register: Register = (on, options) => {
  const dictionary = String(options.dictionary ?? '')
  const ledger = String(options.ledger ?? '')

  registerEval(on, options)

  // Runs again when the option changes in /config (the module reloads), so a fixed path clears the notice.
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await offerEval($)
    const state: Setup | null = !dictionary
      ? 'missing'
      : await $.fs.read(dictionary).then(() => null, () => 'unreadable' as const)
    await update($, setup, () => state)

    return result
  })

  on('prompt.submit', async ($, e, next) => {
    // The cues were for the turn now starting; a new set comes when it ends.
    // A failed clear must not hold the prompt back.
    await update($, cues, () => []).catch(() => undefined)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (!dictionary || e.agentId !== undefined || e.reason !== 'answer') return result
    // After the dispatch resolves, so matching never holds the turn open.
    $.clock.after(0, () => {
      void suggest($, dictionary, ledger, e.answer).catch(() => $.ui.status('cantrip: could not match this turn'))
    })

    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    // Mouse only: no hotkeys, so a digit typed into the prompt is never taken as an adoption.
    // The brand in its own bold color so it reads as a name, not one more dim label.
    const brand = <Text bold color="remember">锦囊</Text>
    const settings = (
      <Button key="settings" plain dimColor onPress={() => void $.command.run({ command: 'config' })}>
        设置
      </Button>
    )

    const needed = await read($, setup)
    if (needed) {
      const fill = async () => {
        await $.prompt.fill({ text: SET_DICTIONARY, mode: 'replace' })
        await update($, setup, () => null)
      }

      return (
        <Box gap={2}>
          {brand}
          <Text dimColor>{needed === 'missing' ? '还没设置魔法词词典' : '词典文件读不到'}</Text>
          <Button key="set" plain onPress={() => void fill()}>
            设置词典
          </Button>
          <Button key="later" plain dimColor onPress={() => void update($, setup, () => null)}>
            本次不提示
          </Button>
        </Box>
      )
    }

    const shown = await read($, cues)
    if (shown.length === 0) return next(e)
    const adopt = async (cue: Cue, surface: typeof e.surface) => {
      await $.ui.copy({ text: cue.call, surface })
      // Filled, never submitted: sending it stays the person's choice.
      await $.prompt.fill({ text: cue.call, mode: 'insert' })
      await record($, await ledgerPath($, ledger), { event: 'adopted', word: cue.name, listed: cue.listed, score: cue.score })
      await update($, cues, () => [])
    }

    // The sticking point leads to the name: recall needs the situation tied to the word.
    return (
      <Box gap={3}>
        {brand}
        {shown.map(cue => (
          <Button key={cue.name} plain onPress={press => void adopt(cue, press.surface)}>
            {cue.trigger ? <Text dimColor>{cue.trigger} → </Text> : ''}
            {cue.name}
            <Text dimColor> · {cue.score}{cue.listed ? '' : ' · 清单外，未核实'}</Text>
          </Button>
        ))}
        {settings}
      </Box>
    )
  })
}
