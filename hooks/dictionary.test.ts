import { expect, test } from 'claude-code/testing'

import { parseDictionary, toCues } from './dictionary'

const MARKDOWN = `# 词典

导语不是词条。

## 重新推导：第一性原理（First Principles）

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
    { heading: '重新推导：第一性原理（First Principles）', name: '第一性原理', call: '用第一性原理审视这个方案' },
    { heading: '判断质量参考：ICD 203《分析标准》', name: 'ICD 203', call: '参照 ICD 203 审查这份分析的判断质量' },
    { heading: '没有调用句的词（Bare）', name: '没有调用句的词', call: '没有调用句的词' },
  ])
})

test('a listed cue must be in the dictionary; the model cannot mark one listed', async () => {
  const entries = parseDictionary(MARKDOWN)
  const reply = '```json\n{"listed": ["第一性原理", "不存在的词", "第一性原理"], "unlisted": "事前验尸"}\n```'

  expect(toCues(reply, entries, 3)).toEqual([{ name: '第一性原理', call: '用第一性原理审视这个方案', listed: true }])
})

test('an unlisted name shows only when nothing listed fits, and never one the dictionary has', async () => {
  const entries = parseDictionary(MARKDOWN)

  expect(toCues('{"listed": [], "unlisted": "事前验尸"}', entries, 3)).toEqual([
    { name: '事前验尸', call: '事前验尸', listed: false },
  ])
  expect(toCues('{"listed": [], "unlisted": "第一性原理"}', entries, 3)).toEqual([])
  expect(toCues('not json', entries, 3)).toEqual([])
})
