import antfu from '@antfu/eslint-config'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'
import noisefan from '../src'

const eslint = new ESLint({
  fix: true,
  overrideConfigFile: true,
  overrideConfig: noisefan.configs.all,
})

describe('noisefan plugin', () => {
  it('exposes the plugin name and namespace', () => {
    expect(noisefan.meta?.name).toBe('@noisefan/eslint-plugin')
    expect(noisefan.meta?.namespace).toBe('noisefan')
  })

  it('reports no-in-typeof in the all preset without fixing the code', async () => {
    const [result] = await eslint.lintText(`if ('status' in response && typeof response.status === 'number') {}`, { filePath: 'example.js' })
    expect(result.messages).toMatchObject([{ ruleId: 'noisefan/no-in-typeof', severity: 2 }])
    expect(result.output).toBeUndefined()
  })

  it('reports Vue component tests only inside the configured Vitest files', async () => {
    const source = `import { mount } from '@vue/test-utils'\nmount(Component)`
    const custom = new ESLint({
      fix: true,
      overrideConfigFile: true,
      overrideConfig: [
        ...noisefan.configs.all,
        {
          files: ['tests/unit/**/*.test.js'],
          rules: { 'noisefan/no-vitest-component-test': 'error' },
        },
      ],
    })
    const [unit] = await custom.lintText(source, { filePath: 'tests/unit/component.test.js' })
    expect(unit.messages).toMatchObject([{
      ruleId: 'noisefan/no-vitest-component-test',
      messageId: 'useE2e',
      severity: 2,
      line: 2,
      column: 1,
    }])
    expect(unit.output).toBeUndefined()

    const [e2e] = await custom.lintText(source, { filePath: 'tests/e2e/component.test.js' })
    expect(e2e.messages).toEqual([])

    const [preset] = await eslint.lintText(source, { filePath: 'tests/unit/component.test.js' })
    expect(preset.messages).toEqual([])
  })

  it('reports restricted calls using the noisefan namespace', async () => {
    const [result] = await eslint.lintText('ref(0); readonly({})', { filePath: 'example.js' })
    expect(result?.messages.map(message => message.ruleId)).toEqual([
      'noisefan/no-ref',
      'noisefan/no-ref',
    ])
  })

  it('keeps explicit TypeScript extensions in config files', async () => {
    const [result] = await eslint.lintText('import config from \'./config.ts\'', { filePath: 'example.config.ts' })
    expect(result?.messages).toEqual([])
    expect(result?.output).toBeUndefined()
  })

  it('accepts attribute threshold overrides', async () => {
    const custom = new ESLint({
      fix: true,
      overrideConfigFile: true,
      overrideConfig: [
        ...noisefan.configs.all,
        { rules: { 'noisefan/html-attribute-newline': ['error', { maxAttributes: 1 }] } },
      ],
    })
    const [result] = await custom.lintText('<input disabled required>', { filePath: 'example.html' })
    expect(result?.messages).toEqual([])
    expect(result?.output).toBe('<input\n  disabled\n  required\n>')
  })

  it.each(['example.css', 'example.scss'])('converts dimensions in %s without changing strings, URLs or comments', async (filePath) => {
    const source = '.box { padding: 16px 8px; margin: -32px; content: "16px"; background: url(16px.png); /* 32px */ }'
    const [result] = await eslint.lintText(source, { filePath })
    expect(result?.messages).toEqual([])
    expect(result?.output).toBe('.box { padding: 1rem 8px; margin: -2rem; content: "16px"; background: url(16px.png); /* 32px */ }')
  })

  it('composes with antfu for TypeScript and Vue TypeScript', async () => {
    const combined = new ESLint({
      overrideConfigFile: true,
      overrideConfig: await antfu({ typescript: true, vue: true }, ...noisefan.configs.all),
    })
    for (const [filePath, source] of [
      ['example.ts', 'const count: number = ref(0)\n'],
      ['example.vue', '<script setup lang="ts">\nconst count: number = ref(0)\n</script>\n'],
    ]) {
      const [result] = await combined.lintText(source, { filePath })
      expect(result?.fatalErrorCount).toBe(0)
      expect(result?.messages.some(message => message.ruleId === 'noisefan/no-ref')).toBe(true)
    }

    const [guard] = await combined.lintText(`export function hasStatus(response: object | null) {
  return response && 'status' in response && typeof response.status === 'number'
}
`, { filePath: 'example.ts' })
    expect(guard.messages.map(message => message.ruleId)).toEqual(['noisefan/no-in-typeof'])

    const [result] = await combined.lintText([
      '/**',
      ' * 为已模拟的 fetch 按顺序设置后续 Worker 状态回调的结果。',
      ' * @param responses HTTP 状态码或需要抛出的请求异常，依次对应下一次及后续请求。',
      ' */',
      'export function mockWorkerStatusResponses(...responses: (number | Error)[]) {',
      '  return responses',
      '}',
      '',
    ].join('\n'), { filePath: 'example.ts' })
    expect(result.fatalErrorCount).toBe(0)
    expect(result.messages.filter(message => message.ruleId === 'noisefan/no-function-comment-period'))
      .toMatchObject([{ line: 2 }, { line: 3 }])
  })
})
