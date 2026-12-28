import { CONVENTIONAL_WEAPON_TYPES } from "../battle/index.ts"
import type { BattleMove } from "../battle/index.ts"
import { queryElements } from "../rebirth/index.ts"
import { TECHNIQUE_GRADES } from "./Config.ts"
import type {
  TechniqueDefinition,
  TechniqueTableConfig,
} from "./Config.ts"
import type { Element } from "../character/index.ts"

/**
 * 功法内容表静态校验（v0.15）：Techniques 构造时调用一次，
 * 返回错误描述列表，空数组表示合法，风格对齐 validateResourcesConfig。
 *
 * 拒绝项：空 ID / 空名称、ID 重复、品级不在 TECHNIQUE_GRADES、
 * 五行不合法、BPS 字段非安全整数、cultivationSpeedBonusBps < 0、
 * baseSpeedCapBps <= 0、主灵根映射缺项 / 引用未知功法 / 五行与键不一致。
 * 类型层 satisfies 挡不住运行期经 as / JSON 注入的坏表，此处兜底。
 */
export function validateTechniqueTable(config: TechniqueTableConfig): string[] {
  const ELEMENTS = queryElements()
  const errors: string[] = []
  const byId = new Map<string, TechniqueDefinition>()

  for (const technique of config.techniques) {
    if (typeof technique.id !== "string" || technique.id === "") {
      errors.push(`功法 id 必须为非空字符串，收到 ${String(technique.id)}`)
      continue
    }
    const prefix = `功法 ${technique.id}`

    if (typeof technique.name !== "string" || technique.name === "") {
      errors.push(`${prefix} name 必须为非空字符串，收到 ${String(technique.name)}`)
    }
    if (byId.has(technique.id)) {
      errors.push(`${prefix} id 重复`)
    } else {
      byId.set(technique.id, technique)
    }
    // 收窄依据：运行期值可能绕过字面量联合类型（as / JSON 注入），
    // 先放宽为 string 再与全量品级表比对
    if (!(TECHNIQUE_GRADES as readonly string[]).includes(technique.grade)) {
      errors.push(`${prefix} grade 非法，收到 ${String(technique.grade)}`)
    }
    if (!(ELEMENTS as readonly Element[]).includes(technique.element)) {
      errors.push(`${prefix} element 非法，收到 ${String(technique.element)}`)
    }
    if (
      !Number.isSafeInteger(technique.cultivationSpeedBonusBps)
      || technique.cultivationSpeedBonusBps < 0
    ) {
      errors.push(
        `${prefix} cultivationSpeedBonusBps 必须为非负安全整数，收到 ${technique.cultivationSpeedBonusBps}`,
      )
    }
    if (
      !Number.isSafeInteger(technique.baseSpeedCapBps)
      || technique.baseSpeedCapBps <= 0
    ) {
      errors.push(
        `${prefix} baseSpeedCapBps 必须为正安全整数，收到 ${technique.baseSpeedCapBps}`,
      )
    }
  }

  // 映射完整性：ELEMENTS 全量迭代，缺键 / 未知引用 / 五行错位逐项报告
  for (const element of ELEMENTS) {
    const mapped = config.mainRootTechniqueByElement[element]
    if (typeof mapped !== "string" || mapped === "") {
      errors.push(`主灵根映射缺少 ${element} 项`)
      continue
    }
    const technique = byId.get(mapped)
    if (technique === undefined) {
      errors.push(`主灵根 ${element} 映射引用未知功法：${mapped}`)
    } else if (technique.element !== element) {
      errors.push(
        `主灵根 ${element} 映射的功法 ${mapped} 五行为 ${technique.element}，与键不一致`,
      )
    }
  }

  return errors
}

/**
 * 双分类武技表校验：
 * - 无属性武技（artKind="unattributed"）：必须绑定 7 类常规兵器之一（不含「异质」），禁填 element；
 * - 有属性武技（artKind="attributed"）：必须绑定五行 element 之一，禁填 weaponType；
 * - 若开启 requireProductionCounts，则额外锁定精确 56 无属性（7×8）+ 90 有属性（5×18）= 146 门。
 */
export function validateMartialArtsTable(
  arts: readonly BattleMove[],
  options: { readonly requireProductionCounts?: boolean } = {},
): string[] {
  const ELEMENTS = queryElements()
  const errors: string[] = []
  const seenIds = new Set<string>()
  const seenShieldIds = new Set<string>()
  const unattributedByWeapon = new Map<string, number>()
  const attributedByElement = new Map<string, number>()

  for (const art of arts) {
    if (typeof art.id !== "string" || art.id.length === 0) {
      errors.push("武技 id 必须为非空字符串")
      continue
    }
    const prefix = `武技 ${art.id}`
    if (seenIds.has(art.id)) {
      errors.push(`${prefix} id 重复`)
    } else {
      seenIds.add(art.id)
    }
    if (typeof art.name !== "string" || art.name.length === 0) {
      errors.push(`${prefix} name 必须为非空字符串`)
    }

    const kind = art.artKind
    if (kind === undefined) {
      if (options.requireProductionCounts) {
        errors.push(`${prefix} 缺少 artKind（必须为 unattributed 或 attributed）`)
      }
      if (art.weaponType !== undefined && art.element !== undefined) {
        errors.push(`${prefix} 不能同时声明 weaponType 与 element`)
      }
    } else if (kind === "unattributed") {
      if (!art.weaponType || !(CONVENTIONAL_WEAPON_TYPES as readonly string[]).includes(art.weaponType)) {
        errors.push(`${prefix} 为无属性武技，必须声明 7 类常规兵器之一：${String(art.weaponType)}`)
      } else {
        unattributedByWeapon.set(art.weaponType, (unattributedByWeapon.get(art.weaponType) ?? 0) + 1)
      }
      if (art.element !== undefined) {
        errors.push(`${prefix} 为无属性武技，不得声明固定五行 element：${art.element}`)
      }
    } else if (kind === "attributed") {
      if (!art.element || !(ELEMENTS as readonly Element[]).includes(art.element)) {
        errors.push(`${prefix} 为有属性武技，必须声明合法五行 element：${String(art.element)}`)
      } else {
        attributedByElement.set(art.element, (attributedByElement.get(art.element) ?? 0) + 1)
      }
      if (art.weaponType !== undefined) {
        errors.push(`${prefix} 为有属性武技，不得限制 weaponType：${art.weaponType}`)
      }
    } else {
      errors.push(`${prefix} artKind 非法：${String(kind)}`)
    }

    for (const effect of art.selfEffects) {
      if (effect.type === "shield") {
        if (!effect.source.id || seenShieldIds.has(effect.source.id)) {
          errors.push(`${prefix} 主动护盾 id 非法或重复：${effect.source.id}`)
        }
        seenShieldIds.add(effect.source.id)
        if (!Number.isSafeInteger(effect.source.cooldownSeasons) || effect.source.cooldownSeasons < 1 || effect.source.cooldownSeasons > 6) {
          errors.push(`${prefix} 主动护盾冷却季数必须在 1..6 内：${effect.source.cooldownSeasons}`)
        }
      }
    }
  }

  if (options.requireProductionCounts) {
    if (arts.length !== 146) {
      errors.push(`生产武技总数必须为 146，实际 ${arts.length}`)
    }
    for (const weaponType of CONVENTIONAL_WEAPON_TYPES) {
      const count = unattributedByWeapon.get(weaponType) ?? 0
      if (count !== 8) {
        errors.push(`无属性【${weaponType}】武技数量必须为 8，实际 ${count}`)
      }
    }
    for (const element of ELEMENTS) {
      const count = attributedByElement.get(element) ?? 0
      if (count !== 18) {
        errors.push(`有属性【${element}】武技数量必须为 18，实际 ${count}`)
      }
    }
  }

  return errors
}
