/**
 * 修为获取结算（v0.14）：cultivation.add 的基础值 × 全局倍率 ⇒ 实际修为。
 *
 * 与 settleResourceChange 同层：纯函数、不读 GameState、不产生随机、
 * 不修改入参——上下文（倍率快照）由调用方在结算时刻显式提供。
 *
 * 结算事实一旦发生即不可变：CultivationGainedEvent 携带 baseAmount /
 * multiplierBps / amount 三个字段完整记录，Cultivation 只累加 amount，
 * 不得读取配置或重新计算（禁止二次乘倍率）。
 *
 * 口径沿用 v0.13：BPS 整数，10000 = ×1。
 */
export interface CultivationGainSettlement {
  readonly baseAmount: number
  readonly multiplierBps: number
  readonly amount: number
}

/**
 * 当前 cultivation.add 只表达修为增加：baseAmount 与 multiplierBps
 * 均必须为正安全整数，结算结果也必须是正安全整数（拒绝 0、负数、
 * 小数、NaN、Infinity 及安全范围外的溢出）。未来扣除修为需要
 * 独立的 Effect，不扩展本函数。
 */
export function settleCultivationGain(options: {
  baseAmount: number
  multiplierBps: number
}): CultivationGainSettlement {
  const { baseAmount, multiplierBps } = options
  if (!Number.isSafeInteger(baseAmount) || baseAmount <= 0) {
    throw new RangeError(`baseAmount 必须为正安全整数，收到 ${baseAmount}`)
  }
  if (!Number.isSafeInteger(multiplierBps) || multiplierBps <= 0) {
    throw new RangeError(`multiplierBps 必须为正安全整数，收到 ${multiplierBps}`)
  }
  // 地板 1：正收益不得归零（极端低倍率下 round 可能得 0）
  const amount = Math.max(1, Math.round((baseAmount * multiplierBps) / 10000))
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(
      `修为结算结果超出安全整数范围：${baseAmount} × ${multiplierBps} BPS ⇒ ${amount}`,
    )
  }
  return { baseAmount, multiplierBps, amount }
}
