import type { Rule as ESLintRule } from 'eslint'
import type { Expression, Node } from 'estree'

type TypeWrapper
  = | { type: 'TSAsExpression', expression: Node | TypeWrapper }
    | { type: 'TSNonNullExpression', expression: Node | TypeWrapper }
    | { type: 'TSTypeAssertion', expression: Node | TypeWrapper }
    | { type: 'TSSatisfiesExpression', expression: Node | TypeWrapper }

export function unwrapTypeSyntax(node: Node | TypeWrapper): Node {
  while (node.type === 'TSAsExpression' || node.type === 'TSNonNullExpression'
    || node.type === 'TSTypeAssertion' || node.type === 'TSSatisfiesExpression') {
    node = node.expression
  }
  return node
}

export function getStringLiteral(node: Node | { type: 'StringLiteral', value: string }): string | undefined {
  if ((node.type === 'Literal' || node.type === 'StringLiteral') && typeof node.value === 'string')
    return node.value
}

export function getStaticKey(node: Node): string | undefined {
  const key = unwrapTypeSyntax(node)
  return key.type === 'Literal' && typeof key.value === 'number'
    ? String(key.value)
    : getStringLiteral(key)
}

export function getStaticPath(node: Node): string[] | undefined {
  const path: string[] = []
  node = unwrapTypeSyntax(node)
  while (node.type === 'MemberExpression') {
    const { property } = node
    const key = !node.computed && property.type === 'Identifier'
      ? property.name
      : getStaticKey(property)
    if (key === undefined)
      return undefined

    path.push(key)
    node = unwrapTypeSyntax(node.object)
  }

  if (node.type === 'Identifier')
    path.push(node.name)
  else if (node.type === 'ThisExpression')
    path.push('this')
  else
    return undefined

  return path.reverse()
}

export function getInPropertyReference(node: Expression): string[] | undefined {
  if (node.type !== 'BinaryExpression' || node.operator !== 'in')
    return undefined

  const key = getStaticKey(node.left)
  if (key === undefined)
    return undefined

  const path = getStaticPath(node.right)
  return path && [...path, key]
}

export function getTypeofPropertyReference(node: Expression): string[] | undefined {
  if (node.type !== 'BinaryExpression' || (node.operator !== '===' && node.operator !== '!=='))
    return undefined

  const left = unwrapTypeSyntax(node.left)
  const right = unwrapTypeSyntax(node.right)
  const [operand, value] = left.type === 'UnaryExpression' ? [left, right] : [right, left]
  if (operand.type !== 'UnaryExpression' || operand.operator !== 'typeof' || getStringLiteral(value) === undefined)
    return undefined

  const argument = unwrapTypeSyntax(operand.argument)
  return argument.type === 'MemberExpression' ? getStaticPath(argument) : undefined
}

export function isSameProperty(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((key, index) => key === right[index])
}

export function getAndOperand(node: Expression, side: 'left' | 'right'): Expression {
  while (node.type === 'LogicalExpression' && node.operator === '&&')
    node = node[side]
  return node
}

export const noInTypeof: ESLintRule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow combining an in check with a typeof check for the same property.',
    },
    schema: [],
  },
  create(context) {
    return {
      LogicalExpression(node) {
        if (node.operator !== '&&')
          return

        // Each && separates exactly one adjacent pair, regardless of grouping.
        const left = getAndOperand(node.left, 'right')
        const inProperty = getInPropertyReference(left)
        if (!inProperty)
          return

        const right = getAndOperand(node.right, 'left')
        const typeofProperty = getTypeofPropertyReference(right)
        if (!typeofProperty || !isSameProperty(inProperty, typeofProperty))
          return

        context.report({
          node,
          loc: { start: left.loc!.start, end: right.loc!.end },
          message: 'Do not combine an \'in\' check with a typeof check for the same property.',
        })
      },
    }
  },
}
