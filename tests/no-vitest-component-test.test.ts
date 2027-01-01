import type { Rule as ESLintRule } from 'eslint'
import type { Identifier } from 'estree'
import * as tsParser from '@typescript-eslint/parser'
import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { getOuterExpression, getRestrictedCallee, getStaticMemberName, isExpressionWrapper, noVitestComponentTest } from '@/rules/no-vitest-component-test'

const linter = new Linter()

describe('isExpressionWrapper and getOuterExpression', () => {
  it.each([
    ['mount(Component)', 'mount', false],
    ['(mount as Mount)!(Component)', '(mount as Mount)!', true],
    ['consume(mount!)', 'mount!', true],
    ['(mount || fallback)(Component)', 'mount', false],
  ] as const)('stops at the outermost wrapper in %s', (code, expected, wrapped) => {
    expect(linter.verify(code, { languageOptions: { parser: tsParser } })).toEqual([])
    const source = linter.getSourceCode()
    const node = source.getNodeByRangeIndex(code.indexOf('mount')) as Identifier & ESLintRule.NodeParentExtension
    expect(isExpressionWrapper(node.parent)).toBe(wrapped)
    expect(source.getText(getOuterExpression(node))).toBe(expected)
  })
})

describe('getStaticMemberName', () => {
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
    expect(linter.verify(code, {})).toEqual([])

    const sourceCode = linter.getSourceCode()
    const [declaration] = sourceCode.ast.body
    if (declaration.type !== 'ImportDeclaration')
      throw new Error('Expected a static import')

    const [specifier] = declaration.specifiers
    if (specifier.type === 'ImportDefaultSpecifier')
      throw new Error('Expected a named or namespace import')

    const [binding] = sourceCode.getDeclaredVariables(specifier)
    const reference = binding.references[0].identifier as Identifier & ESLintRule.NodeParentExtension
    const callee = getRestrictedCallee(reference, specifier, ['mount', 'shallowMount'])
    expect(callee && sourceCode.getText(callee)).toBe(expected)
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
