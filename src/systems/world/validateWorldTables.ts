import {
  QI_CONCENTRATION_IDS,
  WORLD_BACKGROUND_IDS,
} from "../../engine/world/world.types.ts"
import type {
  QiConcentrationTable,
  WorldBackgroundTable,
  WorldParameterDefinition,
} from "../../engine/world/world.types.ts"

/**
 * 世界参数表静态校验（v0.13）：generateWorld 抽取前调用，
 * 返回错误描述列表，空数组表示合法，风格对齐 validateResourcesConfig。
 *
 * 拒绝项：缺表项、空 ID、weight 为负 / 非有限数、BPS 非有限整数、
 * 无正权重候选。weight = 0 合法——与 weightedPick 契约一致
 * （0 权重项不参与候选），用于注入「收敛到部分档位」的小表。
 * 「ID 唯一」由 Record 键语义在结构上保证（对象字面量重复键会静默
 * 覆盖，类型层 satisfies + 联合键使重复 ID 无法表达），运行期不再重复检查。
 */
export function validateWorldTables(config: {
  qiConcentration: QiConcentrationTable
  background: WorldBackgroundTable
}): string[] {
  return [
    ...validateTable("灵气浓度", config.qiConcentration, QI_CONCENTRATION_IDS),
    ...validateTable("世界背景", config.background, WORLD_BACKGROUND_IDS),
  ]
}

function validateTable<TId extends string>(
  label: string,
  table: Record<TId, WorldParameterDefinition>,
  ids: readonly TId[],
): string[] {
  const errors: string[] = []
  let positiveWeightCount = 0

  // 运行期防线：表可能经 as / JSON 注入绕过类型层，空 ID 不允许进入抽取
  for (const key of Object.keys(table)) {
    if (key === "") {
      errors.push(`${label}表存在空 ID`)
    }
  }

  for (const id of ids) {
    const definition = table[id]
    if (definition === undefined) {
      errors.push(`缺少${label}表项：${id}`)
      continue
    }

    const prefix = `${label} ${id}`
    const { weight, speedBonusBps, speedCapBonusBps } = definition

    // Number.isFinite 对 NaN / ±Infinity 一律 false；0 权重合法（非候选）
    if (!Number.isFinite(weight) || weight < 0) {
      errors.push(`${prefix} weight 必须为非负有限数，收到 ${weight}`)
    } else if (weight > 0) {
      positiveWeightCount++
    }
    // Number.isInteger 挡 NaN / ±Infinity / 小数，保证 BPS 整数域
    if (!Number.isInteger(speedBonusBps)) {
      errors.push(`${prefix} speedBonusBps 必须为有限整数，收到 ${speedBonusBps}`)
    }
    if (!Number.isInteger(speedCapBonusBps)) {
      errors.push(`${prefix} speedCapBonusBps 必须为有限整数，收到 ${speedCapBonusBps}`)
    }
  }

  // 全表无正权重 ⇒ weightedPick 必返回 null，抽取无法完成
  if (positiveWeightCount === 0) {
    errors.push(`${label}表无正权重候选：至少需要一个 weight > 0 的表项`)
  }

  return errors
}
