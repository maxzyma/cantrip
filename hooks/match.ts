import type { Entry } from '../types'

export const MAX_CUES = 3
const MAX_TEXT_CHARS = 4000

export const RULES = `你在帮一位用户积累“方法名”。下面是一轮对话和一份方法清单。
判断下一轮用哪些方法最合适，给每个候选打 0–100 的匹配分：
- 90 以上：下一轮不用它，很可能做错或漏掉关键问题。
- 70–89：用它会明显更好。
- 50–69：沾边，但不用也无妨。
- 50 以下：不要列出。
最多 ${MAX_CUES} 个，按分数从高到低。宁缺毋滥：用户只是确认、催促或闲聊时，通常一个都不该给。
只有清单里一个合适的都没有时，才在 unlisted 里给出一个方法的中文名称和分数：先从“入门候选”里找；候选里也没有、而你确知一个更贴切的成熟方法时才给它；否则给 null。它必须是有公认原词和出处的理论或方法名，不能是普通动作、自造说法或清单里已有词的同义词；拿不准就给 null。
只输出 JSON：{"picks": [{"name": "清单里的中文名", "score": 分数}, ...], "unlisted": {"name": "名称", "score": 分数} 或 null}`

/** How much of each entry the model sees: its heading alone, or the heading and its 方法内核. */
export type Variant = 'heading' | 'core'

// Measured 2026-11-24: the 方法内核 added nothing to hits (41/50 both), so the shorter prompt is used.
export const PRODUCTION_VARIANT: Variant = 'heading'

// Cues under this score are not shown; chosen from the eval's threshold sweep.
export const MIN_SCORE = 70

export function matchPrompt(entries: Entry[], asked: string, answer: string, variant: Variant, candidates: Entry[] = []): string {
  const lines = (list: Entry[]) => list.map(e => `- ${e.name}｜${e.heading}${variant === 'core' && e.core ? `｜${e.core}` : ''}`).join('\n')
  const offered = candidates.length > 0 ? `\n\n入门候选（清单外，出处已核实）：\n${lines(candidates)}` : ''

  return `方法清单：\n${lines(entries)}${offered}\n\n用户这一轮说：\n${asked.slice(0, MAX_TEXT_CHARS)}\n\n助手最后回答：\n${answer.slice(-MAX_TEXT_CHARS)}`
}
