import { FORGING_CURRENCY_IDS } from "../forging/index.ts"
import { queryInventoryTable } from "../inventory/index.ts"
import { queryMartialArts, queryTechniqueTable } from "../techniques/index.ts"
import { EXPLORATION_MONSTER_TIERS, EXPLORATION_PHASES, EXPLORATION_STAGES } from "./StateSchema.ts"
import type { ExplorationConfig } from "./StateSchema.ts"

const FORGING_CURRENCY_SET = new Set<string>(FORGING_CURRENCY_IDS)

/**
 * 校验主动历练配置：
 * - 区域与怪物 ID 非空且唯一；
 * - 必须完整覆盖炼气/筑基/金丹/元婴 × 初期/中期/后期/大圆满 全部 16 个小境界；
 * - 所有掉落物品、装备、功法、武技 ID 均存在于对应模块公开表；
 * - 功法掉落概率严格控制在 (0, 0.05]（极低概率）；
 * - 怪物层级、谱系/机制标签、定向追梦 signatureDrops 与通货掉落 currencyDrops 均须合法。
 */
export function validateExplorationConfig(
  config: ExplorationConfig,
  options: { readonly enforceFullCoverage?: boolean } = {},
): string[] {
  const errors: string[] = []
  const enforceFullCoverage = options.enforceFullCoverage ?? true
  const inventoryItems = new Map(queryInventoryTable().items.map((item) => [item.id, item]))
  const techniqueIds = new Set(queryTechniqueTable().techniques.map((tech) => tech.id))
  const artIds = new Set(queryMartialArts().map((art) => art.id))

  const zoneIds = new Set<string>()
  for (const zone of config.zones) {
    if (!zone.id || zoneIds.has(zone.id)) {
      errors.push(`历练区域 id 非法或重复：${zone.id}`)
    }
    zoneIds.add(zone.id)
    if (!(EXPLORATION_STAGES as readonly string[]).includes(zone.stage)) {
      errors.push(`历练区域 ${zone.id} 境界非法：${String(zone.stage)}`)
    }
  }

  const monsterIds = new Set<string>()
  const coveredRealms = new Set<string>()
  for (const monster of config.monsters) {
    if (!monster.id || monsterIds.has(monster.id)) {
      errors.push(`怪物 id 非法或重复：${monster.id}`)
      continue
    }
    monsterIds.add(monster.id)
    if (!zoneIds.has(monster.zoneId)) {
      errors.push(`怪物 ${monster.id} 引用未知区域：${monster.zoneId}`)
    }
    if (!(EXPLORATION_STAGES as readonly string[]).includes(monster.stage) ||
        !(EXPLORATION_PHASES as readonly string[]).includes(monster.phase)) {
      errors.push(`怪物 ${monster.id} 境界非法：${monster.stage}:${monster.phase}`)
    } else {
      coveredRealms.add(`${monster.stage}:${monster.phase}`)
    }
    if (!monster.realmLabel) {
      errors.push(`怪物 ${monster.id} 缺少境界标签`)
    }
    if (!Number.isSafeInteger(monster.expReward) || monster.expReward <= 0) {
      errors.push(`怪物 ${monster.id} 修为奖励必须为正安全整数`)
    }
    if (!Number.isFinite(monster.fighter.hp) || monster.fighter.hp <= 0) {
      errors.push(`怪物 ${monster.id} 初始气血必须大于 0`)
    }
    if (
      monster.tier !== undefined &&
      !(EXPLORATION_MONSTER_TIERS as readonly string[]).includes(monster.tier)
    ) {
      errors.push(`怪物 ${monster.id} 层级非法：${String(monster.tier)}`)
    }
    if (monster.originTag !== undefined && monster.originTag.trim().length === 0) {
      errors.push(`怪物 ${monster.id} 谱系标签不能为空`)
    }
    if (monster.mechanicTag !== undefined && monster.mechanicTag.trim().length === 0) {
      errors.push(`怪物 ${monster.id} 机制标签不能为空`)
    }

    for (const mat of monster.materialDrops) {
      const item = inventoryItems.get(mat.itemId)
      if (!item || item.category !== "material") {
        errors.push(`怪物 ${monster.id} 材料掉落引用非法：${mat.itemId}`)
      }
      if (!Number.isFinite(mat.chance) || mat.chance <= 0 || mat.chance > 1) {
        errors.push(`怪物 ${monster.id} 材料掉落概率非法：${mat.itemId}`)
      }
      if (!Number.isSafeInteger(mat.min) || !Number.isSafeInteger(mat.max) || mat.min < 1 || mat.max < mat.min) {
        errors.push(`怪物 ${monster.id} 材料掉落数量区间非法：${mat.itemId}`)
      }
    }

    const eq = monster.equipmentDrops
    if (!Number.isFinite(eq.chance) || eq.chance < 0 || eq.chance > 1) {
      errors.push(`怪物 ${monster.id} 装备掉落概率非法`)
    }
    if (eq.chance > 0 && eq.pool.length === 0) {
      errors.push(`怪物 ${monster.id} 装备掉落池为空`)
    }
    for (const entry of eq.pool) {
      const item = inventoryItems.get(entry.itemId)
      if (!item || item.category !== "equipment") {
        errors.push(`怪物 ${monster.id} 装备掉落引用非法：${entry.itemId}`)
      }
      if (!Number.isFinite(entry.weight) || entry.weight <= 0) {
        errors.push(`怪物 ${monster.id} 装备掉落权重非法：${entry.itemId}`)
      }
    }

    const tech = monster.techniqueDrops
    if (!Number.isFinite(tech.chance) || tech.chance <= 0 || tech.chance > 0.05) {
      errors.push(`怪物 ${monster.id} 功法掉落概率必须为极低概率 (0, 0.05]，收到 ${tech.chance}`)
    }
    if (tech.pool.length === 0) {
      errors.push(`怪物 ${monster.id} 功法掉落池为空`)
    }
    for (const entry of tech.pool) {
      const valid = entry.kind === "technique" ? techniqueIds.has(entry.id) : artIds.has(entry.id)
      if (!valid) {
        errors.push(`怪物 ${monster.id} 功法掉落引用非法：${entry.kind}:${entry.id}`)
      }
      if (!Number.isFinite(entry.weight) || entry.weight <= 0) {
        errors.push(`怪物 ${monster.id} 功法掉落权重非法：${entry.id}`)
      }
    }

    if (monster.signatureDrops !== undefined) {
      const dropIdSet = new Set<string>([
        ...eq.pool.map((entry) => entry.itemId),
        ...tech.pool.map((entry) => entry.id),
      ])
      const seenSig = new Set<string>()
      for (const sigId of monster.signatureDrops) {
        if (!sigId || seenSig.has(sigId)) {
          errors.push(`怪物 ${monster.id} 定向追梦掉落 id 非法或重复：${sigId}`)
          continue
        }
        seenSig.add(sigId)
        if (!dropIdSet.has(sigId)) {
          errors.push(`怪物 ${monster.id} 定向追梦掉落未出现在自身掉落池：${sigId}`)
        }
      }
    }

    if (monster.currencyDrops !== undefined) {
      for (const cur of monster.currencyDrops) {
        if (!FORGING_CURRENCY_SET.has(cur.currencyId)) {
          errors.push(`怪物 ${monster.id} 通货掉落引用非法：${cur.currencyId}`)
        }
        if (!Number.isFinite(cur.chance) || cur.chance <= 0 || cur.chance > 1) {
          errors.push(`怪物 ${monster.id} 通货掉落概率非法：${cur.currencyId}`)
        }
        if (!Number.isSafeInteger(cur.min) || !Number.isSafeInteger(cur.max) || cur.min < 1 || cur.max < cur.min) {
          errors.push(`怪物 ${monster.id} 通货掉落数量区间非法：${cur.currencyId}`)
        }
      }
    }
  }

  if (enforceFullCoverage) {
    for (const stage of EXPLORATION_STAGES) {
      for (const phase of EXPLORATION_PHASES) {
        const key = `${stage}:${phase}`
        if (!coveredRealms.has(key)) {
          errors.push(`历练怪物缺少境界覆盖：${key}`)
        }
      }
    }
  }

  return errors
}
