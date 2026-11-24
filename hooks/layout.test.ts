import { expect, test } from 'claude-code/testing'

import { cells, fit } from './layout'

const cue = (name: string, trigger: string, score: number) => ({ name, trigger, score, call: name, listed: true })
// Best first, as toCues gives them.
const CUES = [cue('最小可复现实例', '缩小排查范围', 85), cue('事前验尸', '提前找失败', 82), cue('反事实推理', '检验依赖条件', 72)]
const triggers = (room: number | undefined) => fit(CUES, room, 3).map(s => (s.withTrigger ? s.cue.name : `-${s.cue.name}`))

test('cells counts CJK as two', async () => {
  expect(cells('缩小排查范围 → 最小可复现实例 · 75')).toBe(34)
})

test('sticking points give way first, lowest-ranked first; then cues; one always stays', async () => {
  // With the gap of 3 each, in full: 37 + 29 + 33 = 99; names only: 22 + 16 + 18 = 56.
  expect(triggers(undefined)).toEqual(['最小可复现实例', '事前验尸', '反事实推理'])
  expect(triggers(99)).toEqual(['最小可复现实例', '事前验尸', '反事实推理'])
  expect(triggers(98)).toEqual(['最小可复现实例', '事前验尸', '-反事实推理'])
  expect(triggers(60)).toEqual(['-最小可复现实例', '-事前验尸', '-反事实推理'])
  expect(triggers(40)).toEqual(['-最小可复现实例', '-事前验尸'])
  expect(triggers(1)).toEqual(['-最小可复现实例'])
})
