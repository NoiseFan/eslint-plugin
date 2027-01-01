import type { Rule as ESLintRule } from 'eslint'
import type { Identifier } from 'estree'
import * as tsParser from '@typescript-eslint/parser'
import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import {
  getComponentApis,
  getOuterExpression,
  getRestrictedCallee,
  getRestrictedCalls,
  getStaticMemberName,
  getStaticString,
  isExpressionWrapper,
  isSupportedSpecifier,
  noVitestComponentTest,
} from '@/rules/no-vitest-component-test'

const linter = new Linter()

function parseImport(code: string) {
  expect(linter.verify(code, {
    files: ['**/*.tsx'],
    languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
  }, { filename: 'sample.tsx' })).toEqual([])
  const source = linter.getSourceCode()
  const [declaration] = source.ast.body
  if (declaration.type !== 'ImportDeclaration')
    throw new Error('Expected a static import')
  return { source, declaration }
}

describe('getComponentApis', () => {
  it.each([
    ['@vue/test-utils', ['mount', 'shallowMount']],
    ['@testing-library/vue', ['render']],
    ['vitest-browser-vue', ['render']],
    ['vitest-browser-vue/pure', ['render']],
    ['vitest-browser-vue/other', undefined],
    ['./test-utils', undefined],
  ] as const)('looks up the exact module %s', (module, expected) => {
    const { declaration } = parseImport(`import * as api from '${module}'`)
    expect(getComponentApis(declaration)).toEqual(expected)
  })

  it('ignores a non-string source supplied by a parser', () => {
    const { declaration } = parseImport('import "example"')
    expect(getComponentApis({ ...declaration, source: { type: 'Literal', value: 42 } })).toBeUndefined()
  })

  it('skips type-only declarations', () => {
    const { declaration } = parseImport('import type { mount } from \'@vue/test-utils\'')
    expect(getComponentApis(declaration)).toBeUndefined()
  })
})

describe('isSupportedSpecifier', () => {
  it.each([
    ['{ mount as setup }', true],
    ['* as utils', true],
    ['utils', false],
    ['{ type mount }', false],
  ] as const)('checks %s independently of the declaration', (specifier, expected) => {
    const { declaration } = parseImport(`import ${specifier} from '@vue/test-utils'`)
    expect(isSupportedSpecifier(declaration.specifiers[0])).toBe(expected)
  })
})

describe('getStaticString', () => {
  it.each([
    ['"mount"', 'mount'],
    ['`m\\u006funt`', 'mount'],
    ['``', ''],
    [`\`mount\${suffix}\``, undefined],
    ['method', undefined],
    ['42', undefined],
    ['tag`\\unicode`', undefined],
  ])('reads %s without evaluating expressions', (code, expected) => {
    expect(linter.verify(code, {})).toEqual([])
    const [statement] = linter.getSourceCode().ast.body
    if (statement.type !== 'ExpressionStatement')
      throw new Error('Expected an expression')
    const { expression } = statement
    expect(getStaticString(expression.type === 'TaggedTemplateExpression' ? expression.quasi : expression)).toBe(expected)
  })
})

describe('isExpressionWrapper', () => {
  it.each([
    ['mount!', true],
    ['mount as Mount', true],
    ['<Mount>mount', true],
    ['mount satisfies Mount', true],
    ['mount<Props>', true],
    ['utils?.mount', true],
    ['utils.mount', false],
    ['mount(Component)', false],
    ['() => mount', false],
  ] as const)('classifies %s', (code, expected) => {
    expect(linter.verify(code, { languageOptions: { parser: tsParser } })).toEqual([])
    const [statement] = linter.getSourceCode().ast.body
    if (statement.type !== 'ExpressionStatement')
      throw new Error('Expected an expression')
    expect(isExpressionWrapper(statement.expression)).toBe(expected)
  })
})

describe('getOuterExpression', () => {
  it.each([
    ['mount(Component)', 'mount'],
    ['(mount as Mount)!(Component)', '(mount as Mount)!'],
    ['consume(mount!)', 'mount!'],
    ['(mount || fallback)(Component)', 'mount'],
  ] as const)('stops at the outermost wrapper in %s', (code, expected) => {
    expect(linter.verify(code, { languageOptions: { parser: tsParser } })).toEqual([])
    const source = linter.getSourceCode()
    const node = source.getNodeByRangeIndex(code.indexOf('mount')) as Identifier & ESLintRule.NodeParentExtension
    expect(source.getText(getOuterExpression(node))).toBe(expected)
  })
})

describe('getStaticMemberName', () => {
  it('skips private members even when their name matches', () => {
    const code = 'class Example { #mount() {} run() { this.#mount() } }'
    expect(linter.verify(code, {})).toEqual([])
    const member = linter.getSourceCode().getNodeByRangeIndex(code.indexOf('.'))
    if (member?.type !== 'MemberExpression')
      throw new Error('Expected a private member')
    expect(getStaticMemberName(member)).toBeUndefined()
  })

  it.each([
    ['utils.mount', 'mount'],
    ['utils[`m\\u006funt`]', 'mount'],
    ['utils["mount" as const]', 'mount'],
    ['utils[method]', undefined],
    [`utils[\`mount\${suffix}\`]`, undefined],
  ])('reads the static key of %s', (code, expected) => {
    expect(linter.verify(code, { languageOptions: { parser: tsParser } })).toEqual([])
    const [statement] = linter.getSourceCode().ast.body
    if (statement.type !== 'ExpressionStatement' || statement.expression.type !== 'MemberExpression')
      throw new Error('Expected a member expression')
    expect(getStaticMemberName(statement.expression)).toBe(expected)
  })
})

describe('getRestrictedCallee', () => {
  it.each([
    ['{ mount as setup }', 'setup(Component)', 'setup'],
    ['{ "mount" as setup }', 'setup(Component)', 'setup'],
    ['{ flushPromises }', 'flushPromises()', undefined],
    ['* as utils', 'utils.shallowMount(Component)', 'utils.shallowMount'],
    ['* as utils', 'utils["mount"](Component)', 'utils["mount"]'],
    ['* as utils', 'utils[`mount`](Component)', 'utils[`mount`]'],
    ['* as utils', `utils[\`mount\${suffix}\`](Component)`, undefined],
    ['* as utils', 'utils[method](Component)', undefined],
    ['* as utils', 'utils[1](Component)', undefined],
    ['* as utils', 'utils.flushPromises()', undefined],
    ['* as utils', 'consume(utils)', undefined],
    ['* as utils', 'other[utils]()', undefined],
  ])('finds the restricted callee for %s in %s', (imports, expression, expected) => {
    const code = `import ${imports} from '@vue/test-utils'\n${expression}`
    const { source: sourceCode, declaration } = parseImport(code)
    const [specifier] = declaration.specifiers
    if (specifier.type === 'ImportDefaultSpecifier')
      throw new Error('Expected a named or namespace import')

    const [binding] = sourceCode.getDeclaredVariables(specifier)
    const reference = binding.references[0].identifier as Identifier & ESLintRule.NodeParentExtension
    const callee = getRestrictedCallee(reference, specifier, ['mount', 'shallowMount'])
    expect(callee && sourceCode.getText(callee)).toBe(expected)
  })
})

describe('getRestrictedCalls', () => {
  it.each([
    ['Mount(A); consume(Mount); Mount!(B)', ['Mount(A)', 'Mount!(B)']],
    ['const component = <Mount />; Mount(A)', ['Mount(A)']],
    ['function run(Mount: Function) { Mount(A) }', []],
    ['const alias = Mount; alias(A)', []],
    ['type Factory = typeof Mount', []],
  ] as const)('selects only direct calls in %s', (code, expected) => {
    const { source, declaration } = parseImport(`import { mount as Mount } from '@vue/test-utils'\n${code}`)
    const [specifier] = declaration.specifiers
    if (specifier.type !== 'ImportSpecifier')
      throw new Error('Expected a named import')
    const [binding] = source.getDeclaredVariables(specifier)
    const calls = getRestrictedCalls(binding, specifier, ['mount'])
    expect(Array.from(calls, call => source.getText(call))).toEqual(expected)
  })

  it('returns no calls when the parser supplies no binding', () => {
    const { declaration } = parseImport('import * as utils from \'@vue/test-utils\'')
    const [specifier] = declaration.specifiers
    if (specifier.type !== 'ImportNamespaceSpecifier')
      throw new Error('Expected a namespace import')
    expect([...getRestrictedCalls(undefined, specifier, ['mount'])]).toEqual([])
  })
})

describe('noVitestComponentTest', () => {
  const config = {
    languageOptions: { parser: tsParser },
    plugins: { noisefan: { rules: { 'no-vitest-component-test': noVitestComponentTest } } },
    rules: { 'noisefan/no-vitest-component-test': 'error' },
  } as const

  const imports = `import { mount } from '@vue/test-utils'
import * as utils from '@vue/test-utils'
`

  it.each([
    'mount!(Component)',
    '(mount as any)(Component)',
    '(<Mount>mount)(Component)',
    '(mount satisfies Mount)(Component)',
    '(mount<Props>)(Component)',
    '(utils as Utils).mount!(Component)',
    '(utils?.mount)(Component)',
    'utils[`mount`](Component)',
    'utils[\'mount\' as const](Component)',
    '(utils![`shallowMount`] as Mount)!?.(Component)',
  ])('reports the direct call %s once without a fix', (expression) => {
    const messages = linter.verify(imports + expression, config)
    expect(messages).toMatchObject([{
      ruleId: 'noisefan/no-vitest-component-test',
      messageId: 'useE2e',
      line: 3,
      column: 1,
      endLine: 3,
      endColumn: expression.length + 1,
    }])
    expect(messages[0].fix).toBeUndefined()
  })

  it.each([
    'consume(mount!)',
    `utils[\`mount\${suffix}\`](Component)`,
    'utils[method as "mount"](Component)',
    'utils[`flushPromises`]()',
    'const alias = mount!; alias(Component)',
    'function run(mount: Mount) { mount!(Component) }',
    '(other as typeof mount)(Component)',
  ])('skips %s', (expression) => {
    expect(linter.verify(imports + expression, config)).toEqual([])
  })
})
