import { expect, test } from 'claude-code/testing'

import { candidatesOf, parseDictionary, sectionOf, toCues, withSection } from './dictionary'

const MARKDOWN = `# 词典

导语不是词条。

## 重新推导：第一性原理（First Principles）

- **方法内核**：回到不可再分的事实重新推导。
- **一句调用**：用第一性原理审视这个方案。

## 判断质量参考：ICD 203《分析标准》

- **辅助调用示例**：参照 ICD 203 审查这份分析的判断质量。

## 没有调用句的词（Bare）

正文。

## 新词收录模板

- **一句调用**：方法名＋任务。
`

test('each section is an entry with its name and call; the template is not', async () => {
  expect(parseDictionary(MARKDOWN)).toEqual([
    {
      heading: '重新推导：第一性原理（First Principles）',
      name: '第一性原理',
      trigger: '重新推导',
      core: '回到不可再分的事实重新推导',
      call: '用第一性原理审视这个方案',
    },
    {
      heading: '判断质量参考：ICD 203《分析标准》',
      name: 'ICD 203',
      trigger: '判断质量参考',
      core: undefined,
      call: '参照 ICD 203 审查这份分析的判断质量',
    },
    { heading: '没有调用句的词（Bare）', name: '没有调用句的词', trigger: undefined, core: undefined, call: '没有调用句的词' },
  ])
})

test('an entry written in English is read the same way, beside Chinese ones', async () => {
  const mixed = `## 重新推导：第一性原理（First Principles）

- **一句调用**: 用第一性原理审视这个方案。

## Narrow the search: Minimal Reproducible Example (MRE)

- **Core**: Cut the failing case down until nothing more can be removed.
- **Call**: Build a minimal reproducible example for this bug.

## Judging quality: ICD 203

- **Call example**：Review this analysis against ICD 203.

## Entry template

- **Call**: name plus task.
`
  expect(parseDictionary(mixed)).toEqual([
    { heading: '重新推导：第一性原理（First Principles）', name: '第一性原理', trigger: '重新推导', core: undefined, call: '用第一性原理审视这个方案' },
    {
      heading: 'Narrow the search: Minimal Reproducible Example (MRE)',
      name: 'Minimal Reproducible Example',
      trigger: 'Narrow the search',
      core: 'Cut the failing case down until nothing more can be removed',
      call: 'Build a minimal reproducible example for this bug',
    },
    { heading: 'Judging quality: ICD 203', name: 'ICD 203', trigger: 'Judging quality', core: undefined, call: 'Review this analysis against ICD 203' },
  ])
  expect(sectionOf(mixed, 'Minimal Reproducible Example')).toContain('**Call**')
  expect(withSection(mixed, '## New: X')).toContain('## New: X\n\n## Entry template')
})

test('cues are dictionary names at or over the threshold, best first; the model cannot mark one listed', async () => {
  const entries = parseDictionary(MARKDOWN)
  const reply =
    '```json\n{"picks": [{"name": "ICD 203", "score": 72}, {"name": "第一性原理", "score": 91}, ' +
    '{"name": "不存在的词", "score": 99}, {"name": "没有调用句的词", "score": 40}], "unlisted": {"name": "事前验尸", "score": 95}}\n```'

  expect(toCues(reply.replace(/"unlisted": \{[^}]*\}/, '"unlisted": null'), entries, 3, 70)).toEqual([
    { name: '第一性原理', call: '用第一性原理审视这个方案', listed: true, score: 91, trigger: '重新推导' },
    { name: 'ICD 203', call: '参照 ICD 203 审查这份分析的判断质量', listed: true, score: 72, trigger: '判断质量参考' },
  ])
})

test('an unlisted name keeps a place beside listed ones, ranked by its score', async () => {
  const entries = parseDictionary(MARKDOWN)
  const listed = '{"name": "第一性原理", "score": 91}, {"name": "ICD 203", "score": 88}, {"name": "没有调用句的词", "score": 75}'
  const reply = (score: number) => `{"picks": [${listed}], "unlisted": {"name": "事前验尸", "score": ${score}}}`

  expect(toCues(reply(95), entries, 3, 70).map(c => c.name)).toEqual(['事前验尸', '第一性原理', 'ICD 203'])
  expect(toCues(reply(72), entries, 3, 70).map(c => c.name)).toEqual(['第一性原理', 'ICD 203', '事前验尸'])
  expect(toCues(reply(60), entries, 3, 70).map(c => c.name)).toEqual(['第一性原理', 'ICD 203', '没有调用句的词'])
})

test('an unlisted name shows only when it scores high enough and is not in the dictionary', async () => {
  const entries = parseDictionary(MARKDOWN)
  const unlisted = (name: string, score: number) => `{"picks": [], "unlisted": {"name": "${name}", "score": ${score}}}`

  expect(toCues(unlisted('事前验尸', 80), entries, 3, 70)).toEqual([{ name: '事前验尸', call: '事前验尸', listed: false, score: 80 }])
  expect(toCues(unlisted('事前验尸', 60), entries, 3, 70)).toEqual([])
  expect(toCues(unlisted('第一性原理', 80), entries, 3, 70)).toEqual([])
  expect(toCues('{"picks": [{"name": "第一性原理"}], "unlisted": null}', entries, 3, 0)).toEqual([])
  expect(toCues('not json', entries, 3, 0)).toEqual([])
  // A name copied back with its list line still counts.
  expect(toCues('{"picks": [{"name": "第一性原理｜重新推导：第一性原理", "score": 80}]}', entries, 3, 0)).toHaveLength(1)
})

const STARTER = `# 入门

## 提前找失败：事前验尸（Premortem）

- **一句调用**：用事前验尸检查这个计划。

## 重新推导：第一性原理（First Principles）

- **一句调用**：用第一性原理审视。
`

test('starter candidates: entries the dictionary lacks and the person has not seen', async () => {
  const starter = parseDictionary(STARTER)
  const entries = parseDictionary(MARKDOWN)

  expect(candidatesOf(starter, entries, []).map(e => e.name)).toEqual(['事前验尸'])
  expect(candidatesOf(starter, entries, ['事前验尸'])).toEqual([])
})

test('an unlisted name the starter offers is a starter cue with its own call', async () => {
  const candidates = parseDictionary(STARTER)
  const reply = '{"picks": [], "unlisted": {"name": "事前验尸", "score": 80}}'

  expect(toCues(reply, parseDictionary(MARKDOWN), 3, 70, candidates)).toEqual([
    { name: '事前验尸', call: '用事前验尸检查这个计划', listed: false, score: 80, trigger: '提前找失败', starter: true },
  ])
})

test('a starter section goes in before the template, else at the end', async () => {
  const section = sectionOf(STARTER, '事前验尸') ?? ''
  expect(section).toBe('## 提前找失败：事前验尸（Premortem）\n\n- **一句调用**：用事前验尸检查这个计划。')

  const added = withSection('# 词典\n\n## 甲\n\n- x\n\n## 新词收录模板\n\n- y\n', section)
  expect(added.indexOf('事前验尸')).toBeLessThan(added.indexOf('模板'))
  expect(added.indexOf('## 甲')).toBeLessThan(added.indexOf('事前验尸'))
  expect(withSection('## 甲\n', section)).toBe(`## 甲\n\n${section}\n`)
  expect(sectionOf(STARTER, '不存在')).toBeUndefined()
})
