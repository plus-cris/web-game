import type { QiConcentrationId, WorldBackgroundId } from "./StateSchema.ts"

/**
 * 单项世界参数：weight 供投胎加权抽取，两项 BPS 加成供修炼效率结算。
 * 数值口径：整数 BPS，10000 BPS = 100%。
 */
export interface WorldParameterDefinition {
  /** 加权抽取权重（正有限数；0 表示该档不在本表出现） */
  weight: number
  /** 功法修炼速度加成（BPS） */
  speedBonusBps: number
  /** 功法修炼速度上限加成（BPS） */
  speedCapBonusBps: number
}

export type QiConcentrationTable = Record<QiConcentrationId, WorldParameterDefinition>

export type WorldBackgroundTable = Record<WorldBackgroundId, WorldParameterDefinition>

/** 世界参数内容表形状：两张维度表独立配置、互不嵌套 */
export interface WorldTablesConfig {
  qiConcentration: QiConcentrationTable
  background: WorldBackgroundTable
}

