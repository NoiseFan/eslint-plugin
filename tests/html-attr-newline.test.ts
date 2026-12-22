import type { AST } from 'vue-eslint-parser'
import type { AttributeGap } from '@/types'
import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import * as vueParser from 'vue-eslint-parser'
import { getChildIndent, getInterpolationGaps, getObjectWhitespaceGaps, getStartTagGaps, getTagIndent, htmlAttrNewline } from '@/rules/html-attr-newline'

function parseTag(text: string, name = 'div'): AST.VStartTag {
  const { ast } = vueParser.parseForESLint(text, { filePath: 'example.vue' })
  const template = ast.templateBody
  if (!template)
    throw new Error('Expected a template body')

  // Find the tag in the real Vue AST, including nested elements.
  const queue: AST.VElement[] = [template]
  while (queue.length) {
    const element = queue.shift()!
    if (element.name === name)
      return element.startTag
    queue.push(...element.children.filter(child => child.type === 'VElement'))
  }
  throw new Error(`Missing <${name}> tag`)
}

function getObjectExpression(text: string): AST.ESLintObjectExpression {
  const attribute = parseTag(text).attributes[0]
  if (!attribute?.directive || attribute.value?.expression?.type !== 'ObjectExpression')
    throw new Error('Expected an object expression')
  return attribute.value.expression
}

function getReplacements(text: string, gaps: AttributeGap[]): Array<[string, string]> {
  return gaps.map(({ range, replacement }) => [text.slice(...range), replacement])
}

describe('getChildIndent', () => {
  it.each([
    ['', '  '],
    ['  ', '    '],
    ['\t', '\t\t'],
    [' \t', ' \t\t'],
  ])('adds one indentation level to %j', (indent, expected) => {
    expect(getChildIndent(indent)).toBe(expected)
  })
})

describe('getTagIndent', () => {
  it.each([
    ['<template><div /></template>', ''],
    ['<template>\n  <div />\n</template>', '  '],
    ['<template>\r\n\t<div />\r\n</template>', '\t'],
    ['<template>\n  <span><div /></span>\n</template>', '  '],
  ])('reads the leading indentation in %j', (text, expected) => {
    expect(getTagIndent(text, parseTag(text))).toBe(expected)
  })
})

describe('getStartTagGaps', () => {
  it('returns ranges for attributes and the closing bracket', () => {
    const text = '<template><div a b c></div></template>'
    const tag = parseTag(text)
    expect(getStartTagGaps(text, tag, '', '\n')).toEqual([
      { range: [14, 15], replacement: '\n  ' },
      { range: [16, 17], replacement: '\n  ' },
      { range: [18, 19], replacement: '\n  ' },
      { range: [20, 20], replacement: '\n' },
    ])
  })

  it('preserves existing line breaks and uses CRLF and tab indentation for new ones', () => {
    const text = '<template>\r\n\t<div\r\n\t\ta b c />\r\n</template>'
    expect(getReplacements(text, getStartTagGaps(text, parseTag(text), '\t', '\r\n'))).toEqual([
      [' ', '\r\n\t\t'],
      [' ', '\r\n\t\t'],
      [' ', '\r\n\t'],
    ])
  })

  it('returns no gaps for an already formatted tag', () => {
    const text = '<template>\n  <div\n    a\n    b\n    c\n  />\n</template>'
    expect(getStartTagGaps(text, parseTag(text), '  ', '\n')).toEqual([])
  })

  it('includes only object expression separators requiring normalization', () => {
    const text = '<template>\n  <div\n    :data="{ a: 1,\n b: 2 }"\n    :id="id"\n    title="literal"\n  />\n</template>'
    expect(getReplacements(text, getStartTagGaps(text, parseTag(text), '  ', '\n'))).toEqual([
      [',\n ', ', '],
    ])
  })
})

describe('getObjectWhitespaceGaps', () => {
  it('normalizes multiline whitespace around properties and commas', () => {
    const text = '<template><div :data="{\n a: 1,\n b: 2,\n }" /></template>'
    const expression = getObjectExpression(text)
    expect(getReplacements(text, getObjectWhitespaceGaps(text, expression))).toEqual([
      ['\n ', ' '],
      [',\n ', ', '],
      [',\n ', ', '],
    ])
  })

  it('handles empty multiline objects', () => {
    const text = '<template><div :data="{\n }" /></template>'
    expect(getReplacements(text, getObjectWhitespaceGaps(text, getObjectExpression(text)))).toEqual([
      ['\n ', ' '],
    ])
  })

  it.each([
    '<template><div :data="{ a: 1, b: 2 }" /></template>',
    '<template><div :data="{ a: 1, /* keep */\n b: 2 }" /></template>',
    '<template><div :data="{ a: {\n b: 2 } }" /></template>',
  ])('preserves inline separators, comments and nested expressions in %j', (text) => {
    expect(getObjectWhitespaceGaps(text, getObjectExpression(text))).toEqual([])
  })
})

describe('getInterpolationGaps', () => {
  it('adds gaps before and after a standalone interpolation', () => {
    const text = '<template><div>{{ value }}</div></template>'
    expect(getInterpolationGaps(text, parseTag(text), '  ', '\n')).toEqual([
      { range: [15, 15], replacement: '\n    ' },
      { range: [26, 26], replacement: '\n  ' },
    ])
  })

  it('retains an existing line break and adds only the missing one', () => {
    const text = '<template><div>\r\n\t{{ value }} </div></template>'
    expect(getReplacements(text, getInterpolationGaps(text, parseTag(text), '\t', '\r\n'))).toEqual([
      [' ', '\r\n\t'],
    ])
  })

  it.each([
    '<template><div /></template>',
    '<template><div></div></template>',
    '<template><div>hello {{ value }}</div></template>',
    '<template><div>{{ a }}{{ b }}</div></template>',
    '<template><div><span /></div></template>',
    '<template><pre><div>{{ value }}</div></pre></template>',
    '<template><div>\n  {{ value }}\n</div></template>',
  ])('preserves existing or unsupported content in %j', (text) => {
    expect(getInterpolationGaps(text, parseTag(text), '', '\n')).toEqual([])
  })

  it('preserves interpolation inside the pre element itself', () => {
    const text = '<template><pre>{{ value }}</pre></template>'
    expect(getInterpolationGaps(text, parseTag(text, 'pre'), '', '\n')).toEqual([])
  })
})

describe('html-attribute-newline', () => {
  const linter = new Linter()
  const config = {
    files: ['**/*.vue'],
    languageOptions: { parser: vueParser },
    plugins: { noisefan: { rules: { 'html-attribute-newline': htmlAttrNewline } } },
    rules: { 'noisefan/html-attribute-newline': 'error' as const },
  }

  it('uses CRLF consistently when fixing attributes and standalone interpolations', () => {
    const text = '<template>\r\n\t<div a b c>{{ value }}</div>\r\n</template>'
    expect(linter.verifyAndFix(text, config, { filename: 'example.vue' })).toEqual({
      fixed: true,
      messages: [],
      output: '<template>\r\n\t<div\r\n\t\ta\r\n\t\tb\r\n\t\tc\r\n\t>\r\n\t\t{{ value }}\r\n\t</div>\r\n</template>',
    })
  })
})
