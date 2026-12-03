import type { EngineInterface, Register } from 'claude-code'

import type { Entry } from '../types'
import { parseDictionary, toCues } from './dictionary'
import { MAX_CUES, PRODUCTION_VARIANT, RULES, matchPrompt, type Variant } from './match'

/** One fixed turn and the names judged to fit the next one. */
type Case = { id: string; asked: string; answer: string; expect: string[] }

type Pick = { name: string; score: number }
type Result = { id: string; expect: string[]; picks: Pick[][]; emptyReplies: string[] }

const THRESHOLDS = [0, 50, 60, 70, 80, 90]

type Run = { picks: Pick[]; reply: string }

async function runOnce($: EngineInterface, entries: Entry[], c: Case, variant: Variant): Promise<Run> {
  const reply = await $.model.complete({
    model: 'haiku',
    system: RULES,
    prompt: matchPrompt(entries, c.asked, c.answer, variant),
    maxTokens: 300,
  })

  // Threshold 0 here: the scores are kept so each threshold can be scored afterwards. Cases expect
  // listed names only, so the unlisted cue is left out of the score.
  const picks = reply.isAnswered ? toCues(reply.text, entries, MAX_CUES, 0).filter(c => c.listed).map(({ name, score }) => ({ name, score })) : []

  return { picks, reply: reply.isAnswered ? reply.text : `(not answered) ${JSON.stringify(reply)}` }
}

/** At one threshold: runs whose shown cues include an expected name (or none, when none is expected), and the share of shown cues expected. */
function score(results: Result[], threshold: number) {
  let hits = 0
  let shown = 0
  let right = 0
  let runs = 0
  for (const r of results) {
    for (const p of r.picks) {
      const kept = p.filter(x => x.score >= threshold)
      runs += 1
      hits += (r.expect.length === 0 ? kept.length === 0 : kept.some(x => r.expect.includes(x.name))) ? 1 : 0
      const judged = r.expect.length === 0 ? [] : kept
      shown += judged.length
      right += judged.filter(x => r.expect.includes(x.name)).length
    }
  }

  return `>=${threshold}: hit ${hits}/${runs}, precision ${right}/${shown}`
}

/** Each case `runs` times on the production variant, every pick kept with its score. */
async function evaluate($: EngineInterface, dictionary: string, args: string): Promise<string> {
  const [casesFile, runsArg, outFile] = args.trim().split(/\s+/)
  if (!casesFile || !outFile) return 'usage: /cantrip-eval <cases.json> <runs> <out.json>'
  const runs = Math.max(1, Number(runsArg) || 5)
  const entries = parseDictionary(await $.fs.read(dictionary))
  const cases = JSON.parse(await $.fs.read(casesFile)) as Case[]

  const results: Result[] = []
  for (const c of cases) {
    const done = await Promise.all(Array.from({ length: runs }, () => runOnce($, entries, c, PRODUCTION_VARIANT)))
    // An empty pick is either the model's own "nothing fits" or a reply that did not parse: keep the text to tell.
    const emptyReplies = done.filter(d => d.picks.length === 0).map(d => d.reply)
    results.push({ id: c.id, expect: c.expect, picks: done.map(d => d.picks), emptyReplies })
  }
  await $.fs.write(outFile, `${JSON.stringify({ at: new Date(await $.clock.now()).toISOString(), results }, null, 2)}\n`)

  const lines = results.map(r => `${r.id}: ${r.picks.map(p => p.map(x => `${x.name}${x.score}`).join('/') || '-').join(' | ')}`)

  return [...lines, ...THRESHOLDS.map(t => score(results, t))].join('\n')
}

/** Called at session start: `/cantrip-eval` exists only when CANTRIP_EVAL is set, so everyday sessions never list it. */
export async function offerEval($: EngineInterface) {
  if (await $.env.get('CANTRIP_EVAL')) {
    await $.command.register({ name: 'cantrip-eval', description: 'Score the cue matcher on fixed turns' })
  }
}

export const registerEval = (on: Parameters<Register>[0]) => {
  on('command.run', { command: 'cantrip-eval' }, async ($, e) => {
    // The cases were judged against the starter dictionary, so they are scored on it whatever is configured.
    return { text: await evaluate($, `${$.plugin.root}/dictionary/starter.md`, e.args) }
  })
}
