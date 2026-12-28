import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { GameSession, parseSeed } from "./GameSession.ts"
import type { GameRuntime } from "../../app/createGameRuntime.ts"
import { createGameRuntime } from "../../app/createGameRuntime.ts"
import { issueCommand, TICKS_PER_YEAR } from "../../core/index.ts"
import { advanceTicksCommand } from "../../core/index.ts"
import { LIFE_EVENT_POOLS } from "../../data/module/life-events/index.ts"
import { rebirthCreateCharacter } from "../../modules/rebirth/index.ts"

const peacefulPools = LIFE_EVENT_POOLS.filter((pool) => pool.id !== "遭遇")

/** 统计 Runtime 创建次数的工厂（StrictMode / 重开隔离断言用） */
function countingFactory() {
  const created: GameRuntime[] = []
  return {
    created,
    createRuntime: (seed: number) => {
      const runtime = createGameRuntime({ seed })
      created.push(runtime)
      return runtime
    },
  }
}

describe("GameSession 会话适配层", () => {
  it("开局：构造期已完成角色与世界生成，会话不再重复创建", () => {
    const factory = countingFactory()
    const session = new GameSession({ createRuntime: factory.createRuntime })
    session.start(314159)

    const view = session.getView()
    expect(view.phase).toBe("playing")
    expect(view.seed).toBe(314159)
    expect(view.snapshot?.time.year).toBe(0)
    expect(view.snapshot?.player.character?.age).toBe(2)
    expect(view.snapshot?.player.character?.life.status).toBe("alive")
    expect(view.snapshot?.world).not.toBeNull()
    expect(view.error).toBeNull()
    expect(factory.created).toHaveLength(1)
    expect(view.log).toHaveLength(1)
    expect(view.log[0]?.kind).toBe("session")
    session.dispose()
  })

  it("可复现性：同种子同操作序列得到相同快照与日志", () => {
    const run = () => {
      const session = new GameSession()
      session.start(42)
      session.advanceYear()
      session.advanceYear()
      session.advanceYear()
      const view = session.getView()
      const result = {
        snapshot: JSON.parse(JSON.stringify(view.snapshot)),
        log: view.log.map((entry) => `${entry.kind}:${entry.text}`),
      }
      session.dispose()
      return result
    }
    expect(run()).toEqual(run())
  })

  it("getView 返回缓存引用：无操作时引用稳定，推进后引用更新", () => {
    const session = new GameSession()
    session.start(7)
    const before = session.getView()
    expect(session.getView()).toBe(before)
    session.advanceYear()
    const after = session.getView()
    expect(after).not.toBe(before)
    expect(after.snapshot).not.toBe(before.snapshot)
    expect(after.snapshot?.time.year).toBe(1)
    expect(session.getView()).toBe(after)
    session.dispose()
  })

  it("日志单路径收集：推进一年恰好新增一条纪年，不重复", () => {
    const session = new GameSession()
    session.start(1)
    session.advanceYear()
    session.advanceYear()
    const years = session.getView().log.filter((entry) => entry.kind === "time.advanced")
    expect(years.map((entry) => entry.text)).toEqual(["第 1 年", "第 2 年"])
    session.dispose()
  })

  it("读取视图与快照不推进游戏状态、不消费 RNG", () => {
    const session = new GameSession()
    session.start(99)
    const rngBefore = session.getView().snapshot?.rng.state
    for (let i = 0; i < 20; i++) {
      session.getView()
    }
    expect(session.getView().snapshot?.rng.state).toBe(rngBefore)
    expect(session.getView().snapshot?.time.year).toBe(0)
    session.dispose()
  })

  it("拒绝命令：经事件流反馈到日志，状态与 RNG 零变更", () => {
    const session = new GameSession()
    session.start(5)
    const rngBefore = session.getView().snapshot?.rng.state

    session.dispatch(issueCommand(advanceTicksCommand, { amount: 0 }))

    const view = session.getView()
    expect(view.error).toBeNull()
    expect(view.snapshot?.time.year).toBe(0)
    expect(view.snapshot?.rng.state).toBe(rngBefore)
    const rejected = view.log.filter((entry) => entry.kind === "command.rejected")
    expect(rejected).toHaveLength(1)
    session.dispose()
  })

  it("Owner 异常：捕获并展示错误，回读状态，不自动重试", () => {
    const session = new GameSession({ createRuntime: (seed) => createGameRuntime({ seed, pools: peacefulPools }) })
    session.start(5)
    const rngBefore = session.getView().snapshot?.rng.state

    // 重复创建角色：Character 拒绝重复初始化（零 RNG 消耗）
    session.dispatch(issueCommand(rebirthCreateCharacter, undefined))

    const view = session.getView()
    expect(view.error).toContain("指令执行失败")
    expect(view.snapshot?.rng.state).toBe(rngBefore)
    expect(view.snapshot?.player.character?.age).toBe(13)
    // 仍可继续正常推进（会话未被异常破坏）
    session.dismissError()
    expect(session.getView().error).toBeNull()
    session.advanceYear()
    expect(session.getView().snapshot?.time.year).toBe(1)
    session.dispose()
  })

  it("监听器异常：命令已结算不重复执行，错误如实呈现", () => {
    const session = new GameSession({ createRuntime: (seed) => createGameRuntime({ seed, pools: peacefulPools }) })
    session.start(5)
    const unsubscribe = session.subscribe(() => {
      throw new Error("模拟界面渲染异常")
    })

    session.advanceYear()

    const view = session.getView()
    expect(view.error).toContain("未重复执行")
    // 命令已经落地：年份恰好推进一次
    expect(view.snapshot?.time.year).toBe(1)
    unsubscribe()
    session.dismissError()
    session.advanceYear()
    expect(session.getView().snapshot?.time.year).toBe(2)
    session.dispose()
  })

  it("重新开始：旧 Runtime 释放、订阅清理，新局互不干扰", () => {
    const created: GameRuntime[] = []
    const session = new GameSession({
      createRuntime: (seed) => {
        const runtime = createGameRuntime({ seed, pools: peacefulPools })
        created.push(runtime)
        return runtime
      },
    })
    session.start(1)
    session.advanceYear()
    expect(created).toHaveLength(1)
    const oldRuntime = created[0]

    session.start(2)

    expect(created).toHaveLength(2)
    expect(oldRuntime?.getStatus()).toBe("disposed")
    const view = session.getView()
    expect(view.seed).toBe(2)
    expect(view.snapshot?.time.year).toBe(0)
    expect(view.log.filter((entry) => entry.kind === "time.advanced")).toHaveLength(0)

    session.advanceYear()
    const years = session.getView().log.filter((entry) => entry.kind === "time.advanced")
    expect(years.map((entry) => entry.text)).toEqual(["第 1 年"])
    expect(oldRuntime?.getStatus()).toBe("disposed")
    session.dispose()
  })

  it("dispose 后推进为空操作，重复 dispose 安全", () => {
    const factory = countingFactory()
    const session = new GameSession({ createRuntime: factory.createRuntime })
    session.start(1)
    session.dispose()
    session.dispose()
    session.advanceYear()
    expect(factory.created[0]?.getStatus()).toBe("disposed")
  })

  it("非法种子在创建 Runtime 之前被拒绝", () => {
    const factory = countingFactory()
    const session = new GameSession({ createRuntime: factory.createRuntime })
    expect(() => session.start(1.5)).toThrow(RangeError)
    expect(factory.created).toHaveLength(0)
    session.dispose()
  })
})

describe("parseSeed 种子校验", () => {
  it("接受十进制整数", () => {
    expect(parseSeed("314159")).toBe(314159)
    expect(parseSeed(" 42 ")).toBe(42)
    expect(parseSeed("-7")).toBe(-7)
  })

  it("拒绝空串、小数、非数字与超出安全整数范围", () => {
    expect(parseSeed("")).toBeNull()
    expect(parseSeed("1.5")).toBeNull()
    expect(parseSeed("abc")).toBeNull()
    expect(parseSeed("0x10")).toBeNull()
    expect(parseSeed("99999999999999999999")).toBeNull()
  })
})


describe("暂停、正常、2 倍速与 4 倍速", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("默认暂停；选择速度不立即推进，重复选择不重置计时器，暂停后停止", () => {
    const session = new GameSession()
    session.start(42)
    vi.advanceTimersByTime(10000)
    expect(session.getView().speed).toBe(0)
    expect(session.getView().snapshot?.time.ticks).toBe(0)
    session.setSpeed(1)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(999)
    expect(session.getView().snapshot?.time.ticks).toBe(0)
    session.setSpeed(1)
    vi.advanceTimersByTime(1)
    expect(session.getView().snapshot?.time.ticks).toBe(1)
    session.setSpeed(2)
    expect(session.getView().snapshot?.time.ticks).toBe(1)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(499)
    expect(session.getView().snapshot?.time.ticks).toBe(1)
    vi.advanceTimersByTime(1)
    expect(session.getView().snapshot?.time.ticks).toBe(2)
    session.setSpeed(4)
    vi.advanceTimersByTime(249)
    expect(session.getView().snapshot?.time.ticks).toBe(2)
    vi.advanceTimersByTime(1)
    expect(session.getView().snapshot?.time.ticks).toBe(3)
    vi.advanceTimersByTime(250)
    expect(session.getView().snapshot?.time).toEqual({ ticks: 4, year: 0, season: 2, tickOfSeason: 0 })
    session.setSpeed(0)
    expect(vi.getTimerCount()).toBe(0)
    const paused = session.getView()
    vi.advanceTimersByTime(10000)
    expect(session.getView()).toBe(paused)
    session.setSpeed(2)
    vi.advanceTimersByTime(500)
    expect(session.getView().snapshot?.time.ticks).toBe(5)
    session.dispose()
  })

  it("三档速度推进相同 Tick 数，日志、完整快照和 RNG 完全相同", () => {
    const results = ([1, 2, 4] as const).map(speed => {
      const session = new GameSession({ createRuntime: (seed) => createGameRuntime({ seed, pools: peacefulPools }) })
      session.start(314159)
      session.setSpeed(speed)
      vi.advanceTimersByTime(3 * TICKS_PER_YEAR * 1000 / speed)
      session.setSpeed(0)
      const { snapshot, log } = session.getView()
      expect(snapshot?.time.year).toBe(3)
      session.dispose()
      return { snapshot, log }
    })
    expect(results[1]).toEqual(results[0])
    expect(results[2]).toEqual(results[0])
  })

  it("寿终自动停止，后续计时不产生拒绝日志、不增加年龄或消耗 RNG", () => {
    const session = new GameSession({ createRuntime: (seed) => createGameRuntime({ seed, pools: peacefulPools }) })
    session.start(314159)
    session.setSpeed(4)
    vi.advanceTimersByTime(300 * TICKS_PER_YEAR * 250)
    expect(session.getView().snapshot?.player.character?.age).toBe(256)
    expect(session.getView().snapshot?.time.year).toBe(254)
    expect(session.getView().endgameBlocker).not.toBeNull()
    expect(session.getView().automatic).toBe(false)
    expect(session.getView().speed).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    const before = session.getView()
    session.setSpeed(1); session.setSpeed(2); session.setSpeed(4)
    vi.advanceTimersByTime(10000)
    expect(session.getView()).toBe(before)
    expect(session.getView().log.filter(e => e.kind === "command.rejected")).toEqual([])
    session.dispose()
  })

  it("重开、返回与卸载清理计时器，不把上一局的 Tick 带入新局", () => {
    const session = new GameSession()
    session.start(42)
    session.setSpeed(4)
    vi.advanceTimersByTime(250)
    session.start(7)
    expect(session.getView().speed).toBe(0)
    expect(session.getView().automatic).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(session.getView().snapshot?.time.ticks).toBe(0)
    session.setSpeed(2)
    session.backToStart()
    expect(vi.getTimerCount()).toBe(0)
    session.start(8)
    session.setSpeed(4)
    session.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it("计时期间通知异常停止自动推进，不重试已结算 Tick，关闭错误后才能恢复", () => {
    const session = new GameSession()
    session.start(5)
    session.setSpeed(4)
    const unsubscribe = session.subscribe(() => { throw new Error("通知异常") })
    vi.advanceTimersByTime(250)
    expect(session.getView().error).toContain("未重复执行")
    expect(session.getView().automatic).toBe(false)
    expect(session.getView().speed).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    session.setSpeed(1)
    vi.advanceTimersByTime(10000)
    expect(session.getView().snapshot?.time.ticks).toBe(1)
    unsubscribe()
    session.dismissError()
    session.setSpeed(2)
    vi.advanceTimersByTime(500)
    expect(session.getView().snapshot?.time.ticks).toBe(2)
    session.dispose()
  })
})
