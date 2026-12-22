import type { Rule, SourceCode } from 'eslint'

const headerTags = new Set(['file', 'fileoverview', 'overview', 'license', 'copyright'])
const multilineTags = new Set(['example', 'param', 'arg', 'argument', 'return', 'returns', 'throws', 'exception', 'yields', 'description', 'remarks', 'see'])

/** Inside examples a bare @name can be a decorator, so only resume at a known standalone tag */
export function getJSDocTag(content: string, inExample = false): string | undefined {
  const tag = /^@([a-z][\w-]*)(?=\s|$)/iu.exec(content)?.[1]
  if (inExample && tag && content.trimEnd() === `@${tag}` && !multilineTags.has(tag))
    return
  return tag
}

export function getTrailingPeriodOffset(line: string): number | undefined {
  const text = line.trimEnd()
  if (/(?<!\.)[.。]$/u.test(text))
    return text.length - 1
}

/** Keep only the last nonempty line of each description, in original UTF-16 coordinates */
export function findPeriodOffsets(value: string): number[] {
  const offsets: number[] = []
  let pending: number | undefined
  let exampleIndent: number | undefined

  for (const match of value.matchAll(/[^\r\n\u2028\u2029]+/gu)) {
    const line = match[0]
    const body = line.replace(/^\s*\*/u, '')
    const content = body.trimStart()
    if (!content)
      continue

    const indent = body.length - content.length
    const tag = getJSDocTag(content, exampleIndent !== undefined)
    if (exampleIndent !== undefined && (!tag || indent > exampleIndent))
      continue

    if (tag) {
      if (headerTags.has(tag))
        return []
      if (pending !== undefined)
        offsets.push(pending)
      pending = undefined
      exampleIndent = tag === 'example' ? indent : undefined
      if (exampleIndent !== undefined)
        continue
    }

    const offset = getTrailingPeriodOffset(line)
    pending = offset === undefined ? undefined : match.index + offset
  }

  if (pending !== undefined)
    offsets.push(pending)
  return offsets
}

/** Locate the declaration, member or export that owns a function's leading comment */
export function getCommentOwner(node: Rule.Node): Rule.Node {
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

export function getFunctionJSDoc(sourceCode: SourceCode, node: Rule.Node): { value: string, start: number } | undefined {
  const owner = getCommentOwner(node)
  // A method's FunctionExpression starts at its parameters, after the method name.
  const isMethod = owner.type === 'MethodDefinition'
    || (owner.type === 'Property' && (owner.method || owner.kind !== 'init'))
  const targets = owner === node || isMethod ? [owner] : [node, owner]
  for (const target of targets) {
    const comment = sourceCode.getCommentsBefore(target).at(-1)
    if (comment?.type !== 'Block' || !comment.value.startsWith('*') || !comment.loc || !comment.range || !target.loc)
      continue

    const gap = target.loc.start.line - comment.loc.end.line
    if (gap > 1)
      continue

    // An opening brace or initializer introduces the next member or function, not a trailing comment.
    if (gap === 1) {
      const previous = sourceCode.getTokenBefore(comment)
      if (previous?.loc.end.line === comment.loc.start.line && !['{', '=', ':'].includes(previous.value))
        continue
    }

    return { value: comment.value, start: comment.range[0] + 2 }
  }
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
      const comment = getFunctionJSDoc(sourceCode, node)
      if (!comment)
        return

      for (const offset of findPeriodOffsets(comment.value)) {
        const start = comment.start + offset
        const end = start + 1
        context.report({
          loc: { start: sourceCode.getLocFromIndex(start), end: sourceCode.getLocFromIndex(end) },
          messageId: 'trailingPeriod',
          fix: fixer => fixer.removeRange([start, end]),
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
