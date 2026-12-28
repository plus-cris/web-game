/**
 * Runtime 只接收原始值、普通对象和数组；在一次遍历中校验并复制。
 * 用 WeakMap 保留共享引用与循环，冻结仅作用于新对象，不能冻结 Owner。
 * 月度事件批量交付时避免先验证、再 structuredClone、再冻结的重复遍历。
 */
function copyData<T>(value: T, readonly: boolean): T {
  const copies = new WeakMap<object, object>()
  const copy = (item: unknown): unknown => {
    if (typeof item === "function" || typeof item === "symbol") {
      throw new TypeError("Runtime 数据不能包含函数或 Symbol")
    }
    if (item === null || typeof item !== "object") return item
    const existing = copies.get(item)
    if (existing !== undefined) return existing
    const array = Array.isArray(item)
    const prototype: unknown = Object.getPrototypeOf(item)
    if (!array && prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Runtime 数据只能包含原始值、普通对象与数组")
    }
    const result: object = array ? new Array<unknown>(item.length) : {}
    copies.set(item, result)
    // 普通数据边界：Object.keys 与原 structuredClone 一样只复制可枚举字符串键。
    const source = item as Record<string, unknown>
    const target = result as Record<string, unknown>
    for (const key of Object.keys(item)) {
      const child = copy(source[key])
      if (key === "__proto__") {
        // 作为普通自有字段保存，禁止触发 Object.prototype 上的 setter。
        Object.defineProperty(result, key, { value: child, enumerable: true, configurable: true, writable: true })
      } else {
        target[key] = child
      }
    }
    return readonly ? Object.freeze(result) : result
  }
  return copy(value) as T
}

/** 克隆外部输入，避免 Owner 保存调用方仍能修改的对象引用。 */
export function copyInputData<T>(value: T): T {
  return copyData(value, false)
}

/** UI 数据先克隆再冻结，既不泄漏 Owner 引用，也不冻结 Owner 的原对象。 */
export function copyReadonlyData<T>(value: T): T {
  return copyData(value, true)
}
