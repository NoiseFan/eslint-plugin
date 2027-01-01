<h1 align="center">@noisefan/eslint-plugin</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/@noisefan/eslint-plugin"><img src="https://img.shields.io/npm/v/@noisefan/eslint-plugin" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@noisefan/eslint-plugin"><img src="https://img.shields.io/npm/dm/@noisefan/eslint-plugin" alt="npm downloads"></a>
  <a href="https://codecov.io/gh/noisefan/eslint-plugin?branch=main">
    <img src="https://codecov.io/gh/noisefan/eslint-plugin/graph/badge.svg?branch=main" alt="codecov">
  </a>
</p>

noisefan 的个人 ESLint 规则集合，配合 `@antfu/eslint-config` 使用。支持 ESLint 9 / 10 的 flat config，仅提供 ESM。

## 安装

```bash
pnpm add -D eslint @antfu/eslint-config @noisefan/eslint-plugin
```

要求 Node.js `^20.19.0 || ^22.13.0 || >=24`。

## 配合 antfu 使用

```js
// eslint.config.js
import antfu from '@antfu/eslint-config'
import noisefan from '@noisefan/eslint-plugin'

export default antfu({
  typescript: true,
  vue: true,
}, ...noisefan.configs.all)
```

`configs.all` 为 Vue、HTML 和样式文件设置对应的解析器，并启用下表中除 `no-vitest-component-test` 之外的规则。TypeScript / TSX 的解析器由 antfu 配置提供；Vue 中的 TypeScript 也沿用 antfu 的解析器选项。

在配置末尾添加 `rules` 即可覆盖默认规则，例如 `rules: { 'noisefan/no-ref': 'off' }`。

## 规则

规则统一使用 `noisefan/` 前缀，除 `no-ref`、`no-in-typeof` 和 `no-vitest-component-test` 外均支持自动修复。

| 规则 | 行为 |
| --- | --- |
| `no-function-comment-period` | 移除函数 JSDoc 说明及标签描述末尾的 `。` 和 `.`，跳过 `@example` 示例及文件、许可和版权声明注释 |
| `no-ts-import-extension` | 移除 TS 静态导入路径末尾的 `.ts`，跳过 `*.config.ts` |
| `no-relative-src-import` | 将 TS、Vue 中指向 `src` 内现有文件的 `../` 静态导入改为 `@/` 路径 |
| `object-expression-newline` | 对超过 3 个属性且超过 140 个字符的对象，在首个属性前换行 |
| `no-ref` | 限制直接调用 `ref()` 和 `readonly()`，提示使用浅层或深层替代函数 |
| `no-in-typeof` | 禁止在 `&&` 的相邻条件中先用 `in` 检查属性，再用 `typeof` 对同一属性做 `===` 或 `!==` 比较。跳过函数调用和动态属性路径 |
| `no-vitest-component-test` | 禁止在 Vitest 中直接调用 Vue 组件挂载或渲染 API，提示改用 E2E 测试。按测试文件范围显式启用 |
| `html-tag-newline` | 在相邻的闭合标签和开始标签之间换行 |
| `html-attribute-newline` | Vue、HTML 中属性超过 2 个时，将属性、结束括号及单独的插值内容分行 |
| `px-to-rem` | Vue、CSS、SCSS 中以 16px 为基准转换绝对值大于等于 10px 的尺寸 |

`no-relative-src-import` 要求项目已配置 `@/` 指向 `src/`；`no-ts-import-extension` 要求构建环境允许省略 `.ts` 扩展名。`html-attribute-newline` 可通过 `maxAttributes` 调整阈值。

### 在 Vitest 中限制 Vue 组件测试

以下配置按文件名匹配 `*.spec.*` 和 `*.test.*` 测试文件，包括与源码放在一起的测试，并跳过所有 `e2e` 目录。如果项目的 E2E 测试放在其他目录，请相应调整 `ignores`。

```js
import antfu from '@antfu/eslint-config'
import noisefan from '@noisefan/eslint-plugin'

export default antfu({ typescript: true }, ...noisefan.configs.all, {
  files: ['**/*.{spec,test}.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'],
  ignores: ['**/e2e/**'],
  rules: { 'noisefan/no-vitest-component-test': 'error' },
})
```

规则按静态导入来源识别 `@vue/test-utils` 的 `mount` 和 `shallowMount`，以及 `@testing-library/vue`、`vitest-browser-vue` 和 `vitest-browser-vue/pure` 的 `render`。支持别名导入和命名空间调用，`mount(Component, { shallow: true })`、`mount!(Component)`、`(mount as Mount)(Component)` 和 `` utils[`mount`](Component) `` 都会报错。

规则只检查直接调用，跳过动态属性名、带插值的模板字符串、动态导入、赋值给其他变量后的调用和跨模块转发。

## License

[MIT](./LICENSE)
