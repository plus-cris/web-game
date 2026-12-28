import { describe, expect, it } from "vitest"
import { issueCommand, runQuery } from "../core/index.ts"
import { createGameRuntime } from "./createGameRuntime.ts"
import { playerBattleStatsQuery, playerCharacterDetailsQuery } from "./BattleRuntime.ts"
import { inventoryAddItem, inventoryEquip } from "../modules/inventory/index.ts"
import { cultivationAdd, cultivationBreakthrough } from "../modules/cultivation/index.ts"
import { battleReveal } from "../modules/battle/index.ts"
import { battleContinue } from "./BattleRuntime.ts"
import { techniquesLearn } from "../modules/techniques/index.ts"
import { forgingAddCurrency, forgingCraft } from "../modules/forging/index.ts"
import { sectJoin } from "../modules/sect/index.ts"
import { sanctuaryDeployBeast, sanctuaryUnlockBeast } from "../modules/sanctuary/index.ts"

describe("playerCharacterDetailsQuery 人物全属性与公式拆解投影", () => {
  it("返回全部 19 项战斗属性、派生公式、先天五维与五行亲和，且与生产战斗面板完全一致", () => {
    const game = createGameRuntime({ seed: 314159, pools: [] })
    game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "青木引气诀" }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "灵蚕法衣", amount: 1 }))
    game.dispatch(issueCommand(inventoryEquip, { itemId: "灵蚕法衣" }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "太古星辰重铠", amount: 1 }))
    game.dispatch(issueCommand(inventoryEquip, { itemId: "太古星辰重铠" }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 1 }))
    game.dispatch(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))

    const stats = game.query(runQuery(playerBattleStatsQuery, undefined))
    const details = game.query(runQuery(playerCharacterDetailsQuery, undefined))

    expect(details.battleStats).toEqual(stats)
    expect(Object.keys(details.battleDetails)).toHaveLength(29)
    expect(details.innateAttributeDetails).toHaveLength(5)
    expect(details.affinityDetails).toHaveLength(5)

    // 先天五行亲和转化的属强/属抗来源拆解
    const woodBoostSources = details.battleDetails.woodBoost.sources ?? []
    expect(woodBoostSources.some((s) => s.source.startsWith("先天亲和·木行"))).toBe(true)
    expect(details.elementalDamageDetail.displayValue).toContain("木属性")
    expect(details.elementalDamageDetail.formula).toContain("220")

    // 验证装备基础属性、底材固有属性与心法加成在 sources / calculation 中准确拆解
    const hpSources = details.battleDetails.maxHp.sources ?? []
    expect(hpSources.some((s) => s.source === "心法·青木引气诀" && s.kind === "flat" && s.value === 24)).toBe(true)
    expect(hpSources.some((s) => s.source === "防具·太古星辰重铠(基础)" && s.kind === "flat" && s.value === 2900)).toBe(true)
    expect(hpSources.some((s) => s.source === "防具·太古星辰重铠(固有·星辰磐石)" && s.kind === "percent" && s.value === 0.1)).toBe(true)
    expect(details.battleDetails.maxHp.calculation).toContain("太古星辰重铠(固有·星辰磐石)")
    expect(details.battleDetails.maxHp.formula).toContain("境界基础")

    // 武器固有属性来源拆解
    const critSources = details.battleDetails.critical.sources ?? []
    expect(critSources.some((s) => s.source === "武器·青钢灵剑(固有·青锋寻隙)" && s.value === 12)).toBe(true)

    // 派生公式项完备
    expect(details.critRateDetail.formula).toContain("√(")
    expect(details.hitFormulaDetail.formula).toContain("80%")
    expect(details.defenseMitigationDetail.formula).toContain("防御")
    expect(details.actionQiRecDetail.formula).toContain("回气效率")
    expect(details.cultivationEfficiencyDetail.calculation).toContain("青木引气诀")
    expect(details.worldShieldDetail.formula).toContain("护盾强度")
    expect(details.lifespanDetail.displayValue).toContain("/")
    game.dispose()
  })

  it("炼器词条、宗门职阶、洞府灵兽与试炼塔摘要均正确拆解并与 battleStats 一致", () => {
    const game = createGameRuntime({ seed: 314159, pools: [] })
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "太古星辰重铠", amount: 1 }))
    game.dispatch(issueCommand(inventoryEquip, { itemId: "太古星辰重铠" }))
    game.dispatch(issueCommand(cultivationAdd, { baseAmount: 500 }))
    game.dispatch(issueCommand(cultivationBreakthrough, undefined))
    while (game.getSnapshot().battle?.report) {
      game.dispatch(issueCommand(battleReveal, { all: true }))
      game.dispatch(issueCommand(battleContinue, undefined))
    }
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 1 }))
    game.dispatch(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))
    game.dispatch(issueCommand(forgingAddCurrency, { currencyId: "点灵石", amount: 2 }))
    game.dispatch(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "点灵" }))
    game.dispatch(issueCommand(sectJoin, { sectId: "万象天工宗" }))
    game.dispatch(issueCommand(sanctuaryUnlockBeast, { beastId: "青鸾灵雀", free: true }))
    game.dispatch(issueCommand(sanctuaryDeployBeast, { beastId: "青鸾灵雀" }))

    const stats = game.query(runQuery(playerBattleStatsQuery, undefined))
    const details = game.query(runQuery(playerCharacterDetailsQuery, undefined))

    expect(details.battleStats).toEqual(stats)
    expect(details.deepSystemSummaries.sectLabel).toContain("万象天工宗")
    expect(details.deepSystemSummaries.activeBeastLabel).toBe("青鸾灵雀")
    expect(details.deepSystemSummaries.pagodaLabel).toBe("第 0 层")
    expect(details.deepSystemSummaries.natalTreasureLabel).toBe("未凝练")
    const allSources = Object.values(details.battleDetails).flatMap((entry) => entry.sources ?? [])
    expect(allSources.some((s) => s.source.startsWith("炼器词条·武器("))).toBe(true)
    expect(allSources.some((s) => s.source.startsWith("宗门职位·万象天工宗"))).toBe(true)
    expect(allSources.some((s) => s.source.startsWith("洞府灵兽·青鸾灵雀"))).toBe(true)
    game.dispose()
  })
})
