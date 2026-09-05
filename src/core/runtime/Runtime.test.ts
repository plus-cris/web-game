import { describe, expect, it } from "vitest"
import { CoreBus } from "../bus/CoreBus.ts"
import { defineCommand, issueCommand } from "../contracts/command.ts"
import { defineEvent, emitEvent } from "../contracts/event.ts"
import { Runtime } from "./Runtime.ts"
import type { RuntimeKernel } from "./Runtime.ts"
import { defineQuery, runQuery, EngineReentrancyError } from "../contracts/index.ts"

interface 测试快照 {
  readonly value: number
}

interface 测试事件 {
  readonly type: string
  readonly [key: string]: unknown
}

const 计数命令 = defineCommand<"test.bump", number, void>("test.bump")
const 广播事件 = defineEvent<"test.changed", number>("test.changed")
const 协议消息 = defineEvent<"core.protocol", void>("core.protocol")

function 建运行时(): { runtime: Runtime<测试快照, 测试事件>; bus: CoreBus; state: { value: number } } {
  const bus = new CoreBus()
  const state = { value: 0 }
  bus.registerCommand(计数命令, (amount) => {
    state.value += amount
    bus.publishEvent(emitEvent(广播事件, state.value))
  })
  const kernel: RuntimeKernel<测试快照, 测试事件> = {
    getSnapshot: () => ({ ...state }),
    isPublicGameEvent: (type) => type !== "core.protocol",
    restoreEvent: (event) => ({ type: event.type, payload: event.payload }) as 测试事件,
  }
  return { runtime: new Runtime(bus, kernel), bus, state }
}

describe("Runtime", () => {
  it("命令输入与 Owner 隔离，非法输入在 Handler 执行前失败", () => {
    const bus = new CoreBus()
    const 命令 = defineCommand<"test.initialize", { value: number }, void>("test.initialize")
    let owner = { value: 0 }
    bus.registerCommand(命令, (payload) => { owner = payload })
    const runtime = new Runtime(bus, {
      getSnapshot: () => owner,
      isPublicGameEvent: () => false,
      restoreEvent: () => null,
    })
    const input = { value: 1 }
    runtime.dispatch(issueCommand(命令, input))
    input.value = 99
    expect(owner.value).toBe(1)
    expect(Object.isFrozen(owner)).toBe(false)
    class 非数据载荷 { value = 2 }
    expect(() => runtime.dispatch(issueCommand(命令, new 非数据载荷()))).toThrow(TypeError)
    expect(owner.value).toBe(1)
    expect(runtime.getStatus()).toBe("ready")
  })

  it("通知发生在嵌套事件全部落地后，UI 查询不会读到中间状态", () => {
    const { runtime, bus, state } = 建运行时()
    const 后续事件 = defineEvent<"test.settled", void>("test.settled")
    bus.subscribe(广播事件, () => bus.publishEvent(emitEvent(后续事件, undefined)))
    bus.subscribe(后续事件, () => { state.value *= 2 })
    const seen: number[] = []
    runtime.subscribe(() => seen.push(runtime.getSnapshot().value))
    runtime.subscribeRaw(() => seen.push(runtime.getSnapshot().value))
    const outcome = runtime.dispatch(issueCommand(计数命令, 3))
    expect(outcome.snapshot.value).toBe(6)
    expect(seen).toEqual([6, 6, 6, 6])
  })

  it("UI 异常不打断结算或其他监听器，错误在通知结束后汇总", () => {
    const { runtime, bus, state } = 建运行时()
    bus.subscribe(广播事件, () => { state.value += 10 })
    const unsubscribe = runtime.subscribe(() => { throw new Error("渲染失败") })
    const values: number[] = []
    runtime.subscribe(() => values.push(runtime.getSnapshot().value))
    runtime.subscribeSnapshot((snapshot) => values.push(snapshot.value))
    expect(() => runtime.dispatch(issueCommand(计数命令, 1))).toThrow(AggregateError)
    expect(values).toEqual([11, 11])
    expect(runtime.getSnapshot().value).toBe(11)
    expect(runtime.getStatus()).toBe("ready")
    unsubscribe()
    expect(runtime.dispatch(issueCommand(计数命令, 1)).snapshot.value).toBe(22)
  })

  it("UI 不可重入 dispatch，但允许读取查询", () => {
    const { runtime, bus } = 建运行时()
    const 查询 = defineQuery<"test.read", void, number>("test.read")
    bus.registerQuery(查询, () => 42)
    runtime.subscribe(() => {
      expect(runtime.getStatus()).toBe("notifying")
      expect(runtime.query(runQuery(查询, undefined))).toBe(42)
      expect(() => runtime.dispatch(issueCommand(计数命令, 99))).toThrow(EngineReentrancyError)
    })
    expect(runtime.dispatch(issueCommand(计数命令, 1)).snapshot.value).toBe(1)
  })

  it("总线订阅者不能绕回空闲 Runtime 发命令", () => {
    const { runtime, bus } = 建运行时()
    bus.subscribe(广播事件, () => {
      expect(() => runtime.dispatch(issueCommand(计数命令, 99))).toThrow(EngineReentrancyError)
    })
    bus.publishEvent(emitEvent(广播事件, 1))
    expect(runtime.getSnapshot().value).toBe(0)
  })

  it("查询、快照与命令结果不会泄漏 Owner 的可变嵌套引用", () => {
    const bus = new CoreBus()
    const owner = { nested: { values: [1] } }
    const 查询 = defineQuery<"test.owner", void, typeof owner>("test.owner")
    const 命令 = defineCommand<"test.owner", void, typeof owner>("test.owner")
    bus.registerQuery(查询, () => owner)
    bus.registerCommand(命令, () => owner)
    const runtime = new Runtime(bus, {
      getSnapshot: () => owner,
      isPublicGameEvent: () => false,
      restoreEvent: () => null,
    })
    const snapshot = runtime.getSnapshot()
    const query = runtime.query(runQuery(查询, undefined))
    const result = runtime.dispatch(issueCommand(命令, undefined)).result
    for (const copy of [snapshot, query, result]) {
      expect(copy).not.toBe(owner)
      expect(() => copy.nested.values.push(2)).toThrow(TypeError)
    }
    owner.nested.values.push(3)
    expect(snapshot.nested.values).toEqual([1])
    expect(query.nested.values).toEqual([1])
    expect(result.nested.values).toEqual([1])
    expect(runtime.getSnapshot().nested.values).toEqual([1, 3])
  })

  it("快照通知覆盖无事件命令，重复注册可独立且幂等退订", () => {
    const { runtime, bus, state } = 建运行时()
    const 命令 = defineCommand<"test.silent", void, void>("test.silent")
    bus.registerCommand(命令, () => { state.value++ })
    const seen: number[] = []
    const listener = (snapshot: 测试快照): void => { seen.push(snapshot.value) }
    const unsubscribe = runtime.subscribeSnapshot(listener)
    runtime.subscribeSnapshot(listener)
    unsubscribe()
    unsubscribe()
    runtime.dispatch(issueCommand(命令, undefined))
    expect(seen).toEqual([1])
  })

  it("业务异常原样传播，忙碌状态复位，后续命令可继续执行", () => {
    const { runtime, bus } = 建运行时()
    const 失败命令 = defineCommand<"test.failure", void, void>("test.failure")
    const error = new Error("Owner 拒绝执行")
    bus.registerCommand(失败命令, () => { throw error })
    expect(() => runtime.dispatch(issueCommand(失败命令, undefined))).toThrow(error)
    expect(runtime.getStatus()).toBe("ready")
    expect(runtime.dispatch(issueCommand(计数命令, 2)).snapshot.value).toBe(2)
  })

  it("释放后阻止所有运行与新订阅，dispose 与退订句柄幂等", () => {
    const { runtime } = 建运行时()
    const unsubscribe = runtime.subscribe(() => {})
    runtime.dispose()
    runtime.dispose()
    unsubscribe()
    expect(runtime.getStatus()).toBe("disposed")
    expect(() => runtime.dispatch(issueCommand(计数命令, 1))).toThrow("已释放")
    expect(() => runtime.getSnapshot()).toThrow("已释放")
    expect(() => runtime.subscribe(() => {})).toThrow("已释放")
    const 查询 = defineQuery<"test.disposed", void, void>("test.disposed")
    expect(() => runtime.query(runQuery(查询, undefined))).toThrow("已释放")
  })

  it("dispatch 返回事务期间公开事件与最新快照", () => {
    const { runtime } = 建运行时()
    const outcome = runtime.dispatch(issueCommand(计数命令, 5))
    expect(outcome.snapshot.value).toBe(5)
    expect(outcome.events).toEqual([{ type: "test.changed", payload: 5 }])
  })

  it("协议消息（isPublicGameEvent = false）不进入事件流", () => {
    const { runtime, bus } = 建运行时()
    bus.subscribe(广播事件, () => {
      bus.publishEvent(emitEvent(协议消息, undefined))
    })
    const outcome = runtime.dispatch(issueCommand(计数命令, 1))
    expect(outcome.events.map((event) => event.type)).toEqual(["test.changed"])
  })

  it("getSnapshot 独立于 dispatch 可随时读取", () => {
    const { runtime } = 建运行时()
    expect(runtime.getSnapshot()).toEqual({ value: 0 })
    runtime.dispatch(issueCommand(计数命令, 3))
    expect(runtime.getSnapshot()).toEqual({ value: 3 })
  })

  it("subscribe 只收到公开事件", () => {
    const { runtime, bus } = 建运行时()
    const seen: number[] = []
    runtime.subscribe((event) => {
      seen.push((event as unknown as { payload: number }).payload)
    })
    bus.publishEvent(emitEvent(协议消息, undefined))
    runtime.dispatch(issueCommand(计数命令, 7))
    expect(seen).toEqual([7])
  })

  it("subscribeRaw 收到全部消息（含协议消息）", () => {
    const { runtime, bus } = 建运行时()
    const seen: string[] = []
    runtime.subscribeRaw((type) => seen.push(type))
    bus.subscribe(广播事件, () => {
      bus.publishEvent(emitEvent(协议消息, undefined))
    })
    runtime.dispatch(issueCommand(计数命令, 1))
    expect(seen).toEqual(["test.changed", "core.protocol"])
  })
})
