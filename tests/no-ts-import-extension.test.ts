import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import { noTsImportExtension } from '@/rules/no-ts-import-extension'

const linter = new Linter()
const config = {
  plugins: { noisefan: { rules: { 'no-ts-import-extension': noTsImportExtension } } },
  rules: { 'noisefan/no-ts-import-extension': 'error' as const },
}

describe('no-ts-import-extension', () => {
  it.each([
    ['import value from \'./value.ts\'', 'import value from \'./value\''],
    ['import "./side-effect.ts"', 'import \'./side-effect\''],
    ['import { value } from \'@/value.ts\'', 'import { value } from \'@/value\''],
  ])('fixes %s', (code, output) => {
    expect(linter.verify(code, config)).toMatchObject([{
      ruleId: 'noisefan/no-ts-import-extension',
      message: 'Do not include the .ts extension in import paths.',
    }])
    expect(linter.verifyAndFix(code, config)).toEqual({ fixed: true, messages: [], output })
  })

  it.each([
    'import \'./value\'',
    'import \'./value.tsx\'',
    'import \'./value.mts\'',
    'import \'./value.js\'',
    'import \'./value.ts?raw\'',
    'export { value } from \'./value.ts\'',
    'import(\'./value.ts\')',
  ])('accepts %s', (code) => {
    expect(linter.verify(code, config)).toEqual([])
  })
})
