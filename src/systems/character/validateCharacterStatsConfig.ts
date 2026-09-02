import { ATTRIBUTE_KEYS } from "../../data/reincarnation.ts"
import type { CharacterStatsConfig } from "../../engine/character/characterStats.types.ts"

/**
 * 属性聚合配置静态校验（v0.11）：aggregateCharacterAttributes 调用前
 * 先跑本函数，错误列表非空即抛 RangeError。返回 string[] 与
 * validateResourcesConfig / validateCultivationConfig 保持同一口径。
 *
 * 拒绝项：
 * - attributeFloor 非有限整数；
 * - modifier 缺少 sourceId / stage、sourceId 重复（聚合顺序依赖唯一标识）；
 * - phase 给出但为空串；
 * - attributes 为空对象（无贡献的 modifier 视为配置错误）；
 * - 属性键不在五属性集合内、加值非安全整数（防 JSON / fixture 注入脏数据）。
 */
export function validateCharacterStatsConfig(config: CharacterStatsConfig): string[] {
  const errors: string[] = []
  // 收窄依据：ATTRIBUTE_KEYS 是五属性键的只读元组，按 string 匹配运行期键
  const knownKeys: readonly string[] = ATTRIBUTE_KEYS

  if (!Number.isInteger(config.attributeFloor)) {
    errors.push(`attributeFloor 必须为有限整数，收到 ${config.attributeFloor}`)
  }

  const seenSourceIds = new Set<string>()
  for (const modifier of config.modifiers) {
    if (typeof modifier.sourceId !== "string" || modifier.sourceId.length === 0) {
      errors.push(`modifier sourceId 必须为非空字符串，收到 ${JSON.stringify(modifier.sourceId)}`)
      continue
    }
    const label = `modifier ${modifier.sourceId}`
    if (seenSourceIds.has(modifier.sourceId)) {
      errors.push(`${label}：sourceId 重复`)
    }
    seenSourceIds.add(modifier.sourceId)

    if (typeof modifier.stage !== "string" || modifier.stage.length === 0) {
      errors.push(`${label}：stage 必须为非空字符串`)
    }
    if (
      modifier.phase !== undefined &&
      (typeof modifier.phase !== "string" || modifier.phase.length === 0)
    ) {
      errors.push(`${label}：phase 需省略或为非空字符串，不支持空串`)
    }

    const entries = Object.entries(modifier.attributes)
    if (entries.length === 0) {
      errors.push(`${label}：attributes 不得为空（无贡献的 modifier 是配置错误）`)
    }
    for (const [key, amount] of entries) {
      if (!knownKeys.includes(key)) {
        errors.push(`${label}：未知属性键 ${key}`)
      }
      if (!Number.isSafeInteger(amount)) {
        errors.push(`${label}：属性 ${key} 的加值必须为安全整数，收到 ${amount}`)
      }
    }
  }

  return errors
}
