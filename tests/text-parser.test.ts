import { describe, expect, it } from 'vitest'
import { textParser } from '@/text-parser'

describe('textParser.parse', () => {
  it.each([
    ['', 1, 0],
    ['.box { width: 16px }', 1, 20],
    ['a\nbb', 2, 2],
    ['a\r\nbb', 2, 2],
    ['a\rbb', 2, 2],
    ['a\u2028bb\u2029ccc', 3, 3],
    ['a\n', 2, 0],
    ['a\n🍎', 2, 2],
  ] as const)('preserves the raw range and end location of %j', (text, line, column) => {
    expect(textParser.parse(text)).toEqual({
      type: 'Program',
      sourceType: 'module',
      body: [],
      tokens: [],
      comments: [],
      range: [0, text.length],
      loc: { start: { line: 1, column: 0 }, end: { line, column } },
    })
  })
})
