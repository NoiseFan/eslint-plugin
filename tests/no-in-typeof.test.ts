// The helper unit tests intentionally import the internal rule module directly.
/* eslint-disable noisefan/no-relative-src-import */
import type { NodeLike, PropertyReference, SourceText } from '../src/rules/no-in-typeof'
import { describe, expect, it } from 'vitest'
import {
  getInPropertyReference,
  getNodeRange,
  getNodeText,
  getPropertyReference,
  getStringLiteral,
  getTypeofPropertyReference,
  isNodeLike,
  isSameProperty,
} from '../src/rules/no-in-typeof'
/* eslint-enable noisefan/no-relative-src-import */

const source: SourceText = { text: 'response.status' }

function nodeRange(start: number, end: number): [number, number] {
  return [start, end]
}

function identifier(name: string, start: number, end: number): NodeLike {
  return { type: 'Identifier', name, range: nodeRange(start, end) }
}

function memberExpression(computed = false): NodeLike {
  return {
    type: 'MemberExpression',
    object: identifier('response', 0, 8),
    property: computed
      ? { type: 'Literal', value: 'status', range: nodeRange(9, 17) }
      : identifier('status', 9, 15),
    computed,
    range: nodeRange(0, computed ? 17 : 15),
  }
}

describe('no-in-typeof AST helpers', () => {
  it('recognizes AST-like objects and rejects other values', () => {
    expect(isNodeLike({ type: 'Identifier' })).toBe(true)
    expect(isNodeLike({ type: 1 })).toBe(false)
    expect(isNodeLike(null)).toBe(false)
    expect(isNodeLike('Identifier')).toBe(false)
  })

  it('reads string literals from both ESTree and Babel AST shapes', () => {
    expect(getStringLiteral({ type: 'Literal', value: 'status' })).toBe('status')
    expect(getStringLiteral({ type: 'StringLiteral', value: 'status' })).toBe('status')
    expect(getStringLiteral({ type: 'Identifier', name: 'status' })).toBeUndefined()
    expect(getStringLiteral({ type: 'Literal', value: 1 })).toBeUndefined()
  })

  it('reads ranges from ESTree and start/end AST shapes', () => {
    expect(getNodeRange({ type: 'Identifier', range: nodeRange(1, 3) })).toEqual([1, 3])
    expect(getNodeRange({ type: 'Identifier', start: 1, end: 3 })).toEqual([1, 3])
    expect(getNodeRange({ type: 'Identifier' })).toBeUndefined()
  })

  it('gets source text only when a node has a usable range', () => {
    expect(getNodeText({ type: 'Identifier', range: nodeRange(1, 3) }, { text: 'abcd' })).toBe('bc')
    expect(getNodeText({ type: 'Identifier' }, { text: 'abcd' })).toBeUndefined()
  })

  it('extracts dot and static computed member references', () => {
    expect(getPropertyReference(memberExpression(), source)).toEqual({
      objectText: 'response',
      propertyName: 'status',
    })
    expect(getPropertyReference(memberExpression(true), source)).toEqual({
      objectText: 'response',
      propertyName: 'status',
    })
    expect(getPropertyReference({ type: 'Identifier' }, source)).toBeUndefined()
    expect(getPropertyReference({ type: 'MemberExpression', object: identifier('response', 18, 26), property: { type: 'Literal', value: 1 }, computed: true }, source)).toBeUndefined()
    expect(getPropertyReference({ type: 'MemberExpression', object: identifier('response', 18, 26), property: { type: 'Literal', value: 'status' }, computed: false }, source)).toBeUndefined()
    expect(getPropertyReference({ type: 'MemberExpression', object: { type: 'Identifier' }, property: identifier('status', 27, 33), computed: false }, source)).toBeUndefined()
  })

  it('extracts the property checked by the in operator', () => {
    expect(getInPropertyReference({
      type: 'BinaryExpression',
      operator: 'in',
      left: { type: 'Literal', value: 'status', range: nodeRange(0, 8) },
      right: identifier('response', 12, 20),
    }, { text: '\'status\' in response' })).toEqual({ objectText: 'response', propertyName: 'status' })
    expect(getInPropertyReference({ type: 'BinaryExpression', operator: '===', left: { type: 'Literal', value: 'status' }, right: identifier('response', 12, 20) }, source)).toBeUndefined()
    expect(getInPropertyReference({ type: 'BinaryExpression', operator: 'in', left: { type: 'Identifier', name: 'status' }, right: identifier('response', 12, 20) }, source)).toBeUndefined()
    expect(getInPropertyReference({ type: 'BinaryExpression', operator: 'in', left: { type: 'Literal', value: 'status' }, right: { type: 'Identifier' } }, source)).toBeUndefined()
    expect(getInPropertyReference({ type: 'BinaryExpression', operator: 'in', left: null, right: identifier('response', 12, 20) }, source)).toBeUndefined()
  })

  it('extracts the member checked by typeof comparisons', () => {
    const comparison = {
      type: 'BinaryExpression',
      operator: '===',
      left: { type: 'UnaryExpression', operator: 'typeof', argument: memberExpression() },
      right: { type: 'Literal', value: 'number' },
    }
    expect(getTypeofPropertyReference(comparison, source)).toEqual({ objectText: 'response', propertyName: 'status' })
    expect(getTypeofPropertyReference({ ...comparison, operator: '!==' }, source)).toEqual({ objectText: 'response', propertyName: 'status' })
    expect(getTypeofPropertyReference({ ...comparison, operator: '==' }, source)).toBeUndefined()
    expect(getTypeofPropertyReference({ ...comparison, left: { type: 'Identifier', name: 'value' } }, source)).toBeUndefined()
    expect(getTypeofPropertyReference({ ...comparison, left: { type: 'UnaryExpression', operator: 'typeof', argument: { type: 'Identifier' } } }, source)).toBeUndefined()
    expect(getTypeofPropertyReference({ ...comparison, right: { type: 'Literal', value: 1 } }, source)).toBeUndefined()
    expect(getTypeofPropertyReference({ ...comparison, left: null }, source)).toBeUndefined()
  })

  it('compares object and property references', () => {
    const status: PropertyReference = { objectText: 'response', propertyName: 'status' }
    expect(isSameProperty(status, { ...status })).toBe(true)
    expect(isSameProperty(status, { objectText: 'fallback', propertyName: 'status' })).toBe(false)
    expect(isSameProperty(status, { objectText: 'response', propertyName: 'name' })).toBe(false)
  })
})
