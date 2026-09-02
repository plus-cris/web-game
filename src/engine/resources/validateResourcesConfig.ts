import { RESOURCE_IDS } from "./resource.types.ts"
import type { ResourcesConfig } from "./resource.types.ts"

/**
 * 资源配置静态校验（v0.9）：createInitialState 与 GameEngine 构造时调用，
 * 返回错误描述列表，空数组表示合法。
 *
 * 拒绝项：非有限整数（NaN / Infinity / 小数）、initial 越界、min > max、
 * 缺少资源项。配置是数据（可注入 fixture），类型层挡不住运行期坏值。
 */
export function validateResourcesConfig(config: ResourcesConfig): string[] {
  const errors: string[] = []

  for (const id of RESOURCE_IDS) {
    const definition = config[id]
    if (definition === undefined) {
      errors.push(`缺少资源配置：${id}`)
      continue
    }

    const prefix = `资源 ${id}`
    const { initial, min, max } = definition
    const initialIsInteger = Number.isInteger(initial)
    const minIsInteger = Number.isInteger(min)
    const maxIsInteger = max === null ? true : Number.isInteger(max)

    // Number.isInteger 对 NaN / ±Infinity / 小数一律 false，覆盖「非有限整数」
    if (!initialIsInteger) {
      errors.push(`${prefix} initial 必须为有限整数，收到 ${initial}`)
    }
    if (!minIsInteger) {
      errors.push(`${prefix} min 必须为有限整数，收到 ${min}`)
    }
    if (!maxIsInteger) {
      errors.push(`${prefix} max 必须为有限整数或 null，收到 ${max}`)
    }

    if (minIsInteger && maxIsInteger && max !== null && min > max) {
      errors.push(`${prefix} min (${min}) 不得大于 max (${max})`)
    }
    if (initialIsInteger && minIsInteger && initial < min) {
      errors.push(`${prefix} initial (${initial}) 低于下限 min (${min})`)
    }
    if (initialIsInteger && maxIsInteger && max !== null && initial > max) {
      errors.push(`${prefix} initial (${initial}) 超过上限 max (${max})`)
    }
  }

  return errors
}
