import type { Rule as ESLintRule } from 'eslint'

interface NodeLike {
  type: string
  range?: [number, number]
  start?: number
  end?: number
  [key: string]: unknown
}

interface PropertyReference {
  objectText: string
  propertyName: string
}

function isNodeLike(value: unknown): value is NodeLike {
  return typeof value === 'object'
    && value !== null
    && 'type' in value
    && typeof value.type === 'string'
}

function getStringLiteral(node: NodeLike): string | undefined {
  if ((node.type !== 'Literal' && node.type !== 'StringLiteral') || typeof node.value !== 'string')
    return undefined

  return node.value
}

function getNodeRange(node: NodeLike): [number, number] | undefined {
  if (node.range !== undefined)
    return node.range
  if (typeof node.start !== 'number' || typeof node.end !== 'number')
    return undefined

  return [node.start, node.end]
}

function getNodeText(node: NodeLike, sourceCode: ESLintRule.RuleContext['sourceCode']): string | undefined {
  const range = getNodeRange(node)
  if (range === undefined)
    return undefined

  return sourceCode.text.slice(...range)
}

function getPropertyReference(node: NodeLike, sourceCode: ESLintRule.RuleContext['sourceCode']): PropertyReference | undefined {
  if (node.type !== 'MemberExpression' || !isNodeLike(node.object) || !isNodeLike(node.property))
    return undefined

  const propertyName = node.computed === true
    ? getStringLiteral(node.property)
    : node.property.type === 'Identifier' && typeof node.property.name === 'string'
      ? node.property.name
      : undefined

  if (propertyName === undefined)
    return undefined
  const objectText = getNodeText(node.object, sourceCode)
  if (objectText === undefined)
    return undefined

  return {
    objectText,
    propertyName,
  }
}

function getInPropertyReference(node: NodeLike, sourceCode: ESLintRule.RuleContext['sourceCode']): PropertyReference | undefined {
  if (node.type !== 'BinaryExpression' || node.operator !== 'in')
    return undefined
  if (!isNodeLike(node.left) || !isNodeLike(node.right))
    return undefined

  const propertyName = getStringLiteral(node.left)
  if (propertyName === undefined)
    return undefined
  const objectText = getNodeText(node.right, sourceCode)
  if (objectText === undefined)
    return undefined

  return {
    objectText,
    propertyName,
  }
}

function getTypeofPropertyReference(node: NodeLike, sourceCode: ESLintRule.RuleContext['sourceCode']): PropertyReference | undefined {
  if (node.type !== 'BinaryExpression' || !['===', '!=='].includes(String(node.operator)))
    return undefined
  if (!isNodeLike(node.left) || !isNodeLike(node.right))
    return undefined
  if (node.left.type !== 'UnaryExpression' || node.left.operator !== 'typeof' || !isNodeLike(node.left.argument))
    return undefined
  if (getStringLiteral(node.right) === undefined)
    return undefined

  return getPropertyReference(node.left.argument, sourceCode)
}

function isSameProperty(left: PropertyReference, right: PropertyReference): boolean {
  return left.objectText === right.objectText && left.propertyName === right.propertyName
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
    const { sourceCode } = context

    return {
      LogicalExpression(node) {
        if (node.operator !== '&&')
          return

        if (!isNodeLike(node.left) || !isNodeLike(node.right))
          return

        const inProperty = getInPropertyReference(node.left, sourceCode)
        const typeofProperty = getTypeofPropertyReference(node.right, sourceCode)
        if (inProperty === undefined || typeofProperty === undefined || !isSameProperty(inProperty, typeofProperty))
          return

        context.report({
          node,
          message: 'Do not combine an \'in\' check with a typeof check for the same property.',
        })
      },
    }
  },
}
