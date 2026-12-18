import { expect, test } from 'claude-code/testing'

import { choices, parseDictionary, sectionOf, toCues, withSection } from './dictionary'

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

test('read each field on one line even with CRLF, never borrowing the next label', () => {
  const text = '## Try: Method (Original)\r\n- **Call**: \r\n- **Aliases**: First, Second.\r\n'
  expect(parseDictionary(text)[0]).toMatchObject({ name: 'Method', call: 'Method', aliases: ['First', 'Second'] })
  const blank = '## 示例：方法（Original）\n- **一句调用**：\n- **别名**：甲、乙（备注）。\n'
  expect(parseDictionary(blank)[0]).toMatchObject({ name: '方法', call: '方法', aliases: ['甲', '乙'] })
})

const pick = (name: string, level = '有益', here = '眼下这件事') => `{"name": "${name}", "level": "${level}", "here": "${here}"}`

test('cues are dictionary names with a band and its evidence, needed first; the model cannot mark one listed', async () => {
  const entries = parseDictionary(MARKDOWN)
  const reply = `\`\`\`json\n{"picks": [${pick('ICD 203')}, ${pick('第一性原理', '必要', '重推订单库的迁移')}, ${pick('不存在的词', '必要')}], "unlisted": null}\n\`\`\``

  expect(toCues(reply, entries, 3)).toEqual([
    { name: '第一性原理', example: '用第一性原理审视这个方案', listed: true, level: 'needed', here: '重推订单库的迁移', trigger: '重新推导', core: '回到不可再分的事实重新推导' },
    { name: 'ICD 203', example: '参照 ICD 203 审查这份分析的判断质量', listed: true, level: 'useful', here: '眼下这件事', trigger: '判断质量参考' },
  ])
})

test('a pick without a band or without its line on the matter at hand is not a cue', async () => {
  const entries = parseDictionary(MARKDOWN)

  expect(toCues(`{"picks": [${pick('第一性原理', '沾边')}]}`, entries, 3)).toEqual([])
  expect(toCues(`{"picks": [${pick('第一性原理', '有益', ' ')}]}`, entries, 3)).toEqual([])
  expect(toCues('{"picks": [{"name": "第一性原理", "score": 95}]}', entries, 3)).toEqual([])
  expect(toCues('not json', entries, 3)).toEqual([])
  // A name copied back with its list line still counts.
  expect(toCues(`{"picks": [${pick('第一性原理｜重新推导：第一性原理')}]}`, entries, 3)).toHaveLength(1)
})

test('an unlisted name keeps a place beside listed ones, a needed one ahead of useful ones', async () => {
  const entries = parseDictionary(MARKDOWN)
  const listed = [pick('第一性原理'), pick('ICD 203'), pick('没有调用句的词')].join(', ')
  const reply = (level: string) => `{"picks": [${listed}], "unlisted": ${pick('事前验尸', level)}}`

  expect(toCues(reply('必要'), entries, 3).map(c => c.name)).toEqual(['事前验尸', '第一性原理', 'ICD 203'])
  expect(toCues(reply('有益'), entries, 3).map(c => c.name)).toEqual(['第一性原理', 'ICD 203', '事前验尸'])
  expect(toCues(`{"picks": [], "unlisted": ${pick('事前验尸')}}`, entries, 3)).toEqual([
    { name: '事前验尸', listed: false, level: 'useful', here: '眼下这件事' },
  ])
  // A name the dictionary already has is not offered as new.
  expect(toCues(`{"picks": [], "unlisted": ${pick('第一性原理')}}`, entries, 3)).toEqual([])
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

  expect(choices(starter, entries, [], []).candidates.map(e => e.name)).toEqual(['事前验尸'])
  expect(choices(starter, entries, ['事前验尸'], []).candidates).toEqual([])
})

test('an unlisted name the starter offers is a starter cue with its own call', async () => {
  const candidates = parseDictionary(STARTER)
  const reply = `{"picks": [], "unlisted": ${pick('事前验尸')}}`

  expect(toCues(reply, parseDictionary(MARKDOWN), 3, candidates)).toEqual([
    { name: '事前验尸', example: '用事前验尸检查这个计划', listed: false, level: 'useful', here: '眼下这件事', trigger: '提前找失败', starter: true },
  ])
})

test('a starter section goes in before the template, else at the end', async () => {
  const section = sectionOf(STARTER, '事前验尸') ?? ''
  expect(section).toBe('## 提前找失败：事前验尸（Premortem）\n\n- **一句调用**：用事前验尸检查这个计划。')

  const added = withSection('# 词典\n\n## 甲\n\n- x\n\n## 新词收录模板\n\n- y\n', section)
  expect(added.indexOf('事前验尸')).toBeLessThan(added.indexOf('模板'))
  expect(added.indexOf('## 甲')).toBeLessThan(added.indexOf('事前验尸'))
  expect(withSection('## 甲\n', section)).toBe(`## 甲\n\n${section}\n`)
  const personal = '## 甲\r\n\r\n- 用户笔记  \r\n\r\n'
  expect(withSection(personal, section).startsWith(personal)).toBe(true)
  expect(sectionOf(STARTER, '不存在')).toBeUndefined()
})

test('core is the sentence that says what the method does, after the sticking point when the label carries one', async () => {
  const core = (line: string) => parseDictionary(`## 卡点：词（Word）\n\n- ${line}\n`)[0]?.core
  expect(core('**方法内核**：假设计划已经失败，倒推可能原因。它不是预测。')).toBe('假设计划已经失败，倒推可能原因')
  expect(core('**适用卡点与方法内核**：读者找不到回答。把主要判断放在开头。背景放后面。')).toBe('把主要判断放在开头')
  expect(core('**适用卡点与方法内核**：只有卡点。')).toBeUndefined()
  expect(core('**Core**: Cut the case down to v1.2 only. Then stop.')).toBe('Cut the case down to v1.2 only')
})

test('only a name with no entry keeps the model\'s line on what the method does', async () => {
  const entries = parseDictionary(MARKDOWN)
  const withCore = (name: string) => `{"name": "${name}", "level": "有益", "here": "眼下这件事", "core": "模型写的一句"}`
  expect(toCues(`{"picks": [], "unlisted": ${withCore('事前验尸')}}`, entries, 3)[0]?.core).toBe('模型写的一句')
  expect(toCues(`{"picks": [${withCore('第一性原理')}], "unlisted": null}`, entries, 3)[0]?.core).toBe('回到不可再分的事实重新推导')
})

test('an unlisted name carries the model\'s call as its example, only when it names the method and is short', async () => {
  const entries = parseDictionary(MARKDOWN)
  const withCall = (call: string) => `{"picks": [], "unlisted": {"name": "Premortem", "level": "有益", "here": "x", "call": "${call}"}}`
  expect(toCues(withCall('Run a premortem on this plan'), entries, 3)[0]?.example).toBe('Run a premortem on this plan')
  expect(toCues(withCall('Look at this plan'), entries, 3)[0]?.example).toBeUndefined()
  expect(toCues(withCall('Premortem'), entries, 3)[0]?.example).toBeUndefined()
  expect(toCues(withCall('Premortem ' + 'x'.repeat(100)), entries, 3)[0]?.example).toBeUndefined()
})
