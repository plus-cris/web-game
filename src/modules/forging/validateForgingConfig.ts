import type { StatName } from "../battle/index.ts"
import { EQUIPMENT_SLOTS, ITEM_REALM_TIERS } from "../inventory/index.ts"
import {
  AFFIX_POSITIONS,
  AFFIX_TIERS,
  FORGED_RARITIES,
  FORGING_CURRENCY_IDS,
} from "./StateSchema.ts"
import type { ForgingConfig } from "./StateSchema.ts"

const BATTLE_STAT_LIST: readonly StatName[] = [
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
const BATTLE_STAT_SET = new Set<string>(BATTLE_STAT_LIST)
const ELEMENT_SET = new Set<string>(["木", "火", "土", "金", "水"])
const SLOT_SET = new Set<string>(EQUIPMENT_SLOTS)
const POSITION_SET = new Set<string>(AFFIX_POSITIONS)
const TIER_SET = new Set<number>(AFFIX_TIERS)
const RARITY_SET = new Set<string>(FORGED_RARITIES)
const CURRENCY_SET = new Set<string>(FORGING_CURRENCY_IDS)

export interface ValidateForgingConfigOptions {
  readonly enforceFullCoverage?: boolean
}

/** 校验锻造词缀池、共鸣规则与拆解产出配置，拒绝重复 ID、越界区间与缺漏覆盖。 */
export function validateForgingConfig(
  config: ForgingConfig,
  options: ValidateForgingConfigOptions = {},
): string[] {
  const errors: string[] = []
  const enforceFull = options.enforceFullCoverage ?? true

  if (!config || typeof config !== "object") {
    return ["锻造配置必须为对象"]
  }

  const seenGroupIds = new Set<string>()
  const seenTierIds = new Set<string>()
  const flattenedIds = new Set<string>()
  const coveredStats = new Set<string>()
  let prefixCount = 0
  let suffixCount = 0

  for (const group of config.affixGroups) {
    if (!group.groupId || seenGroupIds.has(group.groupId)) {
      errors.push(`词缀组 id 非法或重复：${group.groupId}`)
      continue
    }
    seenGroupIds.add(group.groupId)

    if (!group.baseName || typeof group.baseName !== "string") {
      errors.push(`词缀组 ${group.groupId} 缺少合法名称`)
    }
    if (!POSITION_SET.has(group.position)) {
      errors.push(`词缀组 ${group.groupId} 位置非法：${String(group.position)}`)
    } else if (group.position === "prefix") {
      prefixCount += 1
    } else {
      suffixCount += 1
    }

    if (!Number.isFinite(group.weight) || group.weight <= 0) {
      errors.push(`词缀组 ${group.groupId} 权重必须为正有限数`)
    }
    if (group.allowedSlots.length === 0) {
      errors.push(`词缀组 ${group.groupId} allowedSlots 不能为空`)
    }
    for (const slot of group.allowedSlots) {
      if (!SLOT_SET.has(slot)) {
        errors.push(`词缀组 ${group.groupId} 包含非法槽位：${String(slot)}`)
      }
    }
    if (group.element !== undefined && !ELEMENT_SET.has(group.element)) {
      errors.push(`词缀组 ${group.groupId} 五行属性非法：${String(group.element)}`)
    }
    if (!BATTLE_STAT_SET.has(group.stat)) {
      errors.push(`词缀组 ${group.groupId} 主属性非法：${String(group.stat)}`)
    }
    if (group.kind !== "flat" && group.kind !== "percent") {
      errors.push(`词缀组 ${group.groupId} 主属性类型非法：${String(group.kind)}`)
    }

    const hasSecStat = group.secondaryStat !== undefined
    const hasSecKind = group.secondaryKind !== undefined
    if (hasSecStat !== hasSecKind) {
      errors.push(`词缀组 ${group.groupId} 副属性 stat 与 kind 必须同时声明或同时省略`)
    }
    if (hasSecStat) {
      if (!BATTLE_STAT_SET.has(group.secondaryStat!)) {
        errors.push(`词缀组 ${group.groupId} 副属性非法：${String(group.secondaryStat)}`)
      }
      if (group.secondaryKind !== "flat" && group.secondaryKind !== "percent") {
        errors.push(`词缀组 ${group.groupId} 副属性类型非法：${String(group.secondaryKind)}`)
      }
    }

    if (group.tiers.length !== 4) {
      errors.push(`词缀组 ${group.groupId} 必须恰好包含 4 个阶级，收到 ${group.tiers.length}`)
    }
    const groupTiers = new Set<number>()
    for (const tier of group.tiers) {
      if (!tier.id || seenTierIds.has(tier.id)) {
        errors.push(`词缀阶级 id 非法或重复：${tier.id}`)
        continue
      }
      seenTierIds.add(tier.id)
      flattenedIds.add(tier.id)

      if (tier.groupId !== group.groupId) {
        errors.push(`词缀阶级 ${tier.id} groupId 与所属组不一致`)
      }
      if (tier.position !== group.position) {
        errors.push(`词缀阶级 ${tier.id} position 与所属组不一致`)
      }
      if (!TIER_SET.has(tier.tier) || groupTiers.has(tier.tier)) {
        errors.push(`词缀阶级 ${tier.id} tier 非法或组内重复：${String(tier.tier)}`)
      }
      groupTiers.add(tier.tier)
      if (!Number.isFinite(tier.weight) || tier.weight <= 0) {
        errors.push(`词缀阶级 ${tier.id} 权重必须为正有限数`)
      }
      if (tier.stat !== group.stat || tier.kind !== group.kind) {
        errors.push(`词缀阶级 ${tier.id} 主属性与所属组不一致`)
      }
      if (tier.element !== group.element) {
        errors.push(`词缀阶级 ${tier.id} 五行标签与所属组不一致`)
      }
      if (!Number.isFinite(tier.min) || !Number.isFinite(tier.max) || tier.min > tier.max) {
        errors.push(`词缀阶级 ${tier.id} 数值区间非法：[${tier.min}, ${tier.max}]`)
      }
      coveredStats.add(tier.stat)

      if (hasSecStat) {
        if (
          tier.secondaryStat !== group.secondaryStat ||
          tier.secondaryKind !== group.secondaryKind ||
          !Number.isFinite(tier.secondaryMin) ||
          !Number.isFinite(tier.secondaryMax) ||
          tier.secondaryMin! > tier.secondaryMax!
        ) {
          errors.push(`词缀阶级 ${tier.id} 副属性配置非法或与所属组不一致`)
        } else {
          coveredStats.add(tier.secondaryStat!)
        }
      } else if (
        tier.secondaryStat !== undefined ||
        tier.secondaryKind !== undefined ||
        tier.secondaryMin !== undefined ||
        tier.secondaryMax !== undefined
      ) {
        errors.push(`词缀阶级 ${tier.id} 不应声明副属性字段`)
      }
    }
  }

  if (config.affixes.length !== flattenedIds.size) {
    errors.push(`affixes 扁平数组长度(${config.affixes.length})与词缀组展开总数(${flattenedIds.size})不一致`)
  }
  const seenFlatIds = new Set<string>()
  for (const affix of config.affixes) {
    if (!flattenedIds.has(affix.id) || seenFlatIds.has(affix.id)) {
      errors.push(`affixes 包含未注册或重复的分阶词缀：${affix.id}`)
    }
    seenFlatIds.add(affix.id)
  }

  if (enforceFull) {
    if (prefixCount !== 32) {
      errors.push(`前缀词缀组数量应为 32，收到 ${prefixCount}`)
    }
    if (suffixCount !== 32) {
      errors.push(`后缀词缀组数量应为 32，收到 ${suffixCount}`)
    }
    if (config.affixes.length !== 256) {
      errors.push(`分阶词缀总数应为 256，收到 ${config.affixes.length}`)
    }
    for (const stat of BATTLE_STAT_LIST) {
      if (!coveredStats.has(stat)) {
        errors.push(`词缀池未覆盖战斗属性：${stat}`)
      }
    }
    for (const slot of EQUIPMENT_SLOTS) {
      const slotPrefixes = config.affixGroups.filter(
        (g) => g.position === "prefix" && g.allowedSlots.includes(slot),
      ).length
      const slotSuffixes = config.affixGroups.filter(
        (g) => g.position === "suffix" && g.allowedSlots.includes(slot),
      ).length
      if (slotPrefixes < 3) {
        errors.push(`槽位 ${slot} 可选前缀组不足 3 组：${slotPrefixes}`)
      }
      if (slotSuffixes < 3) {
        errors.push(`槽位 ${slot} 可选后缀组不足 3 组：${slotSuffixes}`)
      }
    }
  }

  const seenResonanceIds = new Set<string>()
  const seenResonanceNames = new Set<string>()
  for (const res of config.resonances) {
    if (!res.id || seenResonanceIds.has(res.id)) {
      errors.push(`共鸣 id 非法或重复：${res.id}`)
    }
    seenResonanceIds.add(res.id)
    if (!res.name || seenResonanceNames.has(res.name)) {
      errors.push(`共鸣名称非法或重复：${res.name}`)
    }
    seenResonanceNames.add(res.name)
    if (res.kind === "element") {
      if (!res.element || !ELEMENT_SET.has(res.element)) {
        errors.push(`五行共鸣 ${res.id} 缺少合法五行属性`)
      }
    } else if (res.kind === "rarity") {
      if (!res.requiredRarity || !RARITY_SET.has(res.requiredRarity)) {
        errors.push(`品质共鸣 ${res.id} 缺少合法品质要求`)
      }
    } else {
      errors.push(`共鸣 ${res.id} 类型非法：${String(res.kind)}`)
    }
    if (!Number.isSafeInteger(res.requiredCount) || res.requiredCount < 1) {
      errors.push(`共鸣 ${res.id} requiredCount 非法：${String(res.requiredCount)}`)
    }
    if (res.modifiers.length === 0) {
      errors.push(`共鸣 ${res.id} 缺少属性加成`)
    }
    for (const mod of res.modifiers) {
      if (!BATTLE_STAT_SET.has(mod.stat)) {
        errors.push(`共鸣 ${res.id} 包含非法属性：${String(mod.stat)}`)
      }
      if (mod.kind !== "flat" && mod.kind !== "percent") {
        errors.push(`共鸣 ${res.id} 属性类型非法：${String(mod.kind)}`)
      }
      if (!Number.isFinite(mod.value)) {
        errors.push(`共鸣 ${res.id} 属性加值必须为有限数`)
      }
    }
  }
  if (enforceFull && config.resonances.length !== 6) {
    errors.push(`锻造共鸣总数应为 6，收到 ${config.resonances.length}`)
  }

  for (const realm of ITEM_REALM_TIERS) {
    const yields = config.salvageYields[realm]
    if (!yields || typeof yields !== "object") {
      errors.push(`缺少拆解产出配置：${realm}`)
      continue
    }
    const entries = Object.entries(yields)
    if (entries.length === 0) {
      errors.push(`拆解产出不能为空：${realm}`)
    }
    for (const [cid, qty] of entries) {
      if (!CURRENCY_SET.has(cid)) {
        errors.push(`拆解产出包含未知通货：${realm}/${cid}`)
      }
      if (qty === undefined || !Number.isSafeInteger(qty) || qty <= 0) {
        errors.push(`拆解产出数量非法：${realm}/${cid}=${String(qty)}`)
      }
    }
  }

  return errors
}
