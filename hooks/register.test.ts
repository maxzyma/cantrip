import { expect, test } from 'claude-code/testing'

import { mayFill } from './register'

test('a typed draft is kept; an empty box or a sentence cantrip filled is replaced', () => {
  expect(mayFill('')).toBe(true)
  expect(mayFill('  \n')).toBe(true)
  expect(mayFill('Set the cantrip dictionary path: ')).toBe(true)
  expect(mayFill('设置锦囊词典路径：')).toBe(true)
  expect(mayFill('half a question I was typing')).toBe(false)
  expect(mayFill('设置锦囊词典路径：/my/words.md')).toBe(false)
})

test('a sent prompt records the dictionary words in it; one cantrip had not shown becomes familiar', async ($, on) => {
  const files: Record<string, string> = {
    '/h/.config/cantrip/config.json': '{"dictionary":"/d.md","language":"zh"}',
    '/d.md': '## 提前找失败：事前验尸（Premortem）\n\n## 重新推导：第一性原理（First Principles）\n',
  }
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }))
  on('fs.read', (_, e) => {
    const text = files[e.path]
    if (text === undefined) throw new Error('missing')

    return { value: text }
  })
  on('fs.write', (_, e) => {
    files[e.path] = e.text

    return { value: undefined }
  })
  // The row holds a cue for 事前验尸 that was not pressed.
  const row = [{ name: '事前验尸', call: 'x', listed: true, level: 'useful', here: 'y' }]
  on('state.get', (_, e, next) => (e.key === 'cues' ? { value: { value: row, version: 1 } } : next(e)))
  on('clock.now', () => ({ value: Date.parse('2026-12-08T00:00:00Z') }))
  on('session.id', () => ({ value: 's1' }))
  on('prompt.submit', (_, e) => ({ text: e.text }))

  await $.prompt.submit({ text: '用第一性原理和事前验尸看一下', origin: { kind: 'composer' }, wait: false })

  expect(JSON.parse(files['/h/.config/cantrip/ledger/s1.jsonl'] ?? '{}')).toMatchObject({
    event: 'said',
    words: ['事前验尸', '第一性原理'],
    adopted: [],
    unprompted: ['第一性原理'],
  })
  expect(Object.keys(JSON.parse(files['/h/.config/cantrip/familiar.json'] ?? '{}'))).toEqual(['第一性原理'])
})
