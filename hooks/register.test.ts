import { expect, test } from 'claude-code/testing'

import { idea, mayFill, merged } from './register'

test('a typed draft is kept; an empty box or a sentence cantrip filled is replaced', () => {
  expect(mayFill('')).toBe(true)
  expect(mayFill('  \n')).toBe(true)
  expect(mayFill('Set the cantrip dictionary path: ')).toBe(true)
  expect(mayFill('设置锦囊词典路径：')).toBe(true)
  expect(mayFill('half a question I was typing')).toBe(false)
  expect(mayFill('设置锦囊词典路径：/my/words.md')).toBe(false)
})

test('a sent prompt records the dictionary words in it; one cantrip had not shown is counted toward familiar', async ($, on) => {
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
  const row = [{ name: '事前验尸', listed: true, level: 'useful', here: 'y' }]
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
  expect(JSON.parse(files['/h/.config/cantrip/familiar.json'] ?? '{}')).toEqual({ '第一性原理': { at: '2026-12-08T00:00:00.000Z', count: 1 } })
})

test('more opens one row a cue with what the method does; less closes it; offered when opening shows more', async ($, on) => {
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }))
  on('fs.read', (_, e) => {
    if (e.path !== '/h/.config/cantrip/config.json') throw new Error('missing')

    return { value: '{"dictionary":"/d.md","language":"zh"}' }
  })
  on('clock.now', () => ({ value: 0 }))
  const row = [
    { name: '事前验尸', listed: true, level: 'needed', here: '这份发布计划的回滚路径还没人查过', trigger: '这份发布计划的回滚路径还没人查过', core: '假设计划已经失败，倒推可能原因' },
    { name: '第一性原理', listed: true, level: 'useful', here: '重推订单库的迁移', core: '从基本前提推导结论' },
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

  // A wide row leaves nothing out, yet opening still shows what a word not yet used does.
  columns = 200
  const wide = await mount()
  expect(await wide.find({ key: 'expand' })).toBeDefined()
  await wide.unmount()

  // Nothing left out and no word to explain: nothing to open.
  row.splice(0, row.length, { name: '第一性原理', listed: true, level: 'useful', here: '重推订单库的迁移' } as (typeof row)[number])
  const plain = await mount()
  expect(await plain.find({ key: 'expand' })).toBeUndefined()
  await plain.unmount()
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

test('a press fills the name alone; the ledger says whether it was sent with nothing of the person own', async ($, on) => {
  const files: Record<string, string> = {
    '/h/.config/cantrip/config.json': '{"dictionary":"/d.md","language":"zh"}',
    '/d.md': '## 提前找失败：事前验尸（Premortem）\n\n- **一句调用**：对这份计划做一次事前验尸\n',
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
  let row = [{ name: '事前验尸', example: '对这份计划做一次事前验尸', listed: true, level: 'useful', here: 'y', adopted: false }]
  on('state.get', (_, e, next) => (e.key === 'cues' ? { value: { value: row, version: 1 } } : next(e)))
  on('state.set', (_, e, next) => {
    if (e.key !== 'cues') return next(e)
    row = e.value as typeof row

    return { value: { isSet: true, version: 2 } }
  })
  on('clock.now', () => ({ value: 0 }))
  const lines: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    lines.push(e.text)

    return { value: undefined }
  })
  on('session.id', () => ({ value: 's1' }))
  on('ui.copy', () => ({ value: { isCopied: true } }))
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push(e.text)

    return { isFilled: true }
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const view = await $.ui.mount({
    plugin: 'cantrip',
    surface: 'terminal',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 80, scroll: { offset: 0, bodyRows: 12 }, view: {} },
  })
  await view.press({ key: '事前验尸' })
  await view.unmount()
  // The name alone in the box; the entry's call only as an example in the status line.
  expect(filled).toEqual(['事前验尸'])
  expect(lines).toContain('比如 对这份计划做一次事前验尸')
  // No example to show: what the method does, so the person can still write what to use it on.
  row = [{ name: '对比案例', listed: false, level: 'useful', here: 'y', core: '把两个案例并排对照', adopted: false }] as unknown as typeof row
  const bare = await $.ui.mount({
    plugin: 'cantrip',
    surface: 'terminal',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 80, scroll: { offset: 0, bodyRows: 12 }, view: {} },
  })
  await bare.press({ key: '对比案例' })
  await bare.unmount()
  expect(lines).toContain('释义 把两个案例并排对照')
  row = [{ name: '事前验尸', example: '对这份计划做一次事前验尸', listed: true, level: 'useful', here: 'y', adopted: true }]

  const said = async (text: string) => {
    await $.prompt.submit({ text, origin: { kind: 'composer' }, wait: false })
    const lines = (files['/h/.config/cantrip/ledger/s1.jsonl'] ?? '').trim().split('\n')

    return JSON.parse(lines[lines.length - 1] ?? '{}')
  }
  expect(await said('事前验尸')).toMatchObject({ event: 'said', adopted: ['事前验尸'], verbatim: true })
  expect(await said('对这份计划做一次事前验尸')).toMatchObject({ event: 'said', verbatim: true })
  expect(await said('做个事前验尸，看看这次发布哪里会先坏')).toMatchObject({ event: 'said', verbatim: false })
})

test('the idea: a slogan under its label, none of the last few', () => {
  const first = idea('zh', [], 0)
  expect(first.text).toBe('理念 自己想过，才算真学会')
  expect(first.recent).toEqual([0])
  // The last three are skipped; the oldest drops out of the window.
  expect(idea('zh', [0, 1, 2], 0)).toEqual({ text: '理念 替你想好的，学不会', recent: [1, 2, 3] })
  expect(idea('en', [], 0.99).text).toBe('Idea Nobody can think it for you.')
})

test('typed unprompted again counts up; the older bare-time form reads as once', async ($, on) => {
  const files: Record<string, string> = {
    '/h/.config/cantrip/config.json': '{"dictionary":"/d.md","language":"zh"}',
    '/d.md': '## 重新推导：第一性原理（First Principles）\n',
    '/h/.config/cantrip/familiar.json': '{"第一性原理":"2026-12-01T00:00:00.000Z"}',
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
  on('clock.now', () => ({ value: Date.parse('2026-12-09T00:00:00Z') }))
  on('session.id', () => ({ value: 's1' }))
  on('prompt.submit', (_, e) => ({ text: e.text }))

  await $.prompt.submit({ text: '用第一性原理重推一遍', origin: { kind: 'composer' }, wait: false })

  expect(JSON.parse(files['/h/.config/cantrip/familiar.json'] ?? '{}')).toEqual({ '第一性原理': { at: '2026-12-01T00:00:00.000Z', count: 2 } })
})

test('a later judgment in the same decision point takes the row; what was pressed stays', () => {
  const cue = (name: string, adopted = false) => ({ name, listed: true, level: 'useful', here: 'y', adopted }) as Parameters<typeof merged>[0][number]
  // Nothing pressed: the newer picks are the row, the older ones go.
  expect(merged([], [cue('横展'), cue('信息隐蔽')]).map(c => c.name)).toEqual(['横展', '信息隐蔽'])
  // A pressed cue stays first, once, and the row still holds at most three.
  const row = merged([cue('横展', true)], [cue('横展'), cue('事前验尸'), cue('信息隐蔽'), cue('边界值分析')])
  expect(row.map(c => c.name)).toEqual(['横展', '事前验尸', '信息隐蔽'])
  expect(row[0]?.adopted).toBe(true)
  // An empty judgment leaves only what was pressed.
  expect(merged([cue('横展', true)], []).map(c => c.name)).toEqual(['横展'])
})
