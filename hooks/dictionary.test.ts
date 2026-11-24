import { expect, test } from 'claude-code/testing'

import { parseDictionary, toCues } from './dictionary'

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

test('cues are dictionary names at or over the threshold, best first; the model cannot mark one listed', async () => {
  const entries = parseDictionary(MARKDOWN)
  const reply =
    '```json\n{"picks": [{"name": "ICD 203", "score": 72}, {"name": "第一性原理", "score": 91}, ' +
    '{"name": "不存在的词", "score": 99}, {"name": "没有调用句的词", "score": 40}], "unlisted": {"name": "事前验尸", "score": 95}}\n```'

  expect(toCues(reply, entries, 3, 70)).toEqual([
    { name: '第一性原理', call: '用第一性原理审视这个方案', listed: true, score: 91, trigger: '重新推导' },
    { name: 'ICD 203', call: '参照 ICD 203 审查这份分析的判断质量', listed: true, score: 72, trigger: '判断质量参考' },
  ])
})

test('an unlisted name shows only when nothing listed fits, scores high enough, and is not in the dictionary', async () => {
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
