/**
 * 测试专用：递归冻结对象，用于断言引擎内部不存在对入参的 mutation
 * （strict mode 下对 frozen 对象写入会抛 TypeError）。
 */
export function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === "object") {
    // 收窄依据：循环内 value 已确认是 object；Object.keys 保证 key 为自身可枚举属性
    const record = value as Record<string, unknown>
    for (const key of Object.keys(record)) {
      deepFreeze(record[key])
    }
    Object.freeze(value)
  }
  return value
}
