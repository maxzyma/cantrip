import { expect, test } from 'claude-code/testing'

import { cells, fit, lead, marker } from './layout'

const cue = (name: string, trigger: string, score: number) => ({ name, trigger, score, call: name, listed: true })
// Best first, as toCues gives them.
const CUES = [cue('最小可复现实例', '缩小排查范围', 85), cue('事前验尸', '提前找失败', 82), cue('反事实推理', '检验依赖条件', 72)]
const triggers = (room: number | undefined) => fit(CUES, room, 3).map(s => (s.withTrigger ? s.cue.name : `-${s.cue.name}`))

test('lead and marker take one cell each and follow the score bands', async () => {
  expect(lead({ ...CUES[0]!, score: 90 }).text).toBe('◆')
  expect(lead({ ...CUES[0]!, score: 89 }).text).toBe('◇')
  expect(lead({ ...CUES[0]!, adopted: true }).text).toBe('✓')
  expect(marker(CUES[0]!)).toBeUndefined()
  expect(marker({ ...CUES[0]!, listed: false, starter: true })?.text).toBe('+')
  expect(marker({ ...CUES[0]!, listed: false })?.text).toBe('?')
})

test('cells counts CJK as two', async () => {
  expect(cells('缩小排查范围 → 最小可复现实例 · 75')).toBe(34)
})

test('sticking points give way first, lowest-ranked first; then cues; one always stays', async () => {
  // With the gap of 3 each, in full: 34 + 26 + 30 = 90; names only: 19 + 13 + 15 = 47.
  expect(triggers(undefined)).toEqual(['最小可复现实例', '事前验尸', '反事实推理'])
  expect(triggers(90)).toEqual(['最小可复现实例', '事前验尸', '反事实推理'])
  expect(triggers(89)).toEqual(['最小可复现实例', '事前验尸', '-反事实推理'])
  expect(triggers(50)).toEqual(['-最小可复现实例', '-事前验尸', '-反事实推理'])
  expect(triggers(40)).toEqual(['-最小可复现实例', '-事前验尸'])
  expect(triggers(1)).toEqual(['-最小可复现实例'])
})
