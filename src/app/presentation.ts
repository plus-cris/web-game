import type { StatModifier, StatName } from "../modules/battle/index.ts"
import type { Affinity, Bazi, CharacterAttributeKey, Element, InnateTalent } from "../modules/character/index.ts"
import { ATTRIBUTE_KEYS } from "../modules/character/index.ts"
import { getBranchElement, getStemElement, getStemRelation } from "../modules/rebirth/index.ts"

/**
 * 前端展示元数据的 app 层只读投影。
 *
 * 这里只放「字段键 → 中文标签 / 格式化」的纯映射，不含任何游戏数值
 * （数值唯一来源仍在各 `data/module/*` 内容表）。组件统一从这里取标签，
 * 不得在 JSX 中散落维护第二份映射。
 */

/** 先天五维属性的中文标签（与 simulator/cli 展示口径一致） */
export const ATTRIBUTE_LABELS: Readonly<Record<CharacterAttributeKey, string>> = {
  constitution: "体质",
  intelligence: "智力",
  willpower: "意志",
  charisma: "魅力",
  luck: "幸运",
}

/** 属性展示顺序复用 Character 契约的稳定遍历顺序 */
export const ATTRIBUTE_ORDER: readonly CharacterAttributeKey[] = ATTRIBUTE_KEYS

/** 五行亲和键的中文标签 */
export const AFFINITY_LABELS: Readonly<Record<keyof Affinity, string>> = {
  wood: "木",
  fire: "火",
  earth: "土",
  metal: "金",
  water: "水",
}

/** 亲和展示顺序（五行序：木火土金水） */
export const AFFINITY_ORDER: readonly (keyof Affinity)[] = ["wood", "fire", "earth", "metal", "water"]

/** 命格品级的中文展示文本（品级缩写是既有体系，仅做展示转换） */
export const TALENT_LABELS: Readonly<Record<InnateTalent["rarity"], string>> = {
  NONE: "无",
  SR: "SR",
  SSR: "SSR",
}

/** 命格展示文本：品级 + 灵根元素（如「SSR · 火」） */
export function formatTalent(talent: InnateTalent): string {
  if (talent.rarity === "NONE") return TALENT_LABELS.NONE
  return `${TALENT_LABELS[talent.rarity]} · ${talent.element}`
}

/** 八字四柱展示文本：年 / 月 / 日 / 时 */
export function formatBazi(bazi: Bazi): readonly string[] {
  return [
    `${bazi.year.stem}${bazi.year.branch}年`,
    `${bazi.month.stem}${bazi.month.branch}月`,
    `${bazi.day.stem}${bazi.day.branch}日`,
    `${bazi.hour.stem}${bazi.hour.branch}时`,
  ]
}

const BAZI_COLUMNS = [
  { key: "year", label: "年柱" },
  { key: "month", label: "月柱" },
  { key: "day", label: "日柱" },
  { key: "hour", label: "时柱" },
] as const satisfies readonly { readonly key: keyof Bazi; readonly label: string }[]

/** 四柱表格展示投影；阴阳五行与十神推导统一委托 Rebirth 公开查询。 */
export function describeBazi(bazi: Bazi) {
  return BAZI_COLUMNS.map(({ key, label }) => ({
    key,
    label,
    stem: bazi[key].stem,
    branch: bazi[key].branch,
    stemElement: getStemElement(bazi[key].stem),
    branchElement: getBranchElement(bazi[key].branch),
    relation: key === "day" ? "日主" : getStemRelation(bazi.day.stem, bazi[key].stem),
  }))
}

/** 五行元素即中文名，主灵根直接展示 */
export function formatMainRoot(element: Element): string {
  return `${element}灵根`
}

/** 战斗与修炼属性中文标签（行囊装备、功法详情与历练面板共用）。 */
export const STAT_LABELS: Readonly<Record<StatName, string>> = {
  maxHp: "气血上限",
  maxQi: "真气上限",
  physicalAttack: "物理攻击",
  magicalAttack: "法术攻击",
  physicalDefense: "物理防御",
  magicalDefense: "法术防御",
  physicalPenetration: "物理穿透",
  magicalPenetration: "法术穿透",
  speed: "速度",
  hit: "命中",
  evasion: "闪避",
  critical: "暴击",
  criticalDamage: "暴击伤害",
  qiRecovery: "行动回气",
  qiRecoveryFlat: "额外回气",
  qiRecoveryEfficiency: "回气效率",
  qiRecoveryPercent: "回气比例",
  shieldPower: "护盾强度",
  cultivationSpeed: "修炼速度",
  woodBoost: "木属性强化",
  fireBoost: "火属性强化",
  earthBoost: "土属性强化",
  metalBoost: "金属性强化",
  waterBoost: "水属性强化",
  woodResist: "木属性抗性",
  fireResist: "火属性抗性",
  earthResist: "土属性抗性",
  metalResist: "金属性抗性",
  waterResist: "水属性抗性",
}

const PERCENT_STATS = new Set<StatName>([
  "criticalDamage",
  "qiRecoveryEfficiency",
  "qiRecoveryPercent",
  "shieldPower",
  "cultivationSpeed",
])

export function formatStatModifier(modifier: StatModifier): string {
  const label = STAT_LABELS[modifier.stat]
  const sign = modifier.value >= 0 ? "+" : ""
  if (modifier.kind === "percent" || PERCENT_STATS.has(modifier.stat)) {
    const pct = Math.round(modifier.value * 1000) / 10
    return `${label} ${sign}${pct}%`
  }
  return `${label} ${sign}${modifier.value}`
}
