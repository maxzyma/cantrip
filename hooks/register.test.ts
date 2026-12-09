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

test('more opens one row a cue with what the method does; less closes it; a row that hides nothing offers neither', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }))
  on('fs.read', (_, e) => {
    if (e.path !== '/h/.config/cantrip/config.json') throw new Error('missing')

    return { value: '{"dictionary":"/d.md","language":"zh"}' }
  })
  on('clock.now', () => ({ value: 0 }))
  const row = [
    { name: '事前验尸', call: 'x', listed: true, level: 'needed', here: '这份发布计划的回滚路径还没人查过', trigger: '这份发布计划的回滚路径还没人查过', core: '假设计划已经失败，倒推可能原因' },
    { name: '第一性原理', call: 'y', listed: true, level: 'useful', here: '重推订单库的迁移', core: '从基本前提推导结论' },
  ]
  let columns = 40
  const mount = () =>
    $.ui.mount({
      plugin: 'cantrip',
      surface: 'terminal',
      component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: columns, scroll: { offset: 0, bodyRows: 12 }, view: {} },
    })
  on('state.get', (_, e, next) => (e.key === 'cues' ? { value: { value: row, version: 1 } } : next(e)))

  const narrow = await mount()
  expect(await narrow.find({ type: 'Text', text: /假设计划已经失败/ })).toBeUndefined()
  await narrow.press({ key: 'expand' })
  expect(await narrow.find({ type: 'Text', text: /假设计划已经失败/ })).toBeDefined()
  // A word typed unprompted (no line before its name) still shows its name alone.
  expect(await narrow.find({ type: 'Text', text: /从基本前提/ })).toBeUndefined()
  expect((await narrow.find({ key: 'expand' }))?.text).toBe('收起')
  await narrow.press({ key: 'expand' })
  expect(await narrow.find({ type: 'Text', text: /假设计划已经失败/ })).toBeUndefined()
  await narrow.unmount()

  columns = 200
  const wide = await mount()
  expect(await wide.find({ key: 'expand' })).toBeUndefined()
  await wide.unmount()
})

test('a failed judgment says so in the row, apart from a turn with nothing to cue', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }))
  on('fs.read', (_, e) => {
    if (e.path !== '/h/.config/cantrip/config.json') throw new Error('missing')

    return { value: '{"dictionary":"/d.md","language":"zh"}' }
  })
  on('clock.now', () => ({ value: 0 }))
  let now = 'failed'
  on('state.get', (_, e, next) => (e.key === 'phase' ? { value: { value: now, version: 1 } } : next(e)))
  const mount = () =>
    $.ui.mount({
      plugin: 'cantrip',
      surface: 'terminal',
      component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 80, scroll: { offset: 0, bodyRows: 12 }, view: {} },
    })

  const failed = await mount()
  expect(await failed.find({ type: 'Text', text: '这一轮判断出错' })).toBeDefined()
  expect(await failed.find({ type: 'Text', text: '这轮没有合适的词' })).toBeUndefined()
  await failed.unmount()

  now = 'done'
  const done = await mount()
  expect(await done.find({ type: 'Text', text: '这轮没有合适的词' })).toBeDefined()
  await done.unmount()
})

test('a sent prompt clears what a press left in the status line', async ($, on) => {
  on('env.get', () => ({ value: undefined }))
  on('fs.read', () => {
    throw new Error('missing')
  })
  const lines: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    lines.push(e.text)

    return { value: undefined }
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))

  await $.prompt.submit({ text: 'go on', origin: { kind: 'composer' }, wait: false })

  expect(lines).toContain(undefined)
})
