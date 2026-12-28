import { describe, expect, it } from "vitest"
import { CoreBus, issueCommand, runQuery } from "../../core/index.ts"
import { FlagsModule, flagsSet, flagsUnset, flagsStateQuery, flagSet } from "./index.ts"

describe("Flags Owner", () => {
  it("设置与清除先落地再发布；恢复和查询隔离外部引用", () => {
    const bus = new CoreBus()
    const module = new FlagsModule()
    module.register(bus)
    const source = { 已见: false }
    module.restore(source)
    source.已见 = true
    expect(bus.executeQuery(runQuery(flagsStateQuery, undefined)).已见).toBe(false)
    bus.subscribe(flagSet, ({ key }) => expect(bus.executeQuery(runQuery(flagsStateQuery, undefined))[key]).toBe(true))
    const trace = bus.withEventTrace(() => {
      bus.dispatchCommand(issueCommand(flagsSet, { key: "已见" }))
      bus.dispatchCommand(issueCommand(flagsUnset, { key: "已见" }))
    })
    expect(trace.events).toEqual([{ type: "flag.set", payload: { key: "已见" } }, { type: "flag.unset", payload: { key: "已见" } }])
    const state = bus.executeQuery(runQuery(flagsStateQuery, undefined))
    expect(state).toEqual({ 已见: false })
    expect(Object.isFrozen(state)).toBe(true)
  })
  it("坏恢复和空键拒绝后状态不变；特殊键作为普通数据存储", () => {
    const bus = new CoreBus()
    const module = new FlagsModule()
    module.register(bus)
    const before = bus.executeQuery(runQuery(flagsStateQuery, undefined))
    expect(() => module.restore({ 错误: 1 } as unknown as Record<string, boolean>)).toThrow("存档非法")
    expect(() => bus.dispatchCommand(issueCommand(flagsSet, { key: "" }))).toThrow("不能为空")
    expect(bus.executeQuery(runQuery(flagsStateQuery, undefined))).toBe(before)
    bus.dispatchCommand(issueCommand(flagsSet, { key: "__proto__" }))
    expect(Object.hasOwn(bus.executeQuery(runQuery(flagsStateQuery, undefined)), "__proto__")).toBe(true)
  })
})
