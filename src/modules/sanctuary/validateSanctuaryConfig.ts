import type { BattleMove, ShieldSource, StatModifier } from "../battle/index.ts"
import { queryInventoryTable } from "../inventory/index.ts"
import {
  BATTLE_ELEMENT_LIST,
  FORGING_CURRENCY_IDS,
  NATAL_TREASURE_FORMS,
  NATAL_TREASURE_MAX_RANK,
  SANCTUARY_FACILITY_IDS,
  SANCTUARY_FACILITY_MAX_LEVEL,
  SANCTUARY_NATAL_MIN_REALM_INDEX,
  SANCTUARY_NATAL_ULTIMATE_MIN_RANK,
  SPIRIT_BEAST_IDS,
  SPIRIT_BEAST_MAX_LEVEL,
} from "./StateSchema.ts"
import type {
  SanctuaryConfig,
  SanctuaryResourceCost,
} from "./StateSchema.ts"

const VALID_CURRENCIES = new Set<string>(FORGING_CURRENCY_IDS)
const VALID_ELEMENTS = new Set<string>(BATTLE_ELEMENT_LIST)

/** 校验洞府、灵兽、本命法宝配置表：所有材料 ID 必须存在于行囊表，招式与护盾 ID 全局唯一。 */
export function validateSanctuaryConfig(config: SanctuaryConfig): string[] {
  const errors: string[] = []
  const inventoryItems = new Map(queryInventoryTable().items.map((item) => [item.id, item]))
  const seenShieldIds = new Set<string>()
  const seenMoveIds = new Set<string>()

  const validateCost = (label: string, cost: SanctuaryResourceCost): void => {
    if (!Number.isSafeInteger(cost.stones) || cost.stones < 0) {
      errors.push(`${label} 灵石消耗必须为非负安全整数`)
    }
    for (const mat of cost.materials) {
      const item = inventoryItems.get(mat.itemId)
      if (!item || item.category !== "material") {
        errors.push(`${label} 引用了无效或非材料物品：${mat.itemId}`)
      }
      if (!Number.isSafeInteger(mat.count) || mat.count <= 0) {
        errors.push(`${label} 材料数量必须为正安全整数：${mat.itemId}`)
      }
    }
  }

  const validateModifiers = (label: string, modifiers: readonly StatModifier[]): void => {
    for (const mod of modifiers) {
      if (mod.kind !== "flat" && mod.kind !== "percent") {
        errors.push(`${label} 属性修饰类型非法：${String(mod.kind)}`)
      }
      if (!Number.isFinite(mod.value)) {
        errors.push(`${label} 属性修饰数值必须为有限数：${mod.stat}`)
      }
    }
  }

  const validateShield = (label: string, shield: ShieldSource): void => {
    if (!shield.id || shield.id.trim().length === 0) {
      errors.push(`${label} 护盾 id 不能为空`)
      return
    }
    if (seenShieldIds.has(shield.id)) {
      errors.push(`${label} 护盾 id 重复：${shield.id}`)
    }
    seenShieldIds.add(shield.id)
    if (!Number.isFinite(shield.amount) || shield.amount < 0 || !Number.isFinite(shield.maxHpRatio ?? 0) || (shield.maxHpRatio ?? 0) < 0) {
      errors.push(`${label} 护盾数值非法：${shield.id}`)
    }
    if (!Number.isSafeInteger(shield.cooldownActions) || shield.cooldownActions < 0 ||
        !Number.isSafeInteger(shield.cooldownSeasons) || shield.cooldownSeasons < 1 || shield.cooldownSeasons > 6) {
      errors.push(`${label} 护盾冷却非法：${shield.id}`)
    }
  }

  const validateMove = (label: string, move: BattleMove, expectedElement?: string): void => {
    if (!move.id || move.id.trim().length === 0 || !move.name || move.name.trim().length === 0) {
      errors.push(`${label} 招式 id 或名称不能为空`)
      return
    }
    if (seenMoveIds.has(move.id)) {
      errors.push(`${label} 招式 id 重复：${move.id}`)
    }
    seenMoveIds.add(move.id)
    if (move.artKind !== "attributed") {
      errors.push(`${label} 招式 ${move.id} 必须为 attributed 类型`)
    }
    if (expectedElement !== undefined && move.element !== expectedElement) {
      errors.push(`${label} 招式 ${move.id} 五行必须为 ${expectedElement}，收到 ${String(move.element)}`)
    }
    if (!Number.isFinite(move.weight) || move.weight <= 0 ||
        !Number.isFinite(move.qiCost) || move.qiCost < 0 ||
        !Number.isSafeInteger(move.cooldown) || move.cooldown < 0 ||
        !Number.isSafeInteger(move.charge) || move.charge < 0) {
      errors.push(`${label} 招式基础参数非法：${move.id}`)
    }
    for (const eff of move.selfEffects) {
      if (eff.type === "buff") {
        validateModifiers(`${label}:${move.id}:${eff.buff.id}`, eff.buff.modifiers)
      } else if (eff.type === "shield") {
        validateShield(`${label}:${move.id}`, eff.source)
      } else if (eff.type === "heal") {
        if (!Number.isFinite(eff.flat) || eff.flat < 0 || !Number.isFinite(eff.maxHpRatio) || eff.maxHpRatio < 0) {
          errors.push(`${label} 招式治疗数值非法：${move.id}`)
        }
      }
    }
    for (const eff of move.enemyEffects) {
      if (!Number.isFinite(eff.chance) || eff.chance <= 0 || eff.chance > 1) {
        errors.push(`${label} 招式敌方效果概率非法：${move.id}`)
      }
      if (eff.type === "buff") {
        validateModifiers(`${label}:${move.id}:${eff.buff.id}`, eff.buff.modifiers)
      }
    }
  }

  // 1. 洞府四大设施 × 5 级
  const facilityIds = new Set<string>()
  for (const facility of config.facilities) {
    if (facilityIds.has(facility.id)) {
      errors.push(`洞府设施 id 重复：${facility.id}`)
      continue
    }
    facilityIds.add(facility.id)
    if (facility.levels.length !== SANCTUARY_FACILITY_MAX_LEVEL) {
      errors.push(`洞府设施 ${facility.id} 等级数量必须为 ${SANCTUARY_FACILITY_MAX_LEVEL}，收到 ${facility.levels.length}`)
    }
    facility.levels.forEach((levelDef, index) => {
      const expectedLevel = index + 1
      if (levelDef.level !== expectedLevel) {
        errors.push(`洞府设施 ${facility.id} 等级顺序非法：期望 ${expectedLevel}，收到 ${levelDef.level}`)
      }
      validateCost(`设施[${facility.id}:${levelDef.level}]`, levelDef.cost)
      validateModifiers(`设施[${facility.id}:${levelDef.level}]`, levelDef.modifiers)
      for (const shield of levelDef.shields) {
        validateShield(`设施[${facility.id}:${levelDef.level}]`, shield)
      }
      if (!Number.isSafeInteger(levelDef.seasonalExp) || levelDef.seasonalExp < 0) {
        errors.push(`设施[${facility.id}:${levelDef.level}] 每季修为产出必须为非负安全整数`)
      }
      for (const item of levelDef.annualItems) {
        const inv = inventoryItems.get(item.itemId)
        if (!inv || inv.category !== "material") {
          errors.push(`设施[${facility.id}:${levelDef.level}] 年度材料产出引用非法：${item.itemId}`)
        }
        if (!Number.isSafeInteger(item.count) || item.count <= 0) {
          errors.push(`设施[${facility.id}:${levelDef.level}] 年度材料产出数量必须为正安全整数：${item.itemId}`)
        }
      }
      for (const curr of levelDef.annualCurrencies) {
        if (!VALID_CURRENCIES.has(curr.currency)) {
          errors.push(`设施[${facility.id}:${levelDef.level}] 年度货币产出非法：${String(curr.currency)}`)
        }
        if (!Number.isSafeInteger(curr.count) || curr.count <= 0) {
          errors.push(`设施[${facility.id}:${levelDef.level}] 年度货币产出数量必须为正安全整数：${curr.currency}`)
        }
      }
    })
  }
  for (const requiredId of SANCTUARY_FACILITY_IDS) {
    if (!facilityIds.has(requiredId)) {
      errors.push(`缺少洞府设施定义：${requiredId}`)
    }
  }

  // 2. 十五只五行灵兽（每行 3 只）
  const beastIds = new Set<string>()
  const beastCountByElement = new Map<string, number>()
  for (const beast of config.beasts) {
    if (beastIds.has(beast.id)) {
      errors.push(`灵兽 id 重复：${beast.id}`)
      continue
    }
    beastIds.add(beast.id)
    if (!VALID_ELEMENTS.has(beast.element)) {
      errors.push(`灵兽 ${beast.id} 五行非法：${String(beast.element)}`)
    } else {
      beastCountByElement.set(beast.element, (beastCountByElement.get(beast.element) ?? 0) + 1)
    }
    validateCost(`灵兽驯服[${beast.id}]`, beast.tameCost)
    const expectedFeedLen = SPIRIT_BEAST_MAX_LEVEL - 1
    if (beast.feedCosts.length !== expectedFeedLen) {
      errors.push(`灵兽 ${beast.id} 喂养消耗项数必须为 ${expectedFeedLen}，收到 ${beast.feedCosts.length}`)
    }
    beast.feedCosts.forEach((cost, idx) => {
      validateCost(`灵兽喂养[${beast.id}:${idx + 1}->${idx + 2}]`, cost)
    })
    validateModifiers(`灵兽基础[${beast.id}]`, beast.baseModifiers)
    validateModifiers(`灵兽成长[${beast.id}]`, beast.perLevelModifiers)
    for (let i = 0; i < 4; i++) {
      const scale = beast.stageBonusScale[i]
      if (scale === undefined || !Number.isFinite(scale) || scale <= 0) {
        errors.push(`灵兽 ${beast.id} 进化倍率非法：索引 ${i}`)
      } else if (i > 0 && scale < (beast.stageBonusScale[i - 1] ?? 0)) {
        errors.push(`灵兽 ${beast.id} 进化倍率必须单调不减`)
      }
    }
    validateShield(`灵兽护盾[${beast.id}]`, beast.passiveShield)
    validateMove(`灵兽招式[${beast.id}]`, beast.move, beast.element)
  }
  for (const requiredBeast of SPIRIT_BEAST_IDS) {
    if (!beastIds.has(requiredBeast)) {
      errors.push(`缺少灵兽定义：${requiredBeast}`)
    }
  }
  if (config.beasts.length !== SPIRIT_BEAST_IDS.length) {
    errors.push(`灵兽总数必须为 ${SPIRIT_BEAST_IDS.length}，收到 ${config.beasts.length}`)
  }
  for (const el of BATTLE_ELEMENT_LIST) {
    const count = beastCountByElement.get(el) ?? 0
    if (count !== 3) {
      errors.push(`五行灵兽[${el}] 数量必须为 3，收到 ${count}`)
    }
  }

  // 3. 八种本命法宝器型 × 5 行 × 9 阶
  const formIds = new Set<string>()
  for (const formDef of config.natalForms) {
    if (formIds.has(formDef.form)) {
      errors.push(`本命法宝器型重复：${formDef.form}`)
      continue
    }
    formIds.add(formDef.form)
    validateModifiers(`本命基础[${formDef.form}]`, formDef.baseModifiers)
    validateModifiers(`本命成长[${formDef.form}]`, formDef.perRankModifiers)
    validateShield(`本命护盾[${formDef.form}]`, formDef.baseShield)
    validateMove(`本命神通[${formDef.form}]`, formDef.ultimateMove)
  }
  for (const requiredForm of NATAL_TREASURE_FORMS) {
    if (!formIds.has(requiredForm)) {
      errors.push(`缺少本命法宝器型：${requiredForm}`)
    }
  }

  const elementIds = new Set<string>()
  for (const elDef of config.natalElements) {
    if (elementIds.has(elDef.element)) {
      errors.push(`本命法宝五行重复：${elDef.element}`)
      continue
    }
    elementIds.add(elDef.element)
    if (!elDef.prefix || elDef.prefix.trim().length === 0) {
      errors.push(`本命法宝五行[${elDef.element}] 缺少前缀名`)
    }
    validateModifiers(`本命五行基础[${elDef.element}]`, elDef.baseModifiers)
    validateModifiers(`本命五行成长[${elDef.element}]`, elDef.perRankModifiers)
  }
  for (const el of BATTLE_ELEMENT_LIST) {
    if (!elementIds.has(el)) {
      errors.push(`缺少本命法宝五行定义：${el}`)
    }
  }

  validateCost("本命法宝凝练", config.natalCondenseCost)
  const expectedTemperLen = NATAL_TREASURE_MAX_RANK - 1
  if (config.natalTemperCosts.length !== expectedTemperLen) {
    errors.push(`本命法宝淬炼消耗项数必须为 ${expectedTemperLen}，收到 ${config.natalTemperCosts.length}`)
  }
  config.natalTemperCosts.forEach((cost, idx) => {
    validateCost(`本命淬炼[${idx + 1}->${idx + 2}]`, cost)
  })
  if (config.natalMinRealmIndex !== SANCTUARY_NATAL_MIN_REALM_INDEX) {
    errors.push(`本命法宝凝练境界门槛必须为 ${SANCTUARY_NATAL_MIN_REALM_INDEX}，收到 ${config.natalMinRealmIndex}`)
  }
  if (config.natalUltimateMinRank !== SANCTUARY_NATAL_ULTIMATE_MIN_RANK) {
    errors.push(`本命法宝神通解锁品阶必须为 ${SANCTUARY_NATAL_ULTIMATE_MIN_RANK}，收到 ${config.natalUltimateMinRank}`)
  }

  return errors
}
