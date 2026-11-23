import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Cue, Entry } from '../types'
import { parseDictionary, toCues } from './dictionary'

const cues = atom({ plugin: 'cantrip', key: 'cues' } as const, [] as Cue[])

const MAX_CUES = 3
// A prompt this short ("继续", "ok") says too little to match a method to.
const MIN_PROMPT_CHARS = 12
const MAX_TEXT_CHARS = 4000

const RULES = `你在帮一位用户积累“方法名”。下面是一轮对话和一份方法清单。
选出下一轮最适合用的方法，最多 ${MAX_CUES} 个，按贴合程度排序。宁缺毋滥：没有明显合适的就返回空列表。
只有清单里一个合适的都没有、而你确知一个更贴切的成熟方法时，才在 unlisted 里给出它的中文名称，否则给 null。
只输出 JSON：{"listed": ["清单里的中文名", ...], "unlisted": "名称" 或 null}`

function matchPrompt(entries: Entry[], asked: string, answer: string): string {
  const list = entries.map(e => `- ${e.name}｜${e.heading}`).join('\n')

  return `方法清单：\n${list}\n\n用户这一轮说：\n${asked.slice(0, MAX_TEXT_CHARS)}\n\n助手最后回答：\n${answer.slice(-MAX_TEXT_CHARS)}`
}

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
  const asked = (await $.session.messages()).findLast(m => m.role === 'user' && m.text.trim())?.text ?? ''
  if (asked.trim().length < MIN_PROMPT_CHARS) return update($, cues, () => [])

  const entries = parseDictionary(await $.fs.read(dictionary))
  const reply = await $.model.complete({
    model: 'haiku',
    system: RULES,
    prompt: matchPrompt(entries, asked, answer),
    maxTokens: 200,
  })
  const found = reply.isAnswered ? toCues(reply.text, entries, MAX_CUES) : []
  await update($, cues, () => found)
  if (found.length > 0) {
    await record($, await ledgerPath($, ledger), { event: 'cued', words: found.map(c => c.name) })
  }
}

export const register: Register = (on, options) => {
  const dictionary = String(options.dictionary ?? '')
  const ledger = String(options.ledger ?? '')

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
    const shown = await read($, cues)
    if (e.props.hasSurvey || shown.length === 0) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const adopt = async (cue: Cue, surface: typeof e.surface) => {
      await $.ui.copy({ text: cue.call, surface })
      // Filled, never submitted: sending it stays the person's choice.
      await $.prompt.fill({ text: cue.call, mode: 'insert' })
      await record($, await ledgerPath($, ledger), { event: 'adopted', word: cue.name, listed: cue.listed })
      await update($, cues, () => [])
    }

    return (
      <Box>
        <Text dimColor>魔法词 </Text>
        {shown.map((cue, i) => (
          <Button
            key={cue.name}
            hotkey={String(i + 1)}
            label={cue.listed ? cue.name : `${cue.name}（清单外，未核实）`}
            onPress={press => void adopt(cue, press.surface)}
          />
        ))}
      </Box>
    )
  })
}
