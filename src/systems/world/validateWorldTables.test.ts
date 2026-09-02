import { describe, expect, it } from "vitest"
import { WORLD_CONFIG } from "../../data/world.ts"
import type {
  QiConcentrationTable,
  WorldBackgroundTable,
} from "../../engine/world/world.types.ts"
import { validateWorldTables } from "./validateWorldTables.ts"

/** 完整合法的单表基线，按字段覆写成坏值，避免每条用例重写五档 */
function validConcentration(): QiConcentrationTable {
  return {
    灵气枯竭: { weight: 10, speedBonusBps: -2000, speedCapBonusBps: -3000 },
    灵气稀薄: { weight: 20, speedBonusBps: -1000, speedCapBonusBps: -1500 },
    灵气平常: { weight: 40, speedBonusBps: 0, speedCapBonusBps: 0 },
    灵气浓郁: { weight: 20, speedBonusBps: 1000, speedCapBonusBps: 1500 },
    灵气极盛: { weight: 10, speedBonusBps: 2000, speedCapBonusBps: 3000 },
  }
}

function validBackground(): WorldBackgroundTable {
  return {
    传承断绝: { weight: 10, speedBonusBps: -1000, speedCapBonusBps: -2000 },
    散修为主: { weight: 20, speedBonusBps: -500, speedCapBonusBps: -1000 },
    百宗并立: { weight: 40, speedBonusBps: 0, speedCapBonusBps: 0 },
    道法昌盛: { weight: 20, speedBonusBps: 500, speedCapBonusBps: 1000 },
    黄金大世: { weight: 10, speedBonusBps: 1000, speedCapBonusBps: 2000 },
  }
}

describe("validateWorldTables（v0.13）", () => {
  it("生产世界表合法", () => {
    expect(validateWorldTables(WORLD_CONFIG)).toEqual([])
  })

  it("weight 为负或非有限数 ⇒ 报错；weight = 0 合法（非候选）", () => {
    for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const table = validConcentration()
      table["灵气平常"] = { weight: bad, speedBonusBps: 0, speedCapBonusBps: 0 }
      const errors = validateWorldTables({ qiConcentration: table, background: validBackground() })
      expect(errors).toHaveLength(1)
      expect(errors[0]).toContain("灵气平常")
      expect(errors[0]).toContain("weight")
    }

    // 0 权重合法：与 weightedPick「0 权重项不参与候选」契约一致
    const table = validConcentration()
    table["灵气平常"] = { weight: 0, speedBonusBps: 0, speedCapBonusBps: 0 }
    expect(validateWorldTables({ qiConcentration: table, background: validBackground() })).toEqual([])
  })

  it("BPS 非有限整数 ⇒ 报错", () => {
    const table = validConcentration()
    table["灵气浓郁"] = { weight: 20, speedBonusBps: 1.5, speedCapBonusBps: Number.NaN }
    const errors = validateWorldTables({ qiConcentration: table, background: validBackground() })
    expect(errors).toHaveLength(2)
    expect(errors[0]).toContain("speedBonusBps")
    expect(errors[1]).toContain("speedCapBonusBps")
  })

  it("缺表项 ⇒ 逐项报错；全缺（空表）⇒ 另含「无正权重候选」", () => {
    // 收窄依据：模拟运行期注入的缺键表（类型层 Record 完备性被 as 绕过）
    const missingOne = {
      灵气枯竭: { weight: 10, speedBonusBps: -2000, speedCapBonusBps: -3000 },
      灵气稀薄: { weight: 20, speedBonusBps: -1000, speedCapBonusBps: -1500 },
      灵气浓郁: { weight: 20, speedBonusBps: 1000, speedCapBonusBps: 1500 },
      灵气极盛: { weight: 10, speedBonusBps: 2000, speedCapBonusBps: 3000 },
    } as QiConcentrationTable
    const errors = validateWorldTables({
      qiConcentration: missingOne,
      background: validBackground(),
    })
    expect(errors).toEqual(["缺少灵气浓度表项：灵气平常"])

    // 收窄依据：模拟运行期注入的空表（类型层 Record 完备性被 as 绕过）
    const empty = {} as QiConcentrationTable
    const emptyErrors = validateWorldTables({
      qiConcentration: empty,
      background: validBackground(),
    })
    expect(emptyErrors).toContain("灵气浓度表无正权重候选：至少需要一个 weight > 0 的表项")
    expect(emptyErrors.filter((message) => message.startsWith("缺少灵气浓度"))).toHaveLength(5)
  })

  it("空 ID（运行期注入）⇒ 报错", () => {
    const table = {
      "": { weight: 10, speedBonusBps: 0, speedCapBonusBps: 0 },
      ...validConcentration(),
    } as QiConcentrationTable
    const errors = validateWorldTables({ qiConcentration: table, background: validBackground() })
    expect(errors).toContain("灵气浓度表存在空 ID")
  })

  it("两张表独立报错（浓度合法 + 背景非法）", () => {
    const background = validBackground()
    background["百宗并立"] = { weight: -1, speedBonusBps: 0, speedCapBonusBps: 0 }
    const errors = validateWorldTables({
      qiConcentration: validConcentration(),
      background,
    })
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("世界背景 百宗并立")
  })
})
