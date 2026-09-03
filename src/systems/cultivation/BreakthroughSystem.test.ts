import { describe, expect, it } from "vitest"
import { planBreakthrough, findNodeByState } from "./BreakthroughSystem.ts"
import { probabilityMajorBreakthrough } from "./BreakthroughSystem.ts"
import { createInitialState } from "../../engine/GameState.ts"
import type { GameState } from "../../engine/GameState.ts"
import type { CultivationConfig } from "./cultivation.types.ts"
import type { RandomSource } from "../../engine/rng/RandomSource.ts"
import { SeededRandom } from "../../engine/rng/SeededRandom.ts"
import { createTestInnateProfile } from "../../testing/characterFixtures.ts"
import { createTestWorld } from "../../testing/worldFixtures.ts"

const CONFIG = {
  stages: [
    { id: "凡人", name: "凡人", phases: [] },
    { id: "炼气", name: "炼气", phases: ["初期", "中期"] },
  ],
  nodes: [
    {
      id: "凡人:根基",
      stage: "凡人",
      phase: null,
      requiredExp: 100,
      next: "炼气:初期",
      majorBreakthroughRate: 0.5,
    },
    { id: "炼气:初期", stage: "炼气", phase: "初期", requiredExp: 200, next: "炼气:中期" },
    { id: "炼气:中期", stage: "炼气", phase: "中期", requiredExp: null, next: null },
  ],
  entryNodeId: "凡人:根基",
} satisfies CultivationConfig

function stateAt(stage: string, phase: string | null, exp: number, seed = 1): GameState {
  return {
    ...createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed, innate: createTestInnateProfile() }),
    player: {
      id: "player",
      age: 20,
      innate: createTestInnateProfile(),
      acquired: { resources: { 气血: 100, 灵石: 0, 声望: 0, 真气: 0 }, techniques: { knownTechniqueIds: [], activeTechniqueId: null } },
      cultivation: { stage, phase, exp },
      life: { status: "alive", naturalLifespan: 80, lifespanLimit: 80, death: null },
    },
  }
}

/** 计数 next() 调用次数的探针，验证 RNG 消耗语义 */
class CountingRng implements RandomSource {
  nextCalls = 0
  private readonly inner: RandomSource

  constructor(inner: RandomSource) {
    this.inner = inner
  }

  next(): number {
    this.nextCalls++
    return this.inner.next()
  }

  // int / chance 必须经由 this.next()，保证计数覆盖所有消耗路径
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }

  chance(probability: number): boolean {
    return this.next() < probability
  }
}

const COMMAND = { type: "cultivation.breakthrough" } as const

describe("planBreakthrough", () => {
  it("phase 突破不调用 rng.next（零消耗）", () => {
    const rng = new CountingRng(new SeededRandom(42))
    const events = planBreakthrough({
      state: stateAt("炼气", "初期", 200),
      config: CONFIG,
      strategy: probabilityMajorBreakthrough,
      rng,
      command: COMMAND,
    })

    expect(events.map((event) => event.type)).toEqual([
      "cultivation.breakthrough_attempted",
      "cultivation.phase_advanced",
    ])
    expect(rng.nextCalls).toBe(0)
  })

  it("stage 突破恰好调用一次 rng.next（经 strategy）", () => {
    const rng = new CountingRng(new SeededRandom(42))
    planBreakthrough({
      state: stateAt("凡人", null, 100),
      config: CONFIG,
      strategy: probabilityMajorBreakthrough,
      rng,
      command: COMMAND,
    })
    expect(rng.nextCalls).toBe(1)
  })

  it("拒绝路径（exp 不足）完全不触碰 rng", () => {
    const rng = new CountingRng(new SeededRandom(42))
    const events = planBreakthrough({
      state: stateAt("凡人", null, 99),
      config: CONFIG,
      strategy: probabilityMajorBreakthrough,
      rng,
      command: COMMAND,
    })

    expect(events[0]?.type).toBe("command.rejected")
    expect(rng.nextCalls).toBe(0)
  })

  it("findNodeByState 按 (stage, phase) 定位节点；找不到返回 undefined", () => {
    expect(findNodeByState(CONFIG, { stage: "炼气", phase: "初期", exp: 0 })?.id).toBe("炼气:初期")
    expect(findNodeByState(CONFIG, { stage: "炼气", phase: "void", exp: 0 })).toBeUndefined()
  })

  it("自定义 strategy 可替换概率判定（未来雷劫结算的接缝）", () => {
    // 记录型 strategy：不读 rng，直接按目标 stage 决定成败
    const scripted: { decide: () => boolean } = {
      decide: () => true,
    }
    const rng = new CountingRng(new SeededRandom(7))
    const events = planBreakthrough({
      state: stateAt("凡人", null, 100),
      config: CONFIG,
      strategy: { decide: () => scripted.decide() },
      rng,
      command: COMMAND,
    })

    // 自定义 strategy 未走 chance ⇒ rng 未被消耗
    expect(rng.nextCalls).toBe(0)
    expect(events.map((event) => event.type)).toContain("cultivation.stage_advanced")
  })
})
