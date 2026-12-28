import { resolveEncounter } from "./BattleRuntime.ts"
import { defineCommand, issueCommand, runQuery } from "../core/index.ts"
import type { ModuleBus } from "../core/index.ts"
import { characterSnapshotQuery, characterEndgameBlockerQuery } from "../modules/character/index.ts"
import { cultivationAdd, cultivationAdvancePhase, cultivationBreakthrough } from "../modules/cultivation/index.ts"
import { resourcesApplyChange, resourcesRestorePercent } from "../modules/resources/index.ts"
import { techniquesLearn, techniquesLearnArt, techniquesEquipArts } from "../modules/techniques/index.ts"
import { flagsSet, flagsUnset } from "../modules/flags/index.ts"
import { inventoryAddItem, inventoryEquip } from "../modules/inventory/index.ts"
import { FORGING_CURRENCY_IDS, forgingAddCurrency } from "../modules/forging/index.ts"
import type { ForgingCurrencyId } from "../modules/forging/index.ts"
import { sectAddContribution } from "../modules/sect/index.ts"
import { sanctuaryStateQuery, sanctuaryUnlockBeast } from "../modules/sanctuary/index.ts"
import type { Effect } from "../modules/life-events/index.ts"

const FORGING_CURRENCY_SET = new Set<string>(FORGING_CURRENCY_IDS)

function isForgingCurrencyId(value: string): value is ForgingCurrencyId {
  return FORGING_CURRENCY_SET.has(value)
}

/** app 内部组合命令：仅路由非死亡效果到 Owner，死亡由 LifeEvents 请求 Character。 */
export const applyLifeEffect = defineCommand<"app.apply_life_effect", Effect, boolean>("app.apply_life_effect")

export function registerLifeEffectCommand(bus: ModuleBus): void {
  const character = () => {
    const state = bus.executeQuery(runQuery(characterSnapshotQuery, undefined))
    if (state === null) throw new RangeError("角色尚未初始化")
    return state
  }
  bus.registerCommand(applyLifeEffect, effect => {
    if (bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined)) !== null) return true
    switch (effect.type) {
      case "battle.encounter": bus.dispatchCommand(issueCommand(resolveEncounter, { enemyId: effect.enemyId })); break
      case "inventory.add_item": bus.dispatchCommand(issueCommand(inventoryAddItem, { itemId: effect.itemId, amount: effect.amount })); break
      case "inventory.equip_item": bus.dispatchCommand(issueCommand(inventoryEquip, { itemId: effect.itemId })); break
      case "resource.restore_percent": bus.dispatchCommand(issueCommand(resourcesRestorePercent, { characterId: character().id, resource: effect.resource, ratio: effect.ratio })); break
      case "technique.learn_art": bus.dispatchCommand(issueCommand(techniquesLearnArt, { id: effect.artId })); break
      case "technique.equip_arts": bus.dispatchCommand(issueCommand(techniquesEquipArts, { ids: effect.artIds })); break
      case "cultivation.add":
        bus.dispatchCommand(issueCommand(cultivationAdd, { baseAmount: effect.amount }))
        break
      case "cultivation.advance_phase":
        bus.dispatchCommand(issueCommand(cultivationAdvancePhase, undefined))
        break
      case "cultivation.major_breakthrough":
        bus.dispatchCommand(issueCommand(cultivationBreakthrough, undefined))
        break
      case "resource.change":
        bus.dispatchCommand(issueCommand(resourcesApplyChange, { characterId: character().id, resource: effect.resource, requestedDelta: effect.amount, shieldable: effect.shieldable }))
        break
      case "technique.learn":
        bus.dispatchCommand(issueCommand(techniquesLearn, { characterId: character().id, techniqueId: effect.techniqueId }))
        break
      case "flag.set": bus.dispatchCommand(issueCommand(flagsSet, { key: effect.key })); break
      case "flag.unset": bus.dispatchCommand(issueCommand(flagsUnset, { key: effect.key })); break
      case "forging.add_currency":
        if (!isForgingCurrencyId(effect.currencyId)) {
          throw new RangeError(`未知锻造通货：${effect.currencyId}`)
        }
        bus.dispatchCommand(issueCommand(forgingAddCurrency, { currencyId: effect.currencyId, amount: effect.amount }))
        break
      case "sect.add_contribution":
        bus.dispatchCommand(issueCommand(sectAddContribution, { amount: effect.amount }))
        break
      case "sanctuary.unlock_beast": {
        const sanctuaryState = bus.executeQuery(runQuery(sanctuaryStateQuery, undefined))
        if (!Object.hasOwn(sanctuaryState.beasts, effect.beastId)) {
          bus.dispatchCommand(issueCommand(sanctuaryUnlockBeast, { beastId: effect.beastId, free: true }))
        }
        break
      }
      case "character.die": throw new Error("死亡效果应由 LifeEvents 直接请求 Character")
      default: { const exhaustive: never = effect; throw new RangeError(`未知效果：${exhaustive}`) }
    }
    return bus.executeQuery(runQuery(characterEndgameBlockerQuery, undefined)) !== null
  })
}
