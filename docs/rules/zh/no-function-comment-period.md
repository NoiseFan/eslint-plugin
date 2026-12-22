# noisefan/no-function-comment-period

函数的 JSDoc 说明和各标签描述末尾不加中文句号 `。` 或英文句点 `.`。该规则在 `configs.all` 中默认启用，支持 `--fix`，没有配置项。

## 检查范围

检查紧邻函数声明、函数表达式、箭头函数和方法的 `/** ... */` 注释，包括写在 `export`、变量声明或成员前的注释。

函数说明和每个标签（如 `@param`、`@returns`）分别检查。描述跨行时，只检查最后一行正文。修复仅删除末尾的句号，保留句中标点、换行和空白。

## 自动修复

```diff
 /**
- * 先检查状态。再返回结果。
- * @param id 任务编号。
- * @returns The current status.
+ * 先检查状态。再返回结果
+ * @param id 任务编号
+ * @returns The current status
  */
 export function getStatus(id: number) {
   return statuses[id]
 }
```

## 保持不变

跳过普通行注释、普通块注释、非函数声明的注释和 `@example` 示例。省略号和其他结尾标点也会保留。

```ts
/** 默认状态。 */
const status = 200

/** Loading... */
const load = () => status

/**
 * 是否完成？
 * @example
 * // Check the worker.
 * isDone()
 */
function isDone() {
  return status === 200
}
```
