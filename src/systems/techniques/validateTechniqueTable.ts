import { ELEMENTS } from "../../data/reincarnation.ts"
import { TECHNIQUE_GRADES } from "../../engine/techniques/technique.types.ts"
import type {
  TechniqueDefinition,
  TechniqueTableConfig,
} from "../../engine/techniques/technique.types.ts"
import type { Element } from "../../engine/CharacterProfile.ts"

/**
 * 功法内容表静态校验（v0.15）：GameEngine 构造时调用一次，
 * 返回错误描述列表，空数组表示合法，风格对齐 validateResourcesConfig。
 *
 * 拒绝项：空 ID / 空名称、ID 重复、品级不在 TECHNIQUE_GRADES、
 * 五行不合法、BPS 字段非安全整数、cultivationSpeedBonusBps < 0、
 * baseSpeedCapBps <= 0、主灵根映射缺项 / 引用未知功法 / 五行与键不一致。
 * 类型层 satisfies 挡不住运行期经 as / JSON 注入的坏表，此处兜底。
 */
export function validateTechniqueTable(config: TechniqueTableConfig): string[] {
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
