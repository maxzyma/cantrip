import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Cue, Phase, Setup } from '../types'
import { parseDictionary, toCues } from './dictionary'
import { bindOffer, catalog, importStarter } from './personal'
import { configFile, languageChoice, ledgerFile, loadConfig, withLanguage, type Language, type LanguageChoice } from './config'
import { cells, cut, fit, lead, marker } from './layout'
import { MAX_CUES, matchPrompt, namesIn, screen } from './match'

const cues = atom({ plugin: 'cantrip', key: 'cues' } as const, [] as Cue[])
const setup = atom({ plugin: 'cantrip', key: 'setup' } as const, null as Setup | null)
// Where the row is in the turn cycle; the row stays up in every phase, as a status line does.
const phase = atom({ plugin: 'cantrip', key: 'phase' } as const, 'waiting' as Phase)
// "not now": the setup notice stays away for the rest of this session.
const dismissed = atom({ plugin: 'cantrip', key: 'dismissed' } as const, false)
// `settings` opens the row's second state, as ponytail's band does: each setting with its choices, one press to set.
// It holds the language shown as chosen, so a press redraws the row; false when closed.
// Words shown earlier in this session and not taken: not cued again, or the row repeats itself turn after turn.
const passed = atom({ plugin: 'cantrip', key: 'passed' } as const, [] as string[])
// Dictionary words in the person's last prompt: they have it in mind, so it is not cued back at them.
const said = atom({ plugin: 'cantrip', key: 'said' } as const, [] as string[])
// One cue a row with its whole line, as ponytail's Details: opened by a press when the single row left something out.
const expanded = atom({ plugin: 'cantrip', key: 'expanded' } as const, false)
// The person's decision point: it moves on only with their own prompt. A notification's turn stays in the same
// point, so its judgment refines the row the person has not answered yet instead of starting it over.
const point = atom({ plugin: 'cantrip', key: 'point' } as const, 0)
// The point whose judgment drew the cues on the row.
const drawnAt = atom({ plugin: 'cantrip', key: 'drawnAt' } as const, -1)
// Judgments started this session: only the newest lands, as it saw the most of the conversation.
const asked = atom({ plugin: 'cantrip', key: 'asked' } as const, 0)
// Whether the running turn was opened by the person's own prompt, for the ledger.
const opened = atom({ plugin: 'cantrip', key: 'opened' } as const, true)
const settingsOpen = atom({ plugin: 'cantrip', key: 'settingsOpen' } as const, false as LanguageChoice | false)

// A path cannot be picked from buttons, so it is typed: this is filled into the prompt, never sent, and the
// magic-words skill writes the config once the person adds the path and sends it. The person writes on from it,
// so it follows the config's language; the row's own text is English.
const TEXT = {
  en: {
    brand: 'Cantrip',
    settings: 'settings',
    more: 'more',
    less: 'less',
    setDictionaryPath: 'Set the cantrip dictionary path: ',
    empty: { waiting: 'cues appear here after each turn', running: 'matching after this turn', matching: 'matching…', done: 'no cue fits this turn', failed: 'judging failed this turn', old: 'cues need a newer Claude Code' },
    unreadable: 'dictionary not readable',
    setDictionary: 'set dictionary',
    notNow: 'not now',
    language: 'language',
    dictionary: 'dictionary',
    starter: 'starter',
    change: 'change',
    close: 'close',
    draft: 'the prompt holds a draft; send or clear it first',
    badConfig: 'config.json is not valid JSON; fix it first',
    notAdded: (name: string) => `could not add ${name} to the dictionary`,
    why: {
      config: 'invalid configuration', unreadable: 'dictionary unreadable or invalid',
      changed: 'dictionary changed', source: 'starter entry changed or unavailable',
      already: 'already in this dictionary', removed: 'previously removed',
      failed: 'write failed', verify: 'could not verify the saved file',
    },
    // Each written in English, not translated: one claim, that the thinking is the person's.
    ideas: [
      "Think it through yourself. That's how it sticks.",
      'Borrow the method. Keep the thinking.',
      'Cantrip names it. You make the call.',
      "What's thought for you won't stick.",
      'Nobody can think it for you.',
    ],
    // Each status line opens with a label saying which kind of note it is: the idea, an example, or what a method does.
    idea: 'Idea',
    example: 'e.g.',
    does: 'i.e.',
  },
  zh: {
    brand: '锦囊',
    settings: '设置',
    more: '展开',
    less: '收起',
    setDictionaryPath: '设置锦囊词典路径：',
    empty: { waiting: '回合结束后在这里提示魔法词', running: '本轮结束后匹配', matching: '匹配中…', done: '这轮没有合适的词', failed: '这一轮判断出错', old: '提示需要更新的 Claude Code' },
    unreadable: '词典文件读不到',
    setDictionary: '设置词典',
    notNow: '本次不提示',
    language: '语言',
    dictionary: '词典',
    starter: '入门词典',
    change: '更换',
    close: '关闭',
    draft: '输入框里有草稿，先发送或清空',
    badConfig: 'config.json 不是合法的 JSON，先修好它',
    notAdded: (name: string) => `没能把${name}加入词典`,
    why: {
      config: '配置损坏', unreadable: '词典不可读或格式错误',
      changed: '词典已更换或修改', source: '入门条目已变或不可读',
      already: '已有同一方法', removed: '该方法已删除',
      failed: '写入失败', verify: '无法确认写入结果',
    },
    ideas: ['自己想过，才算真学会', '方法是借的，想法得是自己的', '锦囊只点个名，主意你自己拿', '替你想好的，学不会', '想，还得自己想'],
    idea: '理念',
    example: '比如',
    does: '释义',
  },
} satisfies Record<Language, { empty: Record<Phase, string> } & Record<string, unknown>>
const OURS = [TEXT.en.setDictionaryPath, TEXT.zh.setDictionaryPath]
const LANGUAGES: LanguageChoice[] = ['auto', 'zh', 'en']
// Room for the settings row at 80 columns beside the brand, the language buttons and `change`/`close`.
const NAME_CELLS = 16

/** A draft the person typed is theirs and is not replaced; an empty box, or one still holding a sentence cantrip filled, is. */
export function mayFill(draft: string, ours: string[] = OURS): boolean {
  return !draft.trim() || ours.some(sentence => sentence.trim() === draft.trim())
}

// A brand color apart from the theme's keys, so no other row shares it; mid luminance reads on light and dark.
const BRAND_COLOR = '#E0569E'
const GAP = 3


// $.fs has no append: read, then write the file whole. Each session has its own file, so none overwrites another's rows.
async function record($: EngineInterface, ledger: string, row: Record<string, unknown>) {
  const session = await $.session.id()
  const file = ledgerFile(ledger, session)
  const line = JSON.stringify({ at: new Date(await $.clock.now()).toISOString(), session, ...row })
  const existing = await $.fs.read(file).catch(() => '')
  await $.fs.write(file, `${existing}${line}\n`)
}

// A slogan said again too soon goes unread.
const RECENT = 3

/** The idea, each turn the row offers cues: a slogan under its label. */
export async function sayIdea($: EngineInterface, language: Language) {
  const recent = ((await $.store.get(`ideas.${language}`).catch(() => undefined)) as number[] | undefined) ?? []
  const said = idea(language, recent, Math.random())
  await $.store.set(`ideas.${language}`, said.recent).catch(() => undefined)
  $.ui.status(said.text)
}

/** A slogan at random, none of the last few. */
export function idea(language: Language, recent: number[], random: number) {
  const ideas = TEXT[language].ideas
  const fresh = ideas.map((_, i) => i).filter(i => !recent.includes(i))
  const pick = fresh[Math.floor(random * fresh.length)] ?? 0

  return {
    text: `${TEXT[language].idea} ${ideas[pick]}`,
    recent: [...recent, pick].slice(-RECENT),
  }
}

// Typed unprompted this many times before the line before the name gives way: once can be a lucky recall.
export const FAMILIAR_AT = 3
type Familiar = Record<string, { at: string; count: number }>

/** Each word the person typed unprompted, with when first and how often. A bare time is the older form: once. */
async function typedUnprompted($: EngineInterface, file: string): Promise<Familiar> {
  try {
    const raw = JSON.parse(await $.fs.read(file)) as Record<string, string | { at: string; count: number }>

    return Object.fromEntries(Object.entries(raw).map(([name, v]) => [name, typeof v === 'string' ? { at: v, count: 1 } : v]))
  } catch {
    return {}
  }
}

async function familiarNames($: EngineInterface, file: string): Promise<string[]> {
  return Object.entries(await typedUnprompted($, file)).filter(([, v]) => v.count >= FAMILIAR_AT).map(([name]) => name)
}

async function showSetup($: EngineInterface, state: Setup | null) {
  const quiet = await read($, dismissed)
  await update($, setup, () => (state && !quiet ? state : null))
}

async function suggest($: EngineInterface, answer: string, at: number, nth: number, own: boolean) {
  const config = await loadConfig($)
  const { ledger, familiar, language } = config

  // A failed call is said in the row itself, apart from a judgment that found nothing, and the next turn replaces it.
  const quiet = async (row: Record<string, unknown>, end: Phase = 'done') => {
    // A failed call says so in the row, unless the person moved on or a later judgment is coming.
    if ((await read($, point)) === at && (await read($, asked)) === nth) {
      await update($, cues, () => [])
      await update($, drawnAt, () => at)
      if ((await read($, phase)) === 'matching') await update($, phase, () => end)
    }
    await record($, ledger, { ...row, own })
  }
  const initial = await catalog($, config)
  await showSetup($, initial ? null : 'unreadable')
  if (!initial) return quiet({ event: 'failed', reason: 'unreadable' }, 'failed')
  const { entries, candidates } = initial
  const skipped = await read($, passed)
  // Within one decision point the row is judged again with what is on it, so the best cues for now take it.
  const before = (await read($, drawnAt)) === at ? await read($, cues) : []
  const kept = before.filter(c => c.adopted && (c.listed
    ? entries.some(e => e.name === c.name)
    : !initial.blocked.has(c.name.toLowerCase())))
  const onRow = before.filter(c => !c.adopted).map(c => c.name)
  // The judgment needs the whole conversation, which only the session's own fork has. It always resolves, so a
  // rejection is a build without it: no cue, and the row says why.
  const reply = await Promise.resolve()
    .then(() => $.model.fork({ prompt: matchPrompt(entries, answer, candidates, skipped, language, onRow), effort: 'low' }))
    .catch(() => undefined)
  if (reply === undefined) {
    return quiet({ event: 'failed', reason: 'no-fork' }, 'old')
  }
  // Every turn is recorded, so a quiet row can be told from a failed call.
  if (!reply.isAnswered) {
    return quiet({ event: 'failed', reason: reply.reason }, reply.reason === 'nothing-to-fork' ? 'done' : 'failed')
  }
  // A model call can outlast a deletion or a switch to a different dictionary.
  const latest = await loadConfig($)
  const current = await catalog($, latest)
  if (!current || config.dictionary !== latest.dictionary || current.markdown !== initial.markdown)
    return quiet({ event: 'failed', reason: 'dictionary-changed' }, 'failed')
  const proposed = toCues(reply.text, entries, MAX_CUES, current.candidates, current.blocked)
  const picks = await Promise.all(proposed.map(cue => bindOffer(latest, current, cue)))
  const { shown, held } = screen(picks, { familiar: await familiarNames($, familiar), said: await read($, said), passed: skipped })
  // The person moved on, or a later turn's judgment is coming with more of the conversation: this one only goes
  // in the ledger. Its phase belongs to the turn now running.
  const late = (await read($, point)) !== at || (await read($, asked)) !== nth
  const row = late ? [] : merged(kept, shown)
  if (!late) {
    await update($, cues, () => row)
    await update($, drawnAt, () => at)
    // The idea when the row first offers cues in this decision point; a press's example stays until the person sends.
    if (before.length === 0 && row.length > 0) await sayIdea($, language)
    if ((await read($, phase)) === 'matching') await update($, phase, () => 'done' as const)
  }
  await record($, ledger, {
    event: 'judged',
    own,
    ...(late ? { late } : {}),
    ...(onRow.length > 0 ? { onRow } : {}),
    // The model's own call for a name with no entry, so a review can check it stays off the matter at hand.
    words: shown.map(c => ({ name: c.name, level: c.level, here: c.here, listed: c.listed, ...(c.listed || c.starter || !c.example ? {} : { call: c.example }) })),
    held,
  })
}

/**
 * The person's own prompt, read where it is sent: which dictionary words it names, which of them cantrip did not
 * just show (typed unprompted: counted toward familiar), and which shown cues were left untaken (passed over).
 */
/** The row after a judgment: the cues pressed in this decision point stay, then the judgment's picks, at most MAX_CUES. */
export function merged(kept: Cue[], picks: Cue[]): Cue[] {
  const fresh = picks.filter(c => !kept.some(k => k.name === c.name))

  return [...kept, ...fresh].slice(0, Math.max(MAX_CUES, kept.length))
}

async function heard($: EngineInterface, text: string) {
  const { dictionary, ledger, familiar } = await loadConfig($)
  const markdown = await $.fs.read(dictionary).catch(() => '')
  const row = await read($, cues)
  const named = namesIn(text, parseDictionary(markdown).map(e => e.name))
  await update($, said, () => named)
  await update($, passed, list => [...new Set([...list, ...row.filter(c => !c.adopted && !named.includes(c.name)).map(c => c.name)])])
  if (named.length === 0) return
  const adopted = named.filter(name => row.some(c => c.name === name && c.adopted))
  const unprompted = named.filter(name => !row.some(c => c.name === name))
  // The name alone, or the example copied whole: nothing of the person's own. The review counts these.
  const verbatim = row.some(c => c.adopted && [c.name, c.example].includes(text.trim()))
  await record($, ledger, { event: 'said', words: named, adopted, unprompted, ...(adopted.length > 0 ? { verbatim } : {}) })
  if (unprompted.length > 0) {
    const known = await typedUnprompted($, familiar)
    const at = new Date(await $.clock.now()).toISOString()
    const counted = Object.fromEntries(unprompted.map(name => [name, { at: known[name]?.at ?? at, count: (known[name]?.count ?? 0) + 1 }]))
    await $.fs.write(familiar, JSON.stringify({ ...known, ...counted }, null, 2))
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // The host keeps a plugin's status line across a reload; a line an earlier version left would never clear.
    $.ui.status(undefined)
    await showSetup($, (await catalog($, await loadConfig($))) ? null : 'unreadable')

    return result
  })

  on('prompt.submit', async ($, e, next) => {
    // The last cues stay, dimmed, until this turn's are matched. A failed update must not hold the prompt back.
    await update($, phase, () => 'running' as const).catch(() => undefined)
    // Only the person's own words: an agent's message or a notification says nothing of what they have in mind.
    const own = e.origin === undefined ? !e.isMeta : e.origin.kind === 'composer' || e.origin.kind === 'bridge'
    // Whatever the status line said answered a moment the person has now acted on; a notification arriving
    // meanwhile does not end it.
    if (own) $.ui.status(undefined)
    if (own) await update($, point, n => n + 1).catch(() => undefined)
    await update($, opened, () => own).catch(() => undefined)
    if (own && !e.command) await heard($, e.text).catch(() => undefined)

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
    const at = await read($, point)
    await update($, asked, n => n + 1)
    const nth = await read($, asked)
    const own = await read($, opened)
    // After the dispatch resolves, so matching never holds the turn open. The config is read
    // each turn, so a path set during the session takes effect on the next answer.
    $.clock.after(0, () => {
      void suggest($, e.answer, at, nth, own).catch(() => update($, phase, () => 'failed' as const))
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
    // Read on every draw, so a language just set shows at once.
    const config = await loadConfig($)
    const t = TEXT[config.language]
    const fillIn = async (): Promise<boolean> => {
      // A build without $.prompt.read gives no draft to keep: fill as before.
      const draft = await Promise.resolve().then(() => $.prompt.read()).then(box => box.text, () => '')
      if (!mayFill(draft)) {
        $.ui.status(t.draft)

        return false
      }
      await $.prompt.fill({ text: TEXT[(await loadConfig($)).language].setDictionaryPath, mode: 'replace' })

      return true
    }
    const openSettings = async () => {
      const chosen = languageChoice(await $.fs.read(await configFile($)).catch(() => undefined))
      await update($, settingsOpen, () => chosen)
    }
    const brand = (
      <Text>
        <Text bold color={BRAND_COLOR}>✦</Text> <Text bold>{t.brand}</Text>
      </Text>
    )
    const settings = (
      <Button key="settings" plain dimColor onPress={() => void openSettings()}>
        {t.settings}
      </Button>
    )

    const needed = await read($, setup)
    if (needed) {
      const quiet = async () => {
        await update($, dismissed, () => true)
        await update($, setup, () => null)
      }
      const fill = async () => {
        if (await fillIn()) await update($, setup, () => null)
      }

      return stack(
        <Box gap={2}>
          {brand}
          <Text dimColor>{t.unreadable}</Text>
          <Button key="set" plain onPress={() => void fill()}>
            {t.setDictionary}
          </Button>
          <Button key="later" plain dimColor onPress={() => void quiet()}>
            {t.notNow}
          </Button>
        </Box>
      )
    }

    const chosen = await read($, settingsOpen)
    if (chosen) {
      const file = await configFile($)
      const close = () => update($, settingsOpen, () => false as const)
      const setLanguage = async (choice: LanguageChoice) => {
        // Read again at the press: the skill or an editor may have changed the file since the row was drawn.
        const updated = withLanguage(await $.fs.read(file).catch(() => undefined), choice)
        if (updated === undefined) return $.ui.status(t.badConfig)
        await $.fs.write(file, updated)
        await update($, settingsOpen, () => choice)
      }
      const change = async () => {
        if (await fillIn()) await close()
      }
      const name = config.dictionary === config.starter ? t.starter : (config.dictionary.split('/').at(-1) ?? '')

      return stack(
        <Box gap={GAP} width={width}>
          {brand}
          <Box gap={1}>
            <Text dimColor>{t.language}</Text>
            {LANGUAGES.map(choice => (
              <Button key={choice} plain dimColor={choice !== chosen} onPress={() => void setLanguage(choice)}>
                {choice === chosen ? <Text bold>[{choice}]</Text> : choice}
              </Button>
            ))}
          </Box>
          <Box gap={1}>
            <Text dimColor>{t.dictionary}</Text>
            <Text>{cells(name) > NAME_CELLS ? `…${name.slice(-(NAME_CELLS - 1))}` : name}</Text>
            <Button key="change" plain onPress={() => void change()}>
              {t.change}
            </Button>
          </Box>
          <Box flexGrow={1} />
          <Button key="close" plain dimColor onPress={() => void close()}>
            {t.close}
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
      const config = await loadConfig($)
      // The name alone, no verb: how to call it, on what and why, is the person's to write. Never submitted.
      await $.prompt.fill({ text: cue.name, mode: 'insert' })
      // Replaces the idea, which has had its moment once a cue is chosen: an example call to write from, never typed
      // in for them; with none, what the method does, so the person can still write it; else nothing. Their next prompt clears it.
      const tt = TEXT[config.language]
      $.ui.status(cue.example ? `${tt.example} ${cue.example}` : cue.core ? `${tt.does} ${cue.core}` : undefined)
      await record($, config.ledger, { event: 'adopted', word: cue.name, listed: cue.listed, level: cue.level })
      const result = cue.starter ? await importStarter($, cue) : undefined
      const added = result === 'added'
      if (result && result !== 'added') $.ui.status(tt.notAdded(cue.name) + ' · ' + tt.why[result])
      // The row stays: the pressed cue is marked ✓, and an added starter word is now listed.
      await update($, cues, list =>
        list.map(c => (c.name === cue.name ? { ...c, adopted: true, ...(added ? { listed: true, starter: false } : {}) } : c)),
      )
    }

    // The sticking point leads to the name: recall needs the situation tied to the word. On a narrow
    // terminal it gives way, then the lowest cues do, so the row never wraps: brand, spacer and settings take the rest.
    const busy = shown.length > 0 && now === 'matching'
    const fixed = cells(`✦ ${t.brand}`) + cells(t.settings) + GAP + (busy ? cells(t.empty.matching) + GAP : 0)
    const room = width === undefined ? undefined : width - fixed
    const button = (cue: Cue, withTrigger: boolean) => (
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
    )
    const open = (await read($, expanded)) && shown.length > 0
    const toggle = (label: string) => (
      <Button key="expand" plain dimColor onPress={() => void update($, expanded, x => !x)}>
        {label}
      </Button>
    )
    // The press that opens the rows is offered when opening shows more: something the row left out, or what a
    // word not yet used does, which the single row never shows. It then takes its own room.
    const whole = fit(shown, room, GAP)
    const more = cut(shown, whole) || shown.some(c => c.trigger !== undefined && c.core !== undefined)
    const laid = more && room !== undefined ? fit(shown, room - cells(t.more) - GAP, GAP) : whole

    return stack(
      <Box flexDirection="column" width={width}>
        <Box gap={GAP} width={width}>
          {brand}
          {shown.length === 0 && (now === 'failed' || now === 'old' ? <Text color="warning">{t.empty[now]}</Text> : <Text dimColor>{t.empty[now]}</Text>)}
          {!open && laid.map(({ cue, withTrigger }) => button(cue, withTrigger))}
          {busy && <Text dimColor>{t.empty.matching}</Text>}
          {/* settings at the right edge, as ponytail's controls: its place never moves with the cues. */}
          <Box flexGrow={1} />
          {open ? toggle(t.less) : more && toggle(t.more)}
          {settings}
        </Box>
        {open &&
          shown.map(cue => (
            <Box key={cue.name} flexDirection="column">
              <Box gap={2}>
                {button(cue, false)}
                {/* The same line the row draws before the name, here whole; a word typed unprompted still needs none. */}
                {cue.trigger !== undefined && <Text dimColor wrap="truncate-end">{cue.here}</Text>}
              </Box>
              {/* What the method does, in the entry's own sentence (the model's for a ? name): a name not yet known says nothing by itself. */}
              {cue.trigger !== undefined && cue.core && (
                // Indented by the Box, not by spaces: a sentence that wraps keeps its indent instead of breaking at them.
                <Box paddingLeft={2}>
                  <Text dimColor>{cue.core}</Text>
                </Box>
              )}
            </Box>
          ))}
      </Box>
    )
  })
}
