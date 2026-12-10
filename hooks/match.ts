import type { Cue, Entry } from '../types'
import type { Language } from './config'
import { cells } from './layout'

export const MAX_CUES = 3
const MAX_TEXT_CHARS = 4000
// Room for the line about the matter at hand before the name: 16 full-width characters.
const HERE_CELLS = 32

// The model answers after the session's whole conversation ($.model.fork), so it judges the matter at hand
// rather than one turn. It gives a band and its evidence; whether a cue is drawn stays the program's call.
export const RULES = `你在帮这位用户在合适的时刻想起合适的方法。上面是到目前为止的整段对话，下面是助手刚给出的回答和用户自己的方法清单。
不要预测用户下一句会说什么；判断眼下这件事上，哪个方法合适而用户此刻没有想到。一个方法要列出，必须同时满足：
- 对话里有一个具体对象可以让它作用，你能指名这个对象；
- 下一步正是它适用的时点：还没做过，也不是为时过早；
- 你能说出不用它会漏掉或做错什么。
用户已经点名用过、或已经对这个对象做过的方法，不列。“本会话已提示、用户没有采用”的方法，不列。
每个列出的方法给一个档位 level：
- 必要：下一步不用它，很可能做错或漏掉关键问题。
- 有益：用它会明显更好。
只是沾边的不列。最多 ${MAX_CUES} 个，必要的在前。宁缺毋滥：用户只是确认、催促或闲聊时，通常一个都不该给。
每个列出的方法写一句 here：不超过 16 个汉字（英文不超过 8 个词），说它用在眼下这件事上会得到什么，必须出现这件事里的具体对象，不解释方法本身。写不出具体对象就不要列。
另外在 unlisted 里给出一个清单外的方法，同样给 level 和 here，再给一句 core：不超过 38 个汉字（英文不超过 150 个字符），说这个方法做什么动作，单看能懂，不提眼下这件事，它会和清单里的词并列出现，帮用户认识新词；再给一句 call：这个方法的一句调用，方法名加一个泛化的对象，读起来像用户会发出的一句话，比如“用事前验尸看看这个方案”，不超过 30 个汉字（英文不超过 100 个字符），必须含方法名，不写眼下这件事里的具体对象，它只作写法示范，用户会自己写用在哪、为了什么。这个方法尤其能补上清单没覆盖的问题时才给；先从“入门候选”里找，候选里没有时再给你确知的成熟方法；没有就给 null。它必须是有公认原词和出处的理论或方法名，不能是普通动作、自造说法或清单里已有词的同义词；拿不准就给 null。
只输出 JSON：{"picks": [{"name": "清单里的名称，原样照抄", "level": "必要" 或 "有益", "here": "一句话"}, ...], "unlisted": {"name": "名称", "level": "必要" 或 "有益", "here": "一句话", "core": "一句话", "call": "一句话"} 或 null}`

/** What follows the conversation in the fork: the rules, the answer just given, the dictionary, and what was passed over. */
// The row's language is the person's setting, not a guess from the conversation: a Chinese prompt pulls a guess toward Chinese.
const WRITE_IN: Record<Language, string> = { zh: '中文', en: '英文' }

export function matchPrompt(entries: Entry[], answer: string, candidates: Entry[] = [], passed: string[] = [], language: Language = 'zh', onRow: string[] = []): string {
  const lines = (list: Entry[]) => list.map(e => `- ${e.name}｜${e.heading}`).join('\n')
  const offered = candidates.length > 0 ? `\n\n入门候选（清单外，出处已核实）：\n${lines(candidates)}` : ''
  const skipped = passed.length > 0 ? `\n\n本会话已提示、用户没有采用：${passed.join('、')}` : ''
  // The person has not answered these yet; they are judged again with the rest, so the best for now take the row.
  const pending = onRow.length > 0 ? `\n\n此刻提示行上、用户还没回应的：${onRow.join('、')}。它们和其余方法一样按眼下重新判断：仍然合适就照常给出，不再合适就不给。` : ''

  // The fork replays the main thread's last request; the answer it produced is given here so it is never missing.
  return `${RULES}\nhere、core、call 和清单外方法的名称，一律用${WRITE_IN[language]}写。\n\n助手刚给出的回答：\n${answer.slice(-MAX_TEXT_CHARS)}\n\n方法清单：\n${lines(entries)}${offered}${skipped}${pending}`
}

function clip(text: string, room: number): string {
  if (cells(text) <= room) return text
  let kept = ''
  for (const ch of text) {
    if (cells(kept + ch) > room - 1) break
    kept += ch
  }

  return `${kept}…`
}

/** Why a cue the model proposed is not drawn: the person just named it, or passed it over earlier in this session. */
export type Held = 'said' | 'passed'

/**
 * The program's part of the judgment. A word the person just named, or was shown and did not take, is held back.
 * A word they have typed unprompted needs only its name; any other carries the line about the matter at hand
 * where the sticking point would be, since a name not yet known recalls nothing.
 */
export function screen(cues: Cue[], known: { familiar: string[]; said: string[]; passed: string[] }): { shown: Cue[]; held: Record<string, Held> } {
  const held: Record<string, Held> = {}
  const shown = cues.flatMap(cue => {
    const why: Held | undefined = known.said.includes(cue.name) ? 'said' : known.passed.includes(cue.name) ? 'passed' : undefined
    if (why) {
      held[cue.name] = why

      return []
    }

    return [{ ...cue, trigger: known.familiar.includes(cue.name) ? undefined : clip(cue.here, HERE_CELLS) }]
  })

  return { shown, held }
}

/** The names in `text`, as written in the dictionary. */
// shortcut: names only, no aliases (stats/usage.py reads those); add them when a word said by alias is cued again.
export function namesIn(text: string, names: string[]): string[] {
  // Latin names are typed in any case: "run a premortem" names Premortem.
  const typed = text.toLowerCase()

  return names.filter(name => name && typed.includes(name.toLowerCase()))
}
