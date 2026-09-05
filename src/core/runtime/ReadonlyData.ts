/** 克隆外部输入，避免 Owner 保存调用方仍能修改的对象引用。 */
export function copyInputData<T>(value: T): T {
  const seen = new WeakSet<object>()
  const validate = (item: unknown): void => {
    if (typeof item === "function" || typeof item === "symbol") {
      throw new TypeError("Runtime 数据不能包含函数或 Symbol")
    }
    if (item === null || typeof item !== "object" || seen.has(item)) return
    const prototype: unknown = Object.getPrototypeOf(item)
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Runtime 数据只能包含原始值、普通对象与数组")
    }
    seen.add(item)
    for (const child of Object.values(item)) validate(child)
  }
  validate(value)
  return structuredClone(value)
}

/** UI 数据先克隆再冻结，既不泄漏 Owner 引用，也不冻结 Owner 的原对象。 */
export function copyReadonlyData<T>(value: T): T {
  const copy = copyInputData(value)
  const seen = new WeakSet<object>()
  const freeze = (item: unknown): void => {
    if (item === null || typeof item !== "object" || seen.has(item)) return
    seen.add(item)
    for (const child of Object.values(item)) freeze(child)
    Object.freeze(item)
  }
  freeze(copy)
  return copy
}
