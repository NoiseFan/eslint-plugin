import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { htmlTagNewline } from '@/rules/html-tag-newline'
import { textParser } from '@/text-parser'

const linter = new Linter()
const config = {
  languageOptions: { parser: textParser },
  plugins: { noisefan: { rules: { 'html-tag-newline': htmlTagNewline } } },
  rules: { 'noisefan/html-tag-newline': 'error' as const },
}

describe('html-tag-newline', () => {
  it.each([
    [['<div></div>', '<span />'].join(''), '<div></div>\n<span />'],
    ['<div></div> \t<span a="1">', '<div></div>\n<span a="1">'],
    [['<ui:tag></ui:tag>', '<my-tag></my-tag>'].join(''), '<ui:tag></ui:tag>\n<my-tag></my-tag>'],
    [['<a></a>', '<b></b>', '<c></c>'].join(''), '<a></a>\n<b></b>\n<c></c>'],
  ])('fixes adjacent tags in %j', (code, output) => {
    expect(linter.verifyAndFix(code, config)).toEqual({ fixed: true, messages: [], output })
  })

  it.each([
    '',
    '<div><span></span></div>',
    '<div></div>\n<span />',
    '<div></div>\r\n<span />',
    '<div></div><!-- comment --><span />',
    '<div></div>text<span />',
  ])('leaves %j unchanged', (code) => {
    expect(linter.verify(code, config)).toEqual([])
  })
})
