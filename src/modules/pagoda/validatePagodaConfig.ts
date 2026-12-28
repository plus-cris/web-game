import type { BattleStats, StatName } from "../battle/index.ts"
import { queryInventoryTable } from "../inventory/index.ts"
import {
  FORGING_CURRENCIES,
  PAGODA_BOSS_BEAST_UNLOCKS,
  PAGODA_DAO_TITLE_FLOORS,
  PAGODA_STAGES,
  resolvePagodaBossTier,
} from "./StateSchema.ts"
import type { PagodaConfig, PagodaStage } from "./StateSchema.ts"

const VALID_CURRENCIES: ReadonlySet<string> = new Set<string>(FORGING_CURRENCIES)
const VALID_ELEMENTS: ReadonlySet<string> = new Set(["金", "木", "水", "火", "土"])
const REQUIRED_STAT_KEYS: readonly StatName[] = [
  "maxHp",
  "maxQi",
  "physicalAttack",
  "magicalAttack",
  "physicalDefense",
  "magicalDefense",
  "physicalPenetration",
  "magicalPenetration",
  "speed",
  "hit",
  "evasion",
  "critical",
  "criticalDamage",
  "qiRecovery",
  "qiRecoveryFlat",
  "qiRecoveryEfficiency",
  "qiRecoveryPercent",
  "shieldPower",
  "cultivationSpeed",
  "woodBoost",
  "fireBoost",
  "earthBoost",
  "metalBoost",
  "waterBoost",
  "woodResist",
  "fireResist",
  "earthResist",
  "metalResist",
  "waterResist",
]
const REQUIRED_STAT_KEY_SET: ReadonlySet<string> = new Set<string>(REQUIRED_STAT_KEYS)

function expectedStageForFloor(floor: number): PagodaStage {
  if (floor <= 40) return "炼气"
  if (floor <= 100) return "筑基"
  if (floor <= 200) return "金丹"
  return "元婴"
}

function validateCurrencies(
  label: string,
  currencies: Readonly<Record<string, number>>,
  errors: string[],
): void {
  for (const [currencyId, amount] of Object.entries(currencies)) {
    if (!VALID_CURRENCIES.has(currencyId)) {
      errors.push(`${label} 引用未知锻造灵材：${currencyId}`)
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      errors.push(`${label} 锻造灵材数量非法：${currencyId}=${String(amount)}`)
    }
  }
}

function validateStats(label: string, stats: BattleStats, errors: string[]): void {
  for (const key of REQUIRED_STAT_KEYS) {
    const value = stats[key]
    if (typeof value !== "number" || !Number.isFinite(value)) {
      errors.push(`${label} 缺少或非法属性 ${key}`)
    }
  }
  if (stats.maxHp <= 0) errors.push(`${label} maxHp 必须大于 0`)
  if (stats.speed <= 0) errors.push(`${label} speed 必须大于 0`)
}

/**
 * 校验三百重试炼塔配置完整性：
 * - 300 层楼层编号连续、守卫 ID 与名称全局唯一、全部 29 项战斗属性齐备；
 * - 四级首领定位（普通 240 / 小首领 45 / 大首领 12 / 百层终局首领 3）与被动技能契约合法且全局唯一；
 * - 大首领与百层终局首领必须配置 mechanicTitle 与 tacticalHint；
 * - 40/100/200/300 层首通解锁对应稀有灵兽，25 枚永久道号按阶位递增解锁且修正属性合法；
 * - 奖励物品全部存在于 Inventory 公开表，灵材全部属于六大锻造货币。
 */
export function validatePagodaConfig(
  config: PagodaConfig,
  options: { readonly enforceFullStructure?: boolean } = {},
): string[] {
  const errors: string[] = []
  const enforceFull = options.enforceFullStructure ?? true
  const inventoryIds = new Set(queryInventoryTable().items.map((item) => item.id))

  if (!Number.isSafeInteger(config.totalFloors) || config.totalFloors <= 0) {
    errors.push(`试炼塔总层数非法：${String(config.totalFloors)}`)
  }
  if (!Number.isSafeInteger(config.sweepCooldownSeasons) || config.sweepCooldownSeasons <= 0) {
    errors.push(`试炼塔扫荡冷却季节非法：${String(config.sweepCooldownSeasons)}`)
  }
  if (enforceFull && config.totalFloors !== 300) {
    errors.push(`试炼塔正式配置总层数必须为 300，收到 ${config.totalFloors}`)
  }
  if (enforceFull && config.sweepCooldownSeasons !== 4) {
    errors.push(`试炼塔正式配置扫荡冷却必须为 4 季，收到 ${config.sweepCooldownSeasons}`)
  }

  const seenFloors = new Set<number>()
  const seenGuardianIds = new Set<string>()
  const seenGuardianNames = new Set<string>()
  const seenPassiveIds = new Set<string>()

  for (const floorDef of config.floors) {
    const label = `试炼塔第 ${floorDef.floor} 层`
    if (
      !Number.isSafeInteger(floorDef.floor) ||
      floorDef.floor < 1 ||
      floorDef.floor > config.totalFloors ||
      seenFloors.has(floorDef.floor)
    ) {
      errors.push(`${label} 编号非法或重复`)
      continue
    }
    seenFloors.add(floorDef.floor)

    if (!(PAGODA_STAGES as readonly string[]).includes(floorDef.stage)) {
      errors.push(`${label} 境界非法：${String(floorDef.stage)}`)
    } else if (enforceFull && floorDef.stage !== expectedStageForFloor(floorDef.floor)) {
      errors.push(`${label} 境界应为 ${expectedStageForFloor(floorDef.floor)}，收到 ${floorDef.stage}`)
    }
    if (!floorDef.stageLabel) errors.push(`${label} 缺少境界层名`)
    if (!floorDef.description) errors.push(`${label} 缺少描述`)

    const expectedTier = resolvePagodaBossTier(floorDef.floor)
    if (floorDef.bossTier !== expectedTier) {
      errors.push(`${label} bossTier 应为 ${expectedTier}，收到 ${String(floorDef.bossTier)}`)
    }
    const expectedBoss = expectedTier !== "normal"
    if (floorDef.isBoss !== expectedBoss) {
      errors.push(`${label} isBoss 标记应为 ${String(expectedBoss)}`)
    }
    if (expectedTier === "major_boss" || expectedTier === "finale_boss") {
      if (!floorDef.mechanicTitle || floorDef.mechanicTitle.trim().length === 0) {
        errors.push(`${label} 缺少首领机制标题 mechanicTitle`)
      }
      if (!floorDef.tacticalHint || floorDef.tacticalHint.trim().length === 0) {
        errors.push(`${label} 缺少首领破局提示 tacticalHint`)
      }
    }

    if (!floorDef.guardianId || seenGuardianIds.has(floorDef.guardianId)) {
      errors.push(`${label} guardianId 非法或重复：${floorDef.guardianId}`)
    }
    seenGuardianIds.add(floorDef.guardianId)

    if (!floorDef.guardianName || seenGuardianNames.has(floorDef.guardianName)) {
      errors.push(`${label} guardianName 非法或重复：${floorDef.guardianName}`)
    }
    seenGuardianNames.add(floorDef.guardianName)

    if (floorDef.guardian.id !== floorDef.guardianId) {
      errors.push(`${label} guardian.id 必须等于 guardianId`)
    }
    if (floorDef.guardian.name !== floorDef.guardianName) {
      errors.push(`${label} guardian.name 必须等于 guardianName`)
    }
    if (!Number.isFinite(floorDef.guardian.hp) || floorDef.guardian.hp <= 0) {
      errors.push(`${label} 守卫初始气血必须大于 0`)
    }
    if (!Number.isFinite(floorDef.guardian.qi) || floorDef.guardian.qi < 0) {
      errors.push(`${label} 守卫初始真气不能为负`)
    }
    validateStats(label, floorDef.guardian.stats, errors)

    if (floorDef.guardian.moves.length === 0) {
      errors.push(`${label} 守卫至少需配置 1 个招式`)
    }

    const passives = floorDef.guardian.passives ?? []
    for (const passive of passives) {
      if (!passive.id || seenPassiveIds.has(passive.id)) {
        errors.push(`${label} 被动技能 id 非法或重复：${passive.id}`)
      }
      seenPassiveIds.add(passive.id)
      if (!passive.name) {
        errors.push(`${label} 被动技能名称不能为空：${passive.id}`)
      }
      if (passive.trigger === "on_opponent_action") {
        if (!VALID_ELEMENTS.has(passive.element)) {
          errors.push(`${label} 被动技能元素非法：${passive.element}`)
        }
        if (!Number.isFinite(passive.fixedDamage) || passive.fixedDamage <= 0) {
          errors.push(`${label} 被动技能固定伤害必须大于 0`)
        }
        if (
          passive.unshieldedMultiplier !== undefined &&
          (!Number.isFinite(passive.unshieldedMultiplier) || passive.unshieldedMultiplier <= 0)
        ) {
          errors.push(`${label} 被动技能无盾倍率必须大于 0：${passive.id}`)
        }
      } else {
        if (
          passive.everyActions !== undefined &&
          (!Number.isSafeInteger(passive.everyActions) || passive.everyActions < 1)
        ) {
          errors.push(`${label} 被动技能 everyActions 非法：${passive.id}`)
        }
        if (
          passive.hpBelowRatio !== undefined &&
          (!Number.isFinite(passive.hpBelowRatio) || passive.hpBelowRatio <= 0 || passive.hpBelowRatio > 1)
        ) {
          errors.push(`${label} 被动技能 hpBelowRatio 非法：${passive.id}`)
        }
        if (
          passive.maxTriggers !== undefined &&
          (!Number.isSafeInteger(passive.maxTriggers) || passive.maxTriggers < 1)
        ) {
          errors.push(`${label} 被动技能 maxTriggers 非法：${passive.id}`)
        }
        if (
          passive.selfHealRatio !== undefined &&
          (!Number.isFinite(passive.selfHealRatio) || passive.selfHealRatio <= 0 || passive.selfHealRatio > 1)
        ) {
          errors.push(`${label} 被动技能 selfHealRatio 非法：${passive.id}`)
        }
        if (!passive.selfBuff && !passive.selfShield && passive.selfHealRatio === undefined) {
          errors.push(`${label} on_self_action 被动至少需配置一项效果：${passive.id}`)
        }
      }
    }

    if (expectedTier === "normal" && passives.length > 0) {
      errors.push(`${label} 为普通守卫层，不应配置被动技能`)
    } else if (expectedTier === "mini_boss") {
      if (!passives.some((p) => p.trigger === "on_opponent_action")) {
        errors.push(`${label} 为小首领层，必须配置 on_opponent_action 被动技能`)
      }
    } else if (expectedTier === "major_boss") {
      if (passives.length === 0) {
        errors.push(`${label} 为大首领层，必须配置至少 1 项被动技能`)
      }
    } else if (expectedTier === "finale_boss") {
      if (passives.length < 3) {
        errors.push(`${label} 为百层终局首领层，必须配置至少 3 项独特被动技能`)
      }
      const hasScaledDomain = passives.some(
        (p) => p.trigger === "on_opponent_action" && p.scaleWithTargetResist === true,
      )
      const hasPeriodicEnrage = passives.some(
        (p) => p.trigger === "on_self_action" && p.everyActions !== undefined,
      )
      const hasPhaseTwoAwaken = passives.some(
        (p) => p.trigger === "on_self_action" && p.hpBelowRatio !== undefined && p.maxTriggers === 1,
      )
      if (!hasScaledDomain) {
        errors.push(`${label} 百层终局首领缺少 scaleWithTargetResist 领域光环被动`)
      }
      if (!hasPeriodicEnrage) {
        errors.push(`${label} 百层终局首领缺少周期叠层狂暴被动`)
      }
      if (!hasPhaseTwoAwaken) {
        errors.push(`${label} 百层终局首领缺少半血单次二阶段觉醒被动`)
      }
    }

    const first = floorDef.firstClearRewards
    if (!Number.isSafeInteger(first.stones) || first.stones < 0) {
      errors.push(`${label} 首通灵石奖励非法`)
    }
    if (!Number.isSafeInteger(first.exp) || first.exp < 0) {
      errors.push(`${label} 首通修为奖励非法`)
    }
    validateCurrencies(`${label} 首通奖励`, first.currencies, errors)
    for (const item of first.items) {
      if (!inventoryIds.has(item.itemId)) {
        errors.push(`${label} 首通物品不在 Inventory 表中：${item.itemId}`)
      }
      if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
        errors.push(`${label} 首通物品数量非法：${item.itemId}=${String(item.amount)}`)
      }
    }
    if (enforceFull) {
      const expectedBeast = PAGODA_BOSS_BEAST_UNLOCKS[floorDef.floor]
      if (expectedBeast !== undefined && first.unlockBeastId !== expectedBeast) {
        errors.push(`${label} 应解锁稀有灵兽 ${expectedBeast}，收到 ${String(first.unlockBeastId)}`)
      }
      if (expectedBeast === undefined && first.unlockBeastId !== undefined) {
        errors.push(`${label} 不应配置稀有灵兽解锁：${first.unlockBeastId}`)
      }
    }

    const sweep = floorDef.sweepYield
    if (!Number.isSafeInteger(sweep.stones) || sweep.stones < 0) {
      errors.push(`${label} 扫荡灵石收益非法`)
    }
    if (!Number.isSafeInteger(sweep.exp) || sweep.exp < 0) {
      errors.push(`${label} 扫荡修为收益非法`)
    }
    validateCurrencies(`${label} 扫荡收益`, sweep.currencies, errors)
  }

  if (enforceFull) {
    for (let floor = 1; floor <= config.totalFloors; floor++) {
      if (!seenFloors.has(floor)) {
        errors.push(`试炼塔缺少第 ${floor} 层配置`)
      }
    }
  }

  const seenTitleIds = new Set<string>()
  const seenTitleNames = new Set<string>()
  const seenTitleFloors = new Set<number>()
  for (const title of config.titles) {
    if (!title.id || seenTitleIds.has(title.id)) {
      errors.push(`道号 id 非法或重复：${title.id}`)
    }
    seenTitleIds.add(title.id)
    if (!title.name || seenTitleNames.has(title.name)) {
      errors.push(`道号名称非法或重复：${title.name}`)
    }
    seenTitleNames.add(title.name)
    if (
      !Number.isSafeInteger(title.requiredFloor) ||
      title.requiredFloor < 1 ||
      title.requiredFloor > config.totalFloors ||
      seenTitleFloors.has(title.requiredFloor)
    ) {
      errors.push(`道号 ${title.id} 解锁层数非法或重复：${String(title.requiredFloor)}`)
    }
    seenTitleFloors.add(title.requiredFloor)
    if (!title.description) {
      errors.push(`道号 ${title.id} 缺少描述`)
    }
    if (title.modifiers.length === 0) {
      errors.push(`道号 ${title.id} 至少需配置 1 条属性修正`)
    }
    for (const mod of title.modifiers) {
      if (!REQUIRED_STAT_KEY_SET.has(mod.stat)) {
        errors.push(`道号 ${title.id} 属性修正键非法：${String(mod.stat)}`)
      }
      if (mod.kind !== "flat" && mod.kind !== "percent") {
        errors.push(`道号 ${title.id} 属性修正类型非法：${String(mod.kind)}`)
      }
      if (typeof mod.value !== "number" || !Number.isFinite(mod.value)) {
        errors.push(`道号 ${title.id} 属性修正数值非法：${String(mod.value)}`)
      }
    }
  }

  if (enforceFull) {
    for (const floor of PAGODA_DAO_TITLE_FLOORS) {
      if (!seenTitleFloors.has(floor)) {
        errors.push(`缺少第 ${floor} 层道号配置`)
      }
    }
    if (config.titles.length !== PAGODA_DAO_TITLE_FLOORS.length) {
      errors.push(`试炼塔道号总数必须为 ${PAGODA_DAO_TITLE_FLOORS.length}，收到 ${config.titles.length}`)
    }
  }

  return errors
}
