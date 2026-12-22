import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { findPxDimensions, pxToRem, skipString, skipUrl } from '@/rules/px-to-rem'
import { textParser } from '@/text-parser'

describe('skipString', () => {
  it.each([
    ['"16px" 32px', 0, 6],
    ['\'16px\' 32px', 0, 6],
    ['x "" 32px', 2, 4],
    ['"a\\"b" 16px', 0, 6],
    ['\'a\\\'b\' 16px', 0, 6],
    ['"unterminated', 0, 13],
  ] as const)('skips quoted text in %j starting at %i', (text, start, end) => {
    expect(skipString(text, start)).toBe(end)
  })
})

describe('skipUrl', () => {
  it.each([
    'url(16px.png)',
    'url("a)16px.png")',
    'url(\'a(16px.png\')',
    'url(data:image/svg+xml,(abc))',
    'url(a\\)16px.png)',
    'url()',
  ])('skips the entire %s', (url) => {
    expect(skipUrl(`xx ${url} 32px`, 3)).toBe(url.length + 3)
  })

  it.each(['url(unclosed', 'url("unclosed'])('consumes an unterminated URL %j to the end', (url) => {
    expect(skipUrl(url, 0)).toBe(url.length)
  })

  it('stops after the outer closing parenthesis', () => {
    expect(skipUrl('url((16px)) 32px', 0)).toBe(11)
  })
})

describe('findPxDimensions', () => {
  it.each([
    ['10px', '0.625rem'],
    ['-10px', '-0.625rem'],
    ['+16px', '1rem'],
    ['24.5PX', '1.53125rem'],
    ['16.px', '1rem'],
    ['.16e2px', '1rem'],
    ['1.6e+1px', '1rem'],
    ['160e-1px', '1rem'],
  ])('converts %s to %s', (text, replacement) => {
    expect(findPxDimensions(text)).toEqual([{ start: 0, end: text.length, replacement }])
  })

  it.each([
    '',
    '0px 9.99px -9px .5px',
    '1e999px',
    'width16px --16px .token16px 中16px',
    '16px-wide 16px2 16px_name',
    '16rem 16em 16%',
    '"16px" \'32px\' /* 48px */',
    'url(16px.png) URL("32px")',
    '/* unclosed 16px',
    '"unclosed 16px',
    'url(unclosed 16px',
    '\\16px',
  ])('ignores %j', (text) => {
    expect(findPxDimensions(text)).toEqual([])
  })

  it('finds consecutive dimensions after skipped constructs with original offsets', () => {
    const text = '/* 80px */ "32px" url(a\\)16px) \\48px 16px -32px'
    const start = text.lastIndexOf('16px')
    expect(findPxDimensions(text)).toEqual([
      { start, end: start + 4, replacement: '1rem' },
      { start: start + 5, end: text.length, replacement: '-2rem' },
    ])
  })

  it('resets the scanner between calls', () => {
    expect(findPxDimensions('16px')).toEqual([{ start: 0, end: 4, replacement: '1rem' }])
    expect(findPxDimensions('32px')).toEqual([{ start: 0, end: 4, replacement: '2rem' }])
  })
})

describe('px-to-rem', () => {
  const linter = new Linter()
  const config = {
    languageOptions: { parser: textParser },
    plugins: { noisefan: { rules: { 'px-to-rem': pxToRem } } },
    rules: { 'noisefan/px-to-rem': 'error' as const },
  }

  it('reports the precise location and fix for each dimension', () => {
    const text = '/* 🍎 32px */\r\n.box { width: 16px; margin: -32px }'
    const first = text.lastIndexOf('16px')
    const second = text.lastIndexOf('-32px')
    expect(linter.verify(text, config)).toMatchObject([
      {
        ruleId: 'noisefan/px-to-rem',
        line: 2,
        column: 15,
        endColumn: 19,
        fix: { range: [first, first + 4], text: '1rem' },
      },
      {
        ruleId: 'noisefan/px-to-rem',
        line: 2,
        column: 29,
        endColumn: 34,
        fix: { range: [second, second + 5], text: '-2rem' },
      },
    ])
  })
})
