import { TECHNIQUE_TABLE, MARTIAL_ARTS, TECHNIQUE_TIME } from "../../data/module/techniques/index.ts"
import type { TechniqueTableConfig } from "./Config.ts"
import { defineQuery } from "../../core/index.ts"
import type { BattleElement, FighterInput, WeaponType } from "../battle/index.ts"
import type { TechniqueState } from "./StateSchema.ts"

/**
 * Techniques Module 只读查询。
 *
 * - state：完整持有状态（knownTechniqueIds / activeTechniqueId）——
 *   条件判定（technique.active / technique.none）与倍率结算
 *   （查表取加成）从这里读取，不得缓存副本。
 *
 * Query 不修改 State、不消费 RNG、不产生 Event。
 */
export const techniquesStateQuery = defineQuery<
  "techniques.state",
  void,
  TechniqueState
>("techniques.state")

/** 默认功法定义只读查询；持有状态仍通过 techniques.state 查询。 */
export function queryTechniqueTable(): TechniqueTableConfig { return TECHNIQUE_TABLE }

export const techniquesLoadoutQuery = defineQuery<
  "techniques.loadout", { readonly tick: number; readonly realm: string; readonly equippedWeaponType?: WeaponType | null },
  Pick<FighterInput, "modifiers" | "buffs" | "moves" | "shields"> & { readonly activeElement: BattleElement | null }
>("techniques.loadout")

export function queryMartialArts() { return MARTIAL_ARTS }
export function queryTechniqueActiveStatus(state: TechniqueState, tick: number, table: TechniqueTableConfig = TECHNIQUE_TABLE) {
  const mind = table.techniques.find(m => m.id === state.activeTechniqueId)
  const cooldownTicks = Math.max(0, (state.activeCooldowns?.[mind?.id ?? ""] ?? 0) - tick)
  const remainingTicks = Math.max(0, (state.worldBuff?.expiresAt ?? 0) - tick)
  return { available: !!mind?.activeSkill && cooldownTicks === 0, capacity: mind?.artCapacity ?? 0,
    cooldownTicks, remainingTicks, cooldownSeconds: cooldownTicks * TECHNIQUE_TIME.secondsPerTick, remainingSeconds: remainingTicks * TECHNIQUE_TIME.secondsPerTick }
}
