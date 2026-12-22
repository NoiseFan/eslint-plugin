import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { noRef } from '@/rules/no-ref'

const linter = new Linter()
const config = {
  plugins: { noisefan: { rules: { 'no-ref': noRef } } },
  rules: { 'noisefan/no-ref': 'error' as const },
}

describe('no-ref', () => {
  it.each([
    ['ref(1)', 'Usage of ref() is restricted. Use shallowRef() or deepRef() instead.'],
    ['readonly({})', 'Usage of readonly() is restricted. Use shallowReadonly() or deepReadonly() instead.'],
  ])('reports %s', (code, message) => {
    expect(linter.verify(code, config)).toMatchObject([{ ruleId: 'noisefan/no-ref', message, line: 1, column: 1 }])
  })

  it.each([
    'shallowRef(0)',
    'deepRef(0)',
    'shallowReadonly({})',
    'deepReadonly({})',
    'vue.ref(0)',
    'vue.readonly({})',
    'const ref = 0',
    'new ref()',
  ])('accepts %s', (code) => {
    expect(linter.verify(code, config)).toEqual([])
  })
})
