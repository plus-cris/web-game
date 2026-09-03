import type { LifeConfig } from "../systems/life/life.types.ts"
import { describe, expect, it } from "vitest"
import { CULTIVATION_CONFIG } from "./cultivation.ts"
import { LIFE_EVENT_POOLS } from "./life-events.ts"
import {
  AFFINITY_KEY_BY_ELEMENT,
  ATTRIBUTE_ELEMENT_MATRIX,
  ELEMENTS,
  ELEMENT_CONTROLS,
  ELEMENT_GENERATES,
  BRANCH_ELEMENT,
  STEM_ELEMENT,
} from "./reincarnation.ts"
import { GameEngine } from "../engine/GameEngine.ts"
import { createInitialState } from "../engine/GameState.ts"
import type { DeathCause } from "../engine/GameState.ts"
import { RESOURCE_CONFIG } from "./resources.ts"
import { RESOURCE_IDS } from "../engine/resources/resource.types.ts"
import type { Element } from "../engine/CharacterProfile.ts"
import { CULTIVATION_CONFIG as PRODUCTION_CULTIVATION } from "./cultivation.ts"
import { characterGenesisAggregator } from "../simulator/scenarios/character-genesis/CharacterGenesisAggregator.ts"
import { characterGenesisScenario } from "../simulator/scenarios/character-genesis/CharacterGenesisScenario.ts"
import { fullLifeAggregator } from "../simulator/scenarios/full-life/FullLifeAggregator.ts"
import { fullLifeScenario } from "../simulator/scenarios/full-life/FullLifeScenario.ts"
import { FULL_LIFE_DEATH_CAUSES } from "../simulator/scenarios/full-life/FullLifeTypes.ts"
import { createTestInnateProfile } from "../testing/characterFixtures.ts"
import type { MajorBreakthroughStrategy } from "../systems/cultivation/cultivation.types.ts"
import { createTestWorld } from "../testing/worldFixtures.ts"

/** 锁定寿元的测试 LifeConfig：偏移与体质系数归零，寿元恒等于 n */
function fixedLife(n: number): LifeConfig {
  return { baseLifespan: n, randomOffsetMin: 0, randomOffsetMax: 0, constitutionFactor: 0 }
}

/**
 * 领域值中文化的总验收（v0.8 重构）：
 * 游戏世界中的运行时领域值（五行 / 境界 / 死因 / 事件 / Outcome / flag）
 * 直接使用中文，不再维护「英文 ID + 中文显示名」双轨体系。
 * 本文件只断言生产数据表与端到端链路上的领域字符串。
 */

/** 炼气体系全部合法节点 ID（凡人:根基 → 炼气:大圆满） */
const EXPECTED_NODE_IDS = [
  "凡人:根基",
  "炼气:初期",
  "炼气:中期",
  "炼气:后期",
  "炼气:大圆满",
] as const

/** 生产事件池 → 池 ID（中文） */
const EXPECTED_POOL_IDS = ["终局", "修炼", "日常", "奇遇"] as const

/** 生产 LifeEvent ID → 所属池 ID（v0.9 起新增 同道指点/静养生息/坊市购药） */
const EXPECTED_EVENTS_BY_POOL = {
  终局: ["寿终正寝"],
  修炼: ["老道传法", "潜心修炼", "偶有所悟", "同道指点"],
  日常: ["平淡的一天", "杂役磨砺", "静养生息", "坊市购药"],
  奇遇: ["云游老道", "古迹奇遇", "萍水相逢"],
} as const

describe("五行领域值（中文）", () => {
  it("ELEMENTS 顺序为 木火土金水", () => {
    expect(ELEMENTS).toEqual(["木", "火", "土", "金", "水"])
  })

  it("天干 / 地支五行映射全表为中文值", () => {
    expect(STEM_ELEMENT).toEqual({
      甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土",
      己: "土", 庚: "金", 辛: "金", 壬: "水", 癸: "水",
    })
    expect(BRANCH_ELEMENT).toEqual({
      子: "水", 丑: "土", 寅: "木", 卯: "木", 辰: "土", 巳: "火",
      午: "火", 未: "土", 申: "金", 酉: "金", 戌: "土", 亥: "水",
    })
  })

  it("相生 / 相克表与亲和键映射使用中文五行键", () => {
    expect(ELEMENT_GENERATES).toEqual({
      木: "火", 火: "土", 土: "金", 金: "水", 水: "木",
    })
    expect(ELEMENT_CONTROLS).toEqual({
      木: "土", 火: "金", 土: "水", 金: "木", 水: "火",
    })
    expect(AFFINITY_KEY_BY_ELEMENT).toEqual({
      木: "wood", 火: "fire", 土: "earth", 金: "metal", 水: "water",
    })
    expect(Object.keys(ATTRIBUTE_ELEMENT_MATRIX)).toEqual(["木", "火", "土", "金", "水"])
  })
})

describe("修炼境界领域值（中文）", () => {
  it("stages：凡人无 phase，炼气四 phase 为 初期/中期/后期/大圆满", () => {
    expect(CULTIVATION_CONFIG.stages).toEqual([
      { id: "凡人", name: "凡人", phases: [] },
      { id: "炼气", name: "炼气", phases: ["初期", "中期", "后期", "大圆满"] },
    ])
  })

  it("节点链：entry 凡人:根基，沿 next 走到 炼气:大圆满 顶点", () => {
    expect(CULTIVATION_CONFIG.entryNodeId).toBe("凡人:根基")
    const nodesById = new Map(CULTIVATION_CONFIG.nodes.map((node) => [node.id, node]))
    const visited: string[] = []
    let current = nodesById.get(CULTIVATION_CONFIG.entryNodeId)
    while (current !== undefined && current.next !== null) {
      visited.push(current.id)
      current = nodesById.get(current.next)
    }
    expect(visited).toEqual(EXPECTED_NODE_IDS.slice(0, -1))
    expect(current?.id).toBe("炼气:大圆满")
    expect(current?.next).toBeNull()
  })

  it("节点的 stage / phase 字段与其中文节点 ID 对齐", () => {
    const phasesByStage = new Map(CULTIVATION_CONFIG.stages.map((stage) => [stage.id, stage.phases]))
    for (const node of CULTIVATION_CONFIG.nodes) {
      // noUncheckedIndexedAccess 下避免数组解构的 string | undefined
      const separatorIndex = node.id.indexOf(":")
      const stagePart = node.id.slice(0, separatorIndex)
      const namePart = node.id.slice(separatorIndex + 1)
      expect(node.stage).toBe(stagePart)
      const phases = phasesByStage.get(stagePart)
      expect(phases).toBeDefined()
      if (phases !== undefined && phases.length > 0) {
        // 有 phase 体系的大境界（炼气）：节点名即 phase，且必须在声明列表内
        expect(node.phase).toBe(namePart)
        expect(phases).toContain(namePart)
      } else {
        // 无 phase 体系的大境界（凡人）：节点名「根基」是领域命名，phase 为 null
        expect(node.phase).toBeNull()
      }
    }
  })

  it("createInitialState 默认从 凡人:根基 起步（stage=凡人, phase=null）", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    expect(state.player.cultivation).toEqual({ stage: "凡人", phase: null, exp: 0 })
  })

  it("凡人突破成功后进入 炼气·初期（stage=炼气, phase=初期）", () => {
    const base = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 11, innate: createTestInnateProfile() })
    const alwaysSucceed: MajorBreakthroughStrategy = { decide: () => true }
    const engine = new GameEngine(
      {
        ...base,
        player: {
          ...base.player,
          cultivation: { stage: "凡人", phase: null, exp: 100 },
        },
      },
      [],
      { config: PRODUCTION_CULTIVATION, strategy: alwaysSucceed },
    )
    const { state, events } = engine.dispatch({ type: "cultivation.breakthrough" })

    expect(events).toContainEqual({
      type: "cultivation.stage_advanced",
      characterId: "player",
      fromStage: "凡人",
      toStage: "炼气",
      toPhase: "初期",
      exp: 100,
    })
    expect(state.player.cultivation).toEqual({ stage: "炼气", phase: "初期", exp: 100 })
  })
})

describe("死因领域值（中文）", () => {
  it("生产终局事件的 character.die cause 为 寿尽", () => {
    const terminal = LIFE_EVENT_POOLS.find((pool) => pool.id === "终局")
    const death = terminal?.events[0]
    expect(death?.effects).toEqual([{ type: "character.die", cause: "寿尽" as DeathCause }])
  })

  it("FULL_LIFE_DEATH_CAUSES 只含 寿尽", () => {
    expect(FULL_LIFE_DEATH_CAUSES).toEqual(["寿尽"])
  })
})

describe("后天资源领域值（中文，v0.9）", () => {
  it("资源配置四键齐全：气血 / 灵石 / 声望 / 真气（v0.11 增真气）", () => {
    expect(Object.keys(RESOURCE_CONFIG)).toEqual(["气血", "灵石", "声望", "真气"])
    expect(RESOURCE_IDS).toEqual(["气血", "灵石", "声望", "真气"])
  })

  it("资源数值口径：气血 0~100 初值 100，灵石 0~∞ 初值 0，声望 -100~100 初值 0，真气 0~∞ 初值 0", () => {
    expect(RESOURCE_CONFIG["气血"]).toEqual({ initial: 100, min: 0, max: 100 })
    expect(RESOURCE_CONFIG["灵石"]).toEqual({ initial: 0, min: 0, max: null })
    expect(RESOURCE_CONFIG["声望"]).toEqual({ initial: 0, min: -100, max: 100 })
    expect(RESOURCE_CONFIG["真气"]).toEqual({ initial: 0, min: 0, max: null })
  })

  it("createInitialState 默认落表：acquired.resources 与配置初值一致", () => {
    const state = createInitialState({ world: createTestWorld(), naturalLifespan: 80, seed: 1, innate: createTestInnateProfile() })
    expect(state.player.acquired.resources).toEqual({ 气血: 100, 灵石: 0, 声望: 0, 真气: 0 })
  })
})

describe("人生事件领域值（中文）", () => {
  it("四个池 ID 按声明顺序为 终局/修炼/日常/奇遇", () => {
    expect(LIFE_EVENT_POOLS.map((pool) => pool.id)).toEqual([...EXPECTED_POOL_IDS])
  })

  it("每个池的事件 ID 与事件内容键全部中文", () => {
    for (const pool of LIFE_EVENT_POOLS) {
      const expectedIds = EXPECTED_EVENTS_BY_POOL[pool.id as keyof typeof EXPECTED_EVENTS_BY_POOL]
      expect(pool.events.map((event) => event.id)).toEqual([...expectedIds])
    }
  })

  it("Outcome ID 使用中文（以 杂役磨砺 为例）", () => {
    const chore = LIFE_EVENT_POOLS
      .find((pool) => pool.id === "日常")
      ?.events.find((event) => event.id === "杂役磨砺")
    expect(chore).toBeDefined()
    // 收窄依据：effects / outcomes 是判别联合，“outcomes” in 事件 落到 Outcome 分支
    const choreOutcomes = chore !== undefined && "outcomes" in chore ? chore.outcomes : undefined
    expect(choreOutcomes?.map((outcome) => outcome.id)).toEqual(["坚持磨炼", "勉强完成"])
  })

  it("flag key 使用中文：遇见云游老道（v0.15 移除 掌握基础修炼法，功法状态单一真相）", () => {
    // v0.15 起生产 conditions 的类型联合已不含 flag.exists / flag.not_exists
    // （功法解锁改走 technique.active / technique.none）——类型层证明无 flag 条件，
    // 此处用序列化做运行期兜底：未来若重新引入 flag 条件则显式失败
    expect(JSON.stringify(LIFE_EVENT_POOLS)).not.toMatch(/flag\.(exists|not_exists)/)
    const flagKeys = new Set<string>()
    for (const pool of LIFE_EVENT_POOLS) {
      for (const event of pool.events) {
        for (const effect of event.effects ?? []) {
          // 生产内容表只使用 flag.set（flag.unset 属于协议但无内容引用）
          if (effect.type === "flag.set") {
            flagKeys.add(effect.key)
          }
        }
      }
    }
    expect(flagKeys).toEqual(new Set(["遇见云游老道"]))
  })

  it("事件链条件引用中文 eventId：云游老道 → 老道传法", () => {
    const teaches = LIFE_EVENT_POOLS
      .find((pool) => pool.id === "修炼")
      ?.events.find((event) => event.id === "老道传法")
    expect(teaches?.conditions).toContainEqual({ type: "event.occurred", eventId: "云游老道" })
  })
})

describe("端到端中文领域键（full-life 单局）", () => {
  const CHINESE_EVENT_IDS = new Set<string>(
    Object.values(EXPECTED_EVENTS_BY_POOL).flat(),
  )
  const REALM_PATTERN = /^(凡人|炼气)(:(初期|中期|后期|大圆满))?$/

  it("eventHistory / flags / 境界键 / 事件计数 / 复合 Outcome 键全部中文且可序列化", () => {
    const sample = fullLifeScenario.run({ runIndex: 0, seed: 20260901 }, { life: fixedLife(40) })

    expect(sample.deathCause).toBe("寿尽")
    expect(sample.finalRealm).toMatch(REALM_PATTERN)
    for (const eventId of Object.keys(sample.eventCounts)) {
      expect(CHINESE_EVENT_IDS.has(eventId)).toBe(true)
    }
    for (const outcomeKey of Object.keys(sample.outcomeCounts)) {
      // 复合键形如「杂役磨砺:坚持磨炼」：ASCII 冒号分隔两个中文 ID
      expect(outcomeKey).toMatch(/^[\u4e00-\u9fa5]+:[\u4e00-\u9fa5]+$/)
    }
    // 样本是纯数据：JSON 往返无损
    expect(JSON.parse(JSON.stringify(sample))).toEqual(sample)
  })

  it("聚合结果动态键为中文（境界键 / 事件键 / 复合 Outcome 键 / 死因 / 五行）", () => {
    const state = fullLifeAggregator.create()
    for (let index = 0; index < 5; index++) {
      const sample = fullLifeScenario.run({ runIndex: index, seed: 1000 + index }, { life: fixedLife(40) })
      fullLifeAggregator.add(state, sample, { runIndex: index, seed: 1000 + index })
    }
    const result = fullLifeAggregator.finalize(state)

    expect(Object.keys(result.deathCause)).toEqual(["寿尽"])
    for (const realm of Object.keys(result.finalRealm)) {
      expect(realm).toMatch(REALM_PATTERN)
    }
    for (const eventId of Object.keys(result.eventTotals)) {
      expect(CHINESE_EVENT_IDS.has(eventId)).toBe(true)
    }
    for (const outcomeKey of Object.keys(result.outcomeTotals)) {
      expect(outcomeKey).toMatch(/^[\u4e00-\u9fa5]+:[\u4e00-\u9fa5]+$/)
    }
    expect(Object.keys(result.realmByElement)).toEqual(["木", "火", "土", "金", "水"])
    expect(() => JSON.stringify(result)).not.toThrow()
  })

  it("Character Genesis 统计的五行分布键为 木火土金水", () => {
    const state = characterGenesisAggregator.create()
    for (let index = 0; index < 20; index++) {
      const sample = characterGenesisScenario.run({ runIndex: index, seed: 500 + index }, {})
      characterGenesisAggregator.add(state, sample, { runIndex: index, seed: 500 + index })
    }
    const result = characterGenesisAggregator.finalize(state)

    const elements: readonly Element[] = ELEMENTS
    expect(Object.keys(result.primaryElementDistribution)).toEqual([...elements])
    for (const element of elements) {
      expect(Object.keys(result.gradeByElement[element])).toEqual(["NORMAL", "SR", "SSR"])
    }
  })
})
