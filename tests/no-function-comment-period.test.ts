import type { Rule, SourceCode } from 'eslint'
import { ESLint, Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { findPeriodOffsets, getCommentOwner, getFunctionJSDoc, getJSDocTag, getTrailingPeriodOffset } from '@/rules/no-function-comment-period'
import noisefan from '../src'

describe('getJSDocTag', () => {
  it.each([
    ['@param {string} name', 'param'],
    ['@returns', 'returns'],
    ['@custom-tag\tvalue', 'custom-tag'],
    ['@Component()', undefined],
    ['@object.method', undefined],
    ['Contact @user', undefined],
  ])('reads a complete tag at the start of %j', (content, tag) => {
    expect(getJSDocTag(content)).toBe(tag)
  })

  it('distinguishes bare decorators from tags with descriptions in examples', () => {
    expect(getJSDocTag('@sealed  ', true)).toBeUndefined()
    expect(getJSDocTag('@returns', true)).toBe('returns')
    expect(getJSDocTag('@custom Result.', true)).toBe('custom')
  })
})

describe('getTrailingPeriodOffset', () => {
  it.each([
    [' * 🍎。  ', 5],
    ['Run.\t', 3],
    ['First. Second', undefined],
    ['Loading...', undefined],
    ['', undefined],
  ] as const)('locates the final period in %j', (line, offset) => {
    expect(getTrailingPeriodOffset(line)).toBe(offset)
  })
})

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

  it.each(['@Component()', '@sealed', '  @sealed', '  @custom Code.'])('keeps %s and trailing comments inside examples', (decorator) => {
    const value = `* Run.\n * @example\n * ${decorator}\n *   class App {}\n *   // Keep.\n * @returns OK.`
    expect(findPeriodOffsets(value)).toEqual([value.indexOf('.'), value.lastIndexOf('.')])
  })

  it('resumes after an example when the return description starts on the next line', () => {
    const value = '* @example\n * // Keep.\n * @returns\n *   Result.'
    expect(findPeriodOffsets(value)).toEqual([value.lastIndexOf('.')])
  })

  it.each(['file', 'fileoverview', 'overview', 'license', 'copyright'])('preserves @%s blocks', (tag) => {
    expect(findPeriodOffsets(`* @${tag} Worker.\n * @author A.`)).toEqual([])
  })
})

function inspectFunctions<T>(code: string, inspect: (sourceCode: SourceCode, node: Rule.Node) => T): T[] {
  const results: T[] = []
  const rule: Rule.RuleModule = {
    create(context) {
      function capture(node: Rule.Node): void {
        results.push(inspect(context.sourceCode, node))
      }
      return {
        FunctionDeclaration: capture,
        FunctionExpression: capture,
        ArrowFunctionExpression: capture,
      }
    },
  }
  const linter = new Linter()
  expect(linter.verify(code, {
    plugins: { test: { rules: { inspect: rule } } },
    rules: { 'test/inspect': 'error' },
  })).toEqual([])
  return results
}

describe('getCommentOwner', () => {
  it.each([
    ['function run() {}', 'FunctionDeclaration', 'function run() {}'],
    ['export function run() {}', 'ExportNamedDeclaration', 'export function run() {}'],
    ['export default function run() {}', 'ExportDefaultDeclaration', 'export default function run() {}'],
    ['const run = () => 1', 'VariableDeclaration', 'const run = () => 1'],
    ['export const run = () => 1', 'ExportNamedDeclaration', 'export const run = () => 1'],
    ['const run = function () {}', 'VariableDeclaration', 'const run = function () {}'],
    ['const value = 1, run = () => 2', 'ArrowFunctionExpression', '() => 2'],
    ['export default () => 1', 'ExportDefaultDeclaration', 'export default () => 1'],
    ['const obj = { run() {} }', 'Property', 'run() {}'],
    ['const obj = { run: () => 1 }', 'Property', 'run: () => 1'],
    ['class Worker { static run() {} }', 'MethodDefinition', 'static run() {}'],
    ['class Worker { run = () => 1 }', 'PropertyDefinition', 'run = () => 1'],
    ['wrap(() => 1)', 'ArrowFunctionExpression', '() => 1'],
  ])('finds the owner of the function in %s', (code, type, text) => {
    const owners = inspectFunctions(code, (sourceCode, node) => {
      const owner = getCommentOwner(node)
      return { type: owner.type, text: sourceCode.getText(owner) }
    })
    expect(owners).toEqual([{ type, text }])
  })
})

describe('getFunctionJSDoc', () => {
  it.each([
    '/** Run. */\nexport const run = () => 1',
    '/** Outer. */\nconst run = /** Run. */ () => 1',
    'const obj = { run: /** Run. */\n  () => 1 }',
    'class Worker { /** Run. */\n  run() {} }',
  ])('returns the nearest JSDoc and its raw value offset for %s', (code) => {
    expect(inspectFunctions(code, getFunctionJSDoc)).toEqual([
      { value: '* Run. ', start: code.indexOf('* Run.') },
    ])
  })

  it.each([
    'const n = 1 /** Trailing. */\nfunction run() {}',
    '/** Detached. */\n\nfunction run() {}',
    '/** Earlier. */\n// Closer.\nfunction run() {}',
    '/* Ordinary. */ function run() {}',
    'class Worker { run /** Parameters. */ () {} }',
    'const api = { run /** Parameters. */ () {} }',
    'const api = { get value /** Parameters. */ () {} }',
  ])('rejects unrelated comments for %s', (code) => {
    expect(inspectFunctions(code, getFunctionJSDoc)).toEqual([undefined])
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
    'const run = /** Run. */ () => 1',
    'const run = /** Run. */\n  function () {}',
    'const obj = { /** Run. */\n  run() {} }',
    'class Worker { /** Run. */\n  run() {} }',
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
