import { describe, expect, it } from "vitest"
import { copyInputData, copyReadonlyData } from "./ReadonlyData.ts"

describe("Runtime 数据隔离", () => {
  it("与原生复制的普通数据结果一致，包括空值、大整数、特殊数字和稀疏数组", () => {
    const values = new Array<unknown>(3)
    values[1] = { missing: undefined, nan: NaN, positive: Infinity, negativeZero: -0, big: 4n }
    const source = { values, empty: null, text: "月度事件", bool: true }
    expect(copyInputData(source)).toStrictEqual(structuredClone(source))
    const readonly = copyReadonlyData(source)
    expect(readonly).toStrictEqual(structuredClone(source))
    expect(0 in readonly.values).toBe(false)
    expect(Object.isFrozen(readonly.values[1])).toBe(true)
    expect(Object.isFrozen(values[1])).toBe(false)
  })

  it("保留图中的循环与共享引用；输入可变，输出只读，不共享 Owner 引用", () => {
    interface Node { value: number; self?: Node; child?: Node; alias?: Node }
    const source: Node = { value: 1, child: { value: 2 } }
    source.self = source
    source.alias = source.child
    const input = copyInputData(source)
    const output = copyReadonlyData(source)
    for (const clone of [input, output]) {
      expect(clone).not.toBe(source)
      expect(clone.self).toBe(clone)
      expect(clone.child).toBe(clone.alias)
      expect(clone.child).not.toBe(source.child)
    }
    input.value = 3
    expect(source.value).toBe(1)
    expect(() => { output.value = 3 }).toThrow(TypeError)
    source.child!.value = 9
    expect(output.child?.value).toBe(2)
    expect(Object.isFrozen(source)).toBe(false)
  })

  it("__proto__ 是普通字段，空原型输入与原生复制一致，不污染对象原型", () => {
    const source = JSON.parse('{"__proto__":{"polluted":true},"constructor":"普通字段"}') as Record<string, unknown>
    for (const copy of [copyInputData(source), copyReadonlyData(source)]) {
      expect(copy).toStrictEqual(structuredClone(source))
      expect(Object.getPrototypeOf(copy)).toBe(Object.prototype)
      expect(Object.hasOwn(copy, "__proto__")).toBe(true)
      expect(Reflect.get({}, "polluted")).toBeUndefined()
    }
    const bare: Record<string, unknown> = Object.create(null)
    bare.value = "月"
    expect(copyInputData(bare)).toStrictEqual(structuredClone(bare))
  })

  it.each([() => 1, Symbol("不支持"), new Map(), new Set(), new Date(0), new Uint8Array(2), /月/])(
    "仍拒绝边界契约以外的数据 %s", value => {
      expect(() => copyInputData({ nested: [value] })).toThrow(TypeError)
      expect(() => copyReadonlyData({ nested: [value] })).toThrow(TypeError)
    },
  )
})
