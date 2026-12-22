import type { Rule } from 'eslint'

/** Return offsets in the raw comment value for the end of the summary and each JSDoc tag */
export function findPeriodOffsets(value: string): number[] {
  const offsets: number[] = []
  let period = -1
  let example = false

  for (const match of value.matchAll(/[^\r\n\u2028\u2029]+/gu)) {
    const line = match[0].trimEnd()
    const content = line.trimStart().replace(/^\*\s*/u, '')
    if (!content)
      continue

    if (content.startsWith('@')) {
      if (period !== -1)
        offsets.push(period)
      example = /^@example\b/u.test(content)
    }

    period = !example && /(?<!\.)[.。]$/u.test(content)
      ? match.index + line.length - 1
      : -1
  }

  if (period !== -1)
    offsets.push(period)
  return offsets
}

/** Locate the declaration, member or export that owns a function's leading comment */
function getCommentOwner(node: Rule.Node): Rule.Node {
  const { parent } = node
  if (parent?.type === 'VariableDeclarator' && parent.parent.type === 'VariableDeclaration') {
    if (parent.parent.declarations[0] === parent)
      node = parent.parent
  }
  else if ((parent?.type === 'MethodDefinition' || parent?.type === 'Property' || parent?.type === 'PropertyDefinition') && parent.value === node) {
    node = parent
  }

  if (node.parent?.type === 'ExportNamedDeclaration' || node.parent?.type === 'ExportDefaultDeclaration')
    return node.parent
  return node
}

export const noFunctionCommentPeriod: Rule.RuleModule = {
  meta: {
    type: 'layout',
    docs: { description: 'Disallow trailing periods in function JSDoc descriptions.' },
    fixable: 'code',
    schema: [],
    messages: { trailingPeriod: 'Remove the trailing period from the function comment.' },
  },
  create(context) {
    const { sourceCode } = context

    function check(node: Rule.Node): void {
      const owner = getCommentOwner(node)
      const comment = sourceCode.getCommentsBefore(owner).at(-1)
      if (comment?.type !== 'Block' || !comment.value.startsWith('*') || !comment.loc || !comment.range || !owner.loc)
        return

      const gap = owner.loc.start.line - comment.loc.end.line
      if (gap > 1 || (gap === 1 && sourceCode.getTokenBefore(comment)?.loc.end.line === comment.loc.start.line))
        return

      for (const offset of findPeriodOffsets(comment.value)) {
        const start = comment.range[0] + 2 + offset
        context.report({
          loc: { start: sourceCode.getLocFromIndex(start), end: sourceCode.getLocFromIndex(start + 1) },
          messageId: 'trailingPeriod',
          fix: fixer => fixer.removeRange([start, start + 1]),
        })
      }
    }

    return {
      FunctionDeclaration: check,
      FunctionExpression: check,
      ArrowFunctionExpression: check,
    }
  },
}
