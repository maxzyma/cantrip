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
