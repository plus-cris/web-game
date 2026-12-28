import { QI_CONCENTRATION_IDS, WORLD_BACKGROUND_IDS } from "./StateSchema.ts"

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** 抽取前校验两张表；非法配置零 RNG 消耗。允许零权重与有限小数权重。 */
export function validateWorldTables(config: unknown): string[] {
  if (!isRecord(config)) return ["世界参数配置必须为对象"]
  return [
    ...validateTable("灵气浓度", config.qiConcentration, QI_CONCENTRATION_IDS),
    ...validateTable("世界背景", config.background, WORLD_BACKGROUND_IDS),
  ]
}

function validateTable(label: string, table: unknown, ids: readonly string[]): string[] {
  if (!isRecord(table)) return [`${label}表必须为对象`]
  const errors: string[] = []
  let positiveWeightCount = 0
  let totalWeight = 0

  for (const key of Object.keys(table)) {
    if (key === "") errors.push(`${label}表存在空 ID`)
    else if (!ids.includes(key)) errors.push(`${label}表存在未知 ID：${key}`)
  }

  for (const id of ids) {
    if (!Object.hasOwn(table, id) || table[id] === undefined) {
      errors.push(`缺少${label}表项：${id}`)
      continue
    }
    const definition = table[id]
    const prefix = `${label} ${id}`
    if (!isRecord(definition)) {
      errors.push(`${prefix} 表项必须为对象`)
      continue
    }
    const { weight, speedBonusBps, speedCapBonusBps } = definition
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0) {
      errors.push(`${prefix} weight 必须为非负有限数，收到 ${String(weight)}`)
    } else if (weight > 0) {
      positiveWeightCount++
      totalWeight += weight
    }
    if (!Number.isInteger(speedBonusBps)) {
      errors.push(`${prefix} speedBonusBps 必须为有限整数，收到 ${String(speedBonusBps)}`)
    }
    if (!Number.isInteger(speedCapBonusBps)) {
      errors.push(`${prefix} speedCapBonusBps 必须为有限整数，收到 ${String(speedCapBonusBps)}`)
    }
  }
  if (positiveWeightCount === 0) {
    errors.push(`${label}表无正权重候选：至少需要一个 weight > 0 的表项`)
  }
  if (!Number.isFinite(totalWeight)) errors.push(`${label}表总权重必须为有限数`)
  return errors
}
