import { describe, expect, it } from "vitest"
import { issueCommand, runQuery, TICKS_PER_SEASON } from "../core/index.ts"
import { battleReveal } from "../modules/battle/index.ts"
import { cultivationAdd, cultivationAdvancePhase, cultivationBreakthrough } from "../modules/cultivation/index.ts"
import { inventoryAddItem, inventoryEquip } from "../modules/inventory/index.ts"
import {
  forgingAddCurrency,
  forgingCraft,
  forgingLoadoutQuery,
  forgingSalvageDuplicate,
  forgingToggleLock,
} from "../modules/forging/index.ts"
import {
  sectBuyTreasury,
  sectExecuteMission,
  sectJoin,
  sectLearnScripture,
  sectLeave,
  sectPromote,
} from "../modules/sect/index.ts"
import {
  sanctuaryCondenseNatal,
  sanctuaryDeployBeast,
  sanctuaryFeedBeast,
  sanctuaryLoadoutQuery,
  sanctuaryTemperNatal,
  sanctuaryUnlockBeast,
  sanctuaryUpgradeFacility,
} from "../modules/sanctuary/index.ts"
import {
  pagodaChallenge,
  pagodaLoadoutQuery,
  pagodaSweep,
} from "../modules/pagoda/index.ts"
import { resourcesApplyChange, resourcesRestorePercent } from "../modules/resources/index.ts"
import { techniquesEquipArts, techniquesLearn, techniquesLearnArt } from "../modules/techniques/index.ts"
import { decodeSave, encodeSave } from "../ui/session/localSave.ts"
import { LOG_KIND_LABELS } from "../ui/session/GameSession.ts"
import { battleContinue, playerBattleStatsQuery, playerCharacterDetailsQuery, resolveIllusionEncounter } from "./BattleRuntime.ts"
import { createGameRuntime } from "./createGameRuntime.ts"
import type { GameRuntime } from "./createGameRuntime.ts"
import { applyLifeEffect } from "./LifeEffectCommand.ts"
import { toGameState, toRuntimeRestore } from "./gameStateProjection.ts"

function settleActiveBattle(game: GameRuntime): void {
  let guard = 0
  while (game.getSnapshot().battle?.report) {
    if (++guard > 20) throw new Error("战报未正常结束")
    game.dispatch(issueCommand(battleReveal, { all: true }))
    game.dispatch(issueCommand(battleContinue, undefined))
  }
}

function powerUpToYuanying(game: GameRuntime): void {
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "太古星辰重铠", amount: 1 }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "太古星辰重铠" }))
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "赤血珊瑚坠", amount: 1 }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "赤血珊瑚坠" }))
  game.dispatch(issueCommand(inventoryAddItem, { itemId: "仙根·建木太初枝", amount: 1 }))
  game.dispatch(issueCommand(inventoryEquip, { itemId: "仙根·建木太初枝" }))
  game.dispatch(issueCommand(techniquesLearn, { characterId: "player", techniqueId: "万古长青道典" }))
  game.dispatch(issueCommand(techniquesLearnArt, { id: "树界降临" }))
  game.dispatch(issueCommand(techniquesEquipArts, { ids: ["树界降临"] }))
  game.dispatch(issueCommand(resourcesRestorePercent, { characterId: "player", resource: "气血", ratio: 1 }))
  game.dispatch(issueCommand(resourcesRestorePercent, { characterId: "player", resource: "真气", ratio: 1 }))
  game.dispatch(issueCommand(cultivationAdd, { baseAmount: 10000 }))
  game.dispatch(issueCommand(cultivationBreakthrough, undefined))
  settleActiveBattle(game)
  // 凡人→炼气后推进至筑基初期以上，确保宗门高阶晋升与本命法宝凝练门槛达标
  if (game.getSnapshot().cultivation.stage === "炼气") {
    game.dispatch(issueCommand(cultivationAdvancePhase, undefined))
    game.dispatch(issueCommand(cultivationAdvancePhase, undefined))
    game.dispatch(issueCommand(cultivationAdvancePhase, undefined))
    game.dispatch(issueCommand(cultivationBreakthrough, undefined))
    settleActiveBattle(game)
  }
  game.dispatch(issueCommand(resourcesRestorePercent, { characterId: "player", resource: "气血", ratio: 1 }))
  game.dispatch(issueCommand(resourcesRestorePercent, { characterId: "player", resource: "真气", ratio: 1 }))
  game.dispatch(issueCommand(resourcesApplyChange, { characterId: "player", resource: "灵石", requestedDelta: 20000 }))
}

describe("深层四大系统端到端集成（炼器 / 宗门 / 洞府 / 试炼塔）", () => {
  it("炼器闭环：通货→点灵→升华→锁词重铸→淬炼→富余拆解→共鸣直通战斗面板", () => {
    const game = createGameRuntime({ seed: 202601, pools: [] })
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "青钢灵剑", amount: 2 }))
    game.dispatch(issueCommand(inventoryEquip, { itemId: "青钢灵剑" }))

    const beforeStats = game.query(runQuery(playerBattleStatsQuery, undefined))
    game.dispatch(issueCommand(forgingAddCurrency, { currencyId: "点灵石", amount: 3 }))
    game.dispatch(issueCommand(forgingAddCurrency, { currencyId: "天工玉", amount: 12 }))
    game.dispatch(issueCommand(forgingAddCurrency, { currencyId: "洗练砂", amount: 5 }))
    game.dispatch(issueCommand(forgingAddCurrency, { currencyId: "锁词符", amount: 2 }))
    game.dispatch(issueCommand(forgingAddCurrency, { currencyId: "淬灵晶", amount: 6 }))

    // 点灵 → 升华 → 锁词重铸 → 淬炼
    const dianling = game.dispatch(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "点灵" })).result
    expect(dianling.imprint.rarity).toBe("灵器")
    const lockedAffixUid = dianling.imprint.prefixes[0]!.uid
    game.dispatch(issueCommand(forgingToggleLock, { baseItemId: "青钢灵剑", affixUid: lockedAffixUid }))
    const rerolled = game.dispatch(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "重铸" })).result
    expect(rerolled.imprint.prefixes.some((a) => a.uid === lockedAffixUid)).toBe(true)

    game.dispatch(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "升华" }))
    game.dispatch(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "升华" }))
    const tempered = game.dispatch(issueCommand(forgingCraft, { baseItemId: "青钢灵剑", action: "淬炼" })).result
    expect(tempered.imprint.rarity).toBe("古宝")
    expect(tempered.imprint.temperLevel).toBe(1)

    // 拆解富余拷贝（持有 2，穿戴保留 1，可拆解 1，不可拆解 2）
    expect(() => game.dispatch(issueCommand(forgingSalvageDuplicate, { baseItemId: "青钢灵剑", count: 2 }))).toThrow(/不足/)
    const salvaged = game.dispatch(issueCommand(forgingSalvageDuplicate, { baseItemId: "青钢灵剑", count: 1 })).result
    expect(salvaged.count).toBe(1)
    expect(game.getSnapshot().inventory?.counts["青钢灵剑"]).toBe(1)

    // 三槽均为古宝时激活「三才古宝共鸣」并反映到战斗面板
    for (const armorOrAcc of ["灵蚕法衣", "赤血珊瑚坠"] as const) {
      game.dispatch(issueCommand(inventoryAddItem, { itemId: armorOrAcc, amount: 1 }))
      game.dispatch(issueCommand(inventoryEquip, { itemId: armorOrAcc }))
      game.dispatch(issueCommand(forgingCraft, { baseItemId: armorOrAcc, action: "点灵" }))
      game.dispatch(issueCommand(forgingCraft, { baseItemId: armorOrAcc, action: "升华" }))
      game.dispatch(issueCommand(forgingCraft, { baseItemId: armorOrAcc, action: "升华" }))
    }
    const loadout = game.query(runQuery(forgingLoadoutQuery, { equipped: game.getSnapshot().inventory!.equipped }))
    expect(loadout.resonanceLabels).toContain("三才古宝共鸣")

    const afterStats = game.query(runQuery(playerBattleStatsQuery, undefined))
    expect(afterStats).not.toEqual(beforeStats)
    const details = game.query(runQuery(playerCharacterDetailsQuery, undefined))
    expect(details.deepSystemSummaries.forgingResonances).toContain("三才古宝共鸣")
    expect(details.battleStats).toEqual(afterStats)
    game.dispose()
  })

  it("宗门闭环：拜入→季俸→巡山/丹材/悬赏任务→晋升试炼→宝库灵兽令→藏经阁→离宗", () => {
    const game = createGameRuntime({ seed: 202602, pools: [] })
    powerUpToYuanying(game)
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "妖兽皮毛", amount: 5 }))

    // 拜入万象天工宗
    game.dispatch(issueCommand(sectJoin, { sectId: "万象天工宗" }))
    expect(game.getSnapshot().sect?.currentSectId).toBe("万象天工宗")
    expect(game.getSnapshot().sect?.rankIndex).toBe(0)

    // 推进 1 季自动发放季俸（灵石+27，贡献+17）
    const stonesBefore = game.getSnapshot().resources.灵石
    game.advanceTicks(TICKS_PER_SEASON)
    expect(game.getSnapshot().resources.灵石).toBe(stonesBefore + 27)
    expect(game.getSnapshot().sect?.contribution).toBe(17)

    // 巡山任务 + 丹材上交任务
    game.dispatch(issueCommand(sectExecuteMission, { missionId: "巡护山门" }))
    game.dispatch(issueCommand(sectExecuteMission, { missionId: "上交妖兽皮毛" }))
    expect(game.getSnapshot().inventory?.counts["妖兽皮毛"]).toBe(3)
    expect(game.getSnapshot().sect?.contribution).toBe(17 + 35 + 55)

    // 贡献不足测试与补足后晋升（0→1 无试炼，1→2 需挑战千机校尉非致命试炼）
    game.dispatch(issueCommand(applyLifeEffect, { type: "sect.add_contribution", amount: 3000 }))
    const p1 = game.dispatch(issueCommand(sectPromote, undefined)).result
    expect(p1.status).toBe("promoted")
    expect(game.getSnapshot().sect?.rankIndex).toBe(1)

    // 悬赏任务（非致命幻境战斗，战报关闭后结算）
    const hpBeforeBounty = game.getSnapshot().resources.气血
    const bounty = game.dispatch(issueCommand(sectExecuteMission, { missionId: "悬赏·试炼傀儡校阅" })).result
    expect(bounty.status).toBe("battle_started")
    expect(game.getSnapshot().battle?.report).toBeTruthy()
    settleActiveBattle(game)
    expect(game.getSnapshot().resources.气血).toBe(hpBeforeBounty)
    expect(game.getSnapshot().sect?.pendingBattle).toBeNull()

    // 晋升至真传弟子（含守关试炼）
    const p2 = game.dispatch(issueCommand(sectPromote, undefined)).result
    expect(p2.status).toBe("battle_started")
    settleActiveBattle(game)
    expect(game.getSnapshot().sect?.rankIndex).toBe(2)

    // 藏经阁学习真实心法 & 宝库兑换灵兽令（先推进到执事长老 rank 3）
    game.dispatch(issueCommand(cultivationAdvancePhase, undefined))
    game.dispatch(issueCommand(cultivationAdvancePhase, undefined))
    game.dispatch(issueCommand(sectLearnScripture, { listingId: "藏经·九转金身功" }))
    expect(game.getSnapshot().techniques.knownTechniqueIds).toContain("九转金身功")

    const p3 = game.dispatch(issueCommand(sectPromote, undefined)).result
    expect(p3.status).toBe("promoted")
    expect(game.getSnapshot().sect?.rankIndex).toBe(3)
    game.dispatch(issueCommand(sectBuyTreasury, { listingId: "天工·裂空金雕令" }))
    expect(game.getSnapshot().sanctuary?.beasts["裂空金雕"]).toBeDefined()

    // 离宗恢复散修身份
    game.dispatch(issueCommand(sectLeave, undefined))
    expect(game.getSnapshot().sect?.currentSectId).toBeNull()
    expect(game.getSnapshot().sect?.rankIndex).toBe(0)
    game.dispose()
  })

  it("洞府闭环：设施升级→4季周期产出→灵兽进化出战→5阶本命神通进入真实战斗", () => {
    const game = createGameRuntime({ seed: 202603, pools: [] })
    powerUpToYuanying(game)
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "下品妖核", amount: 20 }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "妖兽皮毛", amount: 20 }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "百年灵芝", amount: 20 }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "筑基妖丹", amount: 20 }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "千年雪莲", amount: 20 }))
    game.dispatch(issueCommand(inventoryAddItem, { itemId: "金丹妖髓", amount: 20 }))

    // 升级聚灵阵 / 百草灵田 / 地火丹器室 至 1 级
    game.dispatch(issueCommand(sanctuaryUpgradeFacility, { facilityId: "聚灵阵" }))
    game.dispatch(issueCommand(sanctuaryUpgradeFacility, { facilityId: "百草灵田" }))
    game.dispatch(issueCommand(sanctuaryUpgradeFacility, { facilityId: "地火丹器室" }))

    const expBefore = game.getSnapshot().cultivation.exp
    const furBefore = game.getSnapshot().inventory?.counts["妖兽皮毛"] ?? 0
    const sandBefore = game.getSnapshot().forging?.currencies["洗练砂"] ?? 0

    // 推进满 4 季触发年产（材料 + 锻造通货 + 4 次聚灵阵修为）
    game.advanceTicks(4 * TICKS_PER_SEASON)
    expect(game.getSnapshot().cultivation.exp).toBeGreaterThan(expBefore)
    expect(game.getSnapshot().inventory?.counts["妖兽皮毛"]).toBe(furBefore + 2)
    expect(game.getSnapshot().forging?.currencies["洗练砂"]).toBe(sandBefore + 3)

    // 灵兽解锁 → 喂养至 4 级触发进化 → 出战
    game.dispatch(issueCommand(sanctuaryUnlockBeast, { beastId: "青鸾灵雀", free: true }))
    game.dispatch(issueCommand(sanctuaryFeedBeast, { beastId: "青鸾灵雀" }))
    game.dispatch(issueCommand(sanctuaryFeedBeast, { beastId: "青鸾灵雀" }))
    const evolved = game.dispatch(issueCommand(sanctuaryFeedBeast, { beastId: "青鸾灵雀" })).result
    expect(evolved.level).toBe(4)
    expect(evolved.evolved).toBe(true)
    game.dispatch(issueCommand(sanctuaryDeployBeast, { beastId: "青鸾灵雀" }))

    // 凝练并淬炼本命法宝至 5 阶解锁本命神通
    game.dispatch(issueCommand(sanctuaryCondenseNatal, { form: "本命飞剑", element: "火" }))
    for (let i = 0; i < 4; i++) {
      game.dispatch(issueCommand(sanctuaryTemperNatal, undefined))
    }
    const natalLoadout = game.query(runQuery(sanctuaryLoadoutQuery, undefined))
    expect(natalLoadout.moves.some((m) => m.element === "火")).toBe(true)
    expect(natalLoadout.moves.length).toBeGreaterThanOrEqual(2)

    // 通过真实幻境战斗验证灵兽/本命神通均已挂载到玩家出招池（非致命）
    const report = game.dispatch(issueCommand(resolveIllusionEncounter, { enemyId: "塔守·01·青锋傀儡" })).result
    expect(report.outcome).toBe("victory")
    settleActiveBattle(game)
    game.dispose()
  })

  it("试炼塔闭环：元神出窍残血模拟战败绝不致死/损寿元→首通F5解锁道号→首通F40解锁离火金猊→4季扫荡冷却", () => {
    const game = createGameRuntime({ seed: 202604, pools: [] })
    const hpInitial = game.getSnapshot().resources.气血
    const qiStart = game.getSnapshot().resources.真气
    const ageStart = game.getSnapshot().player.character!.age
    const lifespanLimitStart = game.getSnapshot().player.character!.life.lifespanLimit

    // 将战外气血故意压低至 25 残血态，模拟险境中元神出窍挑战试炼塔
    game.dispatch(
      issueCommand(resourcesApplyChange, {
        characterId: "player",
        resource: "气血",
        requestedDelta: 25 - hpInitial,
      }),
    )
    expect(game.getSnapshot().resources.气血).toBe(25)

    // 真实 pagodaChallenge 第 1 层战败：元神出窍满血开战（快照开场 hp > 25），战败不扣战外血气/寿元、不致死
    game.dispatch(issueCommand(pagodaChallenge, { floor: 1 }))
    const f1Report = game.getSnapshot().battle?.report
    expect(f1Report?.outcome).toBe("defeat")
    expect(f1Report?.snapshots?.[0]?.player.hp).toBeGreaterThan(25)
    settleActiveBattle(game)
    expect(game.getSnapshot().player.character?.life.status).toBe("alive")
    expect(game.getSnapshot().resources.气血).toBe(25)
    expect(game.getSnapshot().resources.真气).toBe(qiStart)
    expect(game.getSnapshot().player.character?.age).toBe(ageStart)
    expect(game.getSnapshot().player.character?.life.lifespanLimit).toBe(lifespanLimitStart)
    expect(game.getSnapshot().player.character?.life.death).toBeNull()
    expect(game.getSnapshot().pagoda?.highestClearedFloor).toBe(0)

    // 在小首领（F5）、大首领（F20）、百层终局首领（F100）处连续元神模拟阵亡，战外状态依旧丝毫无损
    for (const bossEnemyId of [
      "塔守·05·守关翠影灵卫",
      "塔守·20·玄甲翠影统领",
      "塔守·100·镇岳麒麟神影",
    ] as const) {
      const report = game.dispatch(
        issueCommand(resolveIllusionEncounter, { enemyId: bossEnemyId, fullSpiritProjection: true }),
      ).result
      expect(report.outcome).toBe("defeat")
      expect(report.snapshots?.[0]?.player.hp).toBeGreaterThan(25)
      settleActiveBattle(game)
      expect(game.getSnapshot().player.character?.life.status).toBe("alive")
      expect(game.getSnapshot().resources.气血).toBe(25)
      expect(game.getSnapshot().resources.真气).toBe(qiStart)
      expect(game.getSnapshot().player.character?.age).toBe(ageStart)
      expect(game.getSnapshot().player.character?.life.lifespanLimit).toBe(lifespanLimitStart)
      expect(game.getSnapshot().player.character?.life.death).toBeNull()
    }

    // 推进 1 个季节（4 Tick），确认绝不触发任何终局死亡事件
    game.advanceTicks(TICKS_PER_SEASON)
    expect(game.getSnapshot().player.character?.life.status).toBe("alive")
    expect(game.getSnapshot().player.character?.life.death).toBeNull()

    // 强化后通关 F1..F5，验证首通道号「破阵新秀」生效
    powerUpToYuanying(game)
    const statsBeforeTitle = game.query(runQuery(playerBattleStatsQuery, undefined))
    for (let floor = 1; floor <= 5; floor++) {
      game.dispatch(issueCommand(pagodaChallenge, { floor }))
      settleActiveBattle(game)
    }
    expect(game.getSnapshot().pagoda?.highestClearedFloor).toBe(5)
    const loadout = game.query(runQuery(pagodaLoadoutQuery, undefined))
    expect(loadout.activeTitle?.name).toBe("破阵新秀")
    expect(game.query(runQuery(playerBattleStatsQuery, undefined))).not.toEqual(statsBeforeTitle)

    // 继续通关 F6..F40，解锁炼气绝巅大首领稀有灵兽「离火金猊」
    for (let floor = 6; floor <= 40; floor++) {
      game.dispatch(issueCommand(pagodaChallenge, { floor }))
      settleActiveBattle(game)
    }
    expect(game.getSnapshot().pagoda?.highestClearedFloor).toBe(40)
    expect(game.getSnapshot().sanctuary?.beasts["离火金猊"]).toBeDefined()

    // 扫荡与严格 4 季冷却
    const sweep1 = game.dispatch(issueCommand(pagodaSweep, undefined)).result
    expect(sweep1.clearedFloors).toBe(40)
    expect(() => game.dispatch(issueCommand(pagodaSweep, undefined))).toThrow(/冷却/)
    game.advanceTicks(3 * TICKS_PER_SEASON)
    expect(() => game.dispatch(issueCommand(pagodaSweep, undefined))).toThrow(/冷却/)
    game.advanceTicks(TICKS_PER_SEASON)
    const sweep2 = game.dispatch(issueCommand(pagodaSweep, undefined)).result
    expect(sweep2.clearedFloors).toBe(40)
    game.dispose()
  })

  it("人生事件新效果（通货/贡献/灵兽幂等解锁）与存档/旧存档兼容往返", () => {
    const game = createGameRuntime({ seed: 202605, pools: [] })
    powerUpToYuanying(game)
    game.dispatch(issueCommand(sectJoin, { sectId: "万象天工宗" }))
    game.dispatch(issueCommand(applyLifeEffect, { type: "forging.add_currency", currencyId: "崇高灵粹", amount: 2 }))
    game.dispatch(issueCommand(applyLifeEffect, { type: "sect.add_contribution", amount: 150 }))
    game.dispatch(issueCommand(applyLifeEffect, { type: "sanctuary.unlock_beast", beastId: "青鸾灵雀" }))
    // 重复解锁幂等无报错
    expect(() => game.dispatch(issueCommand(applyLifeEffect, { type: "sanctuary.unlock_beast", beastId: "青鸾灵雀" }))).not.toThrow()

    expect(game.getSnapshot().forging?.currencies["崇高灵粹"]).toBe(2)
    expect(game.getSnapshot().sect?.contribution).toBe(150)
    expect(game.getSnapshot().sanctuary?.beasts["青鸾灵雀"]).toBeDefined()

    // localSave + toGameState / toRuntimeRestore 全量往返
    const encoded = encodeSave(202605, game.getSnapshot(), [{ seq: 0, kind: "session", text: "开局" }])
    const decoded = decodeSave(encoded, LOG_KIND_LABELS)
    const restored = createGameRuntime({ restore: toRuntimeRestore(toGameState(game.getSnapshot())) })
    const restoredFromSave = createGameRuntime({ restore: decoded.state })
    expect(restored.getSnapshot()).toEqual(game.getSnapshot())
    expect(restoredFromSave.getSnapshot()).toEqual(game.getSnapshot())

    // 旧存档缺少 4 个新切片时仍可无痛恢复并自动初始化
    const legacyState = {
      ...decoded.state,
      forging: undefined,
      sect: undefined,
      sanctuary: undefined,
      pagoda: undefined,
    }
    const legacyRestored = createGameRuntime({ restore: legacyState })
    expect(legacyRestored.getSnapshot().forging?.totalForges).toBe(0)
    expect(legacyRestored.getSnapshot().sect?.currentSectId).toBeNull()
    expect(legacyRestored.getSnapshot().sanctuary?.seasonsCounter).toBe(0)
    expect(legacyRestored.getSnapshot().pagoda?.highestClearedFloor).toBe(0)

    restored.dispose()
    restoredFromSave.dispose()
    legacyRestored.dispose()
    game.dispose()
  })
})
