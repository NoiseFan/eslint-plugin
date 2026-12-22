import * as tsParser from '@typescript-eslint/parser'
import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import {
  getAndOperand,
  getInPropertyReference,
  getStaticKey,
  getStaticPath,
  getStringLiteral,
  getTypeofPropertyReference,
  isSameProperty,
  noInTypeof,
  unwrapTypeSyntax,
} from '@/rules/no-in-typeof'

function parseExpression(code: string) {
  const linter = new Linter()
  expect(linter.verify(code, { languageOptions: { parser: tsParser } })).toEqual([])
  const statement = linter.getSourceCode().ast.body[0]
  if (statement.type !== 'ExpressionStatement')
    throw new Error(`Expected an expression: ${code}`)
  return statement.expression
}

describe('no-in-typeof AST helpers', () => {
  it.each(['user', 'user!', '(<User>user)!', '(user as User)!', 'user satisfies User'])('unwraps %s', (code) => {
    expect(unwrapTypeSyntax(parseExpression(code))).toMatchObject({ type: 'Identifier', name: 'user' })
  })

  it.each([
    ['0', '0'],
    ['"00"', '00'],
    ['"name" as const', 'name'],
    ['key!', undefined],
  ] as const)('reads the static property key of %s', (code, expected) => {
    expect(getStaticKey(parseExpression(code))).toBe(expected)
  })

  it('reads string literals only', () => {
    expect(getStringLiteral(parseExpression('\'status\''))).toBe('status')
    expect(getStringLiteral({ type: 'StringLiteral', value: 'status' })).toBe('status')
    expect(getStringLiteral(parseExpression('status'))).toBeUndefined()
    expect(getStringLiteral(parseExpression('1'))).toBeUndefined()
  })

  it.each([
    ['response.status', ['response', 'status']],
    ['this.data["user"].name', ['this', 'data', 'user', 'name']],
    ['rows[0].status', ['rows', '0', 'status']],
    ['(data!.user as User)!.name', ['data', 'user', 'name']],
    ['(<User>data.user).name', ['data', 'user', 'name']],
    ['(getData() as Data).user', undefined],
    ['data[key!]', undefined],
    ['data["a.b"]', ['data', 'a.b']],
    ['data[key]', undefined],
    ['getData().user', undefined],
  ] as const)('extracts the static path of %s', (code, expected) => {
    expect(getStaticPath(parseExpression(code))).toEqual(expected)
  })

  it.each([
    ['"name" in data.user', ['data', 'user', 'name']],
    ['0 in rows', ['rows', '0']],
    ['"0" in rows', ['rows', '0']],
    ['key in data', undefined],
    ['"name" in getData()', undefined],
    ['data === other', undefined],
  ] as const)('extracts the in reference of %s', (code, expected) => {
    expect(getInPropertyReference(parseExpression(code))).toEqual(expected)
  })

  it.each([
    ['typeof data.name === "string"', ['data', 'name']],
    ['typeof data.name! === "string"', ['data', 'name']],
    ['(typeof data.name as string) === ("string" as const)', ['data', 'name']],
    ['typeof data.name === 0', undefined],
    ['"undefined" !== typeof data["name"]', ['data', 'name']],
    ['typeof data.name == "string"', undefined],
    ['typeof data.name === expected', undefined],
    ['typeof data === "object"', undefined],
    ['!data.name === "string"', undefined],
    ['data.name === "string"', undefined],
    ['ready', undefined],
  ] as const)('extracts the typeof reference of %s', (code, expected) => {
    expect(getTypeofPropertyReference(parseExpression(code))).toEqual(expected)
  })

  it('compares whole paths segment by segment', () => {
    expect(isSameProperty(['data', 'name'], ['data', 'name'])).toBe(true)
    expect(isSameProperty(['data', 'name'], ['data', 'user', 'name'])).toBe(false)
    expect(isSameProperty(['data', 'name'], ['other', 'name'])).toBe(false)
  })

  it('finds the first and last operands without crossing ||', () => {
    const expression = parseExpression('a && b && (c || d)')
    expect(getAndOperand(expression, 'left')).toMatchObject({ type: 'Identifier', name: 'a' })
    expect(getAndOperand(expression, 'right')).toMatchObject({ type: 'LogicalExpression', operator: '||' })
  })
})

describe('no-in-typeof reports', () => {
  function lint(code: string) {
    return new Linter().verify(code, {
      plugins: { noisefan: { rules: { 'no-in-typeof': noInTypeof } } },
      rules: { 'noisefan/no-in-typeof': 'error' },
    })
  }

  it.each([
    '"x" in getObj() && typeof getObj().x === "number"',
    '"x" in data[key] && typeof data[key].x === "number"',
    '"x" in data["a.b"] && typeof data.a.b.x === "number"',
    '"x" in obj && update(obj) && typeof obj.x === "number"',
    '("x" in obj || ready) && typeof obj.x === "number"',
    '"x" in obj && typeof obj.y === "number"',
    '0 in rows && typeof rows[1] === "number"',
    '"00" in rows && typeof rows[0] === "number"',
    'typeof obj.x === "number" && "x" in obj',
  ])('ignores %s', (code) => {
    expect(lint(code)).toEqual([])
  })

  it('reports each adjacent pair once and highlights only the matching conditions', () => {
    const first = '"x" in obj && typeof obj.x === "number"'
    const second = '"y" in obj && "undefined" !== typeof obj.y'
    const code = `ready && ${first} && (${second} && done)`
    const messages = lint(code)
    expect(messages.map(({ column, endColumn }) => code.slice(column - 1, endColumn! - 1)))
      .toEqual([first, second])
  })

  it('keeps matching properties on a fixed array element', () => {
    expect(lint('"status" in rows[0] && typeof rows[0].status === "number"'))
      .toMatchObject([{ ruleId: 'noisefan/no-in-typeof' }])
  })

  it.each(['0 in rows && typeof rows["0"] === "number"', '"0" in rows && typeof rows[0] === "number"'])('normalizes numeric keys in %s', (code) => {
    expect(lint(code)).toMatchObject([{ ruleId: 'noisefan/no-in-typeof' }])
  })
})
