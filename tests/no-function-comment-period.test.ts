import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'
import { findPeriodOffsets } from '@/rules/no-function-comment-period'
import noisefan from '../src'

describe('findPeriodOffsets', () => {
  it.each([
    ['* 说明。  ', [4]],
    ['* Run.\t', [5]],
    ['* 等待...', []],
    ['* 继续……', []],
    ['* Really?', []],
    ['* See v1.2', []],
    ['*\n *\n ', []],
  ] as const)('finds only a final period in %j', (value, offsets) => {
    expect(findPeriodOffsets(value)).toEqual(offsets)
  })

  it('checks the last line of each description and keeps original UTF-16 offsets', () => {
    const value = '*\r\n * First.\r\n * 🍎 说明。  \r\n *\r\n * @param x First.\r\n *   Last.\t\r\n '
    expect(findPeriodOffsets(value)).toEqual([value.indexOf('。'), value.lastIndexOf('.')])
  })

  it('skips example code and resumes at the next tag', () => {
    const value = '* @example\n * // Example.\n * @returns 结果。'
    expect(findPeriodOffsets(value)).toEqual([value.indexOf('。')])
  })
})

describe('no-function-comment-period', () => {
  const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: noisefan.configs.all })

  it('reports and removes just the punctuation in CRLF comments', async () => {
    const source = '/**\r\n * 说明。  \r\n * @returns OK.\t\r\n */\r\nexport default function run() {}'
    const [result] = await eslint.lintText(source)
    expect(result.messages).toMatchObject([
      { ruleId: 'noisefan/no-function-comment-period', line: 2, column: 6, endColumn: 7, fix: { range: [10, 11], text: '' } },
      { ruleId: 'noisefan/no-function-comment-period', line: 3, column: 15, endColumn: 16, fix: { range: [29, 30], text: '' } },
    ])
  })

  it.each([
    'function run() {}',
    'export default () => 1',
    'export const run = function () {}',
    'const obj = { /** Run. */ run: () => 1 }',
    'class Worker { /** Run. */ run = () => 1 }',
    'class Worker { /** Run. */ static async run() {} }',
  ])('associates JSDoc with %s', async (code) => {
    const source = code.includes('/**') ? code : `/** Run. */\n${code}`
    const [result] = await eslint.lintText(source)
    expect(result.messages).toMatchObject([{ fix: { range: [source.indexOf('.'), source.indexOf('.') + 1], text: '' } }])
  })

  it.each([
    '/** Not a function. */\nconst value = wrap(() => 1)',
    '/** Describes the value. */\nconst value = 1, run = () => 2',
    '/** A class. */\nclass Worker { run() {} }',
    '/** Detached. */\n\nfunction run() {}',
    'const x = 1 /** Trailing. */\nfunction run() {}',
    '/** Earlier. */\n// A nearer comment.\nfunction run() {}',
  ])('ignores unrelated comments in %s', async (source) => {
    const [result] = await eslint.lintText(source)
    expect(result.messages).toEqual([])
  })
})
