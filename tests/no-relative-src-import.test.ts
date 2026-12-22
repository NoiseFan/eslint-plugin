import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Linter } from 'eslint'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { findSrcRoot, getImportCandidates, importExists, noRelativeSrcImport, resolveAlias, resolveSrcImport } from '@/rules/no-relative-src-import'

vi.mock('node:fs', { spy: true })

const root = mkdtempSync(join(tmpdir(), 'noisefan-import-'))
const src = join(root, 'src')
const filename = join(src, 'views', 'view.ts')

beforeAll(() => {
  mkdirSync(join(src, 'components'), { recursive: true })
  mkdirSync(join(src, 'views'), { recursive: true })
  mkdirSync(join(root, 'tests'))
  mkdirSync(join(root, 'other', 'tests'), { recursive: true })
  for (const file of ['data.ts', 'model.json', 'components/index.vue', 'views/view.ts'])
    writeFileSync(join(src, file), '')
  writeFileSync(join(root, 'outside.ts'), '')
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('findSrcRoot', () => {
  it.each([
    'src/data.ts',
    'src/views/view.ts',
    'tests/import.ts',
    'tests/nested/import.ts',
  ])('finds the source root for %s', (file) => {
    expect(findSrcRoot(join(root, file))).toBe(src)
  })

  it.each(['outside.ts', 'other/tests/import.ts'])('returns an empty path for %s', (file) => {
    expect(findSrcRoot(join(root, file))).toBe('')
  })
})

describe('getImportCandidates', () => {
  it('keeps an explicit extension', () => {
    const target = join(src, 'data.ts')
    expect(getImportCandidates(target)).toEqual([target])
  })

  it('lists bare, extension and index candidates in order', () => {
    const target = join(src, 'components')
    expect(getImportCandidates(target)).toEqual([
      target,
      `${target}.ts`,
      `${target}.tsx`,
      `${target}.js`,
      `${target}.jsx`,
      `${target}.vue`,
      `${target}.json`,
      join(target, 'index.ts'),
      join(target, 'index.tsx'),
      join(target, 'index.js'),
      join(target, 'index.jsx'),
      join(target, 'index.vue'),
    ])
  })
})

describe('importExists', () => {
  it.each(['data.ts', 'data', 'model', 'components', 'components/index.vue'])('recognizes %s', (file) => {
    expect(importExists(join(src, file))).toBe(true)
  })

  it.each(['missing', 'data.js'])('rejects %s', (file) => {
    expect(importExists(join(src, file))).toBe(false)
  })

  it.each([
    ['views/view.ts', true],
    ['views/missing.ts', false],
  ] as const)('caches the filesystem lookup for %s', (file, expected) => {
    const target = join(src, file)
    vi.mocked(existsSync).mockClear()
    expect(importExists(target)).toBe(expected)
    expect(importExists(target)).toBe(expected)
    expect(existsSync).toHaveBeenCalledExactlyOnceWith(target)
  })
})

describe('resolveSrcImport', () => {
  it.each([
    ['../data', 'data'],
    ['../data.ts', 'data.ts'],
    ['../components', 'components'],
    ['../components/index.vue', 'components/index.vue'],
    ['../views/../model', 'model'],
    ['../missing', ''],
    ['../../outside', ''],
    ['..', ''],
  ])('resolves %s to %j', (source, expected) => {
    expect(resolveSrcImport(source, filename, src)).toBe(expected)
  })
})

describe('resolveAlias', () => {
  it.each([
    ['../data', 'src/views/view.ts', '@/data'],
    ['../data.ts', 'src/views/view.ts', '@/data.ts'],
    ['../src/components', 'tests/import.ts', '@/components'],
    ['../../src/data', 'tests/nested/import.ts', '@/data'],
    ['../missing', 'src/views/view.ts', ''],
    ['../../outside', 'src/views/view.ts', ''],
    ['./src/data', 'outside.ts', ''],
  ])('resolves %s from %s to %j', (source, file, expected) => {
    expect(resolveAlias(source, join(root, file))).toBe(expected)
  })
})

describe('no-relative-src-import', () => {
  const linter = new Linter({ cwd: root })
  const config = {
    files: ['**/*.ts'],
    plugins: { noisefan: { rules: { 'no-relative-src-import': noRelativeSrcImport } } },
    rules: { 'noisefan/no-relative-src-import': 'error' as const },
  }

  it('reports and fixes an existing relative src import', () => {
    const code = 'import value from \'../data\''
    const options = { filename }
    expect(linter.verify(code, config, options)).toMatchObject([{
      ruleId: 'noisefan/no-relative-src-import',
      fix: { range: [18, 27], text: '\'@/data\'' },
    }])
    expect(linter.verifyAndFix(code, config, options)).toEqual({
      fixed: true,
      messages: [],
      output: 'import value from \'@/data\'',
    })
  })

  it.each(['./view', '../missing', '../../outside', '@/data', 'vue'])('accepts %s', (source) => {
    expect(linter.verify(`import value from '${source}'`, config, { filename })).toEqual([])
  })
})
