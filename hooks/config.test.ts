import { expect, test } from 'claude-code/testing'

import { configDir, parseConfig } from './config'

test('the config dir follows XDG, else ~/.config', () => {
  expect(configDir('/x', '/h')).toBe('/x/cantrip')
  expect(configDir(undefined, '/h')).toBe('/h/.config/cantrip')
})

test('file values, env overrides, ledger default, bad files', () => {
  const dir = '/h/.config/cantrip'
  expect(parseConfig('{"dictionary":" /d.md "}', dir, {})).toEqual({ dictionary: '/d.md', ledger: `${dir}/ledger.jsonl`, seen: [] })
  expect(parseConfig('{"dictionary":"/d.md","ledger":"/l"}', dir, { dictionary: '/env.md' })).toEqual({ dictionary: '/env.md', ledger: '/l', seen: [] })
  expect(parseConfig(undefined, dir, {}).dictionary).toBe('')
  expect(parseConfig('not json', dir, {}).dictionary).toBe('')
  expect(parseConfig('{"dictionary":3}', dir, {}).dictionary).toBe('')
  expect(parseConfig('{"starterSeen":["甲",3]}', dir, {}).seen).toEqual(['甲'])
})
