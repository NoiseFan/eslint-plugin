import type { Rule as ESLintRule, Scope } from 'eslint'
import type { CallExpression, Expression, Identifier, ImportDeclaration, ImportNamespaceSpecifier, ImportSpecifier, MemberExpression, Node } from 'estree'

type SupportedSpecifier = ImportSpecifier | ImportNamespaceSpecifier

const componentApis = new Map<string, readonly string[]>([
  ['@vue/test-utils', ['mount', 'shallowMount']],
  ['@testing-library/vue', ['render']],
  ['vitest-browser-vue', ['render']],
  ['vitest-browser-vue/pure', ['render']],
])

const expressionWrappers = new Set([
  'ChainExpression',
  'TSAsExpression',
  'TSInstantiationExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
])

export function getComponentApis(node: ImportDeclaration): readonly string[] | undefined {
  if ('importKind' in node && node.importKind === 'type')
    return

  if (typeof node.source.value === 'string')
    return componentApis.get(node.source.value)
}

export function isSupportedSpecifier(specifier: ImportDeclaration['specifiers'][number]): specifier is SupportedSpecifier {
  return specifier.type !== 'ImportDefaultSpecifier'
    && !('importKind' in specifier && specifier.importKind === 'type')
}

export function isExpressionWrapper(node: Node): node is Node & { expression: Expression } {
  return expressionWrappers.has(node.type)
}

export function getOuterExpression(node: ESLintRule.Node): ESLintRule.Node {
  while (node.parent && isExpressionWrapper(node.parent) && node.parent.expression === node)
    node = node.parent
  return node
}

export function getStaticMemberName({ computed, property }: MemberExpression): string | undefined {
  if (!computed)
    return property.type === 'Identifier' ? property.name : undefined

  while (isExpressionWrapper(property))
    property = property.expression

  return getStaticString(property)
}

export function getStaticString(node: Node): string | undefined {
  if (node.type === 'Literal' && typeof node.value === 'string')
    return node.value
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0)
    return node.quasis[0].value.cooked ?? undefined
}

export function getRestrictedCallee(
  identifier: Identifier & ESLintRule.NodeParentExtension,
  specifier: SupportedSpecifier,
  apis: readonly string[],
): ESLintRule.Node | undefined {
  if (specifier.type === 'ImportSpecifier') {
    const { imported } = specifier
    const name = imported.type === 'Identifier' ? imported.name : imported.value
    if (typeof name === 'string' && apis.includes(name))
      return getOuterExpression(identifier)
    return
  }

  const object = getOuterExpression(identifier)
  const member = object.parent
  if (member?.type !== 'MemberExpression' || member.object !== object)
    return

  const name = getStaticMemberName(member)
  if (name !== undefined && apis.includes(name))
    return getOuterExpression(member)
}

export function* getRestrictedCalls(
  binding: Scope.Variable | undefined,
  specifier: SupportedSpecifier,
  apis: readonly string[],
): Generator<CallExpression> {
  for (const { identifier } of binding?.references ?? []) {
    if (identifier.type !== 'Identifier')
      continue

    const callee = getRestrictedCallee(identifier as Identifier & ESLintRule.NodeParentExtension, specifier, apis)
    const call = callee?.parent
    if (call?.type === 'CallExpression' && call.callee === callee)
      yield call
  }
}

export const noVitestComponentTest: ESLintRule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require end-to-end tests in place of mounting or rendering Vue components in Vitest.',
    },
    schema: [],
    messages: {
      useE2e: 'Use an end-to-end (E2E) test instead of mounting or rendering a Vue component in Vitest.',
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        const apis = getComponentApis(node)
        if (!apis)
          return

        for (const specifier of node.specifiers) {
          if (!isSupportedSpecifier(specifier))
            continue

          const [binding] = context.sourceCode.getDeclaredVariables(specifier)
          for (const call of getRestrictedCalls(binding, specifier, apis))
            context.report({ node: call, messageId: 'useE2e' })
        }
      },
    }
  },
}
