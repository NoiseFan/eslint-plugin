import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { objectExpressionNewline } from '@/rules/object-expression-newline'

const linter = new Linter()
const config = {
  plugins: { noisefan: { rules: { 'object-expression-newline': objectExpressionNewline } } },
  rules: { 'noisefan/object-expression-newline': 'error' as const },
}

const object = `{a: '${'x'.repeat(115)}', b: 2, c: 3, d: 4}`

describe('object-expression-newline', () => {
  it('accepts an object of exactly 140 characters', () => {
    expect(object).toHaveLength(140)
    expect(linter.verify(`const value = ${object}`, config)).toEqual([])
  })

  it('inserts a line break for a four-property object of 141 characters', () => {
    const source = `const value = ${object.replace('x', 'xx')}`
    expect(linter.verify(source, config)).toMatchObject([{
      ruleId: 'noisefan/object-expression-newline',
      fix: { range: [15, 15], text: '\n' },
    }])
    expect(linter.verifyAndFix(source, config)).toEqual({
      fixed: true,
      messages: [],
      output: source.replace('{', '{\n'),
    })
  })

  it('accepts a long object with only three properties', () => {
    const source = `const value = {a: '${'x'.repeat(150)}', b: 2, c: 3}`
    expect(linter.verify(source, config)).toEqual([])
  })

  it.each(['\n', '\r\n', ' /* keep */\n'])('accepts a long object with an existing line break %j', (gap) => {
    const source = `const value = ${object.replace('x', 'xx').replace('{', `{${gap}`)}`
    expect(linter.verify(source, config)).toEqual([])
  })
})
