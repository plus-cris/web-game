import { describe, expect, it, vi } from "vitest"
import { CoreBus, issueCommand, runQuery } from "../../core/index.ts"
import { WORLD_CONFIG } from "../../data/module/world/index.ts"
import { createGameRuntime } from "../../app/createGameRuntime.ts"
import { createInitialState } from "../../testing/createInitialState.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { RngModule, createRngState, rngNext, rngStateQuery } from "../rng/index.ts"
import {
  WorldModule, createWorldState, generateWorld, validateWorldTables,
  worldGenerate, worldStateQuery, QI_CONCENTRATION_IDS, WORLD_BACKGROUND_IDS,
} from "./index.ts"
import type { WorldState, WorldTablesConfig } from "./index.ts"

function setup(tables?: WorldTablesConfig) {
  const bus = new CoreBus()
  new RngModule(createRngState(314159)).register(bus)
  const owner = new WorldModule(tables ? { tables } : {})
  owner.register(bus)
  return { bus, owner }
}

describe("World Owner 边界", () => {
  it("公开生成锁定两个 ID、键序、两次随机终点，查询和重复命令零消耗零事件", () => {
    const { bus, owner } = setup()
    const events = vi.fn()
    bus.subscribeAll(events)
    const state = bus.dispatchCommand(issueCommand(worldGenerate, undefined))
    expect(JSON.stringify(state)).toBe('{"qiConcentrationId":"灵气稀薄","backgroundId":"百宗并立"}')
    const rng = bus.executeQuery(runQuery(rngStateQuery, undefined))
    expect(rng).toEqual({ state: -631521511 })
    expect(bus.executeQuery(runQuery(worldStateQuery, undefined))).toBe(state)
    expect(owner.getState()).toBe(state)
    expect(Object.isFrozen(state)).toBe(true)
    expect(Reflect.set(state, "backgroundId", "黄金大世")).toBe(false)
    expect(() => bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toThrow(/重复抽取/)
    expect(owner.getState()).toBe(state)
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual(rng)
    expect(events).not.toHaveBeenCalled()
  })

  it("构造时复制全部注入配置，调用方后续调参不能影响本局抽取", () => {
    const tables = structuredClone(WORLD_CONFIG)
    const { bus } = setup(tables)
    for (const definition of Object.values(tables.qiConcentration)) definition.weight = 0
    tables.qiConcentration.灵气极盛.weight = 1
    tables.background.百宗并立.weight = 0
    expect(bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toEqual({
      qiConcentrationId: "灵气稀薄", backgroundId: "百宗并立",
    })
    expect(Object.isFrozen(tables.qiConcentration)).toBe(false)
  })

  it("默认数据与 ID 表冻结，防止公共引用污染后续开局", () => {
    expect(Object.isFrozen(WORLD_CONFIG)).toBe(true)
    for (const table of [WORLD_CONFIG.qiConcentration, WORLD_CONFIG.background]) {
      expect(Object.isFrozen(table)).toBe(true)
      for (const definition of Object.values(table)) expect(Object.isFrozen(definition)).toBe(true)
    }
    expect(Object.isFrozen(QI_CONCENTRATION_IDS)).toBe(true)
    expect(Object.isFrozen(WORLD_BACKGROUND_IDS)).toBe(true)
  })

  it("恢复存档复制冻结，拒绝坏 ID 和非对象，失败保留原引用且零随机", () => {
    const { bus, owner } = setup()
    const input: { qiConcentrationId: string; backgroundId: string } = {
      qiConcentrationId: "灵气平常", backgroundId: "百宗并立",
    }
    const rng = bus.executeQuery(runQuery(rngStateQuery, undefined))
    owner.restore(input)
    const saved = owner.getState()
    expect(saved).not.toBe(input)
    input.backgroundId = "黄金大世"
    expect(saved?.backgroundId).toBe("百宗并立")
    expect(Object.isFrozen(saved)).toBe(true)
    for (const bad of [null, [], 1, {}, { ...input, qiConcentrationId: "未知" }, { ...input, backgroundId: 1 }]) {
      expect(() => owner.restore(bad)).toThrow(RangeError)
      expect(owner.getState()).toBe(saved)
    }
    expect(() => bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toThrow(/重复抽取/)
    expect(bus.executeQuery(runQuery(rngStateQuery, undefined))).toEqual(rng)
  })

  it("恢复事实不受当前抽取权重限制，也不持久化额外派生字段", () => {
    const tables = structuredClone(WORLD_CONFIG)
    tables.qiConcentration.灵气极盛.weight = 0
    const { owner } = setup(tables)
    owner.restore({ qiConcentrationId: "灵气极盛", backgroundId: "黄金大世", speedBonusBps: 999 })
    expect(owner.getState()).toEqual({ qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" })
  })

  it("坏表、未知 ID 和总权重溢出在抽取前拒绝，构造阶段也拒绝", () => {
    const next = vi.fn(() => 0)
    const rng = { next, int: vi.fn(() => 0), chance: vi.fn(() => false) }
    const overflow = structuredClone(WORLD_CONFIG)
    for (const definition of Object.values(overflow.background)) definition.weight = Number.MAX_VALUE
    const invalid: unknown[] = [
      null, {}, { qiConcentration: null, background: [] },
      { ...WORLD_CONFIG, background: { ...WORLD_CONFIG.background, 百宗并立: null } },
      { ...WORLD_CONFIG, background: { ...WORLD_CONFIG.background, 未知: {} } }, overflow,
    ]
    for (const bad of invalid) {
      expect(validateWorldTables(bad).length).toBeGreaterThan(0)
      // 模拟 JS / JSON 注入绕过静态契约，运行期校验必须拒绝。
      const tables = bad as WorldTablesConfig
      expect(() => generateWorld(rng, tables)).toThrow(RangeError)
      expect(() => new WorldModule({ tables })).toThrow(RangeError)
    }
    expect(next).not.toHaveBeenCalled()
    expect(rng.int).not.toHaveBeenCalled()
    expect(rng.chance).not.toHaveBeenCalled()
  })

  it("随机回调不能重入生成或恢复，失败释放保护以便重试", () => {
    const bus = new CoreBus()
    const owner = new WorldModule()
    owner.register(bus)
    let fail = true
    let calls = 0
    bus.registerCommand(rngNext, () => {
      calls++
      expect(() => bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toThrow(/重入/)
      expect(() => owner.restore({ qiConcentrationId: "灵气极盛", backgroundId: "黄金大世" })).toThrow(/生成中/)
      if (fail) throw new Error("随机源暂不可用")
      return 0
    })
    expect(() => bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toThrow(/暂不可用/)
    expect(owner.getState()).toBeNull()
    fail = false
    expect(bus.dispatchCommand(issueCommand(worldGenerate, undefined))).toEqual({
      qiConcentrationId: "灵气枯竭", backgroundId: "传承断绝",
    })
    expect(calls).toBe(3)
  })

  it("旧生产初始化委托 Owner 规则，不保留外部世界引用", () => {
    const input: WorldState = { qiConcentrationId: "灵气平常", backgroundId: "百宗并立" }
    const state = createInitialState({ world: input, seed: 1, innate: createTestInnateProfile(), naturalLifespan: 80 })
    expect(state.world).not.toBe(input)
    expect(state.world).toEqual(createWorldState(input))
    expect(Object.isFrozen(state.world)).toBe(true)
    expect(Reflect.set(input, "backgroundId", "黄金大世")).toBe(true)
    expect(state.world.backgroundId).toBe("百宗并立")
  })

  it("Runtime 恢复世界后推进 Tick 不重随、不消费随机", () => {
    const original = createGameRuntime({ seed: 314159 })
    const saved = original.getSnapshot()
    if (saved.player.character === null || saved.world === null) throw new Error("开局缺少状态")
    const restore = structuredClone({ ...saved, ticks: saved.time.ticks, character: saved.player.character, world: saved.world, rng: saved.rng })
    const runtime = createGameRuntime({ restore, pools: [] })
    Reflect.set(restore.world, "backgroundId", "黄金大世")
    const after = runtime.advanceTicks(3)
    expect(after.snapshot.world).toEqual(saved.world)
    expect(after.snapshot.rng).toEqual(saved.rng)
    expect(runtime.query(runQuery(worldStateQuery, undefined))).toEqual(saved.world)
    original.dispose()
    runtime.dispose()
  })
})
