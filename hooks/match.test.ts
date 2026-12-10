import { expect, test } from 'claude-code/testing'

import type { Cue } from '../types'
import { matchPrompt, namesIn, screen } from './match'

const cue = (name: string, here: string): Cue => ({ name, listed: true, level: 'useful', here, trigger: '通用卡点' })
const CUES = [cue('事前验尸', '预演周五窗口里回滚脚本会怎么失败'), cue('第一性原理', '重推订单库的迁移'), cue('红队演练', '挑战回滚预案')]

test('a familiar word shows its name alone; any other carries the line on the matter at hand', () => {
  const { shown, held } = screen(CUES, { familiar: ['第一性原理'], said: [], passed: [] })

  expect(shown.map(c => c.trigger)).toEqual(['预演周五窗口里回滚脚本会怎么失败', undefined, '挑战回滚预案'])
  expect(held).toEqual({})
})

test('a word just named or passed over earlier is held back, with the reason', () => {
  const { shown, held } = screen(CUES, { familiar: [], said: ['事前验尸'], passed: ['红队演练'] })

  expect(shown.map(c => c.name)).toEqual(['第一性原理'])
  expect(held).toEqual({ 事前验尸: 'said', 红队演练: 'passed' })
})

test('the line is cut to the cells the row gives it', () => {
  const long = screen([cue('事前验尸', '预演周五停机窗口里回滚脚本和补录流程分别会怎么失败')], { familiar: [], said: [], passed: [] }).shown[0]

  expect(long?.trigger).toBe('预演周五停机窗口里回滚脚本和补…')
})

test('names are found as written; the prompt carries the answer, the list and what was passed over', () => {
  expect(namesIn('用第一性原理和事前验尸看一下', ['第一性原理', '红队演练', '事前验尸'])).toEqual(['第一性原理', '事前验尸'])
  const prompt = matchPrompt([{ heading: '重新推导：第一性原理', name: '第一性原理', call: 'x' }], '回答', [], ['事前验尸'])
  expect(prompt).toContain('- 第一性原理｜重新推导：第一性原理')
  expect(prompt).toContain('助手刚给出的回答：\n回答')
  expect(prompt).toContain('本会话已提示、用户没有采用：事前验尸')
  expect(prompt).toContain('here、core、call 和清单外方法的名称，一律用中文写')
  expect(matchPrompt([], 'answer', [], [], 'en')).toContain('here、core、call 和清单外方法的名称，一律用英文写')
  expect(namesIn('Run a premortem on this plan.', ['Premortem', 'YAGNI'])).toEqual(['Premortem'])
  // The cues the person has not answered yet are judged again with the rest.
  expect(matchPrompt([], 'answer', [], [], 'zh', ['横展'])).toContain('此刻提示行上、用户还没回应的：横展')
  expect(matchPrompt([], 'answer')).not.toContain('此刻提示行上')
})
