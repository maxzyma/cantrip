import { expect, test } from 'claude-code/testing'

import { cells, cut, fit, lead, marker } from './layout'

const cue = (name: string, trigger: string) => ({ name, trigger, level: 'useful' as const, here: trigger, call: name, listed: true })
// Best first, as toCues gives them.
const CUES = [cue('最小可复现实例', '缩小排查范围'), cue('事前验尸', '提前找失败'), cue('反事实推理', '检验依赖条件')]
const triggers = (room: number | undefined) => fit(CUES, room, 3).map(s => (s.withTrigger ? s.cue.name : `-${s.cue.name}`))

test('lead and marker take one cell each and follow the bands', async () => {
  expect(lead({ ...CUES[0]!, level: 'needed' }).text).toBe('◆')
  expect(lead(CUES[0]!).text).toBe('◇')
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

test('cut: a dropped cue, a dropped line or a clipped line; a familiar word hides nothing', async () => {
  expect(cut(CUES, fit(CUES, 90, 3))).toBe(false)
  expect(cut(CUES, fit(CUES, 89, 3))).toBe(true)
  expect(cut(CUES, fit(CUES, 40, 3))).toBe(true)
  const clipped = [{ ...CUES[0]!, trigger: '缩小排查…' }]
  expect(cut(clipped, fit(clipped, undefined, 3))).toBe(true)
  const familiar = [{ ...CUES[0]!, trigger: undefined }]
  expect(cut(familiar, fit(familiar, 1, 3))).toBe(false)
})
