import { expect, test } from 'claude-code/testing'

import { configDir, ledgerFile, languageChoice, languageOf, parseConfig, withLanguage } from './config'

test('the config dir follows XDG, else ~/.config', () => {
  expect(configDir('/x', '/h')).toBe('/x/cantrip')
  expect(configDir(undefined, '/h')).toBe('/h/.config/cantrip')
})

test('file values, env overrides, ledger default, bad files', () => {
  const dir = '/h/.config/cantrip'
  expect(parseConfig('{"dictionary":" /d.md "}', dir, {})).toEqual({ dictionary: '/d.md', ledger: `${dir}/ledger.jsonl`, language: 'en', seen: [], familiar: `${dir}/familiar.json` })
  expect(parseConfig('{"dictionary":"/d.md","ledger":"/l"}', dir, { dictionary: '/env.md' })).toEqual({ dictionary: '/env.md', ledger: '/l', language: 'en', seen: [], familiar: `${dir}/familiar.json` })
  expect(parseConfig(undefined, dir, {}).dictionary).toBe('')
  expect(parseConfig('not json', dir, {}).dictionary).toBe('')
  expect(parseConfig('{"dictionary":3}', dir, {}).dictionary).toBe('')
  expect(parseConfig('{"starterSeen":["甲",3]}', dir, {}).seen).toEqual([])
})

test('starter history belongs to the effective dictionary, including env overrides', () => {
  const text = JSON.stringify({ dictionary: '/a', starterSeen: ['甲'], starterSeenByDictionary: { '/b': ['乙'] } })
  expect(parseConfig(text, '/c', {}).seen).toEqual(['甲'])
  expect(parseConfig(text, '/c', { dictionary: '/a' }).seen).toEqual(['甲'])
  expect(parseConfig(text, '/c', { dictionary: '/b' }).seen).toEqual(['乙'])
  expect(parseConfig(text, '/c', { dictionary: '/x' }).seen).toEqual([])
})

test('language: the setting, then the POSIX locale, then English', () => {
  expect(languageOf('zh-Hans')).toBe('zh')
  expect(languageOf('ZH_CN.UTF-8')).toBe('zh')
  expect(languageOf(undefined, ' ', 'zh')).toBe('zh')
  expect(languageOf('en', 'zh_CN.UTF-8')).toBe('en')
  expect(languageOf('fr-FR')).toBe('en')
  expect(languageOf('zha')).toBe('en') // Zhuang, another language
  expect(languageOf('C')).toBe('en')
  expect(languageOf()).toBe('en')
  const dir = '/d'
  expect(parseConfig('{"language":"zh"}', dir, {}, ['en_US.UTF-8']).language).toBe('zh')
  expect(parseConfig('{"language":"zh"}', dir, { language: 'en' }).language).toBe('en')
  expect(parseConfig('{}', dir, {}, [undefined, undefined, 'zh_CN.UTF-8']).language).toBe('zh')
  expect(parseConfig('{"language":7}', dir, {}, ['en_US.UTF-8']).language).toBe('en')
})

test('setting the language keeps every other key; a broken file is left alone', () => {
  expect(languageChoice('{"language":"zh-Hans"}')).toBe('zh')
  expect(languageChoice('{"dictionary":"/d.md"}')).toBe('auto')
  expect(languageChoice(undefined)).toBe('auto')
  expect(JSON.parse(withLanguage('{"dictionary":"/d.md","language":"zh"}', 'en') ?? '')).toEqual({ dictionary: '/d.md', language: 'en' })
  expect(JSON.parse(withLanguage('{"dictionary":"/d.md","language":"zh"}', 'auto') ?? '')).toEqual({ dictionary: '/d.md' })
  expect(JSON.parse(withLanguage(undefined, 'zh') ?? '')).toEqual({ language: 'zh' })
  expect(withLanguage('not json', 'zh')).toBe(undefined)
  expect(withLanguage('[1]', 'zh')).toBe(undefined)
})

test('each session writes its own ledger file beside the configured one', () => {
  expect(ledgerFile('/c/ledger.jsonl', 's1')).toBe('/c/ledger/s1.jsonl')
  expect(ledgerFile('/c/log', 's1')).toBe('/c/log.d/s1.jsonl')
})
