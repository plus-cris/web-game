import { describe, expect, it } from "vitest"
import { fixedLife } from "../testing/lifeFixtures.ts"
import { CULTIVATION_CONFIG } from "./module/cultivation/index.ts"
import { LIFE_EVENT_POOLS } from "./module/life-events/index.ts"
import {
  AFFINITY_KEY_BY_ELEMENT,
  ATTRIBUTE_ELEMENT_MATRIX,
  ELEMENTS,
  ELEMENT_CONTROLS,
  ELEMENT_GENERATES,
  BRANCH_ELEMENT,
  STEM_ELEMENT,
} from "./module/rebirth/index.ts"
import { DEATH_CAUSES } from "../modules/character/index.ts"
import type { Element } from "../modules/character/index.ts"
import { RESOURCE_CONFIG } from "./module/resources/index.ts"
import { RESOURCE_IDS } from "../modules/resources/index.ts"
import type { LifeEventDefinition } from "../modules/life-events/index.ts"
import { characterGenesisAggregator } from "../simulator/scenarios/character-genesis/CharacterGenesisAggregator.ts"
import { characterGenesisScenario } from "../simulator/scenarios/character-genesis/CharacterGenesisScenario.ts"
import { fullLifeAggregator } from "../simulator/scenarios/full-life/FullLifeAggregator.ts"
import { fullLifeScenario } from "../simulator/scenarios/full-life/FullLifeScenario.ts"
import { FULL_LIFE_DEATH_CAUSES } from "../simulator/scenarios/full-life/FullLifeTypes.ts"

/** 领域值中文化总验收（96 事件池 / 5 死因 / 4 资源 / 5 行 / 17 阶境界）。 */
const EXPECTED_POOL_IDS = ["终局", "遭遇", "季恢复", "修炼", "日常", "奇遇"] as const

const EXPECTED_POOL_COUNTS = {
  终局: 5,
  遭遇: 15,
  季恢复: 5,
  修炼: 18,
  日常: 22,
  奇遇: 31,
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
  it("节点的 stage / phase 字段与其中文节点 ID 对齐", () => {
    const phasesByStage = new Map(CULTIVATION_CONFIG.stages.map((stage) => [stage.id, stage.phases]))
    for (const node of CULTIVATION_CONFIG.nodes) {
      const separatorIndex = node.id.indexOf(":")
      const stagePart = node.id.slice(0, separatorIndex)
      const namePart = node.id.slice(separatorIndex + 1)
      expect(node.stage).toBe(stagePart)
      const phases = phasesByStage.get(stagePart)
      expect(phases).toBeDefined()
      if (phases !== undefined && phases.length > 0) {
        expect(node.phase).toBe(namePart)
        expect(phases).toContain(namePart)
      } else {
        expect(node.phase).toBeNull()
      }
    }
  })
})

describe("死因领域值（中文）", () => {
  it("生产终局池覆盖全部 5 种死因且包含 寿尽/天劫/战败/走火入魔/气血耗尽", () => {
    const terminal = LIFE_EVENT_POOLS.find((pool) => pool.id === "终局")
    expect(terminal?.events).toHaveLength(5)
    const causes = new Set<string>()
    for (const event of (terminal?.events ?? []) as readonly LifeEventDefinition[]) {
      const effects = event.outcomes ? event.outcomes.flatMap((o) => o.effects) : event.effects
      for (const effect of effects) {
        if (effect.type === "character.die") causes.add(effect.cause)
      }
    }
    expect(causes).toEqual(new Set(DEATH_CAUSES))
  })

  it("FULL_LIFE_DEATH_CAUSES 与 DEATH_CAUSES 一致", () => {
    expect(FULL_LIFE_DEATH_CAUSES).toEqual(["寿尽", "气血耗尽", "战败", "天劫", "走火入魔"])
  })
})

describe("后天资源领域值（中文）", () => {
  it("资源配置四键齐全：气血 / 灵石 / 声望 / 真气", () => {
    expect(Object.keys(RESOURCE_CONFIG)).toEqual(["气血", "灵石", "声望", "真气"])
    expect(RESOURCE_IDS).toEqual(["气血", "灵石", "声望", "真气"])
  })

  it("资源数值口径正确", () => {
    expect(RESOURCE_CONFIG["气血"]).toEqual({ initial: 100, min: 0, max: 100, scalesWithBattle: true })
    expect(RESOURCE_CONFIG["灵石"]).toEqual({ initial: 0, min: 0, max: null })
    expect(RESOURCE_CONFIG["声望"]).toEqual({ initial: 0, min: -100, max: 100 })
    expect(RESOURCE_CONFIG["真气"]).toEqual({ initial: 0, min: 0, max: 30, scalesWithBattle: true })
  })
})

describe("人生事件领域值（中文，96 事件）", () => {
  it("六个池 ID 与声明数量准确匹配", () => {
    expect(LIFE_EVENT_POOLS.map((pool) => pool.id)).toEqual([...EXPECTED_POOL_IDS])
    for (const pool of LIFE_EVENT_POOLS) {
      expect(pool.events).toHaveLength(EXPECTED_POOL_COUNTS[pool.id as keyof typeof EXPECTED_POOL_COUNTS])
      expect(pool.events.every((event) => /^[\u4e00-\u9fa5]+$/.test(event.id))).toBe(true)
    }
  })

  it("Outcome ID 使用中文（以 杂役磨砺 为例）", () => {
    const chore = LIFE_EVENT_POOLS
      .find((pool) => pool.id === "日常")
      ?.events.find((event) => event.id === "杂役磨砺")
    expect(chore).toBeDefined()
    const choreOutcomes = chore !== undefined && "outcomes" in chore ? chore.outcomes : undefined
    expect(choreOutcomes?.map((outcome) => outcome.id)).toEqual(["身强体壮", "坚持磨炼", "巧借灵力", "勉强完成"])
  })

  it("所有 flag key 与事件链条件全部使用中文", () => {
    for (const pool of LIFE_EVENT_POOLS) {
      for (const event of pool.events as readonly LifeEventDefinition[]) {
        const effects = event.outcomes ? event.outcomes.flatMap((o) => o.effects) : event.effects
        const conds = [
          ...event.conditions,
          ...(event.outcomes ? event.outcomes.flatMap((o) => o.conditions) : []),
        ]
        for (const effect of effects) {
          if (effect.type === "flag.set" || effect.type === "flag.unset") {
            expect(effect.key).toMatch(/^[\u4e00-\u9fa5]+$/)
          }
        }
        for (const cond of conds) {
          if (cond.type === "flag.exists" || cond.type === "flag.not_exists") {
            expect(cond.key).toMatch(/^[\u4e00-\u9fa5]+$/)
          }
        }
      }
    }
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
    LIFE_EVENT_POOLS.flatMap((pool) => pool.events.map((event) => event.id)),
  )
  const REALM_PATTERN = /^(凡人|炼气|筑基|金丹|元婴)(:(初期|中期|后期|大圆满))?$/

  it("eventHistory / flags / 境界键 / 事件计数 / 复合 Outcome 键全部中文且可序列化", () => {
    const sample = fullLifeScenario.run({ runIndex: 0, seed: 20260901 }, { life: fixedLife(40) })

    expect(DEATH_CAUSES).toContain(sample.deathCause)
    expect(sample.finalRealm).toMatch(REALM_PATTERN)
    for (const eventId of Object.keys(sample.eventCounts)) {
      expect(CHINESE_EVENT_IDS.has(eventId)).toBe(true)
    }
    for (const outcomeKey of Object.keys(sample.outcomeCounts)) {
      expect(outcomeKey).toMatch(/^[\u4e00-\u9fa5]+:[\u4e00-\u9fa5]+$/)
    }
    expect(JSON.parse(JSON.stringify(sample))).toEqual(
      JSON.parse(JSON.stringify(fullLifeScenario.run({ runIndex: 0, seed: 20260901 }, { life: fixedLife(40) }))),
    )
    expect(Object.keys(sample.finalResources)).toEqual(["气血", "灵石", "声望", "真气"])
  })

  it("聚合结果动态键为中文（含全部 5 种死因）", () => {
    const state = fullLifeAggregator.create()
    for (let index = 0; index < 5; index++) {
      const sample = fullLifeScenario.run({ runIndex: index, seed: 1000 + index }, { life: fixedLife(40) })
      fullLifeAggregator.add(state, sample, { runIndex: index, seed: 1000 + index })
    }
    const result = fullLifeAggregator.finalize(state)

    expect(Object.keys(result.deathCause)).toEqual(["寿尽", "气血耗尽", "战败", "天劫", "走火入魔"])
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
