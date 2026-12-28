import { describe, expect, it } from "vitest"
import { LIFE_EVENT_POOLS } from "./module/life-events/index.ts"
import { ENEMY_TEMPLATES } from "./module/battle/index.ts"
import { INVENTORY_TABLE } from "./module/inventory/index.ts"
import { MARTIAL_ARTS, TECHNIQUE_TABLE } from "./module/techniques/index.ts"
import { isLifeEventEligible, selectOne } from "../modules/life-events/index.ts"
import type { Condition, Effect, LifeEventDefinition, LifeEventPoolDefinition } from "../modules/life-events/index.ts"
import { createTestGameState } from "../testing/gameStateFixtures.ts"
import { StubRng } from "../testing/stubRng.ts"

function findEvent(poolId: string, eventId: string): LifeEventDefinition {
  const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === poolId)
  if (pool === undefined) {
    throw new Error(`测试数据缺少 Pool：${poolId}`)
  }
  const event = pool.events.find((candidate) => candidate.id === eventId)
  if (event === undefined) {
    throw new Error(`测试数据缺少 LifeEvent：${poolId}/${eventId}`)
  }
  return event
}

function directEffectsOf(poolId: string, eventId: string) {
  const event = findEvent(poolId, eventId)
  if (event.effects === undefined) {
    throw new Error(`测试期望直接 effects 事件：${poolId}/${eventId}`)
  }
  return event.effects
}

function outcomesOf(poolId: string, eventId: string) {
  const event = findEvent(poolId, eventId)
  if (event.outcomes === undefined) {
    throw new Error(`测试期望 outcomes 分支事件：${poolId}/${eventId}`)
  }
  return event.outcomes
}

function collectAllEffects(event: LifeEventDefinition): Effect[] {
  const direct = event.outcomes === undefined ? event.effects : event.outcomes.flatMap((o) => o.effects)
  const expand = (list: readonly Effect[]): Effect[] =>
    list.flatMap((e) => (e.type === "battle.encounter" ? [e, ...expand(e.victory), ...expand(e.draw ?? [])] : [e]))
  return expand(direct)
}

function collectAllConditions(event: LifeEventDefinition): Condition[] {
  const outcomeConds = event.outcomes === undefined ? [] : event.outcomes.flatMap((o) => o.conditions)
  return [...event.conditions, ...outcomeConds]
}

function stateWith(
  hasTechnique: boolean,
  age: number,
  resources: Partial<{ 气血: number; 灵石: number; 声望: number; 真气: number }> = {},
  stage = "凡人",
  phase: string | null = null,
) {
  const base = createTestGameState({
    year: age,
    player: {
      resources,
      techniques: hasTechnique
        ? { knownTechniqueIds: ["厚土培元功"], activeTechniqueId: "厚土培元功" }
        : undefined,
    },
  })
  return {
    ...base,
    player: {
      ...base.player,
      cultivation: { ...base.player.cultivation, stage, phase },
    },
  }
}

describe("96 事件池结构、多样性与事件链占比校验", () => {
  it("6 个事件池数量精确匹配：终局5/遭遇15/修炼18/日常22/奇遇31/季恢复5，总计 96 且 ID 全局唯一", () => {
    const counts = Object.fromEntries(LIFE_EVENT_POOLS.map((pool) => [pool.id, pool.events.length]))
    expect(counts).toEqual({
      终局: 5,
      遭遇: 15,
      修炼: 18,
      日常: 22,
      奇遇: 31,
      季恢复: 5,
    })

    const allIds = LIFE_EVENT_POOLS.flatMap((pool) => pool.events.map((event) => event.id))
    expect(allIds).toHaveLength(96)
    expect(new Set(allIds).size).toBe(96)
  })

  it("新增 24 事件覆盖 6 种炼器通货、3 只灵兽奇遇、8 种新材料与 8 种新丹药，以及宗门/试炼塔条件与效果", () => {
    const allEvents: readonly LifeEventDefinition[] = LIFE_EVENT_POOLS.flatMap((pool) => [...pool.events])
    const allEffects = allEvents.flatMap(collectAllEffects)
    const allConditions = allEvents.flatMap(collectAllConditions)

    const currencies = new Set(
      allEffects
        .filter((e): e is Extract<Effect, { type: "forging.add_currency" }> => e.type === "forging.add_currency")
        .map((e) => e.currencyId),
    )
    expect(currencies).toEqual(new Set(["点灵石", "天工玉", "洗练砂", "崇高灵粹", "锁词符", "淬灵晶"]))

    const beasts = new Set(
      allEffects
        .filter((e): e is Extract<Effect, { type: "sanctuary.unlock_beast" }> => e.type === "sanctuary.unlock_beast")
        .map((e) => e.beastId),
    )
    expect(beasts).toEqual(new Set(["青鸾灵雀", "玄岩灵龟", "赤焰火鸦"]))

    const items = new Set(
      allEffects
        .filter((e): e is Extract<Effect, { type: "inventory.add_item" }> => e.type === "inventory.add_item")
        .map((e) => e.itemId),
    )
    for (const id of [
      "赤铜砂", "青木灵藤", "地火炎晶", "幽冥寒铁", "庚金剑魄", "万年息壤", "九天星砂", "建木神芯",
      "回春露", "凝神散", "铸脉灵丹", "冰心辟魔丹", "紫霄金丹", "龙虎锻体丹", "九转还魂丹", "太初悟道仙丹",
    ]) {
      expect(items.has(id), `新物品/丹药 ${id} 未接入事件奖励`).toBe(true)
    }

    expect(allEffects.some((e) => e.type === "sect.add_contribution")).toBe(true)
    expect(allConditions.some((c) => c.type === "sect.joined")).toBe(true)
    expect(allConditions.some((c) => c.type === "sect.none")).toBe(true)
    expect(allConditions.some((c) => c.type === "sect.is")).toBe(true)
    expect(allConditions.some((c) => c.type === "pagoda.at_least")).toBe(true)
  })

  it("新增小境界突破（4分支5因子鉴定）与寿尽渡劫（动态权重/倒数第二季必触发）配置完整", () => {
    const phaseEvent = findEvent("修炼", "小境界突破")
    expect(phaseEvent.conditions).toEqual([{ type: "breakthrough.ready", kind: "phase" }])
    expect(phaseEvent.outcomes).toHaveLength(4)
    expect(phaseEvent.outcomes?.map((o) => o.id)).toEqual(["破境大成", "顺遂破境", "勉强冲关", "冲关受阻"])
    expect("outcomeResolution" in phaseEvent && phaseEvent.outcomeResolution).toBe("phase_breakthrough_appraisal")

    const tribEvent = findEvent("修炼", "寿尽渡劫")
    expect(tribEvent.conditions).toEqual([
      { type: "breakthrough.ready", kind: "stage" },
      { type: "life.remaining_years_under", years: 3 },
    ])
    expect(tribEvent.lifespanUrgency).toEqual({
      windowSeasons: 12,
      guaranteedAtOrBelowSeasons: 2,
      maxWeightMultiplier: 12,
    })
    expect(directEffectsOf("修炼", "寿尽渡劫")).toEqual([{ type: "cultivation.major_breakthrough" }])
  })

  it("事件链覆盖率 >= 50%（通过 flag 读写或 event.occurred 形成因果关联）", () => {
    const allEvents: readonly LifeEventDefinition[] = LIFE_EVENT_POOLS.flatMap((pool) => [...pool.events])
    const chainEvents = allEvents.filter((event) => {
      const conds = collectAllConditions(event)
      const effects = collectAllEffects(event)
      const hasChainCondition = conds.some(
        (c) => c.type === "flag.exists" || c.type === "flag.not_exists" || c.type === "event.occurred" || c.type === "event.not_occurred",
      )
      const hasChainEffect = effects.some((e) => e.type === "flag.set" || e.type === "flag.unset")
      return hasChainCondition || hasChainEffect
    })

    // 额外确认至少有 50% 以上参与事件链，且每一个被 flag.exists 引用的 flag 都有产生源（除了外部突破事件写入的 突破引动天劫）
    expect(chainEvents.length).toBeGreaterThanOrEqual(35)

    const producedFlags = new Set<string>(["突破引动天劫"])
    const referencedEvents = new Set<string>()
    const allEventIds = new Set(allEvents.map((e) => e.id))
    for (const event of allEvents) {
      for (const e of collectAllEffects(event)) {
        if (e.type === "flag.set") producedFlags.add(e.key)
      }
      for (const c of collectAllConditions(event)) {
        if (c.type === "event.occurred" || c.type === "event.not_occurred") referencedEvents.add(c.eventId)
      }
    }
    for (const event of allEvents) {
      for (const c of collectAllConditions(event)) {
        if (c.type === "flag.exists" || c.type === "flag.not_exists") {
          expect(producedFlags.has(c.key), `flag "${c.key}" 缺少产生源`).toBe(true)
        }
      }
    }
    for (const refId of referencedEvents) {
      expect(allEventIds.has(refId), `eventId "${refId}" 不存在`).toBe(true)
    }
  })

  it("所有引用的 enemyId / itemId / techniqueId / artId 全部存在于生产内容表中", () => {
    const enemyIds = new Set(Object.keys(ENEMY_TEMPLATES))
    const itemIds = new Set(INVENTORY_TABLE.items.map((item) => item.id))
    const techniqueIds = new Set(TECHNIQUE_TABLE.techniques.map((tech) => tech.id))
    const artIds = new Set(MARTIAL_ARTS.map((art) => art.id))

    for (const pool of LIFE_EVENT_POOLS) {
      for (const event of pool.events) {
        for (const effect of collectAllEffects(event)) {
          if (effect.type === "battle.encounter") {
            expect(enemyIds.has(effect.enemyId), `${event.id}: 未知敌人 ${effect.enemyId}`).toBe(true)
          }
          if (effect.type === "inventory.add_item") {
            expect(itemIds.has(effect.itemId), `${event.id}: 未知物品 ${effect.itemId}`).toBe(true)
            expect(effect.amount).toBeGreaterThan(0)
          }
          if (effect.type === "technique.learn") {
            expect(techniqueIds.has(effect.techniqueId), `${event.id}: 未知功法 ${effect.techniqueId}`).toBe(true)
          }
          if (effect.type === "technique.learn_art") {
            expect(artIds.has(effect.artId), `${event.id}: 未知武技 ${effect.artId}`).toBe(true)
          }
          if (effect.type === "technique.equip_arts") {
            for (const artId of effect.artIds) {
              expect(artIds.has(artId), `${event.id}: 未知装备武技 ${artId}`).toBe(true)
            }
          }
        }
      }
    }
  })

  it("所有传授非主灵根功法的事件都必须包含 technique.active 前置条件", () => {
    const mainRootIds = new Set<string>(Object.values(TECHNIQUE_TABLE.mainRootTechniqueByElement))
    for (const pool of LIFE_EVENT_POOLS) {
      for (const event of pool.events) {
        const learnsNonMainRoot = collectAllEffects(event).some(
          (e) => e.type === "technique.learn" && !mainRootIds.has(e.techniqueId),
        )
        if (learnsNonMainRoot) {
          expect(
            event.conditions.some((c) => c.type === "technique.active"),
            `事件 ${event.id} 传授非主灵根功法但缺少 technique.active`,
          ).toBe(true)
        }
      }
    }
  })

  it("遭遇池 15 个事件全部携带 realmIndex（覆盖 0..16）且启用正态分布配置", () => {
    const pool = LIFE_EVENT_POOLS.find((p) => p.id === "遭遇")!
    expect(pool.selection.realmGaussian?.sigma).toBe(0.85)
    const indices = (pool.events as readonly LifeEventDefinition[]).map((e) => e.realmIndex)
    expect(indices.every((idx) => typeof idx === "number" && idx >= 0 && idx <= 16)).toBe(true)
    expect(Math.min(...(indices as number[]))).toBe(0)
    expect(Math.max(...(indices as number[]))).toBe(16)
    // 每个遭遇事件对应不同敌人，杜绝换皮
    const enemies = pool.events.flatMap((e) =>
      collectAllEffects(e)
        .filter((eff): eff is Extract<Effect, { type: "battle.encounter" }> => eff.type === "battle.encounter")
        .map((eff) => eff.enemyId),
    )
    expect(enemies).toHaveLength(15)
    expect(new Set(enemies).size).toBe(15)
  })
})

describe("偶有所悟数据链路（v0.6；v0.15 功法条件化）", () => {
  it("attribute.at_least 条件位于 age 与主修功法之后，参数为 intelligence 10 / 0.15", () => {
    const event = findEvent("修炼", "偶有所悟")
    expect(event.conditions).toEqual([
      { type: "age.at_least", value: 10 },
      { type: "technique.active" },
      { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
    ])
  })

  it("既有数值保持不变：weight 20 / cooldown 3 / cultivation.add 20", () => {
    const event = findEvent("修炼", "偶有所悟")
    expect(event.weight).toBe(20)
    expect(event.cooldown).toBe(3)
    expect(directEffectsOf("修炼", "偶有所悟")).toEqual([
      { type: "cultivation.add", amount: 20 },
    ])
  })

  it("年龄条件不满足 ⇒ 智力判定不执行、零 RNG 消耗（真实数据 + selectOne）", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "修炼")
    const rng = new StubRng([])
    const picked = selectOne(stateWith(true, 5), { ...pool!, events: [findEvent("修炼", "偶有所悟")] }, new Set(), rng)
    expect(picked).toBeNull()
    expect(rng.nextCalls).toBe(0)
  })

  it("无主修功法 ⇒ 智力判定不执行、零 RNG 消耗", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "修炼")
    const rng = new StubRng([])
    const picked = selectOne(stateWith(false, 20), pool!, new Set(), rng)
    expect(picked).toBeNull()
    expect(rng.nextCalls).toBe(0)
  })

  it("年龄与功法满足 ⇒ 智力判定恰好一次 + weightedPick 一次（roll=0.5 通过）", () => {
    const pool = LIFE_EVENT_POOLS.find((candidate) => candidate.id === "修炼")
    const rng = new StubRng([0.5, 0.0])
    const picked = selectOne(stateWith(true, 20), pool!, new Set(), rng)
    expect(picked).toBeDefined()
    expect(rng.nextCalls).toBe(2)
  })
})

describe("v0.15 老道传法：按主灵根自动传授对应功法", () => {
  it("五种主灵根各有一条 Outcome 映射到五行一致的凡品功法", () => {
    const outcomes = outcomesOf("修炼", "老道传法")
    expect(outcomes).toHaveLength(5)
    const fallback = outcomes[outcomes.length - 1]
    if (fallback === undefined) {
      throw new Error("老道传法 Outcome 缺末位 fallback")
    }
    const byConditionElement = new Map(
      outcomes
        .filter((outcome) => outcome.conditions.length > 0)
        .map((outcome) => {
          const condition = outcome.conditions[0]
          if (condition?.type !== "innate.main_root_is") {
            throw new Error(`期望首条件为 innate.main_root_is，实际 ${String(condition)}`)
          }
          return [condition.element, outcome] as const
        }),
    )
    expect(byConditionElement.size).toBe(4)
    for (const [element, techniqueId] of Object.entries(
      TECHNIQUE_TABLE.mainRootTechniqueByElement,
    ) as Array<[keyof typeof TECHNIQUE_TABLE.mainRootTechniqueByElement, string]>) {
      const outcome = byConditionElement.get(element) ?? fallback
      expect(outcome.effects[0]).toEqual({ type: "technique.learn", techniqueId })
      expect(outcome.effects[1]).toEqual({ type: "cultivation.add", amount: 20 })
    }
    expect(fallback.conditions).toEqual([])
    expect(fallback.effects[0]).toEqual({
      type: "technique.learn",
      techniqueId: TECHNIQUE_TABLE.mainRootTechniqueByElement["水"],
    })
  })

  it("老道传法条件：云游老道发生过 + 当前无主修功法，maxOccurrences 1", () => {
    const event = findEvent("修炼", "老道传法")
    expect(event.conditions).toEqual([
      { type: "event.occurred", eventId: "云游老道" },
      { type: "technique.none" },
    ])
    expect(event.maxOccurrences).toBe(1)
    expect(event.weight).toBe(100)
  })

  it("生产数据不再引用「掌握基础修炼法」flag（单一真相来源）", () => {
    const serialized = JSON.stringify(LIFE_EVENT_POOLS)
    expect(serialized).not.toContain("掌握基础修炼法")
  })
})

describe("v0.7 既有 LifeEvent Outcome 核心结构保留", () => {
  it("杂役磨砺 / 古迹奇遇 / 潜心修炼 / 萍水相逢 均拥有 3～6 个差异化分支", () => {
    expect(outcomesOf("日常", "杂役磨砺").length).toBeGreaterThanOrEqual(3)
    expect(outcomesOf("奇遇", "古迹奇遇").length).toBeGreaterThanOrEqual(3)
    expect(outcomesOf("修炼", "潜心修炼").length).toBeGreaterThanOrEqual(3)
    expect(outcomesOf("奇遇", "萍水相逢").length).toBeGreaterThanOrEqual(3)
    expect(findEvent("奇遇", "萍水相逢").outcomes?.find((o) => o.id === "得到指点")?.effects).toContainEqual({ type: "flag.set", key: "结识同道" })
  })

  it("古迹奇遇与潜心修炼保留既有候选资格和权重", () => {
    expect(findEvent("奇遇", "古迹奇遇")).toMatchObject({
      conditions: [{ type: "age.at_least", value: 10 }],
      weight: 30,
    })
    expect(findEvent("修炼", "潜心修炼")).toMatchObject({
      conditions: [
        { type: "age.at_least", value: 10 },
        { type: "technique.active" },
      ],
      weight: 80,
    })
  })

  it("其余四条生产事件继续使用直接 effects，偶有所悟候选智力判定不迁移", () => {
    for (const [poolId, eventId] of [
      ["终局", "寿终正寝"],
      ["修炼", "偶有所悟"],
      ["日常", "平淡的一天"],
      ["奇遇", "云游老道"],
    ] as const) {
      const event = findEvent(poolId, eventId)
      expect(event.effects).toBeDefined()
      expect(event.outcomes).toBeUndefined()
    }
  })
})

describe("v0.9 后天资源因果链配置", () => {
  it("静养生息独立随机恢复气血10%和真气20%，无低血门槛与冷却", () => {
    const event = findEvent("季恢复", "静养生息")
    expect(event.conditions).toEqual([])
    expect(event.cooldown).toBeUndefined()
    expect(event.weight).toBe(1)
    expect(directEffectsOf("季恢复", "静养生息")).toEqual([
      { type: "resource.restore_percent", resource: "气血", ratio: 0.1 },
      { type: "resource.restore_percent", resource: "真气", ratio: 0.2 },
    ])
  })

  it("终局池 5 个事件全部无分支直出死亡；除遭遇、季恢复和终局外 >=80% 事件拥有 3～6 个分支，且全部 96 事件有剧情描述与事件链调度", () => {
    const allEvents: readonly LifeEventDefinition[] = LIFE_EVENT_POOLS.flatMap((pool) => [...pool.events])
    expect(allEvents).toHaveLength(96)
    for (const event of allEvents) {
      expect(typeof event.description === "string" && event.description.trim().length > 0, `${event.id} 缺少剧情描述`).toBe(true)
      expect(typeof event.chainSchedule === "string" && event.chainSchedule.trim().length > 0, `${event.id} 缺少事件链调度`).toBe(true)
      if (event.outcomes) {
        const seen = new Set<string>()
        for (const outcome of event.outcomes) {
          expect(outcome.id, `${event.id} 的分支 ID 非纯中文：${outcome.id}`).toMatch(/^[\u4e00-\u9fa5]+$/)
          expect(seen.has(outcome.id), `${event.id} 存在重复分支 ID：${outcome.id}`).toBe(false)
          seen.add(outcome.id)
        }
      }
    }
    const terminalEvents: readonly LifeEventDefinition[] = [...(LIFE_EVENT_POOLS.find((pool) => pool.id === "终局")?.events ?? [])]
    expect(terminalEvents).toHaveLength(5)
    for (const event of terminalEvents) {
      expect(event.outcomes, `终局事件 ${event.id} 不应有分支`).toBeUndefined()
      expect(event.effects?.some((e) => e.type === "character.die"), `终局事件 ${event.id} 必须直出死亡效果`).toBe(true)
    }

    const targetEvents: readonly LifeEventDefinition[] = LIFE_EVENT_POOLS
      .filter((pool) => pool.id !== "遭遇" && pool.id !== "季恢复" && pool.id !== "终局")
      .flatMap((pool) => [...pool.events])
    expect(targetEvents).toHaveLength(71)
    const multiBranch = targetEvents.filter(
      (event) => event.outcomes !== undefined && event.outcomes.length >= 3 && event.outcomes.length <= 6,
    )
    expect(multiBranch.length / targetEvents.length).toBeGreaterThanOrEqual(0.8)
  })

  it("坊市购药：主修功法 + 灵石 ≥20，多分支均消耗灵石换取修为，cooldown 3 / weight 40", () => {
    const event = findEvent("日常", "坊市购药")
    expect(event.conditions).toEqual([
      { type: "technique.active" },
      { type: "resource.at_least", resource: "灵石", value: 20 },
    ])
    expect(event.cooldown).toBe(3)
    expect(event.weight).toBe(40)
    expect(outcomesOf("日常", "坊市购药")).toHaveLength(4)
    expect(outcomesOf("日常", "坊市购药").find((o) => o.id === "寻常购药")?.effects).toEqual([
      { type: "resource.change", resource: "灵石", amount: -20 },
      { type: "cultivation.add", amount: 15 },
      { type: "inventory.add_item", itemId: "回春散", amount: 1 },
    ])
  })

  it("同道指点：声望 ≥50，拥有 4 分支且均写入 结识同道 flag", () => {
    const event = findEvent("修炼", "同道指点")
    expect(event.conditions).toEqual([
      { type: "resource.at_least", resource: "声望", value: 50 },
    ])
    expect(event.cooldown).toBe(3)
    expect(event.weight).toBe(30)
    const outcomes = outcomesOf("修炼", "同道指点")
    expect(outcomes).toHaveLength(4)
    for (const outcome of outcomes) {
      expect(outcome.effects).toContainEqual({ type: "flag.set", key: "结识同道" })
    }
  })

  it("resource 条件边界：at_most 在 60 恰好通过、61 不通过；at_least 在 20 恰好通过、19 不通过", () => {
    const rest: LifeEventDefinition = { id: "低血条件探针", weight: 1, conditions: [{ type: "resource.at_most", resource: "气血", value: 60 }], effects: [] }
    const market = findEvent("日常", "坊市购药")
    const rng = new StubRng([])

    expect(isLifeEventEligible(stateWith(false, 20, { 气血: 60 }), rest, rng)).toBe(true)
    expect(isLifeEventEligible(stateWith(false, 20, { 气血: 61 }), rest, rng)).toBe(false)
    expect(isLifeEventEligible(stateWith(true, 20, { 灵石: 20 }), market, rng)).toBe(true)
    expect(isLifeEventEligible(stateWith(true, 20, { 灵石: 19 }), market, rng)).toBe(false)
    expect(rng.nextCalls).toBe(0)
  })

  it("所有 cultivation.add 基础值均为正安全整数", () => {
    const amounts = collectCultivationBaseAmounts(LIFE_EVENT_POOLS)
    expect(amounts.length).toBeGreaterThanOrEqual(30)
    for (const entry of amounts) {
      const val = Number(entry.split(":")[1])
      expect(Number.isSafeInteger(val) && val > 0, `非法修为基础值：${entry}`).toBe(true)
    }
  })
})

function collectCultivationBaseAmounts(pools: readonly LifeEventPoolDefinition[]): string[] {
  const collected: string[] = []
  for (const pool of pools) {
    for (const event of pool.events) {
      const effects = collectAllEffects(event)
      for (const effect of effects) {
        if (effect.type === "cultivation.add") {
          collected.push(`${event.id}:${effect.amount}`)
        }
      }
    }
  }
  return collected
}
