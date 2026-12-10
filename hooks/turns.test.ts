import { expect, mock, test } from 'claude-code/testing'

// A decision point runs from one prompt of the person's own to the next; a notification's turn stays in it.
const DICTIONARY = [
  '## 提前找失败：事前验尸（Premortem）\n\n- **一句调用**：对这份计划做一次事前验尸\n',
  '## 推广改进：横展（Yokoten）\n\n- **一句调用**：对这项已验证的改进做横展\n',
  '## 重新推导：第一性原理（First Principles）\n\n- **一句调用**：用第一性原理审视这个方案\n',
  '## 删繁就简：奥卡姆剃刀（Occam\'s Razor）\n\n- **一句调用**：用奥卡姆剃刀删掉多余的假设\n',
].join('\n')
const pick = (name: string) => `{"name": "${name}", "level": "有益", "here": "眼下这件事"}`
const reply = (...names: string[]) => `{"picks": [${names.map(pick).join(', ')}], "unlisted": null}`
const ROW = { plugin: 'cantrip', surface: 'terminal', component: 'AbovePrompt' } as const
const PROPS = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 120, scroll: { offset: 0, bodyRows: 12 }, view: {} }

test('a notification turn judges again with the row, keeps what was pressed, and leaves the status line; a late judgment only goes in the ledger', async ($, on) => {
  const clock = mock.clock(on)
  const files: Record<string, string> = { '/h/.config/cantrip/config.json': '{"dictionary":"/d.md","language":"zh"}', '/d.md': DICTIONARY }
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
  on('session.id', () => ({ value: 's1' }))
  on('ui.copy', () => ({ value: { isCopied: true } }))
  on('prompt.fill', () => ({ isFilled: true }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  const lines: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    lines.push(e.text)

    return { value: undefined }
  })
  // Each judgment answers in turn, after its delay, and its prompt is kept.
  const answers: { text: string; after: number }[] = []
  const prompts: string[] = []
  on('model.fork', async (_, e) => {
    prompts.push(e.prompt)
    const next = answers.shift() ?? { text: reply(), after: 0 }
    if (next.after > 0) await clock.sleep(next.after)

    return { value: { isAnswered: true, text: next.text } as never }
  })

  const send = (text: string, kind: 'composer' | 'task-notification' = 'composer') =>
    $.prompt.submit({ text, origin: { kind }, wait: false })
  const end = async (answer: string) => {
    await $.turn.complete({ reason: 'answer', answer, durationMs: 1, isAborted: false, turnId: answer })
    await clock.settle()
  }
  const row = async () => {
    const view = await $.ui.mount({ ...ROW, props: PROPS })
    const names = await Promise.all(['事前验尸', '横展', '第一性原理', '奥卡姆剃刀'].map(async name => ((await view.find({ key: name })) ? name : '')))
    await view.unmount()

    return names.filter(Boolean)
  }
  const ledger = () => (files['/h/.config/cantrip/ledger/s1.jsonl'] ?? '').trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>)

  // The person's turn: two cues, and the idea.
  await send('修一下订单日报')
  answers.push({ text: reply('事前验尸', '横展'), after: 0 })
  await end('修好了')
  expect(await row()).toEqual(['事前验尸', '横展'])
  expect(lines.at(-1)).toMatch(/^理念 /)

  // A press shows its example.
  const view = await $.ui.mount({ ...ROW, props: PROPS })
  await view.press({ key: '横展' })
  await view.unmount()
  expect(lines.at(-1)).toBe('比如 对这项已验证的改进做横展')

  // A notification's turn: judged with the row's unanswered cue; it drops that one, keeps the pressed one, adds one.
  await send('<task-notification>done</task-notification>', 'task-notification')
  answers.push({ text: reply('第一性原理'), after: 0 })
  await end('后台任务跑完了')
  expect(prompts.at(-1)).toContain('此刻提示行上、用户还没回应的：事前验尸')
  expect(await row()).toEqual(['横展', '第一性原理'])
  // The example stays until the person sends; no idea over it.
  expect(lines.at(-1)).toBe('比如 对这项已验证的改进做横展')
  expect(ledger().at(-1)).toMatchObject({ event: 'judged', own: false, onRow: ['事前验尸'] })

  // The person moves on before a slow judgment lands: it goes in the ledger only.
  await send('横展一下发票报表')
  answers.push({ text: reply('事前验尸'), after: 1000 })
  await end('发票也改了')
  await send('好，先这样')
  await clock.advance(1000)
  expect(ledger().at(-1)).toMatchObject({ event: 'judged', own: true, late: true })
  expect(await row()).toEqual(['横展', '第一性原理'])

  // Two judgments in one decision point: the older, landing last, does not take the row. Words passed over
  // earlier are held back, so these two are ones still free: the pressed 横展 and a word not yet shown.
  answers.push({ text: reply('奥卡姆剃刀'), after: 1000 })
  await end('收到')
  await send('<task-notification>done</task-notification>', 'task-notification')
  answers.push({ text: reply('横展'), after: 0 })
  await end('又一个后台任务跑完了')
  await clock.advance(1000)
  expect(await row()).toEqual(['横展'])
  expect(ledger().at(-1)).toMatchObject({ event: 'judged', late: true })
})
