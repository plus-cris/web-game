import { describe, expect, it } from "vitest"
import { settleCultivationGain } from "./settleCultivationGain.ts"

describe("settleCultivationGain（v0.14 修为获取结算）", () => {
  it("中性倍率 10000 BPS ⇒ 基础修为原样通过", () => {
    expect(settleCultivationGain({ baseAmount: 20, multiplierBps: 10000 })).toEqual({
      baseAmount: 20,
      multiplierBps: 10000,
      amount: 20,
    })
    expect(settleCultivationGain({ baseAmount: 1, multiplierBps: 10000 }).amount).toBe(1)
  })

  it("20 × 11320 BPS = 23（22.64 四舍五入）", () => {
    expect(settleCultivationGain({ baseAmount: 20, multiplierBps: 11320 })).toEqual({
      baseAmount: 20,
      multiplierBps: 11320,
      amount: 23,
    })
  })

  it("1 × 5800 BPS = 1：正收益不得归零", () => {
    expect(settleCultivationGain({ baseAmount: 1, multiplierBps: 5800 }).amount).toBe(1)
    // 更极端：倍率取整到 0 时被地板 1 兜住
    expect(settleCultivationGain({ baseAmount: 1, multiplierBps: 4000 }).amount).toBe(1)
  })

  it("15 × 17800 BPS = 27（26.7 四舍五入）", () => {
    expect(settleCultivationGain({ baseAmount: 15, multiplierBps: 17800 })).toEqual({
      baseAmount: 15,
      multiplierBps: 17800,
      amount: 27,
    })
  })

  it("返回完整结算事实：三个字段一次性记录，不可重算", () => {
    const settlement = settleCultivationGain({ baseAmount: 45, multiplierBps: 12830 })
    expect(settlement).toEqual({ baseAmount: 45, multiplierBps: 12830, amount: 58 })
  })

  it("非法 baseAmount ⇒ RangeError（0 / 负数 / 小数 / NaN / Infinity / 溢出）", () => {
    for (const baseAmount of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() => settleCultivationGain({ baseAmount, multiplierBps: 10000 })).toThrow(
        RangeError,
      )
    }
  })

  it("非法 multiplierBps ⇒ RangeError（0 / 负数 / 小数 / NaN / Infinity / 溢出）", () => {
    for (const multiplierBps of [0, -5000, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() => settleCultivationGain({ baseAmount: 10, multiplierBps })).toThrow(RangeError)
    }
  })

  it("结算结果超出安全整数范围 ⇒ RangeError（输入各自合法）", () => {
    // 20000 × MAX_SAFE / 10000 = 2 × MAX_SAFE，恰好在安全整数范围之外
    expect(() =>
      settleCultivationGain({ baseAmount: 20000, multiplierBps: Number.MAX_SAFE_INTEGER }),
    ).toThrow(/安全整数范围/)
  })

  it("纯函数：同输入同输出，不修改传入的 options", () => {
    const options = deepFrozen({ baseAmount: 12, multiplierBps: 12500 })
    const a = settleCultivationGain(options)
    const b = settleCultivationGain(options)
    expect(a).toEqual(b)
    expect(options).toEqual({ baseAmount: 12, multiplierBps: 12500 })
  })
})

/** Object.freeze 的浅层冻结已足够：options 是扁平对象 */
function deepFrozen<T extends object>(value: T): T {
  return Object.freeze(value)
}
