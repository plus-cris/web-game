import { TICKS_PER_YEAR, currentTimeQuery } from "./index.ts"
import { describe, expect, it } from "vitest"
import { CoreBus } from "../bus/index.ts"
import { issueCommand } from "../contracts/command.ts"
import { runQuery } from "../contracts/query.ts"
import { emitEvent } from "../contracts/event.ts"
import { commandRejected } from "../contracts/protocol.ts"
import { timeAdvanced, tickStarted, tickCompleted, tickInterrupted, advanceTicksCommand, currentYearQuery } from "./index.ts"
import { ClockModule } from "./Module.ts"

function 建装配(options?: { interrupted?: () => boolean }) {
  const bus = new CoreBus()
  const clock = new ClockModule(options)
  clock.register(bus)
  return { bus, clock }
}

describe("ClockModule", () => {
  it.each([NaN, Infinity, -1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1])("非法推进 %s 不修改时钟引用", (amount) => {
    const { bus, clock } = 建装配()
    const before = clock.getState()
    const result = bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount }))
    expect(result.executedTicks).toBe(0)
    expect(clock.getState()).toBe(before)
  })

  it("目标时间溢出时整条命令拒绝，不部分推进", () => {
    const { bus, clock } = 建装配()
    clock.restore({ ticks: Number.MAX_SAFE_INTEGER - 1 })
    const before = clock.getState()
    const started: number[] = []
    bus.subscribe(tickStarted, ({ tickIndex }) => started.push(tickIndex))
    expect(bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 2 })).executedTicks).toBe(0)
    expect(clock.getState()).toBe(before)
    expect(started).toEqual([])
  })

  it("存档校验失败保留当前状态，合法存档复制后冻结", () => {
    const { clock } = 建装配()
    const saved = { ticks: 12 }
    clock.restore(saved)
    saved.ticks = 99
    expect(clock.getState().ticks).toBe(12)
    expect(Object.isFrozen(clock.getState())).toBe(true)
    const before = clock.getState()
    for (const year of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => clock.restore({ ticks: year })).toThrow(RangeError)
      expect(clock.getState()).toBe(before)
    }
  })

  it("嵌套推进与推进中恢复存档均在写入前失败，外层顺序保持稳定", () => {
    const { bus, clock } = 建装配()
    const order: number[] = []
    bus.subscribe(tickCompleted, ({ tickIndex }) => {
      expect(() => bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 10 }))).toThrow("重入")
      expect(() => clock.restore({ ticks: 100 })).toThrow("重入")
      order.push(tickIndex + 1)
    })
    expect(bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 2 })).executedTicks).toBe(2)
    expect(order).toEqual([1, 2])
    expect(clock.getState().ticks).toBe(2)
  })

  it("completed 订阅者中的中断不会多推进下一个 Tick", () => {
    let interrupted = false
    const { bus, clock } = 建装配({ interrupted: () => interrupted })
    bus.subscribe(tickCompleted, () => { interrupted = true })
    const result = bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 5 }))
    expect(result).toEqual({ executedTicks: 1, interrupted: true })
    expect(clock.getState().ticks).toBe(1)
  })

  it("Tick 内嵌套事件全部处理后检测中断", () => {
    let interrupted = false
    const { bus } = 建装配({ interrupted: () => interrupted })
    bus.subscribe(tickCompleted, () => bus.publishEvent(emitEvent(commandRejected, {
      command: null, reason: "测试中断事实",
    })))
    bus.subscribe(commandRejected, () => { interrupted = true })
    expect(bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 5 }))).toEqual({
      executedTicks: 1, interrupted: true,
    })
  })

  it("每满 16 Tick 才发布一条年度 time.advanced", () => {
    const { bus } = 建装配()
    const seen: Array<{ from: number; to: number }> = []
    bus.subscribe(timeAdvanced, (payload) => seen.push(payload))
    const result = bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 3 * TICKS_PER_YEAR }))
    expect(result).toEqual({ executedTicks: 3 * TICKS_PER_YEAR, interrupted: false })
    expect(seen).toEqual([
      { from: 0, to: 1 },
      { from: 1, to: 2 },
      { from: 2, to: 3 },
    ])
  })

  it("time.advanced 发布点保证 year 已落地（查询读到最新值）", () => {
    const { bus } = 建装配()
    const years: number[] = []
    bus.subscribe(timeAdvanced, () => {
      years.push(bus.executeQuery(runQuery(currentYearQuery, undefined)).year)
    })
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 2 * TICKS_PER_YEAR }))
    expect(years).toEqual([1, 2])
  })

  it("amount 非法：发布 command.rejected，零推进零消耗", () => {
    const { bus } = 建装配()
    const rejections: string[] = []
    bus.subscribe(commandRejected, (payload) => rejections.push(payload.reason))
    const result = bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 0 }))
    expect(result).toEqual({ executedTicks: 0, interrupted: false })
    expect(rejections).toHaveLength(1)
    expect(rejections[0]).toContain("正整数")
    expect(bus.executeQuery(runQuery(currentYearQuery, undefined))).toEqual({
      year: 0,
    })
  })

  it("中断谓词为真：当前 Tick 完成后停止剩余 Tick，结果携带 executedTicks/interrupted", () => {
    const { bus } = 建装配({ interrupted: () => true })
    const interruptedPayloads: number[] = []
    bus.subscribe(tickInterrupted, (payload) => interruptedPayloads.push(payload.executedTicks))
    const result = bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 5 }))
    expect(result).toEqual({ executedTicks: 1, interrupted: true })
    expect(interruptedPayloads).toEqual([1])
  })

  it("中断发生在本 Tick 完成消息处理完毕之后", () => {
    let complete = false
    const { bus } = 建装配({ interrupted: () => complete })
    const order: string[] = []
    bus.subscribe(tickCompleted, () => { order.push("completed"); complete = true })
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 3 }))
    // 第一个 Tick 的 completed 已完整处理，之后才中断
    expect(order).toEqual(["completed"])
  })

  it("订阅者顺序即注册顺序：先注册的 handler 先执行（顺序显式稳定）", () => {
    const { bus } = 建装配()
    const order: string[] = []
    bus.subscribe(tickCompleted, () => order.push("第一订阅者"))
    bus.subscribe(tickCompleted, () => order.push("第二订阅者"))
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 1 }))
    expect(order).toEqual(["第一订阅者", "第二订阅者"])
  })

  it("restore 恢复年末 Tick 后继续推进（存档语义）", () => {
    const { bus, clock } = 建装配()
    clock.restore({ ticks: 42 * TICKS_PER_YEAR - 1 })
    const seen: number[] = []
    bus.subscribe(timeAdvanced, (payload) => seen.push(payload.from))
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 1 }))
    expect(seen).toEqual([41])
    expect(clock.getState()).toEqual({ ticks: 42 * TICKS_PER_YEAR })
  })

  it("重复注册命令显式失败（一个 Command 一个 Owner Handler）", () => {
    const { bus } = 建装配()
    const second = new ClockModule()
    expect(() => second.register(bus)).toThrow()
  })
})

describe("季度与年末边界", () => {
  it.each([
    [0, 0, 1, 0], [1, 0, 1, 1], [3, 0, 1, 3], [4, 0, 2, 0],
    [15, 0, 4, 3], [16, 1, 1, 0], [17, 1, 1, 1], [32, 2, 1, 0],
  ])("累计 %i Tick 对应 %i 年 第%i季，季内进度 %i", (ticks, year, season, tickOfSeason) => {
    const { bus, clock } = 建装配()
    if (ticks > 0) bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: ticks }))
    expect(clock.getState()).toEqual({ ticks })
    expect(bus.executeQuery(runQuery(currentTimeQuery, undefined))).toEqual({ ticks, year, season, tickOfSeason })
    expect(bus.executeQuery(runQuery(currentYearQuery, undefined))).toEqual({ year })
  })

  it("恢复季中存档保留季内进度，下一 Tick 正确换季", () => {
    const { bus, clock } = 建装配()
    clock.restore({ ticks: 7 })
    expect(bus.executeQuery(runQuery(currentTimeQuery, undefined))).toEqual({ ticks: 7, year: 0, season: 2, tickOfSeason: 3 })
    bus.dispatchCommand(issueCommand(advanceTicksCommand, { amount: 1 }))
    expect(bus.executeQuery(runQuery(currentTimeQuery, undefined))).toEqual({ ticks: 8, year: 0, season: 3, tickOfSeason: 0 })
  })
})
