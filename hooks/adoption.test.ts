import { expect, mock, test, type TestBody } from 'claude-code/testing'

const FILE = '/h/.config/cantrip/config.json'
const USER = '## A: Other\n\n- **Call**: Use Other here.\n'
const STARTER = '## B: Method (Original)\n\n- **Aliases**: Short, Another.\n- **Call**: Apply Method to the plan.\n'
const EMPTY = '<!-- cantrip:{"removed":[["Old"]],"empty":"46a01ebf575fd722877d45ab90552694883c5dc8dda642826e8852cef50d383d"} -->\n# 词典\n'
const DELETED = '<!-- cantrip:{"removed":[["主名","Original","别名"]]} -->\n' + USER
const MERGED = USER + '- **别名**：甲、Method（旧名）。\n'

// Feed a real decision point and button press through the host, with every external operation intercepted.
function fixture($: Parameters<TestBody>[0], on: Parameters<TestBody>[1]) {
  const clock = mock.clock(on)
  const files: Record<string, string> = { [FILE]: '{"dictionary":"/a","language":"en"}', '/a': USER, '/b': USER, starter: STARTER }
  const writes: string[] = []
  const filled: string[] = []
  const status: string[] = []
  const prompts: string[] = []
  const plan = { path: '', name: 'Method', fail: '', listed: false, during: () => {} }
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : e.name === 'CANTRIP_DICTIONARY' ? plan.path : undefined }))
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/dictionary/starter.en.md')) files.otherStarter = e.path.replace('.en.md', '.md')
    const text = files[e.path.endsWith('/dictionary/starter.en.md') ? 'starter' : e.path]
    if (text === undefined) throw new Error('missing')

    return { value: text }
  })
  on('fs.stat', () => {
    if (plan.fail === 'switch') plan.path = '/b'
    return { value: { kind: 'file', size: 1, mtimeMs: 1000, isLink: false, version: 23 } }
  })
  on('fs.write', (_, e) => {
    if (e.path === '/a' || e.path === '/b') {
      writes.push(e.path)
      if (plan.fail === 'denied') throw new Error('denied')
      if (plan.fail === 'race') files[e.path] = USER + 'concurrent edit\n'
      if (e.ifVersion !== undefined) {
        const isSet = e.ifVersion === 23 && plan.fail !== 'race'
        if (isSet && plan.fail !== 'lost') files[e.path] = e.text
        return { value: { isSet, version: 24 } }
      }
    }
    files[e.path] = e.text
    return { value: undefined }
  })
  on('session.id', () => ({ value: 's' }))
  on('ui.copy', () => ({ value: { isCopied: true } }))
  on('prompt.fill', (_, e) => {
    filled.push(e.text)
    return { isFilled: true }
  })
  on('ui.status', (_, e) => {
    if (e.text) status.push(e.text)
    return { value: undefined }
  })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('model.fork', (_, e) => {
    prompts.push(e.prompt)
    plan.during()
    const pick = { name: plan.name, level: 'useful', here: 'check a plan' }
    const text = JSON.stringify(plan.listed ? { picks: [pick] } : { picks: [], unlisted: pick })
    return { value: { isAnswered: true, text } as never }
  })
  const show = async () => {
    await $.turn.complete({ reason: 'answer', answer: 'plan ready', durationMs: 1, isAborted: false, turnId: 'turn' })
    await clock.settle()
    return $.ui.mount({
      plugin: 'cantrip', surface: 'terminal', component: 'AbovePrompt',
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 120, scroll: { offset: 0, bodyRows: 12 }, view: {} },
    })
  }
  const press = async (change = () => {}) => {
    const view = await show()
    expect(await view.find({ key: plan.name })).toBeDefined()
    change()
    await view.press({ key: plan.name })
    await clock.settle()
    await view.unmount()
    expect(filled.at(-1)).toBe(plan.name)
  }

  return { files, writes, status, prompts, plan, show, press }
}

test('a + adds only its starter section, a ? fills the name and never writes', async ($, on) => {
  const { files, writes, plan, press } = fixture($, on)
  await press()
  expect(files['/a']).toBe(USER + '\n' + STARTER)
  plan.name = 'Unlisted'
  await press()
  expect(writes).toEqual(['/a'])
})

for (const [kind, name, user] of [
  ['deleted original', 'original', DELETED],
  ['deleted alias', '别名', DELETED],
  ['starter with deleted original', 'Method', DELETED],
  ['alternate name of deleted starter', 'Another', DELETED],
  ['older starter with deleted primary', 'Method', USER],
  ['older starter with deleted alias', 'Short', USER],
  ['merged alias', 'method', MERGED],
  ['merged original', 'Original', MERGED],
  ['merged old name', 'Method', MERGED],
] as const) {
  test('no + or ? can resurface ' + kind, async ($, on) => {
    const { files, plan, prompts, show } = fixture($, on)
    files['/a'] = user
    if (user === USER) files[FILE] = '{"dictionary":"/a","starterSeen":["Method"]}'
    plan.name = name
    const view = await show()
    expect(prompts).toHaveLength(1)
    expect(prompts[0]?.includes('- Method｜')).toBe(false)
    expect(await view.find({ key: name })).toBeUndefined()
    await view.unmount()
  })
}

test('restoring an entry by hand lets its own name through without a second offer', async ($, on) => {
  const { files, plan, show } = fixture($, on)
  files['/a'] = DELETED + STARTER
  plan.listed = true
  const view = await show()
  expect(await view.find({ key: 'Method' })).toBeDefined()
  await view.unmount()
})

test('the same method is allowed in a different dictionary', async ($, on) => {
  const { files, plan, press, writes } = fixture($, on)
  files[FILE] = '{"dictionary":"/a","starterSeen":["Method"]}'
  files['/a'] = DELETED
  plan.path = '/b'
  await press()
  expect(writes).toEqual(['/b'])
  expect(files['/a']).toBe(DELETED)
})

test('an edit while the model is answering cannot surface a deleted starter', async ($, on) => {
  const { files, plan, show } = fixture($, on)
  plan.during = () => { files['/a'] = DELETED }
  const view = await show()
  expect(await view.find({ key: 'Method' })).toBeUndefined()
  await view.unmount()
})

for (const [why, replacement, reason] of [
  ['switched file', USER, /dictionary changed/i],
  ['changed source', USER, /starter.*changed/i],
  ['changed file', USER + 'my note\n', /dictionary changed/i],
  ['merged', MERGED, /already/i],
  ['deleted', DELETED, /removed|deleted/i],
  ['lost eligibility', USER, /removed|deleted/i],
  ['broken target', 'no entries\n', /read|invalid/i],
  ['broken settings', USER, /config|settings/i],
] as const) {
  test('a stale + still fills its name without importing after ' + why, async ($, on) => {
    const { files, plan, writes, status, press } = fixture($, on)
    await press(() => {
      files['/a'] = replacement
      if (why === 'switched file') plan.path = '/b'
      if (why === 'changed source') files.starter = STARTER + 'edited source\n'
      if (why === 'lost eligibility') files[FILE] = '{"dictionary":"/a","starterSeen":["Method"]}'
      if (why === 'broken settings') files[FILE] = '{'
    })
    expect(writes).toEqual([])
    expect(status.at(-1)).toMatch(reason)
  })
}

for (const why of ['denied', 'race', 'lost']) {
  test('a failed + reports ' + why + ' and cannot erase another writer', async ($, on) => {
    const { files, plan, writes, status, press } = fixture($, on)
    plan.fail = why
    await press()
    expect(writes).toEqual(['/a'])
    expect(files['/a']).toBe(why === 'race' ? USER + 'concurrent edit\n' : USER)
    expect(status.at(-1)).toMatch(/could not|not added|not saved|not imported/i)
  })
}

test('a verified empty personal file accepts + and loses only its empty marker', async ($, on) => {
  const { files, press } = fixture($, on)
  files['/a'] = EMPTY
  await press()
  expect(files['/a']).toBe('<!-- cantrip:{"removed":[["Old"]]} -->\n# 词典\n\n' + STARTER)
})

test('a switch while checking the target aborts the import', async ($, on) => {
  const { plan, press, writes, status } = fixture($, on)
  plan.fail = 'switch'
  await press()
  expect(writes).toEqual([])
  expect(status.at(-1)).toMatch(/dictionary changed/i)
})

test('a path pointing to the other bundled starter never targets it for import', async ($, on) => {
  const { plan, files, prompts, show } = fixture($, on)
  await (await show()).unmount()
  plan.path = files.otherStarter ?? ''
  files[plan.path] = USER
  const view = await show()
  expect(prompts.at(-1)?.includes('- Method｜')).toBe(false)
  await view.unmount()
})

for (const call of ['', 'Use Short.', 'Apply methodology.']) {
  test('a malformed starter cannot be imported with call ' + JSON.stringify(call), async ($, on) => {
    const { show, files, prompts } = fixture($, on)
    files.starter = STARTER.replace('Apply Method to the plan.', call)
    const view = await show()
    expect(prompts[0]?.includes('- Method｜')).toBe(false)
    expect(await view.find({ key: 'Method' })).toBeUndefined()
    await view.unmount()
  })
}

for (const [problem, file] of [
  ['truncated', '# title\n'],
  ['bad checksum', EMPTY + 'changed'],
  ['invalid metadata', '<!-- cantrip:{broken} -->\n' + USER],
  ['invalid deletion list', '<!-- cantrip:{"removed":["x"]} -->\n' + USER],
  ['empty removal group', '<!-- cantrip:{"removed":[[]]} -->\n' + USER],
  ['foreign field', '<!-- cantrip:{"removed":[],"other":true} -->\n' + USER],
  ['duplicate metadata', DELETED + DELETED],
  ['no history for empty', EMPTY.replace('[["Old"]]', '[]')],
] as const) {
  test('an invalid dictionary reports ' + problem + ' instead of matching', async ($, on) => {
    const { files, show, prompts } = fixture($, on)
    files['/a'] = file
    const view = await show()
    expect(await view.find({ key: 'set' })).toBeDefined()
    expect(prompts).toHaveLength(0)
    await view.unmount()
  })
}
